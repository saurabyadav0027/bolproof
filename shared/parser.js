// Rule-based parser that turns a worker's spoken statement (Hindi, Hinglish or
// English) into a structured employment commitment. Runs in the browser (works
// offline) and on the server. No API keys needed. Every field it fills is only
// a suggestion: the worker reviews and corrects it before saving.

import { tokenize, collapseNumbers, nfc } from './numbers.js';
import { toISODate, addDays } from './dates.js';

export { toISODate };

const has = (set, w) => set.has(w);
const S = (arr) => new Set(arr.map(nfc));

const DAY_UNITS = S(['din', 'dino', 'dinon', 'day', 'days', 'दिन', 'दिनों', 'दिनो', 'dihadi', 'दिहाड़ी']);
const WEEK_UNITS = S(['hafte', 'hafta', 'haftey', 'week', 'weeks', 'हफ्ते', 'हफ़्ते', 'हफ्ता', 'हफ़्ता']);
const MONTH_UNITS = S(['mahine', 'mahina', 'month', 'months', 'महीने', 'महीना']);
const MONEY_UNITS = S(['rs', 'rupaye', 'rupay', 'rupaiye', 'rupees', 'rupee', 'rupya', 'rupaya', 'rupye', 'rupiya',
  'रुपये', 'रुपए', 'रुपया', 'रूपये', 'रूपए', 'रु', 'inr', 'paise', 'paisa', 'पैसे']);
const PER_DAY = S(['roz', 'rozana', 'roj', 'roza', 'daily', 'per', 'pratidin', 'prati', 'har', 'dihadi',
  'रोज़', 'रोज', 'रोज़ाना', 'रोजाना', 'प्रतिदिन', 'प्रति', 'हर', 'दिहाड़ी', 'दिहाडी', 'mazdoori', 'मजदूरी', 'मज़दूरी']);
const PAID = S(['mila', 'mile', 'mili', 'milaa', 'diya', 'diye', 'diyе', 'di', 'paid', 'received', 'got', 'gave',
  'मिला', 'मिले', 'मिली', 'दिया', 'दिए', 'दिये', 'दी', 'चुकाया', 'chukaya', 'advance', 'एडवांस', 'pay', 'payment']);
const PENDING = S(['baaki', 'baki', 'bacha', 'bache', 'pending', 'outstanding', 'bakaya', 'udhaar', 'udhar',
  'बाकी', 'बाक़ी', 'बचा', 'बचे', 'बकाया', 'उधार']);
const NEGATION = S(['nahi', 'nahin', 'nhi', 'na', 'not', 'नहीं', 'नही', 'ना']);
const ONLY = S(['sirf', 'bas', 'keval', 'only', 'सिर्फ', 'सिर्फ़', 'बस', 'केवल']);
const TOTAL = S(['kul', 'total', 'poora', 'pura', 'poore', 'pure', 'कुल', 'पूरा', 'पूरे', 'theka', 'ठेका', 'contract']);
const FUTURE = S(['denge', 'dega', 'degi', 'dene', 'dunga', 'milega', 'milenge', 'milegi', 'vaada', 'vada', 'wada',
  'waada', 'promise', 'promised', 'tak', 'will', 'देंगे', 'देगा', 'देगी', 'देने', 'मिलेगा', 'मिलेंगे', 'मिलेगी',
  'वादा', 'तक', 'kaha', 'bola', 'कहा', 'बोला']);
const WORK = S(['kaam', 'kam', 'kiya', 'work', 'worked', 'kaari', 'काम', 'किया', 'duty', 'naukri', 'नौकरी']);
const SPLIT_WORDS = S(['lekin', 'magar', 'but', 'parantu', 'phir', 'fir', 'aur', 'and', 'लेकिन', 'मगर', 'परंतु',
  'फिर', 'और', 'kintu']);
const AFTER_WORDS = S(['mein', 'me', 'main', 'baad', 'andar', 'में', 'बाद', 'अंदर', 'later', 'within']);

const STOPWORDS = S(['maine', 'main', 'mai', 'mein', 'humne', 'hum', 'ham', 'ne', 'ka', 'ki', 'ke', 'se', 'ko',
  'mera', 'meri', 'mere', 'aaj', 'kal', 'sirf', 'bas', 'unhone', 'unhonne', 'aur', 'i', 'the', 'for', 'at', 'with',
  'my', 'was', 'is', 'ye', 'yeh', 'wo', 'woh', 'kiya', 'kaam', 'maine', 'mujhe', 'hai', 'tha', 'thi', 'pe', 'par',
  'मैंने', 'मैं', 'हमने', 'ने', 'का', 'की', 'के', 'से', 'को', 'मेरा', 'मेरी', 'आज', 'कल', 'उन्होंने', 'और',
  'मुझे', 'है', 'था', 'थी', 'पर', 'काम', 'किया', 'में', 'ने', 'did', 'worked', 'work', 'i']);
const HONORIFICS = S(['ji', 'sahab', 'saheb', 'sir', 'seth', 'bhai', 'madam', 'didi', 'bhaiya', 'uncle', 'aunty',
  'जी', 'साहब', 'सेठ', 'भाई', 'मैडम', 'दीदी', 'भैया']);
const EMPLOYER_TITLES = S(['thekedar', 'theekedar', 'contractor', 'malik', 'maalik', 'seth', 'employer', 'owner',
  'ठेकेदार', 'मालिक', 'सेठ']);

// Phrases after a name that mark the employer: "<name> ke yahan", "<name> के लिए", "<name> ki site"
const EMPLOYER_MARKERS = ([
  ['ke', 'yahan'], ['ke', 'yaha'], ['ke', 'yahaan'], ['ke', 'yha'], ['ke', 'ghar'], ['ke', 'liye'], ['ke', 'lie'],
  ['ke', 'site'], ['ki', 'site'], ['ke', 'paas'], ['ke', 'pas'], ['ke', 'saath'], ['ke', 'sath'], ['ki', 'dukaan'],
  ['ki', 'dukan'], ['ke', 'garage'],
  ['के', 'यहाँ'], ['के', 'यहां'], ['के', 'यहा'], ['के', 'घर'], ['के', 'लिए'], ['के', 'लिये'], ['के', 'साथ'],
  ['के', 'पास'], ['की', 'साइट'], ['की', 'दुकान'],
]).map(([a, b]) => [nfc(a), nfc(b)]);

const WORK_TYPES = [
  { label: 'Construction / निर्माण', words: ['construction', 'mazdoor', 'majdoor', 'mistri', 'mistry', 'site', 'chinai',
    'beldar', 'building', 'मजदूर', 'मज़दूर', 'मिस्त्री', 'निर्माण', 'चिनाई', 'साइट', 'बेलदार'] },
  { label: 'Domestic help / घरेलू काम', words: ['safai', 'jhadu', 'pocha', 'bartan', 'khana', 'cooking', 'maid',
    'cook', 'gharelu', 'सफाई', 'झाड़ू', 'पोछा', 'बर्तन', 'खाना', 'घरेलू'] },
  { label: 'Plumber / प्लंबर', words: ['plumber', 'plumbing', 'nal', 'pipe', 'प्लंबर', 'नल', 'पाइप'] },
  { label: 'Electrician / इलेक्ट्रीशियन', words: ['electrician', 'bijli', 'wiring', 'light', 'इलेक्ट्रीशियन', 'बिजली',
    'वायरिंग'] },
  { label: 'Mechanic / मैकेनिक', words: ['mechanic', 'gaadi', 'garage', 'bike', 'मैकेनिक', 'गाड़ी', 'गैराज'] },
  { label: 'Painter / पेंटर', words: ['painter', 'paint', 'putai', 'rang', 'पेंटर', 'पेंट', 'पुताई'] },
  { label: 'Carpenter / बढ़ई', words: ['carpenter', 'badhai', 'furniture', 'बढ़ई', 'फर्नीचर'] },
  { label: 'Driver / ड्राइवर', words: ['driver', 'driving', 'ड्राइवर'] },
];

const WEEKDAYS = [
  [0, ['ravivar', 'raviwar', 'itvaar', 'itwar', 'sunday', 'रविवार', 'इतवार']],
  [1, ['somvar', 'somwar', 'monday', 'सोमवार']],
  [2, ['mangalvar', 'mangalwar', 'tuesday', 'मंगलवार']],
  [3, ['budhvar', 'budhwar', 'wednesday', 'बुधवार']],
  [4, ['guruvar', 'guruwar', 'brihaspativar', 'thursday', 'गुरुवार', 'बृहस्पतिवार']],
  [5, ['shukravar', 'shukrawar', 'friday', 'शुक्रवार']],
  [6, ['shanivar', 'shaniwar', 'saturday', 'शनिवार']],
];
const WEEKDAY_MAP = new Map(WEEKDAYS.flatMap(([d, ws]) => ws.map((w) => [nfc(w), d])));

const words = (clause) => clause.filter((t) => t.type === 'word').map((t) => t.value);
const clauseHas = (clause, set) => clause.some((t) => t.type === 'word' && set.has(t.value));

function splitClauses(tokens) {
  const clauses = [[]];
  for (const t of tokens) {
    if (t.type === 'sep' || (t.type === 'word' && SPLIT_WORDS.has(t.value))) {
      if (clauses[clauses.length - 1].length) clauses.push([]);
    } else clauses[clauses.length - 1].push(t);
  }
  return clauses.filter((c) => c.length);
}

function titleCase(s) {
  return s.replace(/\b([a-z])/g, (c) => c.toUpperCase());
}

function findEmployer(tokens) {
  const w = tokens.map((t) => (t.type === 'word' ? t.value : null));
  const pickBefore = (idx) => {
    const name = [];
    for (let j = idx - 1; j >= 0 && name.length < 3; j--) {
      const v = w[j];
      if (!v) break;
      if (STOPWORDS.has(v) && !HONORIFICS.has(v)) break;
      name.unshift(v);
    }
    // Need at least one non-honorific word
    while (name.length > 1 && EMPLOYER_TITLES.has(name[0])) name.shift();
    if (!name.some((n) => !HONORIFICS.has(n) && !EMPLOYER_TITLES.has(n))) return null;
    return name.join(' ');
  };
  // 1) "<name> ke yahan" style
  for (let i = 1; i < w.length; i++) {
    for (const [a, b] of EMPLOYER_MARKERS) {
      if (w[i] === a && w[i + 1] === b) {
        const n = pickBefore(i);
        if (n) return n;
      }
    }
  }
  // 2) "thekedar Ramesh" / "malik Gupta ji"
  for (let i = 0; i < w.length - 1; i++) {
    if (w[i] && EMPLOYER_TITLES.has(w[i]) && w[i + 1] && !STOPWORDS.has(w[i + 1])) {
      const parts = [w[i + 1]];
      if (w[i + 2] && HONORIFICS.has(w[i + 2])) parts.push(w[i + 2]);
      return parts.join(' ');
    }
  }
  // 3) "<name> ji ne ... diya"
  for (let i = 1; i < w.length; i++) {
    if ((w[i] === 'ne' || w[i] === 'ने') && w[i - 1] && HONORIFICS.has(w[i - 1])) {
      const n = pickBefore(i);
      if (n) return n;
    }
  }
  // 4) English: "worked for Verma", "working at Mehta's"
  for (let i = 0; i < w.length - 1; i++) {
    if ((w[i] === 'for' || w[i] === 'at') && w[i + 1] && !STOPWORDS.has(w[i + 1]) && !MONEY_UNITS.has(w[i + 1])
      && !PER_DAY.has(w[i + 1]) && tokens[i + 1].type === 'word' && /^[a-z]+$/.test(w[i + 1])) {
      return w[i + 1];
    }
  }
  return null;
}

function findWorkType(tokens) {
  const ws = new Set(words(tokens));
  for (const wt of WORK_TYPES) if (wt.words.some((x) => ws.has(nfc(x)))) return wt.label;
  return null;
}

function findPromisedDate(clauses, now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const clause of clauses) {
    if (!clauseHas(clause, FUTURE)) continue;
    const ws = words(clause);
    for (let i = 0; i < clause.length; i++) {
      const t = clause[i];
      const nx = clause[i + 1];
      const nx2 = clause[i + 2];
      if (t.type === 'num' && nx && nx.type === 'word') {
        const after = nx2 && nx2.type === 'word' && AFTER_WORDS.has(nx2.value);
        if (DAY_UNITS.has(nx.value) && after) return toISODate(addDays(today, t.value));
        if (WEEK_UNITS.has(nx.value)) return toISODate(addDays(today, 7 * t.value));
        if (MONTH_UNITS.has(nx.value) && after) return toISODate(addDays(today, 30 * t.value));
        if ((nx.value === 'tarikh' || nx.value === 'तारीख' || nx.value === 'date') && t.value >= 1 && t.value <= 31) {
          return dayOfMonth(today, t.value);
        }
      }
      if (t.type === 'word' && (t.value === 'tarikh' || t.value === 'तारीख' || t.value === 'date') && nx && nx.type === 'num'
        && nx.value >= 1 && nx.value <= 31) {
        return dayOfMonth(today, nx.value);
      }
    }
    if (ws.includes('parson') || ws.includes('parso') || ws.includes('परसों')) return toISODate(addDays(today, 2));
    if (ws.includes('kal') || ws.includes('कल') || ws.includes('tomorrow')) return toISODate(addDays(today, 1));
    for (const w of ws) {
      if (WEEKDAY_MAP.has(w)) {
        const target = WEEKDAY_MAP.get(w);
        let diff = (target - today.getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        return toISODate(addDays(today, diff));
      }
    }
    const next = ws.some((w) => ['agle', 'agla', 'agli', 'next', 'अगले', 'अगला', 'अगली'].includes(w));
    if (next && ws.some((w) => WEEK_UNITS.has(w))) return toISODate(addDays(today, 7));
    if (next && ws.some((w) => MONTH_UNITS.has(w))) return toISODate(new Date(today.getFullYear(), today.getMonth() + 1, 1));
    if (ws.some((w) => ['end', 'aakhir', 'akhir', 'आखिर', 'अंत', 'last'].includes(w)) && ws.some((w) => MONTH_UNITS.has(w))) {
      return toISODate(new Date(today.getFullYear(), today.getMonth() + 1, 0));
    }
    if (ws.includes('aaj') || ws.includes('आज') || ws.includes('today')) return toISODate(today);
  }
  return null;
}

function dayOfMonth(today, n) {
  let d = new Date(today.getFullYear(), today.getMonth(), n);
  if (d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, n);
  return toISODate(d);
}

/**
 * Parse a spoken statement.
 * @param {string} text
 * @param {{now?: Date}} opts
 */
export function parseStatement(text, opts = {}) {
  const now = opts.now || new Date();
  const tokens = collapseNumbers(tokenizeSafe(text));
  const clauses = splitClauses(tokens);

  let daysWorked = null;
  let dailyWage = null;
  let totalAgreed = null;
  let statedOutstanding = null;
  let paidDays = 0;
  const payments = [];
  const unclassified = [];
  const notes = [];

  for (const clause of clauses) {
    const paidClause = clauseHas(clause, PAID) && !clauseHas(clause, NEGATION);
    const pendingClause = clauseHas(clause, PENDING);
    const futureClause = clauseHas(clause, FUTURE);
    const perDayClause = clauseHas(clause, PER_DAY);
    const totalClause = clauseHas(clause, TOTAL);

    for (let i = 0; i < clause.length; i++) {
      const t = clause[i];
      if (t.type !== 'num') continue;
      const nx = clause[i + 1];
      const nx2 = clause[i + 2];
      const prev = clause[i - 1];
      const nxw = nx && nx.type === 'word' ? nx.value : null;
      const nx2w = nx2 && nx2.type === 'word' ? nx2.value : null;
      const prevw = prev && prev.type === 'word' ? prev.value : null;

      // ---- Days: "12 din"
      if (nxw && DAY_UNITS.has(nxw) && nxw !== 'dihadi' && nxw !== 'दिहाड़ी') {
        if (nx2w && AFTER_WORDS.has(nx2w) && futureClause) continue; // "10 din mein denge" = date
        if (paidClause && !pendingClause) {
          paidDays += t.value; // "5 din ka paisa mila"
        } else if (pendingClause && !clauseHas(clause, WORK)) {
          notes.push(`${t.value} din ka paisa baaki bataya`);
        } else if (daysWorked == null) {
          daysWorked = t.value;
        }
        continue;
      }
      if (nxw && (WEEK_UNITS.has(nxw) || MONTH_UNITS.has(nxw))) {
        if (!futureClause && daysWorked == null && clauseHas(clause, WORK)) {
          daysWorked = WEEK_UNITS.has(nxw) ? t.value * 7 : t.value * 30;
          notes.push('Hafte/mahine ko dinon mein badla gaya — kripya jaanch lein');
        }
        continue;
      }
      if (nxw && ['tarikh', 'तारीख', 'date', 'baje', 'बजे', 'ghante', 'घंटे', 'hours'].includes(nxw)) continue;
      if (prevw && ['tarikh', 'तारीख', 'date'].includes(prevw)) continue;

      // ---- Money
      const moneyAfter = nxw && MONEY_UNITS.has(nxw);
      const moneyBefore = prevw && MONEY_UNITS.has(prevw);
      const perDayBefore = prevw && PER_DAY.has(prevw);
      const isMoney = moneyAfter || moneyBefore || perDayBefore || t.value >= 100;
      if (!isMoney) continue;

      // Per-day marker right next to the amount: "800 rupaye roz", "800 din ka", "roz ke 800"
      const afterUnit = moneyAfter ? nx2w : nxw;
      const afterUnit2 = moneyAfter ? clause[i + 3] : nx2;
      const perDayNear = perDayBefore
        || (afterUnit && PER_DAY.has(afterUnit))
        || (afterUnit && DAY_UNITS.has(afterUnit) && afterUnit2 && afterUnit2.type === 'word'
          && ['ka', 'ke', 'ki', 'का', 'के', 'की'].includes(afterUnit2.value))
        || (prevw && ['ka', 'ke', 'का', 'के'].includes(prevw) && clause[i - 2] && clause[i - 2].type === 'word'
          && (PER_DAY.has(clause[i - 2].value) || DAY_UNITS.has(clause[i - 2].value)));

      if (perDayNear && !paidClause) { if (dailyWage == null) dailyWage = t.value; continue; }
      if (pendingClause && !paidClause) { statedOutstanding = t.value; continue; }
      if (paidClause) { payments.push(t.value); continue; }
      if (totalClause) { totalAgreed = t.value; continue; }
      if (perDayClause && dailyWage == null) { dailyWage = t.value; continue; }
      unclassified.push(t.value);
    }
  }

  // Leftover amounts: first becomes the daily wage if we have days but no wage.
  for (const v of unclassified) {
    if (dailyWage == null && daysWorked != null && v <= 5000) { dailyWage = v; notes.push('Rakam ko dihadi maana gaya — kripya jaanch lein'); }
    else if (totalAgreed == null && v > 5000) { totalAgreed = v; notes.push('Rakam ko kul tay rakam maana gaya — kripya jaanch lein'); }
    else notes.push(`Rakam ₹${v} samajh nahi aayi`);
  }

  let amountPaid = payments.reduce((a, b) => a + b, 0);
  if (paidDays && dailyWage) amountPaid += paidDays * dailyWage;
  if (paidDays && !dailyWage) notes.push(`${paidDays} din ka paisa mila, par dihadi nahi pata`);

  const total = totalAgreed != null ? totalAgreed : (daysWorked != null && dailyWage != null ? daysWorked * dailyWage : null);
  if (statedOutstanding != null && total != null && amountPaid === 0 && statedOutstanding < total) {
    amountPaid = total - statedOutstanding; // "kul 9600 mein se 5600 baaki hai"
  }
  const outstanding = total != null ? Math.max(total - amountPaid, 0) : statedOutstanding;
  if (statedOutstanding != null && total != null && Math.abs(total - amountPaid - statedOutstanding) > 0.5) {
    notes.push(`Aapne ₹${statedOutstanding} baaki bataya, par hisaab se ₹${Math.max(total - amountPaid, 0)} banta hai`);
  }

  const employerRaw = findEmployer(tokens);
  const result = {
    employerName: employerRaw ? (/[a-z]/.test(employerRaw) ? titleCase(employerRaw) : employerRaw) : null,
    workType: findWorkType(tokens),
    daysWorked,
    dailyWage,
    totalAgreed: totalAgreed,
    amountPaid: amountPaid || (paidDays && dailyWage ? paidDays * dailyWage : 0),
    paidDays: paidDays || null,
    statedOutstanding,
    total,
    outstanding,
    promisedDate: findPromisedDate(clauses, now),
    notes,
  };
  result.filled = Object.entries(result)
    .filter(([k, v]) => !['notes', 'filled', 'total', 'outstanding'].includes(k) && v != null && v !== 0)
    .map(([k]) => k);
  return result;
}

function tokenizeSafe(text) {
  try { return tokenize(text); } catch { return []; }
}

// Parse a short payment statement: "aaj 2000 rupaye mile" -> 2000
export function parsePaymentAmount(text) {
  const tokens = collapseNumbers(tokenizeSafe(text));
  const nums = tokens.filter((t) => t.type === 'num').map((t) => t.value);
  if (!nums.length) return null;
  return Math.max(...nums);
}
