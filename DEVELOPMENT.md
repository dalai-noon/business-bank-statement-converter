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
It also writes the lazily loaded `docs/statement-ocr.js` from the locked
Tesseract.js, Tesseract.js Core and English model packages. Build before serving
`docs/` locally to test scanned PDFs. The Pages workflow includes this generated
asset automatically.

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

## Bank compatibility and publication

Each built-in parser owns a semantic VERSION in src/core/parsers. Read parserVersion
on each parsed statement. Bump the affected bank version for parser changes,
including changes to its PDF extraction. Use patch for corrections and minor
for additional layouts. Preserve accepted formats on every release.

| Parser | Required coverage |
| --- | --- |
| ANEXT | Legacy running balances, daily balances, wrapped descriptions and multiple currencies |
| DBS | Split and combined rows, page headers and carry checks, signed balances, gross totals and blank columns |
| OCBC | Business Growth SGD, compact and repeated headings, delayed totals with matching page identity |
| UOB | SGD table geometry, explicit totals, one blank movement column, verified inactive periods |

The shared [regression inventory](tests/compatibility.json) lists required tests
by file. Add a synthetic fixture and register its test for each new layout.
Never commit customer PDFs, extracts, filenames or generated account exports.
Run `npm ci` and `npm run release:check` with Node 24. Commit the regenerated
bundles and HTML together. A missing, failed, skipped or pending test blocks
publication. Pull requests and master pushes also check the prior inventory for
removed requirements. Keep earlier test cases intact.

The Pages workflow publishes only the verified docs artifact from master.
A failing build leaves the previous deployment in place. Revert faulty code
through the same checks. Apps Script deployment remains separate.

Blank movement columns require PDF column positions. Plain text alone cannot
prove the missing side. UOB periods with verified zero movement retain the
opening and closing balances in Excel Summary without synthetic transactions.

### Layout selection

Bank detection and currency splitting precede layout selection. Each parser
owns its layouts. The first handler is the current default and wins overlapping
matches. An alternative needs positive evidence. Conflicting alternatives
stop parsing. An exception or a failed balance check never triggers a retry
with a different handler.

| Bank | Default | Alternative | Selection unit |
| --- | --- | --- | --- |
| ANEXT | Daily balance | Running balance | Currency section |
| DBS | Combined dates and amounts | Split balance and detail | Individual row, including mixed tables |
| OCBC | Business Growth | Compact or wrapped headings | Statement |
| UOB | SGD transactions | Compact headings | Statement |

Use the parser's `layouts.current`, `layouts.ids` and `layouts.identify(input)`
for diagnostics. Pass the selection unit in the last column. Compact headings
are extraction variants of the same bank table. A historical format needs
its own signature and handler. Preserve shared validation, transaction IDs
and signed balances. Never infer a layout from a date alone.

For each addition, register tests for current and historical examples,
overlapping markers, and damaged current input. Run the release check with
`COMPATIBILITY_BASE` set to the full commit hash of the baseline. The gate
runs the candidate suite and replays the baseline tests unchanged against
the candidate implementation. Keep each test file self-contained with
synthetic data and imports relative to the project root or its sibling
directories. GitHub supplies the base on pushes and pull requests. Manual
dispatch uses the parent commit.

### Signed balances

All four banks share the balance grammar in `src/core/utils/balance.js`.
Balance fields support a leading minus (ASCII or Unicode), parentheses, a DR
suffix or a trailing minus. Withdrawal, deposit and gross movement columns
remain unsigned. ANEXT uses a standalone dash as an empty movement field.
A verified inactive UOB period can carry an overdraft without any movement.

The required signed balance suite checks entry into overdraft, overnight and
month-end carry, repayment, sign preservation in CSV, stable transaction IDs
and rejection of contradictory balances. Run it for every additional layout.
