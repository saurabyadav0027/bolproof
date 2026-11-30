import { STATUS, formatINR } from '@shared/ledger.js';
import { speak, SPEECH_ERRORS } from '../hooks/useSpeech.js';

export { formatINR };

export function formatDate(iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso.replace(' ', 'T') + (iso.includes('T') ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', opts);
}

export function StatusBadge({ status }) {
  const s = STATUS[status] || STATUS.self_reported;
  return (
    <span className={`badge badge-${s.tone}`} title={s.help}>
      {s.hi} <small>· {s.en}</small>
    </span>
  );
}

export function MicButton({ listening, onStart, onStop, size = 'lg', label }) {
  return (
    <button
      type="button"
      className={`mic mic-${size} ${listening ? 'mic-on' : ''}`}
      onClick={listening ? onStop : onStart}
      aria-pressed={listening}
      aria-label={listening ? 'Rokiye / Stop' : 'Boliye / Speak'}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {listening
          ? <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
          : <path fill="currentColor" d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 0 0-7 0v6A3.5 3.5 0 0 0 12 15zm6-3.5a.9.9 0 1 0-1.8 0 4.2 4.2 0 0 1-8.4 0 .9.9 0 1 0-1.8 0 6 6 0 0 0 5.1 5.93V20H9a.9.9 0 1 0 0 1.8h6a.9.9 0 1 0 0-1.8h-2.1v-2.57A6 6 0 0 0 18 11.5z" />}
      </svg>
      {label !== false && <span>{listening ? 'रोकें · Stop' : (label || 'बोलिए · Speak')}</span>}
    </button>
  );
}

export function SpeakButton({ text, children = 'सुनिए · Listen' }) {
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={() => speak(text)} aria-label="Read aloud">
      <span aria-hidden="true">🔊</span> {children}
    </button>
  );
}

export function SpeechError({ error }) {
  if (!error || error === 'aborted') return null;
  return <p className="alert alert-warn">{SPEECH_ERRORS[error] || `Mic error: ${error}`}</p>;
}

export function Money({ value, tone }) {
  return <span className={`money ${tone ? 'money-' + tone : ''}`}>{formatINR(value)}</span>;
}

export function Field({ label, hint, children, highlight }) {
  return (
    <label className={`field ${highlight ? 'field-auto' : ''}`}>
      <span className="field-label">{label}{highlight && <em className="auto-tag">आवाज़ से भरा · from voice</em>}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

export function whatsappLink(phone, text) {
  const p = phone ? `91${String(phone).replace(/\D/g, '').slice(-10)}` : '';
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}
