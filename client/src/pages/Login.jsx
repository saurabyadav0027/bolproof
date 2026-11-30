import { useState } from 'react';
import { api, session } from '../api.js';

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', phone: '', pin: '', role: 'worker' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const data = await api(`/auth/${mode}`, { method: 'POST', body: form });
      session.save(data.token, data.user);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login-hero">
        <div className="logo-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 0 0-7 0v6A3.5 3.5 0 0 0 12 15zm6-3.5a.9.9 0 1 0-1.8 0 4.2 4.2 0 0 1-8.4 0 .9.9 0 1 0-1.8 0 6 6 0 0 0 5.1 5.93V20H9a.9.9 0 1 0 0 1.8h6a.9.9 0 1 0 0-1.8h-2.1v-2.57A6 6 0 0 0 18 11.5z" /></svg>
        </div>
        <h1>BolProof</h1>
        <p className="tagline">जो बोला, वो दर्ज हुआ</p>
        <p className="sub">Bolkar apni mazdoori, bhugtaan aur baaki paisa darj kijiye.<br />Record wages, payments and dues by speaking.</p>
      </div>

      <form className="card login-card" onSubmit={submit}>
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'tab on' : 'tab'} onClick={() => setMode('login')}>लॉगिन · Login</button>
          <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'tab on' : 'tab'} onClick={() => setMode('register')}>नया खाता · Register</button>
        </div>

        {mode === 'register' && (
          <>
            <div className="role-pick">
              <button type="button" className={form.role === 'worker' ? 'role on' : 'role'} onClick={() => setForm({ ...form, role: 'worker' })}>
                <span className="role-icon" aria-hidden="true">👷</span>
                <strong>मज़दूर / कामगार</strong><small>Worker</small>
              </button>
              <button type="button" className={form.role === 'employer' ? 'role on' : 'role'} onClick={() => setForm({ ...form, role: 'employer' })}>
                <span className="role-icon" aria-hidden="true">🏠</span>
                <strong>मालिक / ठेकेदार</strong><small>Employer</small>
              </button>
            </div>
            <label className="field">
              <span className="field-label">नाम · Name</span>
              <input value={form.name} onChange={set('name')} autoComplete="name" required />
            </label>
          </>
        )}
        <label className="field">
          <span className="field-label">मोबाइल नंबर · Mobile number</span>
          <input value={form.phone} onChange={set('phone')} inputMode="numeric" autoComplete="tel" placeholder="98XXXXXXXX" required />
        </label>
        <label className="field">
          <span className="field-label">PIN (4–6 अंक · digits)</span>
          <input value={form.pin} onChange={set('pin')} inputMode="numeric" type="password" maxLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
        </label>

        {error && <p className="alert alert-bad">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? '…' : mode === 'login' ? 'आगे बढ़ें · Continue' : 'खाता बनाएँ · Create account'}
        </button>

        <details className="demo">
          <summary>Demo accounts</summary>
          <p>Run <code>npm run seed</code> first, then use PIN <b>1234</b>:</p>
          <ul>
            <li><button type="button" className="link" onClick={() => { setMode('login'); setForm({ ...form, phone: '9000000001', pin: '1234' }); }}>9000000001</button> — Ramesh (worker)</li>
            <li><button type="button" className="link" onClick={() => { setMode('login'); setForm({ ...form, phone: '9000000002', pin: '1234' }); }}>9000000002</button> — Sharma (employer)</li>
            <li><button type="button" className="link" onClick={() => { setMode('login'); setForm({ ...form, phone: '9000000003', pin: '1234' }); }}>9000000003</button> — Sunita (worker)</li>
          </ul>
        </details>
      </form>
    </div>
  );
}
