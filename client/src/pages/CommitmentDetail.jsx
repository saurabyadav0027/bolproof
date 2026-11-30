import { useEffect, useState } from 'react';
import { STATUS } from '@shared/ledger.js';
import { parsePaymentAmount } from '@shared/parser.js';
import { today } from '@shared/dates.js';
import { api } from '../api.js';
import { useSpeech } from '../hooks/useSpeech.js';
import { StatusBadge, Money, SpeakButton, MicButton, SpeechError, Field, formatDate, formatINR, whatsappLink } from '../components/ui.jsx';

const EVENT_LABELS = {
  created: 'हिसाब दर्ज हुआ · Record created',
  sent_for_ack: 'मालिक को पुष्टि के लिए भेजा · Sent to employer',
  employer_linked: 'मालिक जुड़े · Employer joined',
  acknowledged: 'मालिक ने माना · Employer acknowledged',
  disputed: 'मालिक ने अलग हिसाब बताया · Employer gave different figures',
  accepted_employer_version: 'मज़दूर ने मालिक का हिसाब माना · Worker accepted employer figures',
  corrected: 'हिसाब सुधारा गया · Record corrected',
  payment_added: 'भुगतान दर्ज · Payment recorded',
  clarification: 'स्पष्टीकरण · Clarification',
  settled: 'पूरा भुगतान हुआ · Fully settled',
};
const FIELD_NAMES = {
  days_worked: 'दिन · days', daily_wage: 'दिहाड़ी · wage', total_override: 'कुल · total', amount_paid: 'दिया · paid',
  employer_name: 'नाम · name', employer_phone: 'फ़ोन · phone', promised_date: 'तारीख · date', work_type: 'काम · work',
  location: 'जगह · place', notes: 'नोट · notes', employer_id: null,
};

export default function CommitmentDetail({ id, user, go }) {
  const [c, setC] = useState(null);
  const [error, setError] = useState(null);
  const [panel, setPanel] = useState(null);
  const isWorker = user.role === 'worker';

  const load = () => api(`/commitments/${id}`).then((d) => setC(d.commitment)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [id]);

  async function act(path, body) {
    setError(null);
    try {
      const d = await api(`/commitments/${id}${path}`, { method: 'POST', body });
      setC(d.commitment);
      setPanel(null);
      return true;
    } catch (e) { setError(e.message); return false; }
  }

  if (error && !c) return <p className="alert alert-bad">{error}</p>;
  if (!c) return <p className="loading">Loading…</p>;

  const s = c.summary;
  const other = isWorker ? c.employer_name : c.worker?.name;
  const spoken = `${isWorker ? c.employer_name + ' के यहाँ' : c.worker?.name + ' का हिसाब'}। ` +
    (c.total_override ? `कुल ${s.total} रुपये तय। ` : `${c.days_worked} दिन, ${c.daily_wage} रुपये रोज़। कुल ${s.total} रुपये। `) +
    `${isWorker ? 'मिले' : 'दिए'} ${s.paid} रुपये। बाकी ${s.outstanding} रुपये। स्थिति: ${STATUS[c.status].hi}।`;

  const reminderText = `Namaste ${c.employer_name}, BolProof hisaab: ${c.total_override ? `kul ${formatINR(s.total)}` : `${c.days_worked} din × ${formatINR(c.daily_wage)} = ${formatINR(s.total)}`}, mila ${formatINR(s.paid)}, baaki ${formatINR(s.outstanding)}${c.promised_date ? ` (${formatDate(c.promised_date)} tak)` : ''}. Kripya bhugtaan kar dijiye. — ${user.name}`;

  return (
    <div className="stack">
      <button className="link back" onClick={() => go('home')}>← वापस · Back</button>

      <section className="card stack">
        <div className="row-between">
          <div>
            <p className="eyebrow">{isWorker ? 'मालिक · Employer' : 'मज़दूर · Worker'}</p>
            <h1 className="h1">{other}</h1>
            {c.work_type && <p className="muted">{c.work_type}{c.location ? ` · ${c.location}` : ''}</p>}
          </div>
          <StatusBadge status={c.status} />
        </div>
        <p className={`status-help tone-${STATUS[c.status].tone}`}>{STATUS[c.status].help}</p>

        <div className="figures">
          <div><span>काम · Work</span><b>{c.total_override ? 'कुल तय · fixed' : `${c.days_worked} दिन × ${formatINR(c.daily_wage)}`}</b></div>
          <div><span>कुल · Total</span><b>{formatINR(s.total)}</b></div>
          <div><span>{isWorker ? 'मिला · Received' : 'दिया · Paid'}</span><b>{formatINR(s.paid)}</b></div>
          <div className="hl"><span>बाकी · Outstanding</span><b><Money value={s.outstanding} tone={s.outstanding > 0 ? 'due' : 'ok'} /></b></div>
          {c.promised_date && <div className={s.overdue ? 'bad' : ''}><span>वादे की तारीख · Promised</span><b>{formatDate(c.promised_date)}{s.overdue ? ' ⚠️' : ''}</b></div>}
          {s.overpaid > 0 && <div><span>ज़्यादा दिया · Overpaid</span><b>{formatINR(s.overpaid)}</b></div>}
        </div>
        <div className="row gap">
          <SpeakButton text={spoken} />
          {isWorker && s.outstanding > 0 && (
            <a className="btn btn-sm btn-wa" href={whatsappLink(c.employer_phone, reminderText)} target="_blank" rel="noreferrer">WhatsApp याद दिलाएँ · Remind</a>
          )}
        </div>
      </section>

      {c.status === 'disputed' && c.response && (
        <section className="card discrepancy">
          <h2 className="h2">⚖️ हिसाब में फ़र्क · Discrepancy</h2>
          <p className="muted">BolProof किसी का पक्ष नहीं लेता। दोनों आंकड़े नीचे हैं — बात करके साफ़ करें।<br />BolProof does not take sides. Both versions are shown below.</p>
          <table className="diff">
            <thead><tr><th></th><th>मज़दूर · Worker</th><th>मालिक · Employer</th></tr></thead>
            <tbody>
              {c.discrepancies.map((d) => (
                <tr key={d.field}>
                  <td>{d.label.hi}<small>{d.label.en}</small></td>
                  <td>{d.field === 'days_worked' ? d.worker : formatINR(d.worker)}</td>
                  <td>{d.field === 'days_worked' ? d.employer : formatINR(d.employer)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {c.response.note && <blockquote className="quote">मालिक · Employer: “{c.response.note}”</blockquote>}
          {isWorker && (
            <div className="row gap wrap">
              <button className="btn btn-primary" onClick={() => act('/accept-employer-version')}>मालिक का हिसाब मानें · Accept employer’s figures</button>
              <button className="btn btn-secondary" onClick={() => setPanel('correct')}>अपना हिसाब सुधारें · Correct mine</button>
              <button className="btn btn-ghost" onClick={() => setPanel('clarify')}>बात लिखें · Clarify</button>
            </div>
          )}
        </section>
      )}

      {error && <p className="alert alert-bad">{error}</p>}

      <section className="card stack">
        <h2 className="h2">क्या करना है? · Actions</h2>
        <div className="row gap wrap">
          {s.outstanding > 0 && <button className="btn btn-primary" onClick={() => setPanel('payment')}>💵 भुगतान दर्ज करें · Add payment</button>}
          {!isWorker && ['pending_ack', 'disputed'].includes(c.status) && (
            <>
              <button className="btn btn-primary" onClick={() => setPanel('ack')}>✅ सही है, मानता हूँ · Acknowledge</button>
              <button className="btn btn-secondary" onClick={() => setPanel('dispute')}>✏️ मेरा हिसाब अलग है · Different figures</button>
            </>
          )}
          {isWorker && c.status !== 'disputed' && <button className="btn btn-secondary" onClick={() => setPanel('correct')}>✏️ सुधारें · Correct</button>}
          <button className="btn btn-ghost" onClick={() => setPanel('clarify')}>💬 बात लिखें · Clarify</button>
        </div>
        {panel === 'payment' && <PaymentPanel onSubmit={(b) => act('/payments', b)} onCancel={() => setPanel(null)} />}
        {panel === 'ack' && <AckPanel c={c} onSubmit={() => act('/acknowledge', { consent: true })} onCancel={() => setPanel(null)} />}
        {panel === 'dispute' && <DisputePanel c={c} onSubmit={(b) => act('/dispute', b)} onCancel={() => setPanel(null)} />}
        {panel === 'clarify' && <ClarifyPanel onSubmit={(b) => act('/clarify', b)} onCancel={() => setPanel(null)} />}
        {panel === 'correct' && <CorrectPanel c={c} onDone={(nc) => { setC(nc); setPanel(null); }} onError={setError} onCancel={() => setPanel(null)} />}
      </section>

      <section className="card">
        <h2 className="h2">भुगतान · Payments</h2>
        {c.payments.length === 0 ? <p className="muted">अभी कोई भुगतान नहीं · No payments yet</p> : (
          <ul className="payments">
            {c.payments.map((p) => (
              <li key={p.id}>
                <b>{formatINR(p.amount)}</b>
                <span className="muted">{p.paid_on ? formatDate(p.paid_on) : 'शुरुआत में · at start'} · {p.reported_by_role === 'employer' ? 'मालिक ने दर्ज किया' : 'मज़दूर ने दर्ज किया'}{p.note ? ` · ${p.note}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="h2">इतिहास · History</h2>
        <ol className="timeline">
          {c.events.map((e) => (
            <li key={e.id}>
              <span className="dot" aria-hidden="true" />
              <div>
                <b>{EVENT_LABELS[e.type] || e.type}</b>
                <span className="muted"> · {e.actor_name || 'system'} · {formatDate(e.created_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                <EventDetail e={e} />
              </div>
            </li>
          ))}
        </ol>
        {c.transcript && (
          <details className="transcript-box">
            <summary>मूल बयान · Original spoken statement</summary>
            <blockquote className="quote">“{c.transcript}”</blockquote>
          </details>
        )}
      </section>
    </div>
  );
}

function EventDetail({ e }) {
  const d = e.details;
  if (!d) return null;
  if (e.type === 'payment_added') return <p className="ev">{formatINR(d.amount)}{d.note ? ` — ${d.note}` : ''}</p>;
  if (e.type === 'clarification') return <p className="ev">“{d.message}”</p>;
  if (e.type === 'disputed' && d.note) return <p className="ev">“{d.note}”</p>;
  if (e.type === 'corrected') {
    return (
      <p className="ev">
        {Object.entries(d.changes || {}).filter(([k]) => FIELD_NAMES[k] !== null).map(([k, v]) => `${FIELD_NAMES[k] || k}: ${v.before ?? '—'} → ${v.after ?? '—'}`).join(' · ')}
        {d.reason ? ` — “${d.reason}”` : ''}
      </p>
    );
  }
  return null;
}

function PaymentPanel({ onSubmit, onCancel }) {
  const speech = useSpeech();
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(today());
  const [note, setNote] = useState('');
  useEffect(() => {
    const n = parsePaymentAmount(speech.transcript);
    if (n) setAmount(String(n));
  }, [speech.transcript]);
  return (
    <form className="panel stack" onSubmit={(e) => { e.preventDefault(); onSubmit({ amount, paidOn, note: note || speech.transcript || null }); }}>
      <div className="row gap">
        <MicButton size="sm" listening={speech.listening} onStart={() => speech.start()} onStop={speech.stop} label="बोलें: “आज 2000 मिले”" />
      </div>
      <SpeechError error={speech.error} />
      {speech.transcript && <p className="muted">“{speech.transcript}”</p>}
      <div className="grid2">
        <Field label="रकम ₹ · Amount"><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" required /></Field>
        <Field label="तारीख · Date"><input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></Field>
      </div>
      <Field label="नोट · Note"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="नकद, UPI…" /></Field>
      <div className="row gap"><button className="btn btn-primary">दर्ज करें · Save</button><button type="button" className="btn btn-ghost" onClick={onCancel}>रद्द · Cancel</button></div>
    </form>
  );
}

function AckPanel({ c, onSubmit, onCancel }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="panel stack">
      <p>आप मान रहे हैं: <b>{c.total_override ? `कुल ${formatINR(c.summary.total)}` : `${c.days_worked} दिन × ${formatINR(c.daily_wage)} = ${formatINR(c.summary.total)}`}</b>, दिया <b>{formatINR(c.summary.paid)}</b>, बाकी <b>{formatINR(c.summary.outstanding)}</b>{c.promised_date ? `, ${formatDate(c.promised_date)} तक` : ''}।</p>
      <label className="consent">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
        <span>मैं पुष्टि करता/करती हूँ कि यह हिसाब सही है। <small>I confirm these figures are correct.</small></span>
      </label>
      <div className="row gap"><button className="btn btn-primary" disabled={!ok} onClick={onSubmit}>पुष्टि करें · Acknowledge</button><button className="btn btn-ghost" onClick={onCancel}>रद्द · Cancel</button></div>
    </div>
  );
}

function DisputePanel({ c, onSubmit, onCancel }) {
  const [f, setF] = useState({ daysWorked: c.days_worked, dailyWage: c.daily_wage, amountPaid: c.summary.paid, note: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="panel stack" onSubmit={(e) => { e.preventDefault(); onSubmit(f); }}>
      <p className="muted">अपने हिसाब से सही आंकड़े लिखें। मज़दूर को दोनों हिसाब दिखेंगे। · Enter your figures; the worker will see both versions.</p>
      <div className="grid3">
        <Field label="दिन · Days"><input value={f.daysWorked} onChange={set('daysWorked')} inputMode="decimal" /></Field>
        <Field label="दिहाड़ी · Wage"><input value={f.dailyWage} onChange={set('dailyWage')} inputMode="decimal" /></Field>
        <Field label="दिया · Paid"><input value={f.amountPaid} onChange={set('amountPaid')} inputMode="decimal" /></Field>
      </div>
      <Field label="कारण · Reason"><input value={f.note} onChange={set('note')} placeholder="जैसे: 2 दिन काम नहीं हुआ" /></Field>
      <div className="row gap"><button className="btn btn-primary">भेजें · Send</button><button type="button" className="btn btn-ghost" onClick={onCancel}>रद्द · Cancel</button></div>
    </form>
  );
}

function ClarifyPanel({ onSubmit, onCancel }) {
  const speech = useSpeech();
  const [msg, setMsg] = useState('');
  useEffect(() => { if (speech.transcript) setMsg(speech.transcript); }, [speech.transcript]);
  return (
    <form className="panel stack" onSubmit={(e) => { e.preventDefault(); onSubmit({ message: msg }); }}>
      <MicButton size="sm" listening={speech.listening} onStart={() => speech.start(msg)} onStop={speech.stop} />
      <SpeechError error={speech.error} />
      <textarea rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="अपनी बात बोलें या लिखें · Speak or type your message" />
      <div className="row gap"><button className="btn btn-primary" disabled={!msg.trim()}>भेजें · Send</button><button type="button" className="btn btn-ghost" onClick={onCancel}>रद्द · Cancel</button></div>
    </form>
  );
}

function CorrectPanel({ c, onDone, onError, onCancel }) {
  const [f, setF] = useState({
    employerName: c.employer_name || '', employerPhone: c.employer_phone || '', daysWorked: c.days_worked, dailyWage: c.daily_wage,
    totalOverride: c.total_override ?? '', promisedDate: c.promised_date || '', reason: '',
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    try {
      const d = await api(`/commitments/${c.id}`, { method: 'PATCH', body: f });
      onDone(d.commitment);
    } catch (err) { onError(err.message); }
  }
  return (
    <form className="panel stack" onSubmit={submit}>
      <p className="muted">सुधार करने पर मालिक को दोबारा पुष्टि करनी होगी। हर बदलाव इतिहास में दिखेगा। · Changes need fresh acknowledgement and are kept in the history.</p>
      <div className="grid2">
        <Field label="मालिक · Employer"><input value={f.employerName} onChange={set('employerName')} /></Field>
        <Field label="मालिक का फ़ोन · Phone"><input value={f.employerPhone} onChange={set('employerPhone')} inputMode="numeric" /></Field>
      </div>
      <div className="grid3">
        <Field label="दिन · Days"><input value={f.daysWorked} onChange={set('daysWorked')} inputMode="decimal" /></Field>
        <Field label="दिहाड़ी · Wage"><input value={f.dailyWage} onChange={set('dailyWage')} inputMode="decimal" /></Field>
        <Field label="कुल (अगर तय) · Fixed total"><input value={f.totalOverride} onChange={set('totalOverride')} inputMode="decimal" /></Field>
      </div>
      <Field label="वादे की तारीख · Promised date"><input type="date" value={f.promisedDate} onChange={set('promisedDate')} /></Field>
      <Field label="सुधार का कारण · Reason"><input value={f.reason} onChange={set('reason')} /></Field>
      <div className="row gap"><button className="btn btn-primary">सेव करें · Save</button><button type="button" className="btn btn-ghost" onClick={onCancel}>रद्द · Cancel</button></div>
    </form>
  );
}
