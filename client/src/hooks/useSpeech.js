import { useCallback, useEffect, useRef, useState } from 'react';

// Browser speech recognition (free, no API key). Works best in Chrome on Android
// and desktop. Needs https or localhost. Typing is always available as a fallback.
export function useSpeech({ lang = 'hi-IN' } = {}) {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const recRef = useRef(null);
  const finalRef = useRef('');
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState(null);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const start = useCallback((initial = '') => {
    if (!SR) { setError('unsupported'); return; }
    setError(null);
    finalRef.current = initial ? initial.trim() + ' ' : '';
    const rec = new SR();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interimText = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalRef.current += r[0].transcript.trim() + ' ';
        else interimText += r[0].transcript;
      }
      setTranscript(finalRef.current.trim());
      setInterim(interimText);
    };
    rec.onerror = (e) => setError(e.error === 'not-allowed' ? 'mic-blocked' : e.error);
    rec.onend = () => { setListening(false); setInterim(''); };
    recRef.current = rec;
    try { rec.start(); setListening(true); } catch { setListening(false); }
  }, [SR, lang]);

  useEffect(() => () => recRef.current?.abort(), []);

  return { supported: Boolean(SR), listening, transcript, setTranscript, interim, error, start, stop };
}

// Read text aloud in Hindi so workers who cannot read can still hear their record.
export function speak(text, lang = 'hi-IN') {
  if (!('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/₹/g, ' रुपये ').replace(/\//g, ', '));
  u.lang = lang;
  u.rate = 0.92;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang === lang);
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}

export const SPEECH_ERRORS = {
  unsupported: 'Is browser mein bolkar likhna nahi chalta. Chrome use karein ya type karein. / Voice input not supported here — use Chrome or type.',
  'mic-blocked': 'Mic ki permission dijiye. / Please allow microphone access.',
  'no-speech': 'Kuch sunai nahi diya, dobara boliye. / No speech heard, try again.',
  network: 'Awaaz pehchanne ke liye internet chahiye. Type kar sakte hain. / Speech recognition needs internet — you can type instead.',
};
