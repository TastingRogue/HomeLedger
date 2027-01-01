import { it, expect } from 'vitest';
import { examples } from './import-examples';

const sample = {
  accountId: 10,
  currency: 'EUR',
  type: 'expense' as const,
  name: "L'été",
  amount: 3.5,
  date: '2026-12-09',
};
it('keeps the sample in preview and the same transaction across clients', () => {
  const code = examples('https://home.example', sample);
  expect(JSON.parse(code.JSON)).toMatchObject({
    preview: true,
    accountId: 10,
    currency: 'EUR',
    transactions: [{ name: sample.name }],
  });
  expect(code.JSON).not.toContain("'");
  for (const script of [code.Python, code.cURL, code.PowerShell]) {
    expect(script).toContain(code.JSON);
    expect(script).toContain('HOMELEDGER_API_KEY');
  }
});
it('exports an inactive n8n workflow without credentials or destructive steps', () => {
  const code = examples('https://home.example', { ...sample, categoryId: 19 });
  const workflow = JSON.parse(code.n8n);
  expect(workflow.active).toBe(false);
  expect(workflow.nodes).toHaveLength(3);
  expect(workflow.nodes[0].type).toBe('n8n-nodes-base.manualTrigger');
  expect(workflow.nodes[1].parameters.jsonOutput).toBe(code.JSON);
  expect(workflow.nodes[2].parameters.url).toBe('https://home.example/api/v1/transactions/import');
  expect(workflow.nodes[2].credentials).toBeUndefined();
  expect(JSON.parse(code.JSON).transactions[0].categoryId).toBe(19);
});
