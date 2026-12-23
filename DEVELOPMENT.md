# Using the parser in your own workflow

[Back to the converter guide](README.md)

## JavaScript

Clone this repository, then run `npm install /path/to/business-bank-statement-converter`
in your application. The library takes extracted text. It has no runtime
dependencies.

```js
import { readFileSync } from 'node:fs';
import {
  parseStatements, assertStatementReadyForImport, toCSV, toRows
} from 'business-bank-statement-parser';

const text = readFileSync('statement.raw.txt', 'utf8');
const statements = parseStatements(text);

for (const statement of statements) {
  assertStatementReadyForImport(statement);
}

const csv = toCSV(statements, { escapeFormulas: true });
const rows = toRows(statements, {
  currencies: ['SGD'],
  columns: ['date', 'description', 'outgoing', 'incoming', 'balance'],
  includeHeaders: false
});
```

Use `parseStatement(text)` for just SGD, or the first currency if SGD is absent.
Both functions are also available from the `/anext`, `/dbs`, `/ocbc` and `/uob`
package subpaths. For PDFs, import `extractPdfText` from
`business-bank-statement-parser/pdfjs` and pass it the file bytes and a PDF.js module.

Each statement includes the account number, period, currency, opening and
closing balances, transactions and a `balanceCheck`. Use `JSON.stringify(statements)`
for JSON. Dates are local JavaScript dates. The row and CSV exporters format
them as YYYY-MM-DD.

- `parseStatements` skips empty sections with two zero balances. Pass
  `{ includeZeroBalances: true }` to keep them. Sections with a nonzero balance
  and no transactions remain visible but don't pass the import check.
- For monthly imports, pass last month's closing balance as the second argument
  to `assertStatementReadyForImport`. Use the same account and currency.
- `toRows` and `toCSV` accept the same column and currency options. The default
  columns are `bank`, `accountNumber`, `date`, `currency`, `description`,
  `outgoing`, `incoming` and `balance`. Missing values are blank.
  If you used the previous export order, pass
  `columns: ['txId', 'bank', 'accountNumber', 'date', 'currency', 'description', 'payerPayee', 'outgoing', 'incoming', 'balance', 'type']`.
  Reordering same-day transactions can change their IDs.

## Google Apps Script

Copy [BankStatementParser.gs](dist/BankStatementParser.gs) into a V8 project.
Enable the advanced Drive service to read a PDF from Drive. Conversion creates
a temporary Google Doc and moves it to Trash after reading.

```js
function readStatement(fileId) {
  const api = BankStatementParser;
  const text = api.extractPdfText(DriveApp.getFileById(fileId));
  const statements = api.parseStatements(text);
  for (const statement of statements) api.assertStatementReadyForImport(statement);
  return api.toRows(statements);
}
```

## Adding a statement format

Use Node.js 22 or later. Run `npm ci`, `npm run build` and `npm test`.
The build regenerates both files in `dist/` and the browser copy in `docs/`.

Keep the existing fixtures when a bank changes its PDF. Add a separate
regression case for the new format and run the full suite. Check both
formats through the public API and the browser and Apps Script bundles.
Unknown or ambiguous layouts must stop before export.

Verify a new layout privately against an actual statement before registering
it. Check the rows, totals and closing balance. Use fictional examples in
public tests. Never attach a bank statement to an issue or commit one.

For local debugging, `prepareFixtureText(text, { extraRedactions: ['SAMPLE'] })`
masks common identifiers. Inspect the result manually. Setting `sanitize: false`
returns the original text. Keep raw extracts in ignored `*.raw.txt` files.

[MIT license](LICENSE) (SPDX-License-Identifier: MIT)
