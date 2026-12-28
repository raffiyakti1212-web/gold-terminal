// Collects free sources that browsers cannot read directly, and writes data.json.
// Usage: node collector/fetch.mjs <old data.json> <new data.json>. A source that fails keeps its last good value and time.
import {readFileSync, writeFileSync} from 'node:fs';
import {classify} from './intel.mjs';
const [, , oldPath, newPath] = process.argv;
let old = {};
try { old = JSON.parse(readFileSync(oldPath, 'utf8')); } catch {}
const out = {}, now = new Date();

async function get(url) {
  const r = await fetch(url, {headers: {'User-Agent': 'gold-terminal/1.0'}, signal: AbortSignal.timeout(30000)});
  if (!r.ok) throw Error('HTTP ' + r.status);
  return r.text();
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' '};
const text = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] == '#' ? String.fromCodePoint(e[1].toLowerCase() == 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m).replace(/\s+/g, ' ').trim();
const rss = xml => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, i]) => {
  const f = n => text(i.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`))?.[1] ?? '');
  return {title: f('title').slice(0, 220), link: f('link'), t: Date.parse(f('pubDate')), cat: f('category')};
}).filter(x => x.title && /^https:\/\//.test(x.link) && x.t > 0);

async function treasury() {
  const year = now.getUTCFullYear();
  const load = async (type, y) => {
    const csv = await get(`https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=${type}&field_tdr_date_value=${y}&page&_format=csv`);
    const [head, ...rows] = csv.trim().split(/\r?\n/).map(l => l.split(',').map(c => c.replace(/"/g, '').trim().toLowerCase()));
    return rows.filter(r => /^\d\d\/\d\d\/\d{4}$/.test(r[0])).map(r => Object.fromEntries(head.map((h, i) => [h, i ? parseFloat(r[i]) : r[i].replace(/(\d\d)\/(\d\d)\/(\d{4})/, '$3-$1-$2')])));
  };
  const two = async type => {
    let rows = [];
    try { rows = await load(type, year); } catch (e) { if (now.getUTCMonth()) throw e; }
    if (rows.length < 2) rows = rows.concat(await load(type, year - 1));
    return rows.slice(0, 2);
  };
  const n = await two('daily_treasury_yield_curve'), r = await two('daily_treasury_real_yield_curve');
  const v = {date: n[0].date, y2: n[0]['2 yr'], y10: n[0]['10 yr'], p2: n[1]['2 yr'], p10: n[1]['10 yr'], realDate: r[0].date, r10: r[0]['10 yr'], pr10: r[1]['10 yr']};
  if (![v.y2, v.y10, v.r10].every(Number.isFinite)) throw Error('unexpected format');
  return v;
}
async function wire() {
  const v = rss(await get('https://investinglive.com/feed/')).filter(x => !/education/i.test(x.cat)).slice(0, 30);
  if (!v.length) throw Error('no headlines');
  return v.map(({title, link, t}) => ({title, link, t}));
}
async function fed() {
  const [a, b] = await Promise.all(['press_all', 'speeches'].map(f => get(`https://www.federalreserve.gov/feeds/${f}.xml`)));
  const v = [...rss(a), ...rss(b).map(x => ({...x, title: 'Speech: ' + x.title}))].sort((x, y) => y.t - x.t).slice(0, 12);
  if (!v.length) throw Error('no items');
  return v.map(({title, link, t}) => ({title, link, t}));
}
async function kalshi(series) {
  const m = JSON.parse(await get(`https://external-api.kalshi.com/trade-api/v2/markets?series_ticker=${series}&status=open&limit=200`)).markets ?? [];
  const num = (x, k) => x[k + '_dollars'] != null ? +x[k + '_dollars'] : x[k] / 100;
  const first = m.filter(x => Date.parse(x.close_time) > now).sort((a, b) => Date.parse(a.close_time) - Date.parse(b.close_time))[0];
  if (!first) throw Error('no open market');
  const rows = m.filter(x => x.event_ticker == first.event_ticker).map(x => {
    const b = num(x, 'yes_bid'), a = num(x, 'yes_ask');
    return {name: String(x.yes_sub_title || x.subtitle || x.ticker).slice(0, 60), strike: x.floor_strike ?? null, p: a > 0 && a - b <= .2 ? (a + b) / 2 : num(x, 'last_price')};
  }).filter(x => x.p >= 0 && x.p <= 1);
  if (!rows.length) throw Error('no prices');
  return {event: first.event_ticker, close: first.close_time, rows};
}
async function bls() {
  const ids = ['CES0000000001', 'LNS14000000', 'CUUR0000SA0', 'CUUR0000SA0L1E'], r = {};
  for (const id of ids) {
    const d = JSON.parse(await get('https://api.bls.gov/publicAPI/v1/timeseries/data/' + id));
    if (d.status != 'REQUEST_SUCCEEDED') throw Error('daily request limit reached');
    r[id] = d.Results.series[0].data.slice(0, 26).map(({year, period, periodName, value}) => ({year, period, periodName, value}));
  }
  return r;
}
// Gold's move after each playbook event, measured once from one-minute candles and then kept for good.
async function moves() {
  const kept = {...(old.moves?.v ?? {})}, H = 36e5;
  const {events} = JSON.parse(readFileSync(new URL('../playbooks.json', import.meta.url), 'utf8'));
  for (const e of [...events, ...(process.env.TEST_EVENT ? [{book: 'TEST', t: +process.env.TEST_EVENT}] : [])]) {
    const id = e.book + '-' + e.t, end = e.t + 4 * H;
    if (kept[id]?.done || now < e.t + 6e4 || now > e.t + 72 * H) continue;
    const r = await fetch('https://api.hyperliquid.xyz/info', {method: 'POST', headers: {'Content-Type': 'application/json'}, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({type: 'candleSnapshot', req: {coin: 'xyz:GOLD', interval: '1m', startTime: e.t - 30 * 6e4, endTime: end}})});
    if (!r.ok) throw Error('HTTP ' + r.status);
    const c = (await r.json()).filter(x => x.t + 6e4 <= +now), before = c.filter(x => x.t < e.t).at(-1), first = c.find(x => x.t == e.t);
    if (!before || !first) continue;
    const p0 = +before.c, m = {book: e.book, t: e.t, p0, range1: +(first.h - first.l).toFixed(1), done: +now > end};
    for (const n of [1, 5, 30, 60, 240]) if (+now >= e.t + n * 6e4) m['m' + n] = +(c.filter(x => x.t < e.t + n * 6e4).at(-1).c - p0).toFixed(1);
    kept[id] = m;
  }
  return kept;
}
// Spot gold is closed from Friday 17:00 to Sunday 18:00 and 17:00 to 18:00 daily, New York time.
const nyF = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hourCycle: 'h23', weekday: 'short', hour: '2-digit'});
const shut = t => { const p = Object.fromEntries(nyF.formatToParts(t).map(x => [x.type, x.value])), h = +p.hour; return p.weekday == 'Sat' || (p.weekday == 'Fri' && h >= 17) || (p.weekday == 'Sun' && h < 18) || h == 17; };

// Every headline of the last 3 days, rated by the fixed rules in intel.mjs, with what gold did afterwards.
async function intel() {
  const bbc = await Promise.allSettled(['world', 'business'].map(f => get(`https://feeds.bbci.co.uk/news/${f}/rss.xml`).then(rss)));
  const fresh = [...(out.wire?.v ?? []).map(x => ({...x, s: 'investingLive'})), ...(out.fed?.v ?? []).map(x => ({...x, s: 'Fed'})),
    ...bbc.flatMap(r => r.value ?? []).map(({title, link, t}) => ({title, link, t, s: 'BBC'}))];
  const seen = new Set, items = [], key = x => x.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70);
  for (const x of [...fresh, ...(old.intel?.v?.items ?? [])].sort((a, b) => b.t - a.t)) {
    if (x.t < now - 72 * 36e5 || x.t > +now + 6e5 || seen.has(key(x))) continue;
    const c = classify(x.title, x.s);
    if (!c || (x.s == 'BBC' && c.impact < 2)) continue;
    seen.add(key(x));
    items.push({title: x.title, link: x.link, t: x.t, s: x.s, ...c});
  }
  if (!items.length) throw Error('no headlines');
  const candles = async (interval, days) => {
    const r = await fetch('https://api.hyperliquid.xyz/info', {method: 'POST', headers: {'Content-Type': 'application/json'}, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({type: 'candleSnapshot', req: {coin: 'xyz:GOLD', interval, startTime: +now - days * 864e5}})});
    if (!r.ok) throw Error('gold candles HTTP ' + r.status);
    return (await r.json()).map(x => ({t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c}));
  };
  const [min, half, hour] = await Promise.all([candles('1m', 3.1), candles('30m', 30), candles('1h', 30)]), c = min.filter(x => x.t + 6e4 <= +now);
  const range = (from, m) => { const w = c.filter(x => x.t >= from && x.t < from + m * 6e4); return w.length ? Math.max(...w.map(x => x.h)) - Math.min(...w.map(x => x.l)) : null; };
  // "Normal" is the median range over the last 30 days at about the same New York hour, because gold is quieter in Asian hours.
  const H = t => +Object.fromEntries(nyF.formatToParts(t).map(x => [x.type, x.value])).hour;
  // m30 is a half hour's full range; m60 is the furthest an hour went from its start in one direction, which is what a zone on each side needs.
  const byHour = (list, size) => { const m = {}; for (const x of list) if (!shut(x.t) && x.h > x.l) (m[H(x.t)] ??= []).push(size(x)); return m; };
  const mh = byHour(half, x => x.h - x.l), m1 = byHour(hour, x => Math.max(x.h - x.o, x.o - x.l)), normal = (m, t) => { const h = H(t), a = [-1, 0, 1].flatMap(d => m[(h + d + 24) % 24] ?? []).sort((x, y) => x - y); return a.length ? +a[a.length >> 1].toFixed(1) : null; };
  const norm = {m30: normal(mh, +now), m60: normal(m1, +now)};
  for (const x of items.slice(0, 150)) {
    if (shut(x.t)) { x.closed = 1; continue; }
    const before = c.filter(k => k.t < Math.floor(x.t / 6e4) * 6e4).at(-1);
    if (!before || x.t - before.t > 3e5) continue;
    x.p0 = before.c;
    x.n30 = normal(mh, x.t); x.n60 = normal(m1, x.t);
    for (const m of [5, 30, 60]) if (+now >= x.t + m * 6e4) x['m' + m] = +(c.filter(k => k.t < x.t + (m - 1) * 6e4 + 6e4).at(-1).c - x.p0).toFixed(1);
    if (+now >= x.t + 18e5) x.r30 = +range(before.t + 6e4, 30)?.toFixed(1);
  }
  // 24 hour change of the euro and gold, for when the page itself cannot reach Hyperliquid
  let mk;
  try {
    const r = await fetch('https://api.hyperliquid.xyz/info', {method: 'POST', headers: {'Content-Type': 'application/json'}, signal: AbortSignal.timeout(30000), body: JSON.stringify({type: 'metaAndAssetCtxs', dex: 'xyz'})}), d = await r.json();
    mk = Object.fromEntries(['EUR', 'GOLD'].map(n => { const y = d[1][d[0].universe.findIndex(x => x.name == 'xyz:' + n)]; return [n, +((y.markPx / y.prevDayPx - 1) * 100).toFixed(3)]; }));
  } catch (e) { console.log('24 hour changes: ' + e.message); }
  return {norm, mk, items: items.slice(0, 150)};
}
async function run(name, f, everyMin = 0) {
  const o = old[name];
  if (o?.v && !o.err && now - o.at < everyMin * 6e4) { out[name] = o; return; }
  try { out[name] = {at: +now, v: await f()}; }
  catch (e) { out[name] = {...o, err: String(e.message).slice(0, 120)}; }
  console.log(name, out[name].err ? 'FAILED: ' + out[name].err : 'ok');
}
await Promise.all([run('treasury', treasury, 55), Promise.all([run('wire', wire), run('fed', fed)]).then(() => run('intel', intel)), run('bls', bls, 175),
  (async () => { await run('fedOdds', () => kalshi('KXFEDDECISION')); await wait(3000); await run('nfpOdds', () => kalshi('KXPAYROLLS'));
    for (const [k, s] of [['cpiOdds', 'KXCPI'], ['coreOdds', 'KXCPICORE'], ['cpiYoyOdds', 'KXCPIYOY']]) { await wait(4000); await run(k, () => kalshi(s)); } })(),
  run('moves', moves)]);
out.at = +now;
writeFileSync(newPath, JSON.stringify(out));
