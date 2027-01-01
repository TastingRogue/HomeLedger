# Import transactions from a script or n8n

**Already using BankSync or n8n?** Keep your existing `POST /api/v1/transactions` or `/api/v1/transactions/quick` workflow. The batch endpoint is optional. HomeLedger does not connect to your bank or delete source records.

## Try one payment

1. Open **Settings → API**. Select the receiving account, enter a sample transaction and preview it. Check the category. Nothing is saved.
2. Select **Download n8n template** or expand **View code examples** to copy JSON, cURL, PowerShell, Python or n8n. Examples use your server address and selected account. They contain no API key.
3. For external requests, create a key with **write:transactions**. Set `HOMELEDGER_API_KEY` in your script's environment or use an n8n credential. Keep the key out of workflow exports and logs.
4. Run the sample. Look for `ready` under `data.results`. Replace the sample with a real transaction and preview again before setting `preview` to `false`.

## Set up n8n

1. Download the workflow from Settings or [save the generic template as JSON](../packages/frontend/src/lib/api/homeledger-n8n.json). In n8n choose **Import from File**.
2. Open **HomeLedger**. Check that its URL is reachable from n8n. Inside a container, localhost points to that container. On a shared Docker network use the HomeLedger service name and internal port. Use HTTPS across networks.
3. Select a **Header Auth** credential with name `X-API-Key` and your key as the value.
4. In **Sample batch**, verify the account ID and currency. Execute manually and inspect the result. The template has no schedule or cleanup step.
5. Replace **Sample batch** with your own data mapping. Group by account, send up to 100 rows at a time and retain the source's original transaction IDs. Branch on each result below. Disable parallel writes from the old workflow when switching over.

## Request

Send JSON to `POST /api/v1/transactions/import` with `Content-Type: application/json` and `X-API-Key`.

```json
{
  "source": "banksync",
  "accountId": 1,
  "currency": "EUR",
  "preview": true,
  "transactions": [
    {
      "externalId": "bank-1082",
      "date": "2026-12-01",
      "amount": 3.50,
      "type": "expense",
      "name": "Coffee"
    }
  ]
}
```

- Use a stable source name (1–24 letters A–Z, digits, hyphens or underscores, case insensitive). The active account must belong to the key owner. Use its three-letter currency, even if the dashboard uses another currency.
- Give each payment a stable `externalId` (1–90 characters). Use a positive number with at most two decimal places, a calendar date in YYYY-MM-DD format and `expense` or `income` (`Gasto` and `Ingreso` also work). Optional fields include `merchant` and `fxRate`.
- An explicit `categoryId` wins. Otherwise HomeLedger uses the first matching enabled rule's category or leaves the payment uncategorized. Other actions such as changing direction or adding tags are skipped. Check `categorySource` for `explicit`, `rule` or `uncategorized`.

## Handle the response

**HTTP 200 can include rejected rows.** Check `data.preview`, `data.counts` and each entry in `data.results`. The index starts at zero. Keep your source records.

| Status | What to do |
| --- | --- |
| `ready` | Preview only. Send again with `preview: false` to save. Omitting the flag always previews. |
| `created` | Record the returned HomeLedger `id` alongside the source reference. |
| `duplicate` | Already present for this account, source and reference. No new entry. |
| `review` | Check the reference, date, amount, direction and name. Resolve a `REFERENCE_CONFLICT` at the source. For a `POSSIBLE_DUPLICATE`, use `allowSimilar: true` on that row only if it is a distinct payment with a different ID. |
| `rejected` | Check `code` and any `fields`, correct the row and retry. Check the category type and exchange rate when applicable. |

After a timeout, resend with the same source and IDs. Checks use existing transactions. Deleting a transaction can allow it to be imported again. Older imports without these references can still be flagged as similar.

## Troubleshooting

- **400 or 415** — Check the currency and send valid JSON, not form data. To avoid shell quoting problems, save the JSON to a file and use `curl --data-binary @batch.json` with the headers above.
- **401 or 403** — Check the key and its write permission.
- **404 or 422** — Verify the account is active and the batch contains 1–100 rows with only the documented fields.
