# Halcyon Bank — operations console (front-end demo)

A small internal banking console built as a portfolio piece: branch staff can look up
accounts, read the branch ledger, move money between accounts, and price a loan.

Everything runs in the browser. There is no server and no build step. The data is mock
data generated in `data.js`, and the state lives in `localStorage`, so a transfer you
make survives a refresh.

**Live demo:** https://virajnaik.github.io/halcyon-bank-demo/

## What it does

- **Sign in** — pick one of three staff profiles (no password: there is no backend).
- **Dashboard** — total balance, active accounts, 30-day money in/out, a balance chart
  drawn from the ledger, recent activity and the largest balances.
- **Accounts** — search by holder, number or status; filter by type and status; open any
  account to see its balance, details and full transaction history.
- **Transactions** — the whole branch ledger with search, type and date filters, and the
  running totals for whatever is filtered.
- **Transfer** — choose two accounts, an amount and a note, review it, then confirm. The
  money moves, both balances change, and both histories get the entry.
- **Loan calculator** — monthly EMI for a principal, rate and tenure, with total interest
  and the first 12 instalments of the amortisation schedule.

## Rules the transfer enforces

Validation is in `ledger.js` and runs twice: when the form is submitted, and again when
the transfer is confirmed, so a balance that changed in another tab cannot be overdrawn.

- both accounts are required, and must be different
- the amount must be a positive number with at most two decimals
- the source account must have the funds (`Insufficient funds: ₹x available in ACC-y`)
- a single transfer is capped at ₹5,00,000
- frozen and dormant accounts cannot send; frozen accounts cannot receive

## Running it

Any static file server works, because ES modules will not load over `file://`:

```bash
python3 -m http.server 8080
# then open http://localhost:8080
```

## Structure

```
index.html          page shell, loads app.js as a module
app.js              hash router, app shell, sidebar, sign-in, session, storage events
data.js             mock accounts + a seeded ledger generator, localStorage read/write
ledger.js           pure logic: money formatting, filters, validation, transfer, EMI
ui.js               presentational helpers: icons, badges, skeletons, chart, toast
views.js            one function per page (dashboard, accounts, account, transactions,
                    transfer, loan calculator)
styles.css          design tokens and components
```

`ledger.js` has no DOM and no storage access, so the money maths and the validation can be
read (and tested) on their own. `app.js` owns the single copy of application state and
re-renders the current page after any change; pages receive it as `ctx` and never hold
their own.

## Routes

Hash routes, so a refresh on any page lands back on that page when hosted on GitHub Pages:

```
#/dashboard
#/accounts
#/accounts/ACC-1002
#/transactions
#/transfer
#/emi
```

## Notes

- Light theme by default: one accent for actions, green for credits, red for debits, amber
  for pending states.
- "Demo · mock data" is shown in the header, and the sign-in screen says the same. No real
  bank name, logo or customer data is used.
- Responsive down to 390px: the sidebar becomes a drawer, and tables drop their secondary
  columns so nothing scrolls sideways.
- Sign out and "Reset demo data" are at the bottom of the sidebar; reset rebuilds the seed
  ledger and clears any transfers you made.
