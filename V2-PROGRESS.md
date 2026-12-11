# Lavdaasur Journal 2.0 — progress

## Production boundary
- Development branch: `lavdaasur-v2`; the existing Pages workflow deploys from `main` only.
- No production merge until testing is complete and Lovesh approves the final version.
- Lovesh confirmed that no existing trading records require a backup. Still preserve the old storage keys, test forward migration and export/restore with synthetic records, and keep recovery instructions.
- Never enter real records or production tokens in a preview. Approved logo bytes are retained unchanged. Palette swatches are reference material, not UI.

| Stage | Status | Acceptance |
|---|---|---|
| 0. Repository and release isolation | Done | Existing live URL and private storage stay unchanged. |
| 1. Visual and XM foundations | In progress | Approved logo, palette and motto wired into the current UI; theme control only in Settings. Batch import, original chronology, fee metadata, and duplicate protection are tested. Full navigation, icon variants, login and visual browser review remain. |
| 2. Journal and dedicated calendar review | In progress | All trade fields, manual edits, captions and multiple photos; independent day routes; separate opening and realized dates; account and instrument filters. |
| 3. Accounts and calculation engine | In progress | Per-account currency and balances, verified charges and transaction reconciliation. Test rounding, cash flows, zero denominators, and overnight trades; do not combine unknown currency or count costs twice. |
| 4. Dashboard, analytics, strategies and psychology | In progress | Nine-section navigation, filtered period metrics, goals, source-linked discipline review and accessible charts. |
| 5. Reports, secure sync and PWA | Pending | Export/restore, private attachment storage, conflicts, reports, responsive layouts and offline. AI and authentication need a configured private backend; never expose provider or GitHub credentials in source or pretend an unconfigured service works. |
| 6. Release gate | Pending | Run desktop and mobile checks plus synthetic migration and cross-device testing; send preview for approval before any production change. |

## Stage 1 verification
- `node --test tests/*.test.mjs` tests both parser output and app event handlers against synthetic snapshots, plus the original finance tests.
- `python3 -m unittest discover -s tests -p 'test_*.py'` covers the existing MT5 functionality.
- The UI event tests simulate browser APIs. They do not establish real Safari/Chrome rendering, mobile interaction, or live sync.

## Ledger foundation verification
- Eight synthetic tests cover exact monetary sums, separate currency grouping, charges, balance reconciliation, returns, drawdown, and break-even/zero cases. The account forms and reporting UI are not connected to this module yet.

## Calendar and Daily Review verification
- The calendar has month navigation and account/instrument filtering. Date clicks open a separate, linkable day view with expandable trade cards. Open-day records and close-day realized totals remain distinct. Missing currency/basis stays unclassified. Starting/ending balance and returns await account-ledger integration; multiple attachments and heatmap remain pending.

## Broker accounts and funding integration
- Accounts now saves separate broker profiles with opening capital and currency. Posted deposits, withdrawals and separate fees update the account balance; transfer breakdowns use declared rates and actual account movements, not estimated tariffs.
- Quick XM Import can attach trades to an account. Net P&L uses an explicitly selected basis; historical or unverified rows are not summed with known values. Dashboard period totals use realized dates and are separated by currency.
- Daily Trade Review now shows starting balance, ending balance and return when one broker account is selected and the ledger is complete. Tested with an overnight trade, deposits, unknown P&L, and a transfer containing fees.
- Remaining in this stage: actual broker-statement reconciliation, detailed history filters and editing, and broker logo assets. No production changes.

## Analytics and nine-section navigation
- Added the nine requested primary sections; existing tools remain available under Settings or Trade Journal. Mobile primary navigation provides Home, Calendar, Journal, Analytics and More.
- Period and filters operate on realized dates. Currency-separated metrics, strategy/instrument/session/behavior breakdowns, risk and grades, basic saved goals, and period CSV export work. Account balances and cash flows remain account-wide when trade-level filters are active.
- Still pending: advanced dashboard customization, strategy management and versions, psychological diary and insights backend, richer report exports, and browser/device verification.

## Click-through preview QA
- Separates simple no-flow trading return from account performance after separate fees on Accounts, Daily Trade Review and Analytics. Without flows: 100 opening + 10 trade profit - 2 fee = 108 ending, 10% trading return, 8% account performance. A tiny deposit leaves account performance near 8% (Modified Dietz); the no-flow-only trading return is unavailable. Unknown basis and unavailable denominators do not produce a percentage.
- Synthetic checks: 40 JavaScript and 2 MT5 Python tests. Chrome desktop smoke test imported two fictional XM trades, checked overnight close-date P&L and account fee details, verified analytics and read the CSV export. Chrome at 375 CSS pixels verified Calendar, Daily Trade Review, Accounts and Analytics navigation; fixed overflowing analysis tab labels. Real iPhone/Safari, private production sync, AI, and release approval are still pending.
