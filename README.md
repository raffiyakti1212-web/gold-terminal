# Gold terminal

A free, single-file live terminal for XAUUSD. Open `index.html` in a desktop browser, or host the folder on any static web host to use it on a phone. No keys, accounts or build step.

| Panel | Source | Freshness |
|---|---|---|
| Spot price, silver | gold-api.com, cross-checked with xaus.com | seconds |
| Perpetual ticks, trend and levels | Hyperliquid `xyz:GOLD`, a derivative that tracks spot | live ticks, bars every minute |
| Backup candles | xaus.com, COMEX futures | about 10 minutes late |
| Chart, markets, calendar, headlines | TradingView widgets (free, not open source) | set by TradingView |
| Euro and dollar | Kraken | 30 seconds |
| Fed funds, SOFR | New York Fed | daily |
| Large trader positions | CFTC | weekly |
| Payrolls, unemployment, CPI | BLS | monthly |

Commands: `GP 15`, `GP DXY 1H`, `MKT`, `ECO`, `TOP`, `TECH`, `RISK`, `FUND`, `SRC`, `HELP`, `ALL`. Press `/` for the command line and `Esc` for all panels.

`RISK` inputs stay in your own browser. Event dates for 2027 are in the `EV` list and need a yearly update.

Code is MIT licensed. Each data source keeps its own terms. Prices are indicative and this is not financial advice.
