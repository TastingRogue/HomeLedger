import { describe, expect, it } from 'vitest';
import { buildModel, emptyData, routes } from './model';

describe('Cyberpunk locale support', () => {
  it.each([
    ['ja', '口座', '入金する', '1,234.5'],
    ['zh-CN', '账户', '添加资金', '1,234.5'],
    ['ko', '계좌', '입금하기', '1,234.5'],
    ['ru', 'Счета', 'Пополнить', '1\u00a0234,5'],
    ['tr', 'Hesaplar', 'Para ekle', '1.234,5'],
  ] as const)('uses localized controls and separators for %s', (locale, accounts, add, amount) => {
    const model = buildModel(emptyData(), 'cuentas', locale, 'EUR');
    expect(model.t('nav.accounts')).toBe(accounts);
    expect(model.t('cyberpunk.add_funds')).toBe(add);
    expect(model.money(1234.5)).toContain(amount);
  });

  it('uses Portuguese dictionaries for route headings and workspace controls', () => {
    const model = buildModel(emptyData(), 'cuentas', 'pt-BR', 'BRL');
    const accountRoute = routes.find((route) => route[0] === 'cuentas');
    if (!accountRoute) throw new Error('Missing accounts route');
    expect(model.t(accountRoute[1])).toBe('Contas');
    expect(model.t(accountRoute[3])).toBe('Suas contas e cartões de crédito');
    expect(model.t('cyberpunk.add_funds')).toBe('Adicionar fundos');
    expect(model.money(1234.5)).toContain('1.234,5');
  });
});
