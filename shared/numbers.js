// Hindi / Hinglish / English number-word handling.
// Converts spoken number phrases ("do hazaar paanch sau", "डेढ़ सौ", "800")
// into numeric tokens so the parser can work on plain values.

const DEVANAGARI_DIGITS = '०१२३४५६७८९';

// Devanagari letters with a nukta (ज़, ड़) can arrive in two Unicode forms; NFC makes them match.
export const nfc = (s) => String(s).normalize('NFC');
function nfcKeys(obj) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [nfc(k), v]));
}

export const NUMBER_WORDS = nfcKeys({
  // Romanised Hindi
  ek: 1, ik: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, paach: 5,
  chhe: 6, chhah: 6, che: 6, chah: 6, chheh: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9,
  das: 10, dus: 10, gyarah: 11, gyara: 11, barah: 12, baarah: 12, barha: 12, terah: 13, tera: 13,
  chaudah: 14, chouda: 14, pandrah: 15, pandra: 15, solah: 16, sola: 16, satrah: 17, satra: 17,
  atharah: 18, athara: 18, unnees: 19, unnis: 19, bees: 20, bis: 20, ikkis: 21, ikkees: 21,
  baais: 22, bais: 22, teis: 23, tees: 30, tis: 30, chaubis: 24, chaubees: 24, pachchees: 25,
  pachis: 25, pachees: 25, chalis: 40, chaalis: 40, pachaas: 50, pachas: 50, saath: 60, sath: 60,
  sattar: 70, assi: 80, nabbe: 90, nabbey: 90,
  // Devanagari
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6, 'छे': 6,
  'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'ग्यारह': 11, 'बारह': 12, 'तेरह': 13, 'चौदह': 14,
  'पंद्रह': 15, 'पन्द्रह': 15, 'सोलह': 16, 'सत्रह': 17, 'अठारह': 18, 'उन्नीस': 19, 'बीस': 20,
  'इक्कीस': 21, 'बाईस': 22, 'तेईस': 23, 'चौबीस': 24, 'पच्चीस': 25, 'तीस': 30, 'चालीस': 40,
  'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
});

// Words that are numbers but also common Hinglish words ("paisa do" = "give money").
// They only count as numbers when followed by a unit or another number word.
const AMBIGUOUS = new Set(['do', 'sat', 'tin', 'che', 'das', 'ath', 'sath', 'tera', 'bis', 'ik', 'tis']);

export const MULTIPLIERS = nfcKeys({
  sau: 100, so: 100, 'सौ': 100, hundred: 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, hajaar: 1000, 'हज़ार': 1000, 'हजार': 1000, thousand: 1000, k: 1000,
  lakh: 100000, lac: 100000, 'लाख': 100000,
});

// Standalone fractions: "dedh sau" = 150, "dhai hazaar" = 2500
const FRACTIONS = nfcKeys({ dedh: 1.5, dhed: 1.5, 'डेढ़': 1.5, 'डेढ': 1.5, dhai: 2.5, dhaai: 2.5, 'ढाई': 2.5 });
// Prefix adders: "saadhe teen sau" = 350, "sava do hazaar" = 2250
const PREFIX_ADD = nfcKeys({ saadhe: 0.5, sadhe: 0.5, 'साढ़े': 0.5, 'साढे': 0.5, sava: 0.25, sawa: 0.25, 'सवा': 0.25 });

// Unit-ish words after which an ambiguous word like "do" is clearly a number.
export const NUMBER_FOLLOWERS = new Set([
  'din', 'dino', 'dinon', 'day', 'days', 'दिन', 'दिनों', 'rupaye', 'rupay', 'rupaiye', 'rupees',
  'rupee', 'rupya', 'rupaya', 'rs', 'रुपये', 'रुपए', 'रुपया', 'hafte', 'hafta', 'week', 'weeks',
  'हफ्ते', 'हफ़्ते', 'mahine', 'mahina', 'month', 'months', 'महीने', 'tarikh', 'तारीख', 'baje', 'बजे',
  'ghante', 'घंटे', ...Object.keys(MULTIPLIERS),
].map(nfc));

export function normaliseText(text) {
  let t = String(text || '').normalize('NFC').toLowerCase();
  t = t.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  t = t.replace(/(\d),(\d)/g, '$1$2'); // 1,200 -> 1200
  t = t.replace(/₹\s*/g, ' rs ');
  t = t.replace(/\brs\.?/g, ' rs ');
  t = t.replace(/(\d+(?:\.\d+)?)\s*(k)\b/g, '$1 hazaar');
  t = t.replace(/(\d)([a-zऀ-ॿ])/g, '$1 $2'); // 800rupaye -> 800 rupaye
  t = t.replace(/(\d+)(st|nd|rd|th)\b/g, '$1');
  return t;
}

// Split into word tokens and clause separators.
export function tokenize(text) {
  const t = normaliseText(text);
  const tokens = [];
  const re = /(\d+(?:\.\d+)?)|([a-zऀ-ॣ०-ॿ‌‍]+)|([.।॥!?;\n])|(,)/g;
  let m;
  while ((m = re.exec(t))) {
    if (m[1]) tokens.push({ type: 'num', value: Number(m[1]), raw: m[1] });
    else if (m[2]) tokens.push({ type: 'word', value: m[2], raw: m[2] });
    else if (m[3] || m[4]) tokens.push({ type: 'sep', value: m[0], raw: m[0] });
  }
  return tokens;
}

function wordNumber(tok, next) {
  if (tok.type === 'num') return { kind: 'num', value: tok.value };
  if (tok.type !== 'word') return null;
  const w = tok.value;
  if (w in PREFIX_ADD) return { kind: 'prefix', value: PREFIX_ADD[w] };
  if (w in FRACTIONS) return { kind: 'num', value: FRACTIONS[w] };
  if (w in MULTIPLIERS && w !== 'k' && w !== 'so') return { kind: 'mult', value: MULTIPLIERS[w] };
  if (w === 'so' && next && next.type === 'num') return null;
  if (w in NUMBER_WORDS) {
    if (AMBIGUOUS.has(w)) {
      const nx = next && next.type === 'word' ? next.value : null;
      const isNum = (nx && (NUMBER_FOLLOWERS.has(nx) || nx in NUMBER_WORDS)) || (next && next.type === 'num');
      if (!isNum) return null;
    }
    return { kind: 'num', value: NUMBER_WORDS[w] };
  }
  return null;
}

// Collapse number phrases into single numeric tokens.
export function collapseNumbers(tokens) {
  const out = [];
  let total = 0;
  let cur = 0;
  let has = false;
  let pendingAdd = 0;
  const flush = () => {
    if (has) out.push({ type: 'num', value: Math.round((total + cur) * 100) / 100, raw: 'number' });
    total = 0; cur = 0; has = false; pendingAdd = 0;
  };
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const n = wordNumber(tok, tokens[i + 1]);
    if (n && n.kind === 'prefix') { flush(); pendingAdd = n.value; continue; }
    if (n && n.kind === 'num') {
      if (has && cur !== 0 && tok.type === 'num' && cur >= 1) { flush(); }
      cur += n.value + pendingAdd; pendingAdd = 0; has = true; continue;
    }
    if (n && n.kind === 'mult' && has) {
      cur = (cur || 1) * n.value;
      if (n.value >= 1000) { total += cur; cur = 0; }
      continue;
    }
    // "do hazaar aur paanch sau": skip "aur"/"और" when it joins two number parts
    if (has && tok.type === 'word' && (tok.value === 'aur' || tok.value === 'और')) {
      const nx = tokens[i + 1];
      if (nx && wordNumber(nx, tokens[i + 2]) && total > 0) continue;
    }
    flush();
    out.push(tok);
  }
  flush();
  return out;
}
