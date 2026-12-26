# Singapore Business Bank Statement Converter

[**Convert a bank statement to Excel or CSV**](https://dalai-noon.github.io/business-bank-statement-converter/) &nbsp; &middot; &nbsp; [Sponsor on GitHub](https://github.com/sponsors/thedanieltan)

Turn a monthly PDF into spreadsheet rows without retyping transactions.
Your statement stays in your browser. No installation or sign-in is needed.

## Supported Banks & Formats

Use a business statement PDF. The converter uses English OCR in your browser on scanned pages without selectable text.

| Bank | Statement Format / Portal | Multi-Currency | Outputs |
| --- | --- | --- | --- |
| DBS | DBS IDEAL account statement | Yes, separate currency sections | Excel, CSV |
| OCBC | OCBC Velocity / Business Growth | SGD only | Excel, CSV |
| UOB | UOB Infinity / eBusiness | SGD only | Excel, CSV |
| ANEXT Bank | ANEXT Business Account, including Daily Balance | Separate currency sections where detected | Excel, CSV |

## How to use the converter

1. [Open the converter](https://dalai-noon.github.io/business-bank-statement-converter/).
   Read the [Disclaimer and Terms of Use](#disclaimer-and-terms-of-use)
   and tick the acknowledgement box. Choose or drop up to 12 PDFs (50 MB total). Each new
   batch requires a fresh acknowledgement.
2. Compare the first 10 rows and closing balance with the PDF. If you see several
   currencies, leave **All currencies** selected or pick the one you need.
   For scans, compare the full export with the original. OCR can misread dates,
   descriptions and digits.
3. Look for **Balance Check Passed**. If a check fails, review that currency
   against the PDF. You can download a currency that passed separately.
4. Click **Download Excel (.xlsx)** to open the transactions in a workbook.
   Excel groups continuous statements by account and currency. CSV downloads are zipped when there are multiple transaction tabs. Both downloads include every transaction in your selection.

The file name uses the month the statement ends, the bank, the last four
account digits and the currency. **Reset** clears the preview.

On ANEXT statements with a Daily Balance column, the printed balance appears
on the last transaction of that day. Other rows stay blank when the bank
doesn't provide a balance. Older statements keep their per-transaction balances.

## Disclaimer and Terms of Use

The parser can miss or misread transactions even when the balance check
passes. You are responsible for checking the full export against your
original statement.

This tool is provided without warranty. To the extent permitted by law,
the creator and contributors are not liable for losses arising from use
of the tool or reliance on its output.

**Indemnity.** By using this parser, you agree to indemnify and hold harmless the creator and contributors against third-party claims, damages, liabilities and reasonable legal expenses arising from your misuse of the parser, unauthorised processing of information or failure to verify its output.

The browser checks your acknowledgement locally. It does not store or send a record of acceptance.

## Automate the monthly import

Copy this prompt into your coding agent. You can describe your workbook
using column headings alone. Keep real statements and account details out
of the chat.

```text
Help me set up a monthly bank statement import using this project:
https://github.com/dalai-noon/business-bank-statement-converter

First ask me which spreadsheet or accounting system I use, the column
headings I need, and where I keep my PDFs. Show me a sample using
fictional transactions so I can check the column order.

Process the PDFs locally. Keep statement text and account details out
of chat, logs and shared files. Use the parser's balance checks for each
account and currency. Compare the opening balance with the previous
month's closing balance when available.

Flag possible duplicates using txId. If a layout is unfamiliar or a
balance doesn't match, set that statement aside for review. Never guess
missing amounts. Show me what would be imported and ask before writing
to my records.

Test that running the same month twice won't add duplicate rows.
Give me short instructions I can follow next month.
```

## If a statement stops working

Banks sometimes change their PDFs. We keep tests for earlier formats when
adding new ones. [Report a problem](https://github.com/dalai-noon/business-bank-statement-converter/issues/new)
with the bank, statement month, browser and error message. Leave out the
PDF, screenshots and financial details.

[JavaScript and Google Apps Script guide](DEVELOPMENT.md) &middot; [MIT license](LICENSE)

## FAQ

**Are my PDFs private? Can I work offline?**

The browser reads and recognizes your PDF locally. The page loads PDF
and Excel libraries from CDNs and downloads the OCR engine and English model
from the converter site when a scan needs them.

**Which Singapore banks are supported?**

DBS, OCBC, UOB and ANEXT Bank business statements in the [formats above](#supported-banks--formats).

**How does Excel handle multiple currencies?**

Excel groups by bank, full account number and currency. Tabs show the bank,
last four digits and currency. Consecutive periods with matching balances
share a tab in date order. Missing details, gaps, overlaps or balance
differences split the group into separate tabs. Review the Summary for
period totals and continuity when exporting multiple sections. Identical
parsed sections with known account and dates are skipped with a notice.

Transaction columns are Date, Payer/Payee, Description, Withdrawal, Deposit,
Balance, Internal Classification and Remarks. The description stays intact.
Payer/Payee is blank when unavailable. The last two columns are for manual entry.
CSV uses the same eight columns. One transaction tab downloads directly as
a CSV. Multiple transaction tabs download as a ZIP with one CSV per tab,
named after the tab. The Summary is available only in Excel.

**How can I avoid duplicate imports?**

The converter keeps no import history. For automated imports, save each
transaction's `txId` and flag matches for review before adding rows.
See the [JavaScript and Apps Script guide](DEVELOPMENT.md).

### Format compatibility

[Bank versions and release checks](DEVELOPMENT.md#bank-compatibility-and-publication)
cover supported layouts. Verified inactive UOB statements retain their balances
in the Excel Summary. A CSV with no transactions contains only the headers.
