# Singapore business bank statement parser

[**Convert a PDF to Excel or CSV**](https://thedanieltan.github.io/business-bank-statement-parser/)

Choose an unlocked PDF with selectable text. The converter reads it in your
browser. It loads PDF.js and SheetJS from the internet and does not upload
your statement. The host may make its own network requests. A sandbox
separates the converter from the surrounding page so it can't read your
file or preview.

Check the preview against your PDF. If a balance check fails, you can still
review the rows or select a currency that passed. Choose Excel to keep leading
zeros in account numbers.

## Supported statements

| Bank | Account or statement layout |
| --- | --- |
| ANEXT | Business Account, including statements with daily balances |
| DBS | Business Account Statement with withdrawal, deposit and running balance columns |
| OCBC | Business Growth Account (SGD) |
| UOB | SGD business statement with an Account Transaction Details table |

Use one account and one statement period per PDF. ANEXT and DBS statements
can contain separate currency sections. Personal accounts, scans and other
layouts aren't supported. If the parser can't identify a layout, it stops.

## JavaScript

From a local checkout, run `npm install /path/to/business-bank-statement-parser`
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
  columns are `txId`, `bank`, `accountNumber`, `date`, `currency`, `description`,
  `payerPayee`, `outgoing`, `incoming`, `balance` and `type`. Missing values
  are blank. Reordering same-day transactions can change their IDs.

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

## Development

Use Node.js 22 or later. Run `npm ci`, `npm run build` and `npm test`.
The build regenerates both files in `dist/` and the browser copy in `docs/`.

Verify a new layout privately against an actual statement before registering
it. Check the rows, totals and closing balance. Use fictional examples in
public tests. Never attach a bank statement to an issue or commit one.

For local debugging, `prepareFixtureText(text, { extraRedactions: ['SAMPLE'] })`
masks common identifiers. Inspect the result manually. Setting `sanitize: false`
returns the original text. Keep raw extracts in ignored `*.raw.txt` files.

[MIT license](LICENSE)
