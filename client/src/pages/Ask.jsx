import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useSpeech, speak } from '../hooks/useSpeech.js';
import { MicButton, SpeechError, formatINR } from '../components/ui.jsx';

const WORKER_Q = ['Mera kitna paisa baaki hai?', 'Ab tak kitna paisa mila?', 'Paisa kab milega?', 'Kitne din kaam kiya?'];
const EMPLOYER_Q = ['Mujhe kitna dena baaki hai?', 'Ab tak kitna diya?', 'Kab tak dena hai?'];

export default function Ask({ user, go }) {
  const speech = useSpeech();
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState(null);
  const wasListening = useRef(false);

  async function ask(question) {
    const text = (question ?? q).trim();
    if (!text) return;
    setQ(text);
    setError(null);
    try {
      const a = await api('/ask', { method: 'POST', body: { question: text } });
      setAnswer(a);
      speak(a.hi);
    } catch (e) { setError(e.message); }
  }

  useEffect(() => { if (speech.transcript) setQ(speech.transcript); }, [speech.transcript]);
  // Ask automatically when the person stops speaking.
  useEffect(() => {
    if (wasListening.current && !speech.listening && speech.transcript) ask(speech.transcript);
    wasListening.current = speech.listening;
  }, [speech.listening]);

  const examples = user.role === 'worker' ? WORKER_Q : EMPLOYER_Q;
  return (
    <div className="stack">
      <section className="card center stack">
        <h1 className="h1">पूछिए · Ask</h1>
        <p className="muted">जैसे: “मेरा कितना पैसा बाकी है?” · e.g. “How much am I owed?”</p>
        <MicButton listening={speech.listening} onStart={() => { setAnswer(null); speech.start(); }} onStop={speech.stop} label="पूछिए · Ask" />
        <SpeechError error={speech.error} />
        <form className="row gap full" onSubmit={(e) => { e.preventDefault(); ask(); }}>
          <input className="grow" value={speech.listening ? speech.transcript + ' ' + speech.interim : q} onChange={(e) => setQ(e.target.value)} placeholder="या यहाँ लिखें · or type here" />
          <button className="btn btn-primary">पूछें</button>
        </form>
        <div className="chips">
          {examples.map((ex) => <button key={ex} className="chip" onClick={() => ask(ex)}>{ex}</button>)}
        </div>
      </section>

      {error && <p className="alert alert-bad">{error}</p>}
      {answer && (
        <section className="card answer stack">
          <p className="answer-hi">{answer.hi}</p>
          <p className="muted">{answer.en}</p>
          <button className="btn btn-ghost btn-sm" onClick={() => speak(answer.hi)}>🔊 फिर सुनिए · Listen again</button>
          {answer.items?.length > 0 && (
            <ul className="list compact">
              {answer.items.map((it) => (
                <li key={it.id}>
                  <button className="item" onClick={() => go('detail', it.id)}>
                    <div className="item-top"><strong>{it.name}</strong><span>बाकी {formatINR(it.outstanding)}</span></div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
