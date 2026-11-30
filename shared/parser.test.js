// Run with: npm test  (from the project root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStatement, parsePaymentAmount } from './parser.js';
import { collapseNumbers, tokenize } from './numbers.js';
import { detectIntent, answerQuestion } from './query.js';
import { findDiscrepancies, summarise } from './ledger.js';

const now = new Date(2026, 10, 30); // Monday 30 Nov 2026
const nums = (s) => collapseNumbers(tokenize(s)).filter((t) => t.type === 'num').map((t) => t.value);

test('number words in Hindi, Hinglish and English', () => {
  assert.deepEqual(nums('do hazaar aur paanch sau'), [2500]);
  assert.deepEqual(nums('डेढ़ सौ'), [150]);
  assert.deepEqual(nums('saadhe teen sau'), [350]);
  assert.deepEqual(nums('१२ दिन ८०० रुपये'), [12, 800]);
  assert.deepEqual(nums('₹1,200'), [1200]);
  assert.deepEqual(nums('paisa do'), []); // "do" = give, not 2
});

test('Hinglish statement from the project brief', () => {
  const r = parseStatement('Maine Sharma ji ke yahan 12 din kaam kiya, 800 rupaye roz pe. Unhone sirf 5 din ka paisa diya. Baaki paisa agle shukravar ko dene ka vaada kiya.', { now });
  assert.equal(r.employerName, 'Sharma Ji');
  assert.equal(r.daysWorked, 12);
  assert.equal(r.dailyWage, 800);
  assert.equal(r.amountPaid, 4000);
  assert.equal(r.outstanding, 5600);
  assert.equal(r.promisedDate, '2026-12-04');
});

test('Devanagari statement', () => {
  const r = parseStatement('मैंने शर्मा जी के यहाँ 12 दिन काम किया, 800 रुपये रोज़। उन्होंने सिर्फ 5 दिन का पैसा दिया। बाकी पैसा अगले शुक्रवार को देंगे।', { now });
  assert.equal(r.employerName, 'शर्मा जी');
  assert.equal(r.outstanding, 5600);
  assert.equal(r.promisedDate, '2026-12-04');
});

test('contractor, number words, advance and relative date', () => {
  const r = parseStatement('thekedar Ramesh ki site pe das din mazdoori ki, dihadi saadhe chhe sau. 2000 rupaye advance mile, baaki 10 din mein denge', { now });
  assert.equal(r.employerName, 'Ramesh');
  assert.equal(r.daysWorked, 10);
  assert.equal(r.dailyWage, 650);
  assert.equal(r.amountPaid, 2000);
  assert.equal(r.promisedDate, '2026-12-10');
  assert.match(r.workType, /Construction/);
});

test('monthly salary with date of month', () => {
  const r = parseStatement('Gupta madam ke ghar safai ka kaam, mahine ka 6000 tay hua, 3000 mile, baaki 5 tarikh tak', { now });
  assert.equal(r.totalAgreed, 6000);
  assert.equal(r.amountPaid, 3000);
  assert.equal(r.promisedDate, '2026-12-05');
});

test('English statement', () => {
  const r = parseStatement('I worked 7 days for Verma at 900 per day and got 3000, he will pay rest on monday', { now });
  assert.equal(r.employerName, 'Verma');
  assert.equal(r.outstanding, 3300);
  assert.equal(r.promisedDate, '2026-12-07');
});

test('payment amount', () => {
  assert.equal(parsePaymentAmount('aaj do hazaar rupaye mile'), 2000);
  assert.equal(parsePaymentAmount('कुछ नहीं'), null);
});

test('questions', () => {
  assert.equal(detectIntent('Mera kitna paisa baaki hai?'), 'outstanding');
  assert.equal(detectIntent('मेरा कितना पैसा बाकी है?'), 'outstanding');
  assert.equal(detectIntent('Paisa kab milega?'), 'due');
  assert.equal(detectIntent('Ab tak kitna mila?'), 'received');
  assert.equal(detectIntent('Kitne din kaam kiya?'), 'days');
  const rows = [
    { name: 'Sharma Ji', total: 9600, paid: 4000, outstanding: 5600, days: 12, promised_date: '2026-12-04' },
    { name: 'Verma', total: 6300, paid: 6300, outstanding: 0, days: 7, promised_date: null },
  ];
  assert.equal(answerQuestion('Mera kitna paisa baaki hai?', rows).amount, 5600);
  assert.equal(answerQuestion('Verma se kitna mila?', rows).amount, 6300);
});

test('ledger and discrepancies', () => {
  const s = summarise({ days_worked: 12, daily_wage: 800 }, [{ amount: 4000 }]);
  assert.equal(s.outstanding, 5600);
  const d = findDiscrepancies({ days_worked: 12, daily_wage: 800, amount_paid: 4000 }, { days_worked: 10, daily_wage: 800, amount_paid: 6000 });
  assert.deepEqual(d.map((x) => x.field), ['days_worked', 'amount_paid']);
});
