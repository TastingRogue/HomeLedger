import template from './homeledger-n8n.json';

export type Sample = {
  accountId: number;
  currency: string;
  categoryId?: number;
  type: 'expense' | 'income';
  amount: number;
  date: string;
  name: string;
};

export function examples(origin: string, sample: Sample) {
  const url = origin + '/api/v1/transactions/import';
  const { accountId, currency, ...row } = sample;
  const body = JSON.stringify(
    {
      source: 'sample',
      accountId,
      currency,
      preview: true,
      transactions: [{ externalId: 'sample-001', ...row }],
    },
    null,
    2,
  ).replaceAll("'", '\\u0027');
  const workflow = structuredClone(template);
  for (const node of workflow.nodes) {
    if (node.name === 'Sample batch') node.parameters.jsonOutput = body;
    if (node.name === 'HomeLedger') node.parameters.url = url;
  }
  return {
    JSON: body,
    cURL: `curl -X POST '${url}' -H "X-API-Key: $HOMELEDGER_API_KEY" -H 'Content-Type: application/json' --data '${body}'`,
    PowerShell: `$body = @'
${body}
'@
Invoke-RestMethod -Method Post -Uri '${url}' -Headers @{ 'X-API-Key' = $env:HOMELEDGER_API_KEY } -ContentType 'application/json' -Body $body`,
    Python: `import json, os, urllib.request
request = urllib.request.Request('${url}', data=r'''${body}'''.encode('utf-8'), headers={
    'Content-Type': 'application/json',
    'X-API-Key': os.environ['HOMELEDGER_API_KEY'],
})
with urllib.request.urlopen(request) as response:
    print(json.load(response))`,
    n8n: JSON.stringify(workflow, null, 2),
  };
}
