// Fixed rules that sort a headline into a topic, a usual direction for gold and an impact level.
// No AI and no prediction: the same words always give the same answer, and unclear headlines stay "unclear".
// lean: 1 usually lifts gold, -1 usually weighs on it, 0 unclear. impact: 3 high, 2 medium, 1 low.

const has = (s, r) => r.test(s);
const ABROAD = /\b(canad\w*|u\.?k\.?|brit\w*|german\w*|french|france|ital\w*|spain|spanish|euro\s?zone|euro area|europe\w*|swiss|switzerland|japan\w*|tokyo|chin\w*|austral\w*|new zealand|nz|india\w*|korea\w*|mexic\w*|brazil\w*|swed\w*|norw\w*|turk\w*|singapore|ecb|boe|boj|rba|rbnz|snb|pboc|boc)\b/i;
const GOLD = /\b(gold|xau\S*|bullion)\b/i;

// "X vs Y expected" gives +1 above forecast, -1 below, 0 equal, null when there is no forecast in the headline.
export function surprise(t) {
  const N = '([-+\u2212]?\\$?[-+\u2212]?\\d[\\d,]*(?:\\.\\d+)?)\\s*([%kmb]|bn|mln|million|billion)?';
  const m = t.replace(/\u2212/g, '-').match(new RegExp(`${N}\\s*(?:v|vs\\.?|versus)\\s*${N}\\s*(expected|exp\\w*|est\\w*|forecast|consensus)`, 'i'));
  if (!m) return null;
  const mult = u => ({k: 1e3, m: 1e6, mln: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9})[(u ?? '').toLowerCase()] ?? 1;
  const n = (v, u) => parseFloat(v.replace(/[$,+]/g, '')) * mult(u), a = n(m[1], m[2] ?? m[4]), b = n(m[3], m[4] ?? m[2]);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.sign(a - b) : null;
}

const HAWK = /\b(hawkish|more hikes?|further hikes?|another hike|rate hikes?|hikes? rates?|raises? rates?|higher for longer|too high|more to do|not done|tighten\w*)\b/i;
const DOVE = /\b(dovish|rate cuts?|cuts? rates?|lower rates|pause|on hold|easing|ease policy|no rush)\b/i;
const tone = t => has(t, HAWK) == has(t, DOVE) ? 0 : has(t, HAWK) ? -1 : 1;
const FADE = /\b(fad\w+|fall\w*|fell|drop\w*|eas\w+|trim\w*|pare\w*|slip\w*|shrink\w*|lower|unwind\w*|reduc\w+)\b/i;

// US data: a stronger economy or hotter prices usually mean higher rates, which weigh on gold.
const DATA = [
  ['Payrolls (NFP)', 3, /\b(non-?farm|nfp|payrolls?|us jobs report)\b/i, 1, 'NFP'],
  ['US CPI inflation', 3, /\b(core )?cpi\b|consumer price/i, 1, 'CPI'],
  ['US PCE inflation', 3, /\bpce\b/i, 1],
  ['US unemployment', 3, /\bunemployment rate\b/i, -1, 'NFP'],
  ['US jobless claims', 2, /\b(jobless|unemployment|initial|continuing) claims\b/i, -1],
  ['US producer prices', 2, /\bppi\b|producer price/i, 1],
  ['US retail sales', 2, /\bretail sales\b/i, 1],
  ['US GDP', 2, /\bgdp\b/i, 1],
  ['US ISM or PMI survey', 2, /\bism\b|\bpmi\b/i, 1],
  ['US job openings', 2, /\bjolts\b|job openings/i, 1],
  ['ADP private hiring', 2, /\badp\b/i, 1],
  ['US consumer mood', 2, /\b(michigan|umich|consumer (sentiment|confidence))\b/i, 1],
  ['US regional survey', 1, /\b(dallas|philly|philadelphia|richmond|kansas city|empire|chicago)\b.*\b(fed|index|pmi|manufacturing)\b/i, 1],
  ['US trade balance', 1, /\btrade balance\b/i, 0],
  ['US housing or factory data', 1, /\b(housing|home (sales|price)|building permits|durable goods|factory orders|industrial production|wholesale|inventor\w+|construction)\b/i, 1],
];

export function classify(title, source = '') {
  const t = title, out = (topic, impact, lean, why, book) => ({topic, impact, lean, why, ...(book ? {book} : {})});
  const abroad = has(t, ABROAD) && !/\bU\.?S\.?\b/.test(t);

  if (/\b(central bank|pboc|people's bank)\b.*\bgold\b|\bgold (reserves|buying|purchases)\b/i.test(t))
    return /\b(sells?|sold|cuts?|reduc\w+|pause[sd]?|halts?)\b/i.test(t) ? out('Central bank gold', 2, -1, 'Less central bank buying removes a steady buyer.') : out('Central bank gold', 2, 1, 'Central bank buying is steady demand for gold.');

  if (/\b(fomc|fed(eral reserve)?)\b.*\bminutes\b|\bminutes\b.*\b(fomc|fed)\b/i.test(t))
    return out('Fed minutes', 1, tone(t), 'They describe an old meeting. In 2026 the first minute moved gold only about $5.', 'MINUTES');
  if (/\b(fomc|fed|federal reserve)\b.*\b(decision|holds?|hikes?|raises?|cuts?|leaves?|statement|dot plot|dots)\b/i.test(t) && !/\b(fed's|odds|pricing|bets?|expected to|expects?|expectations|dallas|philly|richmond|kansas|capital|bank(s|ing)?)\b/i.test(t))
    return out('Fed decision', 3, /as expected|in line|widely expected/i.test(t) ? 0 : tone(t), 'Rates drive gold most. The surprise against what was priced in matters, and the press conference can reverse it.', 'FED');
  if (/\b(warsh|powell|fed chair)\b/i.test(t))
    return out('Fed chair', 3, tone(t), 'The chair can shift rate bets. Hints of higher rates usually weigh on gold, softer hints lift it.', 'FED');
  if (/\bfed's\b|\bfed (governor|president|speak\w*|official)|^speech:/i.test(t))
    return out('Fed speaker', source == 'Fed' ? 1 : 2, tone(t), 'One vote among many. It matters most if it changes hike odds.', 'FED');
  if (/\b(rate (hike|cut)|fed)\b.*\b(odds|pricing|priced|bets?|probability)\b|\b(odds|pricing|bets?)\b.*\b(rate (hike|cut)|fed)\b/i.test(t))
    return out('Fed odds', 2, has(t, FADE) ? -tone(t) + 0 : tone(t), 'Rising hike odds usually lift yields and weigh on gold. Falling odds do the reverse.', 'FED');

  if (!abroad && !/\b(oil|crude|gasoline|distillates?)\b/i.test(t)) for (const [topic, impact, re, pol, book] of DATA) if (has(t, re)) {
    const s = surprise(t);
    if (s === null) return out(topic, impact, 0, 'No forecast in the headline, so the surprise is unknown. Gold reacts to the gap from the forecast.', book);
    if (s === 0) return out(topic, impact, 0, 'In line with the forecast, so there is little new for gold.', book);
    if (!pol) return out(topic, impact, 0, 'It rarely changes what the Fed does, so the effect on gold is usually small.', book);
    const lean = -s * pol;
    return out(topic, impact, lean, lean < 0 ? 'Stronger or hotter than forecast. That supports higher US rates, which usually weighs on gold.' : 'Weaker or cooler than forecast. That eases pressure for higher US rates, which usually helps gold.', book);
  }

  if (/\b(ceasefire|cease-fire|truce|peace (deal|talks|plan)|de-?escalat\w*|withdraws? troops)\b/i.test(t) && !/\btrade\b/i.test(t))
    return /\b(strikes?|attack\w*|kill\w*|deadly|violat\w*|break\w*|broken?|collaps\w*|reject\w*|fail\w*|before|ahead of)\b/i.test(t)
      ? out('War and tension', 2, 0, 'Fighting and a truce in one headline. The effect on gold depends on whether the truce holds.')
      : out('War and tension easing', 2, -1, 'Less fear means less safe-haven buying.');
  if (/\b(war|wars|air ?strikes?|strikes? (on|against|in)|strikes were|strikes?(?= (kill|hit))|combat|tankers? (hit|struck|attacked)|missiles?|invasion|invades?|nuclear|troops|bomb\w*|military action|attack on|attacks? (iran|israel|cuba|taiwan|ukraine|russia)|escalat\w*|houthi|hezbollah)\b/i.test(t) && !/\b(price|trade|bidding) war|executes|protest|funeral|car makers|anniversary|debris|film|book\b/i.test(t)) {
    const big = /\b(us|u\.s\.|trump|america\w*|china|taiwan|iran|nato|nuclear|oil|hormuz)\b/i.test(t);
    return out('War and tension', big ? 3 : 2, 1, 'Fear usually brings safe-haven buying. It can flip when oil, yields and the dollar jump too, as in March 2026.');
  }
  if (/\b(tariffs?|trade (war|truce|deal|talks)|sanctions?|export (ban|controls?|limits?)|chip curbs|rare earths?)\b/i.test(t))
    return /\b(deal|truce|extend\w*|agree\w*|delay\w*|suspend\w*|lift\w*|remove\w*)\b/i.test(t) ? out('Trade tension easing', 2, -1, 'Calmer trade ties reduce safe-haven demand.') : out('Trade tension', 2, 1, 'Trade fights raise fear and can hurt the dollar, which usually helps gold.');
  if (/\b(government shutdown|debt ceiling|downgrade[sd]?.*\b(us|u\.s\.|credit)|bank (failure|run|collapse)|default)\b/i.test(t))
    return out('US financial stress', 2, 1, 'Doubt about US finances usually sends money to gold.');

  if (/\b(auction)\b/i.test(t) && /\b(treasury|note|bond|year|yr)\b/i.test(t))
    return out('US bond auction', 1, /\b(weak|tail\w*|soft|poor)\b/i.test(t) ? -1 : /\b(strong|solid|robust)\b/i.test(t) ? 1 : 0, 'Weak demand pushes yields up, which weighs on gold. Strong demand does the reverse.');
  const up = /\b(ris\w+|rose|climb\w*|jump\w*|surg\w*|gain\w*|higher|strength\w*|firm\w*|rall\w+|high|soar\w*)\b/i, dn = /\b(fall\w*|fell|drop\w*|slid\w*|slip\w*|lower|weak\w*|declin\w*|retreat\w*|sink\w*|tumbl\w*|low)\b/i;
  const word = r => { const m = t.match(new RegExp(`\\b(?:${r})\\b[^,.;:]{0,28}`, 'i'))?.[0] ?? '', a = m.search(up), b = m.search(dn); return a < 0 && b < 0 ? 0 : b < 0 || (a >= 0 && a < b) ? 1 : -1; }; // first direction word after the subject
  if (/\b(yields?|treasur(y|ies))\b/i.test(t) && !/secretary|department/i.test(t))
    return out('US yields', 2, -word('yields?|treasury yields?') + 0, 'Gold pays no interest, so higher yields usually weigh on it and lower yields help.');
  if (/\b(us dollar|u\.s\. dollar|dollar|dxy|greenback)\b/i.test(t) && !/australian|canadian|aussie|kiwi/i.test(t))
    return out('US dollar', 2, -word('us dollar|dollar|dxy|greenback') + 0, 'A stronger dollar makes gold dearer for other buyers, so they often move opposite ways.');
  if (has(t, GOLD))
    return out('Gold market', 1, 0, 'This is about gold itself. It describes a move and is not a new cause.');
  if (/\b(oil|crude|brent|wti|opec)\b/i.test(t))
    return out('Oil', 1, 0, 'Oil pulls gold both ways: inflation fear helps, but higher yields hurt.');
  if (/\b(ecb|boj|bank of japan|boe|bank of england|rba|rbnz|snb|pboc|boc)\b/i.test(t))
    return out('Other central banks', 1, 0, 'It reaches gold mostly through the dollar.');
  if (/\b(eur\/?usd|gbp\/?usd|usd\/?[a-z]{3}|euro|yen|pound|sterling)\b/i.test(t))
    return out('Currencies', 1, 0, 'It matters to gold only if the whole dollar moves.');
  if (/\b(stocks?|s&p|nasdaq|wall street|dow)\b/i.test(t))
    return out('Stocks', 1, 0, 'Sharp sell-offs can lift gold as a haven, or sink it when traders raise cash.');
  return null;
}
