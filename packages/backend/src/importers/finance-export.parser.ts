import { parseCSV, type BankParser, type ParsedTransaction } from './base-importer.js';

const formats = {
  actual: ['account', 'date', 'payee', 'amount', 'category'],
  firefly: [
    'journal_id',
    'date',
    'description',
    'amount',
    'type',
    'currency_code',
    'source_name',
    'destination_name',
  ],
};

function layout(text: string, format: keyof typeof formats) {
  const line = text.split(/\r?\n/, 1)[0] ?? '';
  for (const delimiter of [',', ';', '\t']) {
    const headers = parseCSV(line, delimiter)[0]?.map((name) => name.trim().toLowerCase()) ?? [];
    if (formats[format].every((key) => headers.includes(key))) return { headers, delimiter };
  }
  return null;
}

/** One CSV per account. Never guess how to post a transfer or a currency conversion. */
export class FinanceExportParser implements BankParser {
  supportedFormats: 'csv'[] = ['csv'];
  constructor(
    public bankId: keyof typeof formats,
    public bankName: string,
  ) {}

  detect(content: Buffer, filename: string) {
    return /\.csv$/i.test(filename) && !!layout(content.subarray(0, 8192).toString(), this.bankId);
  }

  getFieldMappings() {
    return [
      { sourceColumn: 'Date', targetField: 'date' as const },
      {
        sourceColumn: this.bankId === 'actual' ? 'Payee' : 'Description',
        targetField: 'description' as const,
      },
      { sourceColumn: 'Amount', targetField: 'amount' as const },
    ];
  }

  parse(content: Buffer): ParsedTransaction[] {
    const text = content.toString().replace(/^\uFEFF/, '');
    const format = layout(text, this.bankId);
    if (!format || new Set(format.headers).size !== format.headers.length)
      throw Error('Check the CSV column names.');
    const { headers, delimiter } = format;
    const records: ParsedTransaction[] = [];
    let account = '';
    let currency = '';
    const firefly = this.bankId === 'firefly';
    for (const [i, row] of parseCSV(text, delimiter).entries()) {
      if (!i) continue;
      if (row.length !== headers.length)
        throw Error('Check the number of fields on CSV row ' + (i + 1));
      const fields = Object.fromEntries(headers.map((key, idx) => [key, row[idx] ?? '']));
      const type = fields.type?.toLowerCase();
      if (firefly && type !== 'withdrawal' && type !== 'deposit') {
        throw Error('Export only withdrawals and deposits. Record transfers separately.');
      }
      const source = firefly
        ? type === 'withdrawal'
          ? fields.source_name
          : fields.destination_name
        : fields.account;
      if (!source || (account && account !== source)) throw Error('Use one account per CSV file.');
      account = source;
      if (firefly) {
        const code = fields.currency_code ?? '';
        if (!/^[A-Z]{3}$/.test(code) || (currency && currency !== code))
          throw Error('Use one currency per CSV file.');
        currency = code;
      }
      const raw = fields.amount ?? '';
      const amount = Number(raw);
      // Actual exports zero-value parent rows alongside the individual split amounts.
      if (
        !firefly &&
        /^0(?:\.0+)?$/.test(raw) &&
        Number.isFinite(Number(fields.split_amount)) &&
        Number(fields.split_amount)
      )
        continue;
      if (
        !/^[+-]?\d+(?:\.\d{1,2}0*)?$/.test(raw) ||
        !amount ||
        !Number.isSafeInteger(Math.round(amount * 100))
      ) {
        throw Error('Check the decimal amount on CSV row ' + (i + 1));
      }
      const date = fields.date ?? '';
      const day = date.slice(0, 10);
      if (
        !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(day).toISOString().slice(0, 10) !== day
      )
        throw Error('Invalid date on CSV row ' + (i + 1));
      records.push({
        date,
        description:
          fields.payee || fields.description || fields.notes || fields.category || account,
        amount: Math.abs(amount),
        type: (firefly ? type === 'withdrawal' : amount < 0) ? 'expense' : 'income',
        reference: firefly && fields.journal_id ? 'firefly-' + fields.journal_id : undefined,
        rawData: fields,
      });
    }
    return records;
  }
}
