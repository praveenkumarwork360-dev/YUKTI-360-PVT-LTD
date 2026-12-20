# Yukti 360 user guide

This guide describes the Yukti 360 app screen by screen, using the labels shown on screen. It was written from the app's current build. Anything marked "(check)" behaves unusually in this build or could not be confirmed, so verify it on screen before relying on it.

## What Yukti 360 is

Yukti 360 is accounting, tax and compliance software for Indian Chartered Accountants and their clients. Each client is kept as a "company". Inside a company you keep the books (Journal, Cash Book, Ledger), maintain registers (sales, purchases, returns, bills), view financial statements, work on GST returns, the income-tax return, TDS/TCS and audit checklists, handle banking, and ask the built-in assistant, Aleza.

All statements are computed live from journal entries. There is no separate posting step and no manual year-end closing entry.

## Entity types

When you create a company you pick its legal form. The 13 entity types are: Individual (Salaried/Non-Business), Sole Proprietorship, Partnership Firm, Limited Liability Partnership (LLP), One Person Company (OPC), Private Limited Company, Public Limited Company, Hindu Undivided Family (HUF), Trust, Society, Section 8 Company, AOP / BOI and Cooperative Society.

The entity type decides which menu items appear, the statement format and the audit form:

- Companies (OPC, Private Limited, Public Limited, Section 8) get the Schedule III vertical Profit & Loss and Balance Sheet. All other types get the traditional T-format.
- Tax audit form: Form 3CA for companies; Form 3CB for proprietorships, partnership firms, LLPs, HUFs, AOP/BOI and cooperative societies; Form 10B for trusts and societies.
- An Individual sees only the Dashboard, Income Tax, TDS & TCS and Settings.

## Sign in (/auth)

The app opens on the sign-in screen. Any page address opened without signing in returns here.

- Sign in: Email, Password (SHOW/HIDE), Remember me, Forgot Password?, then Sign in. Continue with Google is also offered.
- New user: click Sign Up, fill Full name, Email, Password, Confirm password, then Create account. The password needs 8+ characters, an uppercase letter, a number and a special character.
- After signing in, "Choose your workspace" asks you to pick Professional (For Chartered Accountants & accountants) or Businessman (For business owners & traders). Both get the full menu; Businessman hides the Workspace files group. Back to sign in returns to the form.

## Companies (/companies)

The list of all your companies, shown as cards. Each card shows the name, entity type, PAN, GSTIN (if registered), Method (Accrual (Mercantile) or Cash Basis) and the date created.

- Search by name, entity type, PAN… filters the cards.
- Click a card to open that company's Dashboard.
- Right-click a card (or press the context-menu key / Shift+F10) for Export company and Delete. Delete asks for confirmation and permanently deletes the company's journal entries.
- New Company opens a menu: Create (Set up a new company step by step) or Import (Bring in a company from a journal file (.json)). The Settings button here only says "Settings are coming soon."

To import a company from a journal file:
1. Click New Company, then Import, and pick the .json file (the same format Export company produces).
2. The company is created with the name in the file and all its journal entries, then opens.
3. It is created as a Private Limited Company, GST unregistered; the message asks you to set entity and GST details in Settings. (check: Entity Type is read-only in Settings.)

## Create a company (/companies/create)

The "Company creation portal" has three steps: Type, Identity and Review. The X at top right goes back to Companies.

1. Select entity type: click one legal form; the wizard moves on by itself.
2. Identity: fill the name (label changes by type, for example Company name, Firm name, HUF name, Full name (as on PAN)), PAN, TAN, Date of incorporation and UIN number. Turn on "Is GST applicable?" to enter GST Details (GSTIN number, GSTIN username, Password (optional), Continue), then E-Invoice & E-Waybill (E-Invoice, GST E-Waybill, GST issue date, Done). Fill Address: House / building no., Mobile, State, District, City, Pincode. Press Enter to go to Review (check: there is no visible Proceed button on this step).
3. Review: check each block (use Edit to go back), then click Create. The company opens on its Dashboard.

Typing a valid PAN may fill email, mobile and address from the PAN registry and GST records ("Filled from the PAN registry & GST records."). Books run April–March on the accrual (mercantile) basis; Individuals use the cash basis.

## Screen layout and the sidebar

- Top bar: the Yukti 360 logo and the company name both go back to Companies; Back (on every page except the Dashboard) returns to the company's Dashboard; a small badge shows the entity type.
- Sidebar on the left. On a desktop, the bookmark tab on its edge closes or opens it (tooltip Close navigation / Open navigation) and you can drag its edge to resize it. On a phone, tap the menu button (Open menu) in the top bar.

The sidebar, from top to bottom:

- Search menu… box (see Go to and shortcuts below).
- Dashboard.
- Groups, each opening and closing on a click: Core, Registers, Financial Statements, Special Accounts, Tax & Compliance, Inventory, Banking, Integrations, Workspace. The group holding the current page always stays open; Core starts open.
- Footer: your email (when signed in to the cloud account), Settings and Sign Out.

Which items each entity type sees:

- Core (Journal, Cash Book, Ledger), Registers (Purchase, Sales, Purchase Returns, Sales Returns, Bills Receivable, Bills Payable), Trial Balance, Balance Sheet, Ratio Analysis, GST, Income Tax, TDS & TCS, Advance Tax, Audit, Inventory, Items, Banking (Bank Accounts, Bank Reconciliation, Bank Import, Bank Statement Importer) and Integrations (Tally, ERP Bridge): every type except Individual.
- Trading Account and Profit & Loss: every type except Individual, Trust and Society.
- P&L Appropriation: Partnership Firm, LLP, Cooperative Society.
- Cash Flow Statement: LLP, OPC, Private Limited, Public Limited, Trust, Society, Section 8.
- Income & Expenditure and Receipts & Payments: Trust, Society, Section 8.
- Partners' Capital, Revaluation Account, Realisation Account: Partnership Firm, LLP.
- Karta's Capital: HUF. Incomplete Records: Sole Proprietorship, HUF. Member Register: Cooperative Society. Fund Accounts: Trust, Society, Section 8. Deferred Tax: OPC, Private Limited, Public Limited, Section 8.
- Workspace: every type except Individual, and hidden if you chose Businessman at sign-in. An Individual sees only Income Tax and TDS & TCS under Tax & Compliance.

## Go to, menu search and keyboard shortcuts

- Go to: press Ctrl K (⌘K on a Mac) anywhere in a company. Type a page name (placeholder "Type a page name…"), use ↑ ↓ to move and Enter to open. It lists only pages in this company's menu. "Keyboard shortcuts" at the bottom opens the shortcut list.
- Search menu…: press / to jump to the sidebar search box (it opens the sidebar if closed). Type part of a menu name; Enter opens the first match, Esc clears.
- Letter keys: each menu item has a highlighted letter and a key cap; press that key to open the page. The second page on the same letter uses Ctrl + letter (or Shift + letter), the third Shift + letter. Letter keys do nothing while you are typing in a box or a dialog is open.
- ?: shows the "Shortcuts" list (Anywhere in a company, In Go to, and the menu letters).

## Downloading and the three-dot menu

Most pages have a three-dot button at top right (tooltip "Download options"). Under Download it offers Excel and PDF of what the page shows. Some pages add their own items to this menu, for example Calendar and Filters on the Journal, or New Ledger on the Ledger list.

## The New Entry dialog (posting a journal entry)

The New Entry button on Journal, Cash Book, Ledger, Bank Reconciliation and several other pages opens the "Journal Entry" dialog.

- Click the date chip (tooltip Change date) to pick the date. The voucher number the entry will get is shown.
- Each line has Account, Debit (₹) and Credit (₹). Use the + button (Add line) for more lines and the remove button (Remove line) to drop one; at least two lines are needed.
- In Account, type to search. If the account does not exist, choose + Create "name" to open "Create New Account": enter Account Name *, choose the Under Group * tab (Capital & Liabilities, Assets, Income, Expenses) and a group card, then Create Account.
- GST Shortcuts in the account list: Intra GST Input, Intra GST Output, Inter GST Input (IGST), Inter GST Output (IGST). Picking one opens a GST box (Supplier Name or Customer Name, GSTIN, invoice number, Place of Supply *, Invoice Date, Taxable Value, GST Rate, auto-computed Tax Lines) and "Save & Insert Lines" adds the CGST/SGST or IGST lines.
- Narration: describe the entry (placeholder starts "Being —").
- The footer shows "Balanced · amount" or "Difference amount". Post Entry is enabled only when debits equal credits. When editing, the button reads Save Changes.

## Dates and periods on reports

- Statement pages (Trial Balance, Trading Account, Profit & Loss, P&L Appropriation, Balance Sheet, Cash Flow Statement, Funds Flow, Ratio Analysis, Income & Expenditure, Receipts & Payments) open on the April–March financial year of the latest entry in the books. Trial Balance and Balance Sheet are balances as at that year end, so they include all earlier entries. These pages show no date picker.
- Journal, Ledger and Cash Book widen their period to cover every entry in the books; the Journal's Calendar option narrows the dates. The Sales and Purchase registers and the Bills pages list all invoices.
- Bank Reconciliation, Advance Tax, Audit, Partners' Capital and Karta's Capital use the current financial year.
- The Dashboard has its own year and date controls; they change only the Dashboard.

# Dashboard

## Dashboard (/company/<id>)

The company's home page: key figures and charts for the books, with the Aleza robot docked in the bottom-right corner.

- Where: Sidebar → Dashboard (top item). Visible to every entity type. Badges show the entity type, PAN and GSTIN.
- The FY button (for example "FY 2026-27") picks the current or one of the two previous financial years; the calendar button (Pick month & date) sets From and To month and day. These affect only the Dashboard.
- Tiles: Turnover, Expenses, Net Profit (or Net Loss) open Profit & Loss; Cash & Bank opens Cash Book.
- Panels: Sales vs Purchase and Revenue Trend (View details opens the Sales register), Expense Breakdown, and Receivables & Payables (Debtors (Receivable), Creditors (Payable), Net Position).
- The robot: click it to ask Aleza a question. See "Aleza on the dashboard" near the end of this guide.

# Sidebar group: Core

## Journal (/company/<id>/journal)

The day book of every voucher: date, particulars, debit, credit and narration. Use it to post, edit and delete journal entries.

- Where: Sidebar → Core → Journal. Every type except Individual. New Entry opens the Journal Entry dialog.
- Three-dot menu: Excel, PDF, Calendar (shows a date range with This Month, This Quarter, This FY, Last FY, All, From, To, Reset) and Filters (search by "Voucher no. e.g. JE001" or "Account name…", Reset all).
- Right-click an entry: Select, Select all, Edit entry, Delete entry. In selection mode the toolbar shows "n selected", Delete and Done (Esc also leaves selection).
- 500 entries per page with ‹ Prev / Next ›. Above 5,000 entries a "Showing latest entries only" note appears.

To post a journal entry:
1. Click New Entry.
2. Pick the date, enter at least two account lines with debit and credit amounts, and a narration.
3. When the footer shows Balanced, click Post Entry.

## Cash Book (/company/<id>/cash-book)

The cash and bank book built from your entries, with opening and closing cash and bank balances.

- Where: Sidebar → Core → Cash Book. Every type except Individual.
- Column chooses Single Column, Double Column or Triple Column format. With no cash or bank entries it shows "No cash/bank transactions found for this period."
- New Entry opens the Journal Entry dialog. Three-dot menu: Excel, PDF (landscape).

## Ledger (/company/<id>/ledger)

All ledger accounts with their debit, credit and closing balance, and each account's ledger in running-balance or T-format.

- Where: Sidebar → Core → Ledger. Every type except Individual.
- The "Ledger Accounts" list shows S.No, Account Name, Debit (₹), Credit (₹) and Balance (₹). Accounts with no postings show "No entries". The three-dot menu on the list has New Ledger (opens Create New Account).
- Right-click an account: Edit Account Group, Rename Account, View Transactions.
- Click an account to open its ledger: Back to List, New Entry, Running Balance / T-Format, three-dot menu for Excel and PDF. In T-Format the J.F. number opens that entry in the Journal.
- Right-click a transaction: Select, Edit Transaction, Move to Another Account, Delete Transaction. With rows selected you get Select All, Move All, Delete All and Cancel.

To create a new ledger account:
1. Open the three-dot menu on the Ledger list and click New Ledger.
2. Enter Account Name *, pick the Under Group * tab and group card.
3. Click Create Account. It appears in the list with "No entries".

To move a wrong posting to another account:
1. Open the account and right-click the transaction.
2. Choose Move to Another Account, pick the account in "Move Line To" and click Move. The debit/credit side is kept.

# Sidebar group: Registers

## Purchase (/company/<id>/purchase-register)

The purchase register of vendor invoices with GST, where you record purchases.

- Where: Sidebar → Registers → Purchase. Every type except Individual.
- Totals at top: Taxable Value, CGST, SGST, IGST, Total Value. "Purchase Transactions" table: No, Date, Bucket, Vendor, GSTIN, ITC, Taxable, GST, Total.
- Double-click a row to edit; right-click for Edit and Delete Transaction. Saving a purchase invoice also creates its journal entry.

To record a purchase invoice:
1. Click + New Purchase.
2. Fill the vendor (Registered with GSTIN or Unregistered, Place of supply), Vendor invoice no. and Invoice date, and the item with HSN / SAC, Qty, Rate and GST.
3. Open More GST options if needed (Tax split, Reverse charge (RCM), Input tax credit: ITC eligible, ITC status, Capital goods; Bill of entry for imports).
4. Choose Payment (Cash, Online, Credit with Due date, or Partial), add an optional narration, check the Summary and click Save purchase.

## Sales (/company/<id>/sales-register)

The sales register of your invoices with GST, where you raise sales invoices.

- Where: Sidebar → Registers → Sales. Every type except Individual.
- Totals at top: Taxable Value, CGST, SGST, IGST, Total Value. "Sales Transactions" table: Invoice No, Date, Party, Inventory Details, GSTIN, Taxable, Total.
- Double-click a row to edit; right-click for Edit and Delete Transaction. Saving an invoice also creates its journal entry, and the invoice feeds GSTR-1.

To raise a sales invoice:
1. Click + New Invoice.
2. Fill the customer (Registered or Unregistered, GSTIN, Place of supply), Invoice no. and Invoice date.
3. Add items (Item / service, HSN / SAC, Unit, Qty, Rate, Disc %, GST) with the + Add item button.
4. Optional: More GST options (Tax split, Reverse charge, Export with or without payment, e-commerce operator, Invoice type such as SEZ or Deemed Export) and the TDS / TCS panel (for reference only, not saved).
5. Choose Payment (Cash, Online, Credit — pay later by due date, or Partial), check the Summary and click Save invoice.

## Purchase Returns (/company/<id>/purchase-returns)

Debit notes issued against purchase invoices.

- Where: Sidebar → Registers → Purchase Returns. Every type except Individual.
- "Total Debit Notes" and a "Debit Notes" table (Date, DN No, Original Inv, Vendor, Amount, Reason) with Edit and Del. Older notes show under "Legacy Debit Notes".

To record a purchase return:
1. Click + New Purchase Return, start typing to find the original invoice and choose it.
2. Enter Return Qty against the items (Select All / Clear All help), the Return Date and the Reason.
3. Click Create Debit Note.

## Sales Returns (/company/<id>/sales-returns)

Credit notes issued against sales invoices.

- Where: Sidebar → Registers → Sales Returns. Every type except Individual.
- "Total Credit Notes" and a "Credit Notes" table (Date, CN No, Original Inv, Customer, Amount, Reason) with Edit and Del. Double-click a row to edit.

To record a sales return:
1. Click + New Sales Return, then find and choose the original invoice.
2. Enter Return Qty, Return Date and Reason (Sales Return, Price Reduction, Deficiency in Service, Post-Sale Discount, Correction, Other).
3. Click Create Credit Note.

## Bills Receivable (/company/<id>/bills-receivable)

Sales invoices that still have an amount pending, with overdue tracking and ageing.

- Where: Sidebar → Registers → Bills Receivable. Every type except Individual.
- Tiles: Total Pending, Overdue > 30 Days, Overdue Invoices. "Outstanding Receivables" table: Date, Invoice No, Party, Pending, Due Date, status (Not due or overdue).
- Click a row for "Invoice Details": Customer, Original Invoice Total, Returns (Credit Notes), Net After Returns, Payments Received, Net Outstanding, Invoice Date, Payment Mode, Status, items.
- "Debtors Ageing (Schedule III)" card with "Age by": Bill date or Due date.

## Bills Payable (/company/<id>/bills-payable)

Vendor invoices still to be paid, with overdue tracking and ageing.

- Where: Sidebar → Registers → Bills Payable. Every type except Individual.
- Tiles: Total Payable, Overdue > 30 Days, Overdue Invoices. "Outstanding Payables" table: Date, Invoice No, Vendor, Pending, Due Date, status.
- Click a row for "Invoice Details" (Original Invoice Total, Returns (Debit Notes), Net After Returns, Payments Made, Net Payable, Purchase Bucket and more).
- "Creditors Ageing (Schedule III)" card with "Age by": Bill date or Due date.

# Sidebar group: Financial Statements

## Trial Balance (/company/<id>/trial-balance)

The trial balance as at the year end, listing each account's debit or credit balance with totals.

- Where: Sidebar → Financial Statements → Trial Balance. Every type except Individual.
- Columns: Particulars, L.F., debit and credit balances. Click an account name to open its ledger in T-format.
- Three-dot menu: Excel, PDF.

## Trading Account (/company/<id>/trading-account)

The Trading Account in T-format (Dr. and Cr. sides) showing gross profit or loss.

- Where: Sidebar → Financial Statements → Trading Account. Every type except Individual, Trust and Society. Three-dot menu: Excel, PDF.

## Profit & Loss (/company/<id>/profit-loss)

The Profit & Loss statement for the financial year.

- Where: Sidebar → Financial Statements → Profit & Loss. Every type except Individual, Trust and Society.
- Companies (OPC, Private Limited, Public Limited, Section 8) see the Schedule III "Statement of Profit and Loss" (I. Revenue from operations through XII. Earnings Per Share) with a Previous Year column. Others see the "Profit & Loss Account" in T-format.
- Schedule III view: type previous-year figures directly into the Previous Year column (blank means NIL; saved for the year). (a) Current Tax and (b) Deferred Tax can be edited. Click a line with a note number to open a side panel listing the accounts under it; click an account to open its ledger.
- Three-dot menu: Excel, PDF.

## P&L Appropriation (/company/<id>/pl-appropriation)

The Profit & Loss Appropriation Account: net profit brought down, profit distributed in the profit-sharing ratio and balance carried forward.

- Where: Sidebar → Financial Statements → P&L Appropriation. Partnership Firm, LLP and Cooperative Society only. Three-dot menu: Excel, PDF.

## Balance Sheet (/company/<id>/balance-sheet)

The Balance Sheet as at the year end.

- Where: Sidebar → Financial Statements → Balance Sheet. Every type except Individual.
- Companies see the Schedule III "Balance Sheet (Schedule III)" (EQUITY AND LIABILITIES, ASSETS, with notes and a Previous Year column you can type into). Others see the traditional Liabilities / Assets layout.
- Click a particular (for example Trade Receivables) to open its notes panel with the accounts under that head; click an account to open its ledger. Balance Sheet notes open this way rather than from the menu.
- Three-dot menu: Excel, PDF.

## Cash Flow Statement (/company/<id>/cash-flow)

The cash flow statement (Operating, Investing, Financing activities) in AS-3 format, or a single bank or cash account's flows.

- Where: Sidebar → Financial Statements → Cash Flow Statement. LLP, OPC, Private Limited, Public Limited, Trust, Society and Section 8. Format A – Direct / Format B – Indirect switches the method.
- The account box ("All Bank / Cash") can show one bank or cash account's transactions (Date, Particulars, Voucher, Inflow (Dr), Outflow (Cr), Balance) instead.
- Three-dot menu: Excel, PDF.

## Ratio Analysis (/company/<id>/ratio-analysis)

Key ratios worked out from the books.

- Where: Sidebar → Financial Statements → Ratio Analysis. Every type except Individual.
- Top cards: Current Ratio, Debt-Equity Ratio, Net Profit Ratio (%), Return on Equity (%). Tables (Ratio, Formula, Value) for Liquidity Ratios, Solvency Ratios, Profitability Ratios and Efficiency Ratios.
- Three-dot menu: Excel, PDF.

## Income & Expenditure (/company/<id>/income-expenditure)

The Income & Expenditure Account (T-format) showing Excess of Income over Expenditure or the reverse.

- Where: Sidebar → Financial Statements → Income & Expenditure. Trust, Society and Section 8. Three-dot menu: Excel, PDF.

## Receipts & Payments (/company/<id>/receipts-payments)

The Receipts & Payments Account with Opening Balance (Cash & Bank) and Closing Balance (Cash & Bank).

- Where: Sidebar → Financial Statements → Receipts & Payments. Trust, Society and Section 8. Three-dot menu: Excel, PDF.

# Sidebar group: Special Accounts

## Partners' Capital (/company/<id>/partners-capital)

Each partner's capital account with balances and individual partner ledgers.

- Where: Sidebar → Special Accounts → Partners' Capital. Partnership Firm and LLP.
- Fluctuating Capital / Fixed Capital switches the method. Built from entries posted to partner capital accounts. Three-dot menu: Excel, PDF.
- Notices appear when a partner admission or retirement is found in the period ("Partner Admission Detected", "Partner Retirement Detected").

## Revaluation Account (/company/<id>/revaluation)

The Revaluation Account (Profit / Loss) on reconstitution: admission, retirement, death or change in profit-sharing ratio.

- Where: Sidebar → Special Accounts → Revaluation Account. Partnership Firm and LLP. Built from entries posted to a "Revaluation Account" ledger; three-dot menu: Excel, PDF.

## Realisation Account (/company/<id>/realisation)

The Realisation Account on dissolution of the firm.

- Where: Sidebar → Special Accounts → Realisation Account. Partnership Firm and LLP. Built from entries posted to a "Realisation Account" ledger; three-dot menu: Excel, PDF.

## Karta's Capital (/company/<id>/karta-capital)

The Karta's capital account of an HUF.

- Where: Sidebar → Special Accounts → Karta's Capital. HUF only.
- Shows Capital Balance, Total Capital Introduced and Total Drawings, with Running Balance / T-Format views.

## Fund Accounts (/company/<id>/fund-accounts)

All fund accounts (for example corpus or earmarked funds) with balances.

- Where: Sidebar → Special Accounts → Fund Accounts. Trust, Society and Section 8.
- Table: S.No, Fund Name, Account Group, Debit (₹), Credit (₹), Balance (₹), and Total Fund Balance.
- Click a fund to see its transactions; Back to Fund Accounts returns.

## Incomplete Records (/company/<id>/incomplete-records)

A Statement of Affairs with profit estimation, for books not kept on full double entry.

- Where: Sidebar → Special Accounts → Incomplete Records. Sole Proprietorship and HUF.
- Shows the Statement of Affairs (capital as the balancing figure) and "Profit Estimation (from Statement of Affairs)": Closing Capital, Add: Drawings during the year, Estimated Profit / (Loss).

## Member Register (/company/<id>/member-register)

The Register of Members of a cooperative society.

- Where: Sidebar → Special Accounts → Member Register. Cooperative Society only.
- Type each member's Name, Father's Name, Address, Admission date, Shares, Value (₹), Cessation date and Remarks; + Add member adds a row. Tiles show Total Members, Total Shares, Total Value.
- Download with the three-dot menu. (check: rows typed here are not saved when you leave the page.)

# Sidebar group: Tax & Compliance

## GST (/company/<id>/gst)

The GST command centre: your GSTIN profile, portal connection, current-year summary and cards for every GST module.

- Where: Sidebar → Tax & Compliance → GST. Every type except Individual.
- If the company is not registered and has no GSTIN, it shows "GST Not Applicable" and asks you to add a GSTIN in Settings.
- Banner: GSTIN, Regular or Composition, State, Scheme, Entity, and the portal connection (Connect to GST, Logout, Reconnect). Current Period Summary: Estimated Tax Liability, Available ITC, Total Outward Supplies.
- Monthly / Quarterly Compliance cards: Search / Verify GSTIN, ITC Register, ITC & Cash Ledger, GSTR-1, GSTR-1 Annual (Filed), GSTR-3B, GSTR-2A, GSTR-2B. GSTR-1 shows "Filed" once filed.
- Core Systems & Annuals cards: e-Invoicing, e-Way Bill Register, GST Annuals (GSTR-9), GSTR-9C Reconciliation, all marked "Opens 31 Oct 2026" and not clickable (check).

To connect to the GST portal:
1. In Settings → GST & e-Way Bill, save the GSTIN and GST Portal Username.
2. On the GST page click Connect to GST.
3. Enter the OTP sent to the taxpayer's registered mobile or email and click Verify. The session (about 6 hours) is reused by every GST module.

## Search / Verify GSTIN (/company/<id>/gst/search)

Live lookup of any GSTIN from the GST portal.

- Where: GST page → Search / Verify GSTIN card. Enter a 15-character GSTIN and click Search. Results show Legal name, Trade name, Taxpayer type, Constitution, Registration date, State and Centre jurisdiction, Nature of business, Principal place of business and more.
- Copy and Export (download JSON). Searches are saved in a list: click to open, right-click to delete and allow re-download.

## ITC Register (/company/<id>/gst/itc-register)

Input Tax Credit register built from purchase invoices.

- Where: GST page → ITC Register card. Pick the month and year at the top. Shows Total ITC and the "Input Tax Credit (ITC) Register" table.
- Right-click a row for Edit (opens "Edit Purchase Invoice": supplier, invoice, Supply Type, Taxable Value (₹), GST Rate (%), ITC Eligible — untick to mark blocked u/s 17(5); Save Changes) or Delete. Journal entries are not affected.

## ITC & Cash Ledger (/company/<id>/gst/ledgers)

Your electronic Cash, Credit (ITC) and Liability ledgers from the GST portal.

- Where: GST page → ITC & Cash Ledger card. Choose From and To months, then click Download (Re-download later). Shows Cash Ledger Balance and Input Tax Credit Balance (Available, Blocked) with statements. Needs the GSTIN and portal username in Settings and an OTP.

## GSTR-1 (/company/<id>/gst/gstr1)

Prepare, validate and e-file the monthly GSTR-1 outward supply return.

- Where: GST page → GSTR-1 card.
- The calendar button picks the period. The summary lists every section (B2B, B2CL, B2CS, EXP, CDNR, CDNUR, the amendment sections, NIL, Advance Tax, Adv. Adjusted, HSN, DOC, SUPECO); click a row to open that section and "Back to all sections" to return.
- Sales invoices from your books appear in the sections automatically. Add manual rows inside a section; right-click a row to edit or delete it.
- Return-level details: enter Gross turnover — previous FY (₹) and Turnover — April to date (₹) (needed to file).
- Actions menu (three dots): Import (GSTR-1 + 1A) for a past filed period, Download FY as Excel, Validate for filing, Download JSON and e-File GSTR-1. The last two stay locked until validation passes.

To e-file GSTR-1:
1. Connect to the GST portal, pick the period and fill the turnover fields.
2. Actions → Validate for filing. Fix any blockers and click Re-validate; tick "I have reviewed the warnings and want to proceed." if only warnings remain.
3. Actions → e-File GSTR-1, then Upload to GSTN (Save draft), then Keep draft & continue → (Reset draft starts over).
4. Enter the Authorized signatory PAN, click Request EVC OTP, enter the OTP and click Review & File →.
5. On "Verify & File", click Confirm & File. "GSTR-1 filed successfully" shows the ARN, with Print / download acknowledgement. The period is then locked.

## GSTR-1 Annual (Filed) (/company/<id>/gst/gstr1-annual)

Import a whole financial year of filed GSTR-1 from the portal and export it to Excel.

- Where: GST page → GSTR-1 Annual (Filed) card. Pick the Financial year, click Import filed GSTR-1 (FY) (or Connect & import), enter the OTP and Verify. A month-by-month table shows Period, Status, Records, Taxable Value and Total Tax.
- "Annual data → Excel" downloads the year. If the GSTIN or portal username is missing, "Set up GST portal access" offers Open Settings.

## GSTR-3B (/company/<id>/gst/gstr3b)

A GSTR-3B summary for every month of the year that you can fill, edit and download as the portal JSON.

- Where: GST page → GSTR-3B card. View: Monthly, Quarterly (Q1 to Q4) or Yearly; pick the month and FY.
- Load from books fills sales, tax and ITC for the year from your own invoices and journal.
- The "Fill (month) from" button (for example "Fill April from") offers sources: Import from portal (GSTR-3B), From GSTR-1, From GSTR-2B, From ledgers (marked Portal) and From books & accounts (Offline, always available).
- Edit any cell by hand. Sections include Sales Summary, Purchase Summary, Tax Liability, Interest, Late Fee, Input Tax Credit, Cash Offset and Opening / Closing ITC Balance.

To prepare GSTR-3B for a month:
1. Choose Monthly and the month and FY.
2. Click Load from books, or use the "Fill (month) from" button with a source.
3. Check and correct the figures, then click Download JSON and upload it on the GST portal.

## GSTR-2A (/company/<id>/gst/gstr2a)

The auto-populated inward supplies statement from your suppliers, downloaded from the portal.

- Where: GST page → GSTR-2A card. Pick the period and click Import (period) data; first-time setup asks for the GST portal username, then an OTP (Verify & Download). The client must have enabled Manage API Access on the portal.
- Shows supplier-wise rows (Supplier GSTIN, Doc No, Date, Invoice Value, Taxable, IGST, CGST, SGST, Cess, ITC). Export to Excel and Re-download are available.

## GSTR-2B (/company/<id>/gst/gstr2b)

The monthly static ITC statement, downloaded from the portal; the basis for claiming ITC.

- Where: GST page → GSTR-2B card. Works like GSTR-2A: pick the period, Import (period) data, enter the OTP. Shows an ITC Summary and section rows; Export to Excel and Re-download.

## e-Invoicing (/company/<id>/gst/e-invoicing)

Meant for generating and cancelling IRNs with the IRP portal. Its card on the GST page is not clickable, and the page shows "e-Invoicing is locked — Opens on 31 October 2026" (check).

## e-Way Bill Register (/company/<id>/gst/eway-bill)

Meant for the goods movement register and e-Way Bill generation. Its card on the GST page is not clickable, and the page shows "e-Way Bill Register is locked — Opens on 31 October 2026" (check).

## GST Annuals (GSTR-9) (/company/<id>/gst/annuals)

Meant for loading the annual return (GSTR-9) from the portal. Its card on the GST page is not clickable, and the page shows "GST Annuals — GSTR-9 is locked — Opens on 31 October 2026" (check).

## Income Tax (/company/<id>/income-tax)

The income-tax return workspace for A.Y. 2026-27: the full ITR form for this entity, filled in the app and exported as the JSON for the e-Filing portal.

- Where: Sidebar → Tax & Compliance → Income Tax. Every entity type, including Individual.
- Forms offered: Individual ITR-1 or ITR-2; HUF ITR-2, ITR-3 or ITR-4 (Sugam); Sole Proprietorship ITR-3 or ITR-4 (Sugam); Partnership, LLP, AOP/BOI, Cooperative ITR-5; OPC, Private and Public Limited ITR-6; Section 8 ITR-7 or ITR-6; Trust and Society ITR-7.
- When more than one form applies, tabs at the top switch forms. If a form is chosen in Settings → General → Income-tax return, the page opens straight on it with no tabs.
- The form's own buttons: Open file, Save file, Export file return, Import docs. Your draft saves automatically ("Saved", "Draft restored") and identity details are prefilled from the company.

To file the return:
1. Open Income Tax and fill the form schedules.
2. Click Export file return; the JSON downloads.
3. In "Proceed with e-Filing?", choose "Yes, open the e-Filing portal" and click Proceed (or "No, not now" and Done).
4. On the portal, log in with PAN and password, go to e-File → Income Tax Returns → Upload and select the .json.

## TDS & TCS (/company/<id>/tds-register)

One combined TDS and TCS register tool for the current financial year, linked to the books.

- Where: Sidebar → Tax & Compliance → TDS & TCS. Every entity type, including Individual.
- Sync from Books loads TDS and TCS rows found in the journal into the register after a confirmation (this replaces the rows currently in the tool).
- Tool tabs: Setup, TDS Register, TCS Register, Section Master, Quarterly Summary, Reconciliation, RPU Export, Due Dates.
- Tool buttons: Add row, Add 10 rows, Clear all rows, Copy for RPU, Download CSV, Open file, Save file, Print.

To build the quarterly TDS data:
1. Click Sync from Books and confirm.
2. Check rows in TDS Register and TCS Register; complete Setup (deductor/collector details).
3. Review Quarterly Summary and Reconciliation, then use RPU Export (Copy for RPU) for the return utility. Use Save file to keep your work.

## Advance Tax (/company/<id>/advance-tax)

Advance tax paid during the year, quarter by quarter.

- Where: Sidebar → Tax & Compliance → Advance Tax. Every type except Individual.
- Quarter cards Q1 (Apr–Jun) to Q4 (Jan–Mar) show amounts paid and due dates (June 15, September 15, December 15, March 15 with 15%, 45%, 75%, 100% cumulative), plus Total Advance Tax Paid and the "Advance Tax Register".
- Payments come from journal entries debiting an "Advance Tax" or "Advance Income Tax" account; post them from the Journal. A "Note on Interest" explains Sec 234B/234C.

## Deferred Tax (/company/<id>/deferred-tax)

An AS-22 deferred tax worksheet that works out DTA/DTL and suggests the journal entry.

- Where: Sidebar → Tax & Compliance → Deferred Tax. OPC, Private Limited, Public Limited and Section 8.
- Enter the Enacted Tax Rate (%) (default 25.168). Book Depreciation (auto-computed, WDV method) is shown for reference.
- Timing differences table (Depreciation, Provision for Bad Debts, Leave Encashment, Gratuity) with Book Amount (₹) and Tax Amount (₹); + Add timing difference adds rows. Enter Opening DTA and Opening DTL.
- Shows Closing DTA/DTL, Deferred Tax Expense / (Income) and a Suggested Journal Entry. (check: figures typed here are not saved when you leave the page.)

## Audit (/company/<id>/audit)

A tax audit checklist (Form 3CD statement of particulars) with auto values from the books.

- Where: Sidebar → Tax & Compliance → Audit. Every type except Individual.
- Tabs by audit form: Form 3CA and Form 3CD (companies), Form 3CB and Form 3CD (proprietorships, firms, LLPs, HUF, AOP/BOI, cooperatives), Form 10B (trusts, societies).
- Table: Clause, Description, Auto Value, Status (Pending, Verified, N/A) and Remarks. Download with the three-dot menu.
- (check: every tab shows the same Form 3CD table, and status and remarks are not saved when you leave the page.)

# Sidebar group: Inventory

## Inventory (/company/<id>/inventory)

Stock levels and stock movements built from purchases, sales and returns.

- Where: Sidebar → Inventory → Inventory. Every type except Individual.
- Tiles: Total Inward, Total Outward, Sales Returns In, Purchase Returns Out, In Production, Net Stock. Items appear when goods are bought through the Purchase register.
- Stock Levels tab (Item, HSN, In and Out quantity and value, In Prod., Net Qty, Net Value) and Movement Log tab. Click an item to see its movements.

To issue stock to production:
1. Click + Issue to Production.
2. Choose the Item Name *, enter Quantity *, Rate (₹) and a Narration.
3. Click Issue to Production.

## Items (/company/<id>/inventory/items)

The stock item master used on invoices.

- Where: Sidebar → Inventory → Items. Every type except Individual.
- Search item or HSN…; table of Name, Units, HSN / SAC, GST %, Supply. An "Invalid" tag means the HSN / SAC is not 4, 6 or 8 digits.
- Click an item name to edit it ("Alter Stock Item", then Save); Delete removes it.

To create a stock item:
1. Click + Create Item.
2. In "Stock Item Creation" fill Name *, Units, GST applicability, HSN/SAC, Description, Taxability Type, GST Rate (%) and Type of Supply (Goods or Services).
3. Click Accept.

# Sidebar group: Banking

## Bank Accounts (/company/<id>/bank-accounts)

All bank and cash accounts with balances and their transactions.

- Where: Sidebar → Banking → Bank Accounts. Every type except Individual.
- Tiles: Bank Balances, Cash in Hand, Accounts. Table "Bank & Cash Accounts": Account, Type, A/c No., IFSC, Balance. Click an account to see its transactions (Date, Particulars, Voucher, Deposit (Dr), Withdrawal (Cr)); Close returns.

To add a bank account:
1. Click Add Bank Account.
2. Enter Account name, Bank name, Branch, Account number (9 to 18 digits) and IFSC.
3. Click Add Bank Account. It becomes a ledger under Bank Accounts.

## Bank Reconciliation (/company/<id>/brs)

The Bank Reconciliation Statement: book balance against the passbook balance.

- Where: Sidebar → Banking → Bank Reconciliation. Every type except Individual.
- "Balance as per Cash Book" is computed from entries. Type the "Balance as per Bank Passbook / Statement" and the Difference is shown.
- "Bank Accounts in Cash Book" lists each bank account's debit, credit and balance. "How to Reconcile:" lists common causes of difference. New Entry opens the Journal Entry dialog; three-dot menu: Excel, PDF.

## Bank Import (/company/<id>/bank-import)

Upload a bank statement, review the transactions grouped by payee and turn them into journal entries.

- Where: Sidebar → Banking → Bank Import. Every type except Individual.
- Accepts .csv, .xlsx and .xls. "How to import?" explains file clean-up and offers Sample Format 1 (.csv) and Sample Format 2 (.xls). Previous Imports lists earlier files with Review and a delete button.

To import a bank statement into the books:
1. Choose the Bank Account (for example HDFC Bank A/c).
2. Drop the statement file or click to browse.
3. In the review screen, tick the transactions (grouped by payee) and edit narrations if needed.
4. In the bar at the bottom, pick the Contra account and the voucher type (Auto (PMT/RCT), Payment, Receipt or Journal).
5. Click Transfer to Books. A banner reports how many journal entries were created. Use Import more for another file.

## Bank Statement Importer (/company/<id>/bulk-workspace)

A bulk workspace for large bank statements: every row goes into suspense and you classify rows into ledgers, by hand or with Aleza.

- Where: Sidebar → Banking → Bank Statement Importer. Every type except Individual.
- Before the first import: "Start with a Bank Statement" and Import Bank Statement. After that: Import CSV, Refresh, How to import? and a "Suspense Clearance Progress" bar.
- Grid: filter by narration or reference, status filter (All status, Pending, Allocated, Flagged), Collage by Payee (group by payee), + New Ledger, ← Prev / Next →.
- Select rows and click Move to Ledger (up to 300 at a time). Right-click rows for Unallocate, Alter / Move, Move to Ledger, Create Ledger & Move, Flag for Review, Delete Rows.

To classify a statement:
1. Click Import Bank Statement and drop the file; "Import Successful!" shows totals. Click Open Workspace. Up to 4,000 transactions import per upload; upload the same file again for the next batch (rows already imported are skipped).
2. Use Collage by Payee to group similar rows, select them and click Move to Ledger (or Create Ledger & Move).
3. When all rows are cleared, click View Trial Balance.

# Sidebar group: Integrations

## Tally (/company/<id>/tally)

A viewer for Tally data: import a Tally JSON export and see its Balance Sheet, Profit & Loss, Trial Balance and Ledgers.

- Where: Sidebar → Integrations → Tally. Every type except Individual.
- Accepts Tally JSON exports only (in Tally: Export → File Format → JSON) with both the List of Accounts (masters) and the Day Book (all dates). XML, PDF and Tally company data folders (.TSF files) are not accepted.
- After import: tabs Balance Sheet, Profit & Loss, Trial Balance, Ledgers; From and To dates; Re-import; Remove import. The Tally data is shown on this page only; it does not create journal entries in this company's books.

To import from Tally:
1. In Tally, export the List of Accounts and the Day Book as JSON.
2. On the Tally page click Import Tally JSON and pick the file(s). A message reports ledgers and vouchers imported.
3. Switch between the report tabs; in Ledgers pick a ledger to see its statement.

## ERP Bridge (/company/<id>/erp-bridge)

Import a trial balance or journal export from another ERP and compare it with Yukti 360's books.

- Where: Sidebar → Integrations → ERP Bridge. Every type except Individual.
- Sources: Tally (Masters + Day Book XML, JSON or TB PDF), Zoho Books (journal or trial balance CSV/XLSX), Winman (trial balance Excel/CSV), Excel / CSV (any TB with Account + Dr/Cr columns).
- Result table: Books Ledger, ERP Balance, Books Balance, Difference, Status (Matched, Mismatch, Only in ERP, Only in Books). Re-compare re-runs it; three-dot menu downloads it.

To reconcile another ERP with the books:
1. Pick the source ERP.
2. Click Import (source) file and choose the export.
3. Review mismatches and missing ledgers.

# Sidebar group: Workspace

## Workspace (/company/<id>/folders)

Files kept with the company: text, CSV and markdown files you create or that Aleza saves (reports, computations, drafts).

- Where: Sidebar → Workspace (the files are listed under it). Every type except Individual; hidden for the Businessman profile.
- New file next to the Workspace heading creates a file; right-click the Workspace area for New file; right-click a file for Rename or Delete.
- Opening a file shows it on this page. Text is edited directly and saved as you type; markdown has Preview / Edit source. Download and Delete file buttons are at the top.

# Sidebar footer

## Settings (/company/<id>/settings)

Company settings in seven tabs under "Settings Categories".

- Where: Sidebar footer → Settings. Individuals do not see the GST & e-Way Bill, Chart of Accounts and Book Closing tabs.
- General: Company / Entity Name, Entity Type (read-only), Address, PAN, GSTIN; cards for ITR Form, Audit Form, P&L Format, BS Format; "Income-tax return" choice when more than one ITR applies; "ICAI disclosure level (non-corporate)" for proprietorships, firms, LLPs, HUF, AOP/BOI and cooperatives (its note says Level I or II enables Related Party, Accounting Policies and AS Checklist in navigation; check: those pages are not in the sidebar in this build). Click Save Changes.
- GST & e-Way Bill: GSTIN, GST Portal Username, GSP API Username and GSP API Password (for e-Way Bill and e-Invoice). Click Save Credentials.
- Financial Year: Financial Year Start Month and Current FY Start (read-only). (check: no save button on this tab.)
- Chart of Accounts: Custom Created Accounts (double-click a name to rename; right-click for Rename Account, Edit Group Mapping, Delete Account; tick and Delete Selected) and Default Registry Accounts (read-only, Search registry...).
- Book Closing: explains that year-end closing is automatic; Closing Date and Narration Description fields (check: no save button).
- Export & Print: Default Export Format (PDF, EXCEL, CSV), Show JE Codes in Exports (No (Recommended) / Yes (Not Recommended)), Company Logo URL; Save Preferences.
- AI Rules: your firm's rules for Aleza (see "Settings → AI Rules" near the end).

Sign Out, below Settings, returns to the sign-in screen.

# Other pages (not in the sidebar)

These pages exist but are not listed in the sidebar, Go to or the letter shortcuts. To open one, ask Aleza (for example "open the Fixed Assets page"), or add the page path after the company address in the browser (for example .../company/<id>/fixed-assets). Most of them are built from journal entries posted to the matching accounts.

## Debtors (/company/<id>/debtors)

Trade receivables with ageing: Total Outstanding, Over 6 Months, Parties, a debtors table and "Debtors Ageing (Schedule III)" with Age by Bill date / Due date.

## Creditors (/company/<id>/creditors)

Trade payables with ageing: Total Payable, Over 6 Months, Suppliers, a creditors table and "Creditors Ageing (Schedule III)" with Age by Bill date / Due date.

## Funds Flow Statement (/company/<id>/funds-flow)

The "Statement of Sources & Applications of Funds" (T-format) and the "Statement of Changes in Working Capital" (Current Year, Previous Year, Increase, Decrease, Net Change in Working Capital). Meant for Private Limited, Public Limited, Trust, Society and Section 8. Three-dot menu: Excel, PDF.

## Balance Sheet Notes (/company/<id>/bs-notes)

All Schedule III notes on one page (Share Capital, Reserves and Surplus, borrowings, Trade Payables, fixed assets, investments, Inventories, Trade Receivables, Cash and Cash Equivalents and more), ageing schedules for trade payables, trade receivables and CWIP, and Note 17 — Contingent Liabilities & Contingent Assets (from the Contingent Liabilities page). On the Balance Sheet the same notes open by clicking a particular.

## Share Capital (/company/<id>/share-capital)

The "Share Capital Register": share capital accounts with debit, credit and balance; click an account for its transactions (Back to Share Capital). Meant for companies.

## Debentures (/company/<id>/debentures)

The "Debenture Register" of debenture accounts; click an account for its transactions (Back to Debentures).

## Fixed Assets (/company/<id>/fixed-assets)

The "Fixed Assets Register" (tangible and intangible asset accounts) with Total Fixed Assets; click an asset for its transactions (Back to Fixed Assets). New Entry opens the Journal Entry dialog.

## Investments (/company/<id>/investments)

The "Investment Register" of current and non-current investment accounts with Total Investments; click one for its transactions. New Entry opens the Journal Entry dialog.

## Loans (/company/<id>/loans)

The "Loans & Borrowings Register" with Total Borrowed (Cr) and Total Loans Given (Dr); click an account for its transactions. New Entry opens the Journal Entry dialog.

## Depreciation (/company/<id>/depreciation)

The "Depreciation Schedule" of fixed assets by Straight Line or Written Down Value (toggle at top), with rate, depreciation and Total WDV after Depreciation. New Entry opens the Journal Entry dialog.

## TCS Register (/company/<id>/tcs-register)

A separate TCS register from journal entries to TCS payable accounts: Total TCS Collected, TCS Deposited, TCS Pending Deposit and the "TCS Register" (Buyer Name, PAN, Section, TCS Rate (%), Status). New Entry opens the Journal Entry dialog. The sidebar's TDS & TCS page is the main register.

## Payroll (/company/<id>/payroll)

The "Payroll / Salary Register" from entries debiting salary or wages accounts: Gross Salary, PF + ESI, TDS on Salary, Net Payable. New Entry opens the Journal Entry dialog.

## Bin Card (/company/<id>/inventory/bin-card)

Pick an item in "Select Item:" to see its bin card: Date, Particulars, Received (₹), Issued (₹), Balance (₹). Items come from Stock-in-Trade accounts.

## Stores Ledger (/company/<id>/inventory/stores-ledger)

Pick an item in "Select Item:" to see its stores ledger: Date, Particulars, Received (₹), Issued (₹), Balance (₹), with a Total. Items come from Stock-in-Trade accounts.

## Cost Sheet (/company/<id>/inventory/cost-sheet)

A costing working paper: Purchases, Direct Expenses and Sales are auto-computed; you enter opening and closing raw material, direct labour, factory, admin and selling overheads and WIP to get Prime Cost, Works Cost, Cost of Goods Sold, Total Cost and Profit or Loss.

## GST Books Bridge (/company/<id>/gst/books-bridge)

Compares GST in the books (journal entries with GST lines or sales/purchase vouchers) with the GST invoice register: outward taxable value, output tax and ITC on each side, the Difference (books − register), and a "GST Entries in the Books" list with an "In Register?" column.

## FCRA (/company/<id>/fcra)

The "FCRA — Foreign Contribution Register": Total Foreign Contribution Received, Total Utilization and the FCRA accounts. Meant for Trust, Society and Section 8.

## 85% Application Check (/company/<id>/application-check)

"Section 11 — 85% Application Check": Total Income, Required Application (85%), Actual Application / Expenditure, Accumulation Allowed (15%), Shortfall / Excess, and COMPLIANT or NON-COMPLIANT. Meant for Trust, Society and Section 8.

## Form 10B (/company/<id>/form-10b)

A draft "FORM NO. 10B" (audit report under Section 12A(1)(b)) filled from the books: trust name and PAN, Assessment Year, income, application, application percentage, surplus, assets and liabilities, with signature blocks. Filing is done by the CA on the e-filing portal. Meant for Trust and Society.

## LLP Forms (/company/<id>/llp-forms)

The "LLP Compliance Tracker" for Form 8, Form 11, Form 3, Form 4, Form 5, Form 15 and Form 24 with due dates, Status (Pending, Filed, Overdue, N/A), Filed Date and Remarks. Meant for LLPs. (check: entries are not saved when you leave the page.)

## Segment Reporting (/company/<id>/segment-reporting)

"Segment Reporting (AS-17)": a table of segments with Revenue, Expenses, Result, Assets and Liabilities; + Add segment adds a row. Meant for Public Limited companies. (check: not saved when you leave the page.)

## Related Party (/company/<id>/related-party)

"Related Party Disclosures (AS-18)": Party Name, Relationship (Key Management Personnel, Subsidiary, Associate, Joint Venture, Relative of KMP and others), Transaction Type, Amount, Outstanding; + Add transaction. (check: not saved when you leave the page.)

## Accounting Policies (/company/<id>/accounting-policies)

"Significant Accounting Policies" with editable standard headings (Basis of Preparation, Revenue Recognition, Fixed Assets & Depreciation, Inventories, Employee Benefits, Taxation, Provisions and Contingencies, Cash and Cash Equivalents); + Add policy. (check: not saved when you leave the page.)

## AS Checklist (/company/<id>/as-checklist)

"Accounting Standards Compliance" for AS-1 to AS-29: for each standard mark Applicable (Yes, No, N/A) and Complied (Yes, Partial, No) and add Remarks; totals show Total Standards, Applicable and Complied. (check: not saved when you leave the page.)

## Contingent Liabilities (/company/<id>/contingent-liabilities)

A saved schedule of contingent liabilities and assets that feeds Balance Sheet Notes (Note 17).

1. Under "Add item" choose Type (Contingent Liability or Contingent Asset) and Category (for example Claims not acknowledged as debt, Guarantees).
2. Enter Description and Amount (₹), then click Add. Remove deletes an item.

## Directors' Report (/company/<id>/directors-report)

The "Directors Report Checklist": each clause (state of affairs, dividend, material changes, CSR, directors' responsibility statement and more) with Done and Remarks. Meant for companies. (check: not saved when you leave the page.)

## CARO (/company/<id>/caro)

The "CARO Checklist" of CARO clauses (fixed assets, inventory, loans, deposits, cost records, statutory dues, fraud, managerial remuneration, related parties, internal audit and more) with Applicable (N/A, Yes, No, Partial) and Remarks. Meant for companies. (check: not saved when you leave the page.)

## Cost Records (/company/<id>/cost-records)

A placeholder page ("Cost records module (optional)") explaining when cost records and cost audit apply. It has no working features yet.

## Form N (/company/<id>/form-n)

An information page about the Form N format for cooperative societies, linking to Profit & Loss and Balance Sheet for the underlying data.

# Common tasks across pages

## Importing data into Yukti 360

- Bank statement into journal entries: Banking → Bank Import (pick bank account, upload, tick rows, Contra account, Transfer to Books).
- Large bank statements to classify: Banking → Bank Statement Importer (rows go to suspense; Move to Ledger or ask Aleza).
- Tally data to view: Integrations → Tally (Tally JSON of List of Accounts + Day Book). This does not post entries.
- Another ERP's trial balance to compare: Integrations → ERP Bridge.
- A whole company from a journal file: Companies → New Company → Import (.json made by Export company).
- Excel or CSV data for Aleza to process: the paperclip (Upload Excel / CSV) in the Aleza side panel.
- Filed GST returns: GSTR-1 → Actions → Import (GSTR-1 + 1A); GSTR-1 Annual (Filed); GSTR-2A; GSTR-2B; GSTR-3B → Fill (month) from.

## Preparing financial statements

1. Record the year's transactions: invoices in Registers (they post their own journal entries), other vouchers through New Entry, bank data through Bank Import or the Bank Statement Importer.
2. Check Financial Statements → Trial Balance; click any account to open its ledger and fix postings (Ledger → right-click → Edit Transaction or Move to Another Account).
3. Open Trading Account, Profit & Loss and Balance Sheet (Schedule III for companies). Type previous-year figures in the Previous Year column where shown.
4. For companies, review Deferred Tax and post the suggested entry; check notes by clicking particulars on the Balance Sheet.
5. Add Cash Flow Statement and Ratio Analysis, then download each with the three-dot menu (Excel or PDF).

## GST returns flow

1. Settings → GST & e-Way Bill: save GSTIN and GST Portal Username.
2. Record sales and purchases in the Sales and Purchase registers (and returns as credit/debit notes).
3. GST → Connect to GST and verify the OTP.
4. Download GSTR-2B (and GSTR-2A) for the month and check the ITC Register.
5. GSTR-1: fill turnover, Validate for filing, then e-File GSTR-1 (or Download JSON).
6. GSTR-3B: Load from books or Fill (month) from a source, check, then Download JSON for upload on the portal.

## Income-tax return flow

1. Settings → General → Income-tax return: choose the form if more than one applies.
2. Tax & Compliance → Income Tax: fill the form (identity is prefilled; the draft saves itself).
3. Export file return, then "Yes, open the e-Filing portal" and upload the .json under e-File → Income Tax Returns → Upload.
4. For TDS/TCS on the books, use TDS & TCS → Sync from Books; for advance tax, check Advance Tax.

## Tax audit, CARO and other checklists

- Tax audit: Tax & Compliance → Audit (Form 3CA/3CB/10B with Form 3CD clauses). Download it, as status and remarks are not kept after leaving the page (check).
- Companies: CARO, Directors' Report, Related Party, Accounting Policies and AS Checklist pages (open them through Aleza or by address). Download each before leaving (check).
- Trusts and societies: Form 10B, 85% Application Check and FCRA.
- Aleza can also draft an auditor's report, a CARO report or a directors' report as a document.

## Year-end and the next financial year

Year-end closing is automatic (Settings → Book Closing explains it): revenue and expense balances flow into the Trading / P&L statement, net profit or loss is carried into Capital / Reserves on the Balance Sheet, and "Opening balances roll forward when you open the next financial year". No manual closing journal entry is needed.

# Aleza, the built-in assistant

Aleza is an AI accounting assistant that works inside the open company with the same powers as a user: she reads any page, posts and edits entries, fills page data, changes settings, drafts documents and opens pages for you. Aleza runs on a local model on this PC, so an answer can take one to three minutes.

## Aleza on the dashboard (the robot)

1. Open the company's Dashboard. The robot greets you in the centre (Dismiss closes the greeting), then moves to the bottom-right corner.
2. Click the robot to open the ask bar ("Ask about these books…"), type your question and click Send. The bar hides after 30 seconds if left empty.
3. Replies appear in the "Conversation" box. Voice on / Voice off reads replies aloud; Clear forgets the conversation. The conversation is remembered for each company.
4. Small tags under a reply show what Aleza did, for example "Opened journal" or "Projected: Trial Balance".

- Ask "show me the trial balance" (or P&L, balance sheet, ledger of an account, GSTR-1, GSTR-3B, BRS and others): Aleza projects up to four reports as slides on the dashboard. Close projection (or Esc) closes and deletes them.
- If Aleza opens another page while answering, the reply appears as a pop-up notice titled "Aleza" on that page.
- After 20 seconds of thinking it notes "Aleza runs on this PC, so an answer can take 1–3 minutes. Please keep this tab open."
- Before the robot creates, edits or deletes anything (journal entries, ledgers, a page's data, company settings), a Yes/No box asks "Aleza wants to: ... Allow this?". Click OK to go ahead or Cancel to stop; a tag under the reply then shows "Done: ..." or "Not done (you said no): ...".
- Page requests such as "open the ledger page" or "where is bank accounts in this software" open the page at once.
- For accounting, tax, GST, audit and law questions, a "Quick answer" from your study material appears at once, and Aleza's full answer follows.

## The Aleza side panel

A chat panel on the right of the screen, headed "Aleza" with the company name.

- Type in "Ask anything..." and press Enter (Shift+Enter for a new line) or click the send button. Clear chat resets the conversation; X closes the panel.
- The paperclip (Upload Excel / CSV) attaches a .xlsx, .xls or .csv file. Aleza reports the sheets and rows and pre-fills a request to prepare journal entries and financial statements from it. Remove uploaded file drops it.
- Each reply can show "Show thinking" and a list of the tools used (with a tick or an error), journal entry previews, and notes such as Done, Navigated, Document drafted or File created.
- (check: in this build there is no visible button that opens the side panel.)

## Confirmation before changes

Reading, calculating, drafting documents and creating downloadable files happen immediately. Anything that changes your data asks you first: creating, editing or deleting journal entries (one or many), bulk work on bank rows (moving them to a ledger, creating a ledger, adding the other side), creating a ledger account, changing or deleting a page's data, changing company settings, updating a register entry, and deleting, renaming or overwriting a workspace file. On the dashboard robot this is a Yes/No box ("Aleza wants to: ... Allow this?"); in the side panel it is a card reading "Aleza wants to:" with a summary and two buttons, Yes, proceed and Cancel. If you say no, Aleza does not make the change and does not retry by herself.

## What Aleza can do (her tools)

Journal entries:
- create_journal_entry: post a new balanced journal entry.
- list_journal_entries, search_entries: list entries by date range, voucher type or code, or search them by narration or account name.
- update_journal_entry: change an entry's date, narration, lines or voucher type.
- delete_journal_entry: delete one entry (asks for confirmation).
- bulk_create_entries, bulk_update_entries: post or change many entries at once.
- bulk_delete_entries: delete many entries at once (asks for confirmation).

Accounts and balances:
- get_chart_of_accounts: accounts to reuse before posting (accounts in use, custom accounts, standard list).
- create_account: add a new ledger account when none fits.
- list_accounts: account names in use with their groups.
- get_account_balance: closing balance of an account on a date.
- compute_ledger: an account's ledger with running balance.
- get_financial_summary: revenue, expenses, profit, assets and liabilities for a period.
- validate_entries: check entries for balance, dates, groups and duplicates.

Statements and tax:
- compute_financial_statement: trial balance, P&L, balance sheet, trading account, cash flow, funds flow, ratios, P&L appropriation, cash book, COGS working.
- compute_gst_data: GST register, GSTR-1 summary, GSTR-3B summary, ITC register.
- compute_tax_data: TDS register or taxable income.
- compute_ageing: debtors or creditors ageing as at a date.
- get_depreciation_schedule: depreciation by SLM or WDV.

Company data and settings:
- get_company_info: company details (entity type, GST status, PAN, address, settings).
- update_company_settings: change name, address, PAN, GSTIN, entity type, GST status, accounting method, financial year, tax audit flag, TDS/TCS, inventory.
- get_book_periods: financial year periods and whether open or closed.
- get_ai_rules: read the firm's AI rules.
- read_page_data: read what any page shows.
- list_entity_modules, get_entity_data, update_entity_data: find, read and fill the data behind any page.
- delete_entity_data: delete a page's data (asks for confirmation).

Registers, audit and compliance:
- get_register_data: purchase, sales, expense or statutory (MBP/MGT) registers.
- update_register_entry: update a register entry, for example mark a statutory register as maintained.
- get_audit_data: DRS flags, CARO applicability, audit observations, report sections.
- get_compliance_status: compliance calendar with due dates and overdue items.

Documents, files and Excel:
- draft_document: board resolution, minutes of meeting, directors' report, auditor's report, tax computation, CARO report, compliance certificate, engagement letter, management letter, declaration, notice, consent letter, undertaking, certificate, affidavit, power of attorney.
- create_text_file, create_spreadsheet, create_formatted_report: save files and reports to the Workspace.
- workspace_manage: list, read, rename, update or delete Workspace files.
- read_excel: read the Excel/CSV uploaded in the side panel.

Navigation and reference:
- navigate_to_page: open any page, including those not in the sidebar.
- show_on_projector: show reports as a hologram on the dashboard.
- lookup_statute: look up Indian statutes, sections and accounting standards.

Bank statement classification (Bank Statement Importer data):
- bulk_extract_keywords: recurring keywords in the unclassified rows.
- bulk_search_suspense: count, total and sample narrations for a keyword.
- bulk_move_to_ledger: move all matching rows to a ledger (asks for confirmation).
- bulk_create_ledger: create a ledger on the spot.
- bulk_add_other_side: post the GST portal or cash book other side to a party ledger.
- bulk_get_progress, bulk_get_ledger_balance, bulk_list_ledgers: rows remaining, a ledger's Dr/Cr balance, and ledgers created.

When bank rows are waiting in suspense, Aleza works keyword by keyword: she shows how often a keyword appears and its total, asks you what the payments are, and moves the rows only after you answer and confirm.

## Settings → AI Rules (your firm's own rules)

Use this to make Aleza follow your firm's conventions for this company.

1. Open Settings and choose the AI Rules tab ("AI Rules for CARP Agent").
2. Type your directives in "Custom AI Directives", one per line. Examples on screen: "TDS on professional fees is Section 194J at 10%.", "Use WDV depreciation method for all computer assets.", "Always use account "Reserves & Surplus" instead of "Retained Earnings"."
3. Click Save Rules ("Rules saved."). Clear Rules empties the box; click Save Rules again to save the empty box.

Aleza reads these rules at the start of every request and follows them strictly. The rules apply to this company only.

## When Aleza does not answer

- "Aleza's local model isn't responding. Make sure the Ollama app is running, then try again." Start the Ollama app on this PC and ask again.
- "You've reached the usage limit for now. Please wait a minute and try again."
- "Looks like there's a network issue. Please check your connection and try again."
- "Something went wrong on our end. Please try again in a moment."
- A long wait is normal on a slower PC; keep the tab open, as reloading cancels the answer.
- "Not covered in your study material": Aleza answers accounting, tax, GST, audit and law questions only from the ICAI study material on this PC. When nothing there matches, she says so instead of guessing.
