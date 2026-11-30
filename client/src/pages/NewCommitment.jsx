import { useMemo, useState } from 'react';
import { parseStatement } from '@shared/parser.js';
import { api } from '../api.js';
import { addDraft } from '../lib/drafts.js';
import { useSpeech } from '../hooks/useSpeech.js';
import { MicButton, SpeakButton, SpeechError, Field, formatINR, formatDate } from '../components/ui.jsx';

const EXAMPLES = [
  'Maine Sharma ji ke yahan 12 din kaam kiya, 800 rupaye roz pe. Unhone sirf 5 din ka paisa diya. Baaki paisa agle shukravar ko dene ka vaada kiya.',
  'मैंने गुप्ता जी के घर 10 दिन पुताई का काम किया, दिहाड़ी 700 रुपये। 3000 रुपये मिले, बाकी 5 तारीख तक देंगे।',
];

const EMPTY = { employerName: '', employerPhone: '', workType: '', location: '', startDate: '', daysWorked: '', dailyWage: '', totalOverride: '', amountPaid: '', promisedDate: '', notes: '' };

export default function NewCommitment({ go }) {
  const speech = useSpeech();
  const [step, setStep] = useState('speak');
  const [form, setForm] = useState(EMPTY);
  const [auto, setAuto] = useState([]);
  const [parseNotes, setParseNotes] = useState([]);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState('daily');

  const text = speech.transcript + (speech.interim ? ' ' + speech.interim : '');

  function understand() {
    speech.stop();
    const r = parseStatement(speech.transcript);
    const filled = [];
    const next = { ...EMPTY };
    const put = (k, v) => { if (v != null && v !== 0 && v !== '') { next[k] = String(v); filled.push(k); } };
    put('employerName', r.employerName);
    put('workType', r.workType);
    put('daysWorked', r.daysWorked);
    put('dailyWage', r.dailyWage);
    put('totalOverride', r.totalAgreed);
    put('amountPaid', r.amountPaid);
    put('promisedDate', r.promisedDate);
    setMode(r.totalAgreed && !r.dailyWage ? 'total' : 'daily');
    setForm(next);
    setAuto(filled);
    setParseNotes(r.notes);
    setStep('review');
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const total = mode === 'total' ? Number(form.totalOverride || 0) : Number(form.daysWorked || 0) * Number(form.dailyWage || 0);
  const outstanding = Math.max(total - Number(form.amountPaid || 0), 0);

  const readBack = useMemo(() => {
    const parts = [];
    if (form.employerName) parts.push(`${form.employerName} के यहाँ`);
    if (mode === 'daily' && form.daysWorked) parts.push(`${form.daysWorked} दिन काम, ${form.dailyWage || 0} रुपये रोज़।`);
    if (mode === 'total' && form.totalOverride) parts.push(`कुल ${form.totalOverride} रुपये तय।`);
    parts.push(`कुल ${total} रुपये। मिले ${Number(form.amountPaid || 0)} रुपये। बाकी ${outstanding} रुपये।`);
    if (form.promisedDate) parts.push(`भुगतान की तारीख ${new Date(form.promisedDate + 'T00:00').toLocaleDateString('hi-IN', { day: 'numeric', month: 'long' })}।`);
    return parts.join(' ');
  }, [form, mode, total, outstanding]);

  function payload() {
    return {
      ...form,
      daysWorked: mode === 'daily' ? form.daysWorked : '',
      dailyWage: mode === 'daily' ? form.dailyWage : '',
      totalOverride: mode === 'total' ? form.totalOverride : '',
      transcript: speech.transcript || null,
      consent: true,
    };
  }

  async function save(e) {
    e.preventDefault();
    setError(null);
    if (!consent) { setError('Kripya sahmati par tick karein / Please tick the consent box'); return; }
    setBusy(true);
    try {
      const { commitment } = await api('/commitments', { method: 'POST', body: payload() });
      go('detail', commitment.id);
    } catch (err) {
      if (err.offline) {
        addDraft(payload());
        setStep('drafted');
      } else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (step === 'drafted') {
    return (
      <div className="card center stack">
        <p className="big-emoji" aria-hidden="true">📥</p>
        <h2 className="h2">फ़ोन में सेव हो गया · Saved on this phone</h2>
        <p>इंटरनेट आते ही यह अपने आप भेज दिया जाएगा।<br />It will be sent automatically when you are back online.</p>
        <button className="btn btn-primary" onClick={() => go('home')}>ठीक है · OK</button>
      </div>
    );
  }

  if (step === 'speak') {
    return (
      <div className="stack">
        <section className="card center stack">
          <h1 className="h1">क्या हुआ, बोलकर बताइए</h1>
          <p className="muted">Tell us what happened: who you worked for, how many days, the wage, what you were paid, and when the rest was promised.</p>
          <MicButton listening={speech.listening} onStart={() => speech.start(speech.transcript)} onStop={speech.stop} />
          <SpeechError error={speech.error} />
          <textarea
            className="transcript"
            rows={5}
            value={speech.listening ? text : speech.transcript}
            onChange={(e) => speech.setTranscript(e.target.value)}
            placeholder="यहाँ आपकी बात लिखी आएगी… या खुद टाइप करें / Your words appear here — or type them"
          />
          <button className="btn btn-primary btn-block" disabled={!speech.transcript.trim()} onClick={understand}>
            आगे · Understand →
          </button>
          <button className="link" onClick={() => { setStep('review'); setAuto([]); }}>बिना बोले फ़ॉर्म भरें · Fill the form instead</button>
        </section>
        <section className="card">
          <h2 className="h3">उदाहरण · Try an example</h2>
          {EXAMPLES.map((ex) => (
            <button key={ex} className="example" onClick={() => speech.setTranscript(ex)}>“{ex}”</button>
          ))}
        </section>
      </div>
    );
  }

  const A = (k) => auto.includes(k);
  return (
    <form className="stack" onSubmit={save}>
      <section className="card stack">
        <div className="row-between">
          <h1 className="h1">जाँच लीजिए · Check the details</h1>
          <button type="button" className="link" onClick={() => setStep('speak')}>← फिर बोलें · Re-record</button>
        </div>
        {speech.transcript && <blockquote className="quote">“{speech.transcript}”</blockquote>}
        {parseNotes.length > 0 && <ul className="alert alert-warn notes">{parseNotes.map((n) => <li key={n}>{n}</li>)}</ul>}

        <Field label="मालिक / ठेकेदार का नाम · Employer name" highlight={A('employerName')}>
          <input value={form.employerName} onChange={set('employerName')} required />
        </Field>
        <Field label="मालिक का मोबाइल · Employer mobile (optional)" hint="नंबर डालने पर मालिक इसे देखकर मान सकते हैं · Lets the employer review and acknowledge">
          <input value={form.employerPhone} onChange={set('employerPhone')} inputMode="numeric" placeholder="98XXXXXXXX" />
        </Field>
        <div className="grid2">
          <Field label="काम · Work type" highlight={A('workType')}>
            <input value={form.workType} onChange={set('workType')} placeholder="मज़दूरी, सफ़ाई, प्लंबर…" />
          </Field>
          <Field label="जगह · Location">
            <input value={form.location} onChange={set('location')} />
          </Field>
        </div>

        <div className="seg" role="radiogroup" aria-label="Wage type">
          <button type="button" className={mode === 'daily' ? 'on' : ''} onClick={() => setMode('daily')}>रोज़ की दिहाड़ी · Daily wage</button>
          <button type="button" className={mode === 'total' ? 'on' : ''} onClick={() => setMode('total')}>कुल तय रकम · Fixed total</button>
        </div>
        {mode === 'daily' ? (
          <div className="grid2">
            <Field label="काम के दिन · Days worked" highlight={A('daysWorked')}>
              <input value={form.daysWorked} onChange={set('daysWorked')} inputMode="decimal" required />
            </Field>
            <Field label="दिहाड़ी ₹ · Daily wage" highlight={A('dailyWage')}>
              <input value={form.dailyWage} onChange={set('dailyWage')} inputMode="decimal" required />
            </Field>
          </div>
        ) : (
          <Field label="कुल तय रकम ₹ · Agreed total" highlight={A('totalOverride')}>
            <input value={form.totalOverride} onChange={set('totalOverride')} inputMode="decimal" required />
          </Field>
        )}
        <div className="grid2">
          <Field label="अब तक मिला ₹ · Paid so far" highlight={A('amountPaid')}>
            <input value={form.amountPaid} onChange={set('amountPaid')} inputMode="decimal" />
          </Field>
          <Field label="बाकी कब मिलेगा · Promised date" highlight={A('promisedDate')}>
            <input type="date" value={form.promisedDate} onChange={set('promisedDate')} />
          </Field>
        </div>
        <Field label="और कुछ · Notes">
          <input value={form.notes} onChange={set('notes')} />
        </Field>
      </section>

      <section className="card summary-box">
        <div className="summary-row"><span>कुल · Total</span><b>{formatINR(total)}</b></div>
        <div className="summary-row"><span>मिला · Paid</span><b>{formatINR(form.amountPaid || 0)}</b></div>
        <div className="summary-row big"><span>बाकी · Outstanding</span><b className="money-due">{formatINR(outstanding)}</b></div>
        {form.promisedDate && <div className="summary-row"><span>तारीख · Due</span><b>{formatDate(form.promisedDate)}</b></div>}
        <SpeakButton text={readBack}>सुनकर जाँचें · Listen &amp; check</SpeakButton>
      </section>

      <label className="consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          मैं पुष्टि करता/करती हूँ कि यह जानकारी मेरी समझ से सही है और मैं इसे दर्ज करने की सहमति देता/देती हूँ। यह मेरा अपना बयान है।
          <small>I confirm this is correct to my knowledge and I consent to recording it. This is my own statement until the employer acknowledges it.</small>
        </span>
      </label>

      {error && <p className="alert alert-bad">{error}</p>}
      <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? '…' : 'दर्ज करें · Save record'}</button>
      <button type="button" className="btn btn-ghost btn-block" onClick={() => { if (!consent) { setError('Kripya sahmati par tick karein / Please tick the consent box'); return; } addDraft(payload()); setStep('drafted'); }}>
        ड्राफ्ट रखें · Save as draft (offline)
      </button>
    </form>
  );
}
