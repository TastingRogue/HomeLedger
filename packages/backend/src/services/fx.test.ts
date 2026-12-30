import { configureSync, refreshDue, subscriptions as syncStatus } from './exchange-sync.js';
import { exchangeImpact } from './fx.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import Database from 'better-sqlite3';
import { AccountType, TransactionType } from '@homeledger/shared';
import { getDb, getSqlite, initializeDatabase, closeDatabase } from '../db/connection.js';
import { SubscriptionService } from './subscription.service.js';
import { users, categories, subscriptions } from '../db/schema.js';
import { getInstanceCurrency, setInstanceCurrency, SUPPORTED_CURRENCIES } from '../config/currency.js';
import { AccountService } from './account.service.js';
import { TransactionService } from './transaction.service.js';
import { ReportService } from './report.service.js';
import { BackupService } from './backup.service.js';
import { generalRate, saveQuote, history } from './fx.js';

let dir: string;
let user: number;
let other: number;
let categoryId: number;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(),'hl-fx-'));
  vi.stubEnv('DATA_DIR',dir);
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date(2026,11,29,12));
  initializeDatabase();
  setInstanceCurrency('GBP');
  const now = new Date().toISOString();
  function seed(name: string) {
    return getDb().insert(users).values({ name,email:name+'@example.org', passwordHash:'unused', createdAt:now,updatedAt:now }).returning().get().id;
  }
  user=seed('one');
  other=seed('two');
  categoryId=getDb().insert(categories).values({userId:user,name:'Pension',createdAt:now}).returning().get().id;
});
afterEach(() => {
  closeDatabase();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(dir,{recursive:true});
});
const account = {name:'EUR', type: AccountType.Debito, currency:'EUR', initialBalance:0};
const quote = (effective:string,rate:number) => saveQuote(user,{currency:'EUR',base:'GBP',effective,rate});
const income = (accountId:number,date:string,fxRate?:number) => TransactionService.create(user,{
  name:'Pension',type:TransactionType.Ingreso,categoryId,accountId,date:date+'T10:00:00',amount:2000,fxRate,
});
it('uses dated quotes, preserves historical reports and restores the rate book', async () => {
  quote('2026-10-01',0.85);
  const {id}=await AccountService.create(user,account);
  income(id,'2026-10-20');
  quote('2026-12-01',0.90);
  quote('2026-11-01',0.82);
  income(id,'2026-11-20');
  income(id,'2026-12-20');
  quote('2026-12-29',0.87);
  expect((await AccountService.getById(id,user))?.exchangeRate).toBe(0.87);
  expect((await ReportService.getDashboard(user)).monthlySummary.totalIncome).toBe(1800);
  const total=()=>TransactionService.list(user,{summary:true}).monthlyTotals?.reduce((a,b)=>a+b.amount,0);
  expect(total()).toBeCloseTo(5140);
  expect(history(other)).toEqual([]);
  expect(()=>generalRate(other,'EUR')).toThrow('FX_MISSING');
  const backup=BackupService.export(user);
  quote('2026-12-29',0.91);
  BackupService.import(user,backup,true);
  expect(total()).toBeCloseTo(5140);
  expect(generalRate(user,'EUR')).toBe(0.87);
  expect(history(user)).toHaveLength(4);
});
it('rejects missing and invalid rates and keeps overrides independent', async () => {
  await expect(AccountService.create(user,account)).rejects.toThrow('FX_MISSING');
  expect(()=>quote('2026-12-30',0.85)).toThrow();
  expect(()=>quote('2026-11-01',0)).toThrow();
  expect(()=>quote('2026-02-30',1)).toThrow();
  quote('2026-10-01',0.85);
  const general=await AccountService.create(user,account);
  const special=await AccountService.create(user,{...account,name:'Travel',exchangeRate:0.86});
  expect(()=>income(general.id,'2026-09-01')).toThrow('FX_MISSING');
  const row=income(general.id,'2026-09-01',0.83);
  expect(row.fxSource).toBe('manual');
  quote('2026-11-01',0.9);
  expect(TransactionService.update(row.id,user,{name:'Renamed'}).fxRate).toBe(0.83);
  expect(income(special.id,'2026-12-01').fxRate).toBe(0.86);
  await expect(AccountService.update(special.id,user,{currency:'GBP'})).rejects.toThrow('FX_LOCKED');
  expect(getInstanceCurrency()).toBe('GBP');
  expect(SUPPORTED_CURRENCIES).toEqual(expect.arrayContaining(['PLN','JPY','CNY','KRW','RUB','TRY']));
  expect(getSqlite().prepare('SELECT count(*) AS n FROM transactions').get()).toEqual({n:2});
});
it('only enrolls explicitly selected accounts and rolls back cross-user changes', async () => {
  const mine = await AccountService.create(user,{...account,exchangeRate:0.81});
  const theirs = await AccountService.create(other,{...account,exchangeRate:0.79});
  const row = {currency:'EUR',base:'GBP',effective:'2026-10-01',rate:0.89};
  expect(()=>saveQuote(user,row,[mine.id,theirs.id])).toThrow('FX_INVALID');
  expect(history(user)).toEqual([]);
  saveQuote(user,row,[mine.id]);
  expect((await AccountService.getById(mine.id,user))?.exchangeRate).toBe(0.89);
  expect((await AccountService.getById(theirs.id,other))?.exchangeRate).toBe(0.79);
});

it('backfills legacy transactions with their own account rate, including closed accounts', () => {
  const db=new Database(':memory:');
  try {
    db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY);
      INSERT INTO users VALUES(1);
      CREATE TABLE accounts(id INTEGER PRIMARY KEY,exchange_rate REAL,status TEXT);
      CREATE TABLE transactions(id INTEGER PRIMARY KEY,account_id INTEGER);
      INSERT INTO accounts VALUES(1,0.835,'Inactivo'),(2,0.91,'Activo');
      INSERT INTO transactions VALUES(1,1),(2,2);`);
    db.exec(readFileSync(new URL('../db/migrations/0022_exchange_rates.sql',import.meta.url),'utf8'));
    db.exec("INSERT INTO exchange_rates VALUES(1,'EUR','GBP','2026-10-01',0.85)");
    db.exec(readFileSync(new URL('../db/migrations/0023_exchange_sync.sql',import.meta.url),'utf8'));
    expect(db.prepare('SELECT rate,source FROM exchange_rates').get()).toEqual({rate:0.85,source:'manual'});
    expect(db.prepare('SELECT fx_rate,fx_source FROM transactions ORDER BY id').all()).toEqual([
      {fx_rate:0.835,fx_source:'migrated'},{fx_rate:0.91,fx_source:'migrated'},
    ]);
  } finally { db.close(); }
});

it('retries missing historical quotes without blocking or duplicating other charges', async () => {
  quote('2026-12-20',0.85);
  const foreign = await AccountService.create(user, account);
  const local = await AccountService.create(user, {...account,name:'Local',currency:'GBP'});
  const now = new Date().toISOString();
  for (const a of [foreign,local]) {
    getDb().insert(subscriptions).values({
      userId:user, accountId:a.id, categoryId, name:a.name, amount:10,
      cycle:'Mensual', startDate:'2026-12-01', nextPaymentDate:'2026-12-01',
      autoCharge:true, createdAt:now, updatedAt:now,
    }).run();
  }
  expect(SubscriptionService.processAutoCharges()).toBe(1);
  quote('2026-12-01',0.82);
  expect(SubscriptionService.processAutoCharges()).toBe(1);
  expect(SubscriptionService.processAutoCharges()).toBe(0);
  expect(getSqlite().prepare('SELECT fx_rate FROM transactions ORDER BY id').all())
    .toEqual([{fx_rate:1},{fx_rate:0.82}]);
});

const pair = {currency:'EUR', base:'GBP', enabled:true} as const;
const response = (date:string,rate:number) => Response.json([{date,base:'EUR',quote:'GBP',rate}]);
it('only fetches opted-in pairs and preserves manual rates, including on failure', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(response('2026-12-28',0.81))
    .mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(response('2026-12-29',0.9));
  vi.stubGlobal('fetch',fetcher);
  quote('2026-12-28',0.85);
  await refreshDue();
  expect(fetcher).not.toHaveBeenCalled();
  await configureSync(user,pair);
  expect(generalRate(user,'EUR')).toBe(0.85);
  expect(syncStatus(other)).toEqual([]);
  await refreshDue();
  expect(fetcher).toHaveBeenCalledTimes(1);
  vi.setSystemTime(new Date(2026,11,30,12));
  await refreshDue();
  expect(syncStatus(user)).toMatchObject([{failed:1}]);
  expect(generalRate(user,'EUR')).toBe(0.85);
  await refreshDue();
  expect(history(user)[0]).toMatchObject({source:'Frankfurter',rate:0.9});
  await configureSync(user,{...pair,enabled:false});
  expect(syncStatus(user)).toEqual([]);
});
it('rejects wrong, invalid and future provider quotes', async () => {
  vi.stubGlobal('fetch',vi.fn() .mockResolvedValueOnce(response('2026-12-30',1))
    .mockResolvedValueOnce(response('2026-12-30',1))
    .mockResolvedValueOnce(response('2026-12-28',0))
    .mockResolvedValueOnce(Response.json([{base:'GBP',quote:'EUR',date:'2026-12-28',rate:1}])));
  await configureSync(user,pair);
  await refreshDue();
  await refreshDue();
  expect(history(user)).toEqual([]);
  expect(syncStatus(user)).toMatchObject([{failed:1}]);
});
it('compares posted monthly net flows without changing recorded amounts', async () => {
  quote('2026-10-01',0.85);
  const {id}=await AccountService.create(user,account);
  income(id,'2026-11-28');
  income(id,'2026-12-20');
  income(id,'2026-12-31');
  TransactionService.create(user,{accountId:id,name:'Food',categoryId,amount:100,
    type:TransactionType.Gasto,date:'2026-12-21T09:00:00',fxRate:0.8});
  quote('2026-12-29',0.9);
  expect(exchangeImpact(user).rows).toEqual([{currency:'EUR',booked:1620,current:1710,estimated:0}]);
  expect(exchangeImpact(other).rows).toEqual([]);
});

it('requests the local day when the provider is ahead', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(response('2026-12-30',0.92))
    .mockResolvedValueOnce(response('2026-12-29',0.86));
  vi.stubGlobal('fetch',fetcher);
  await configureSync(user,pair);
  expect(fetcher.mock.calls[1]?.[0].searchParams.get('date')).toBe('2026-12-29');
  expect(generalRate(user,'EUR')).toBe(0.86);
});
