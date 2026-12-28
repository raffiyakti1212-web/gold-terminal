# Gold terminal

A free live terminal for XAUUSD in one web page. Open `index.html` in a desktop browser, or use the hosted page on a phone. No keys, accounts or build step.

| Panel | Source | Freshness |
|---|---|---|
| Spot price, silver | gold-api.com, cross-checked with xaus.com | seconds |
| Perpetual ticks, funding, trend and levels | Hyperliquid `xyz:GOLD`, a derivative that tracks spot | live ticks, bars every minute |
| Backup candles | xaus.com, COMEX futures | about 10 minutes late |
| Euro and dollar, weekend gold token (PAXG) | Kraken | 30 seconds |
| Rupiah rate | xaus.com, backed up by ECB rates via Frankfurter | daily |
| Chart, markets, calendar | TradingView widgets (free, not open source) | set by TradingView |
| Headlines | investingLive, Federal Reserve, BBC * | when collected |
| Fed, payrolls and CPI odds | Kalshi * | when collected |
| Real and normal yields | US Treasury * | daily |
| Payrolls, unemployment, CPI | BLS * | monthly |
| Fed funds, SOFR | New York Fed | daily |
| Large trader and hedge fund positions | CFTC | weekly |

\* Browsers cannot read these directly or often enough. `collector/fetch.mjs` runs on GitHub Actions on a 15 minute schedule (GitHub often runs it later) and writes `data.json` to the `data` branch, replacing the previous copy. If you fork this, change `FEED` in `index.html`. GitHub may pause the schedule after 60 days without activity in the repository; turn it back on in the Actions tab.

`BOOK` holds the playbooks. Their text and 2026 tables are in `playbooks.json`; odds, countdown, distance to levels and swing cost are added live, and the collector records gold's move after each payrolls, CPI, Fed and Fed minutes release.

`INTEL` rates each headline of the last 3 days with the fixed word rules in `collector/intel.mjs`: impact, the usual direction for gold and why. It adds a price zone and what gold did 5, 30 and 60 minutes later compared with the usual half hour at that time of day. The rules are not a model or a forecast and can misread a headline. The first-hour figures for big events are averages of the 2026 releases and need a yearly update.

Commands: `GP 15`, `GP DXY 1H`, `MKT`, `ECO`, `TOP`, `TECH`, `RISK`, `FUND`, `INTEL`, `BOOK`, `NFP`, `CPI`, `FED`, `SRC`, `HELP`, `ALL`. Press `/` for the command line and `Esc` for all panels.

`RISK` inputs stay in your own browser. Event dates for 2027 are in the `EV` list and need a yearly update.

Code is MIT licensed. Each data source keeps its own terms. Prices are indicative and this is not financial advice.
