import { useEffect, useState } from 'react';
import { session } from './api.js';
import { syncDrafts } from './lib/drafts.js';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';
import NewCommitment from './pages/NewCommitment.jsx';
import CommitmentDetail from './pages/CommitmentDetail.jsx';
import Ask from './pages/Ask.jsx';
import Impact from './pages/Impact.jsx';

// Tiny hash router: #/home, #/new, #/detail/12, #/ask, #/impact
function readRoute() {
  const [name = 'home', id] = window.location.hash.replace(/^#\/?/, '').split('/');
  return { name: name || 'home', id: id ? Number(id) : null };
}

export default function App() {
  const [user, setUser] = useState(session.user);
  const [route, setRoute] = useState(readRoute());
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    const onLogout = () => setUser(null);
    const onOnline = () => { setOnline(true); syncDrafts(); };
    const onOffline = () => setOnline(false);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('bolproof:logout', onLogout);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if (navigator.onLine && session.token) syncDrafts();
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('bolproof:logout', onLogout);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const go = (name, id) => {
    window.location.hash = id ? `/${name}/${id}` : `/${name}`;
    window.scrollTo(0, 0);
  };

  if (!user) return <Login onLogin={(u) => { setUser(u); go('home'); }} />;

  const isWorker = user.role === 'worker';
  let page;
  switch (route.name) {
    case 'new': page = isWorker ? <NewCommitment go={go} /> : <Home user={user} go={go} />; break;
    case 'detail': page = <CommitmentDetail key={route.id} id={route.id} user={user} go={go} />; break;
    case 'ask': page = <Ask user={user} go={go} />; break;
    case 'impact': page = <Impact />; break;
    default: page = <Home user={user} go={go} />;
  }

  const nav = [
    ['home', '🏠', 'घर', 'Home'],
    ...(isWorker ? [['new', '🎙️', 'बोलें', 'Record']] : []),
    ['ask', '❓', 'पूछें', 'Ask'],
    ['impact', '📊', 'असर', 'Impact'],
  ];

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => go('home')}>
          <span className="brand-name">BolProof</span>
          <span className="brand-tag">जो बोला, वो दर्ज हुआ</span>
        </button>
        <div className="who">
          <span>{user.name}<small>{isWorker ? 'मज़दूर · Worker' : 'मालिक · Employer'}</small></span>
          <button className="btn btn-ghost btn-sm" onClick={() => { session.clear(); setUser(null); }}>बाहर · Logout</button>
        </div>
      </header>
      {!online && <div className="offline-bar">इंटरनेट नहीं है — नए हिसाब फ़ोन में ड्राफ्ट बनकर सेव होंगे · Offline: new records are saved as drafts</div>}
      <main className="main">{page}</main>
      <nav className="bottomnav">
        {nav.map(([name, icon, hi, en]) => (
          <button key={name} className={route.name === name ? 'on' : ''} onClick={() => go(name)}>
            <span aria-hidden="true">{icon}</span>{hi}<small>{en}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}
