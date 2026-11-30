import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { listDrafts, syncDrafts } from '../lib/drafts.js';
import { StatusBadge, Money, SpeakButton, Empty, formatDate, formatINR, whatsappLink } from '../components/ui.jsx';

export default function Home({ user, go }) {
  const [items, setItems] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [error, setError] = useState(null);
  const [drafts, setDrafts] = useState(listDrafts());
  const isWorker = user.role === 'worker';

  async function load() {
    try {
      const [c, r] = await Promise.all([api('/commitments'), api('/reminders')]);
      setItems(c.commitments);
      setReminders(r.reminders);
      setError(null);
    } catch (e) {
      setError(e.message);
      setItems((prev) => prev || []);
    }
  }

  useEffect(() => {
    load();
    const onDrafts = () => setDrafts(listDrafts());
    window.addEventListener('bolproof:drafts', onDrafts);
    return () => window.removeEventListener('bolproof:drafts', onDrafts);
  }, []);

  async function sync() {
    const n = await syncDrafts();
    if (n) load();
  }

  if (!items) return <p className="loading">लोड हो रहा है… Loading…</p>;

  const totals = items.reduce((t, c) => ({
    outstanding: t.outstanding + c.summary.outstanding,
    paid: t.paid + c.summary.paid,
    total: t.total + c.summary.total,
  }), { outstanding: 0, paid: 0, total: 0 });

  const spoken = isWorker
    ? `आपका कुल ${totals.outstanding} रुपये बाकी है। अब तक ${totals.paid} रुपये मिले हैं।`
    : `आपको कुल ${totals.outstanding} रुपये देने बाकी हैं। अब तक ${totals.paid} रुपये दिए हैं।`;

  const needsAction = isWorker
    ? items.filter((c) => c.status === 'disputed')
    : items.filter((c) => c.status === 'pending_ack' || c.status === 'disputed');

  return (
    <div className="stack">
      <section className="hero-card">
        <div>
          <p className="eyebrow">{isWorker ? 'मेरा बाकी पैसा · Owed to me' : 'मुझे देना बाकी · I still owe'}</p>
          <p className="hero-amount">{formatINR(totals.outstanding)}</p>
          <p className="hero-sub">
            {isWorker ? 'मिला · Received' : 'दिया · Paid'} {formatINR(totals.paid)} &nbsp;·&nbsp; कुल · Total {formatINR(totals.total)}
          </p>
        </div>
        <SpeakButton text={spoken} />
      </section>

      {isWorker && (
        <div className="quick">
          <button className="btn btn-primary btn-lg" onClick={() => go('new')}>
            <span aria-hidden="true">🎙️</span> नया हिसाब बोलें<small>Record new work</small>
          </button>
          <button className="btn btn-secondary btn-lg" onClick={() => go('ask')}>
            <span aria-hidden="true">❓</span> सवाल पूछें<small>Ask a question</small>
          </button>
        </div>
      )}

      {error && <p className="alert alert-warn">{error}</p>}

      {drafts.length > 0 && (
        <div className="alert alert-info row-between">
          <span>📥 {drafts.length} ड्राफ्ट फ़ोन में सेव हैं (बिना इंटरनेट) · offline drafts waiting</span>
          <button className="btn btn-sm" onClick={sync}>भेजें · Sync</button>
        </div>
      )}

      {reminders.length > 0 && (
        <section className="card">
          <h2 className="h2">⏰ याद दिलाना · Reminders</h2>
          <ul className="reminders">
            {reminders.map((r) => {
              const msg = isWorker
                ? `Namaste ${r.name}, mera ${formatINR(r.outstanding)} baaki hai jo ${formatDate(r.promised_date)} tak dene ki baat hui thi. Kripya bhugtaan kar dijiye. — BolProof`
                : `Namaste ${r.name}, aapka ${formatINR(r.outstanding)} ka bhugtaan ${formatDate(r.promised_date)} tak hona hai. — BolProof`;
              return (
                <li key={r.id} className={r.overdue ? 'overdue' : ''}>
                  <button className="link" onClick={() => go('detail', r.id)}>
                    <strong>{r.name}</strong> — {formatINR(r.outstanding)}
                    <span className="muted"> · {r.overdue ? 'तारीख निकल गई · overdue' : 'जल्द · due'} {formatDate(r.promised_date)}</span>
                  </button>
                  {r.phone && <a className="btn btn-sm btn-wa" href={whatsappLink(r.phone, msg)} target="_blank" rel="noreferrer">WhatsApp</a>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {needsAction.length > 0 && (
        <section>
          <h2 className="h2">{isWorker ? '⚠️ ध्यान दें · Needs your attention' : '✍️ आपकी पुष्टि चाहिए · Waiting for you'}</h2>
          <List items={needsAction} isWorker={isWorker} go={go} />
        </section>
      )}

      <section>
        <h2 className="h2">सारे हिसाब · All records</h2>
        {items.length === 0 ? (
          <Empty>
            {isWorker
              ? <>अभी कोई हिसाब नहीं। ऊपर <b>नया हिसाब बोलें</b> दबाइए।<br />No records yet — tap “Record new work”.</>
              : <>अभी कोई हिसाब नहीं। जब कोई मज़दूर आपका नंबर ({user.phone}) डालेगा, हिसाब यहाँ दिखेगा।<br />Records appear here when a worker adds your number.</>}
          </Empty>
        ) : <List items={items} isWorker={isWorker} go={go} />}
      </section>
    </div>
  );
}

function List({ items, isWorker, go }) {
  return (
    <ul className="list">
      {items.map((c) => (
        <li key={c.id}>
          <button className="item" onClick={() => go('detail', c.id)}>
            <div className="item-top">
              <strong>{isWorker ? c.employer_name : c.worker?.name}</strong>
              <StatusBadge status={c.status} />
            </div>
            <div className="item-mid muted">
              {c.total_override ? `कुल · total ${formatINR(c.total_override)}` : `${c.days_worked} दिन × ${formatINR(c.daily_wage)}`}
              {c.work_type && ` · ${c.work_type.split(' / ')[0]}`}
            </div>
            <div className="item-bottom">
              <span>बाकी · due <Money value={c.summary.outstanding} tone={c.summary.outstanding > 0 ? 'due' : 'ok'} /></span>
              {c.promised_date && c.summary.outstanding > 0 && (
                <span className={c.summary.overdue ? 'pill pill-bad' : 'pill'}>📅 {formatDate(c.promised_date, { day: 'numeric', month: 'short' })}</span>
              )}
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
