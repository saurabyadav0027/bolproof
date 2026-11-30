import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatINR } from '../components/ui.jsx';

export default function Impact() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api('/impact').then(setData).catch((e) => setError(e.message)); }, []);
  if (error) return <p className="alert alert-bad">{error}</p>;
  if (!data) return <p className="loading">Loading…</p>;
  const { metrics: m, targets: t } = data;

  const goals = [
    { label: 'Workers onboarded', hi: 'जुड़े मज़दूर', value: m.workers, target: t.workers },
    { label: 'Small employers', hi: 'जुड़े मालिक', value: m.employers, target: t.employers },
    { label: 'Commitments documented', hi: 'दर्ज हिसाब', value: m.commitments, target: t.commitments },
    { label: 'Mutual acknowledgement rate', hi: 'दोनों ने माना', value: m.ackRate, target: t.ackRate, unit: '%',
      sub: `${m.acknowledged} of ${m.eligibleForAck} eligible` },
  ];
  const tiles = [
    ['Discrepancies identified', 'फ़र्क पकड़े गए', m.discrepanciesRaised],
    ['Discrepancies resolved', 'फ़र्क सुलझे', m.discrepanciesResolved],
    ['Commitments settled', 'पूरा भुगतान', m.settled],
    ['Wages documented', 'दर्ज मज़दूरी', formatINR(m.wagesDocumented)],
    ['Wages recovered after recording', 'दर्ज करने के बाद मिला', formatINR(m.wagesRecovered)],
    ['Still outstanding', 'अभी बाकी', formatINR(m.outstanding)],
    ['Overdue payments', 'देर से भुगतान', m.overdue],
    ['Returning workers', 'दोबारा आए मज़दूर', m.returningWorkers],
    ['Recorded by voice', 'आवाज़ से दर्ज', m.voiceRecorded],
  ];

  return (
    <div className="stack">
      <section className="card">
        <h1 className="h1">असर · Pilot impact</h1>
        <p className="muted">Concrete indicators, not just downloads. Aggregate numbers only — no personal data.</p>
      </section>
      <section className="card stack">
        <h2 className="h2">लक्ष्य · Pilot targets</h2>
        {goals.map((g) => {
          const pct = Math.min(100, Math.round((g.value / g.target) * 100));
          return (
            <div key={g.label} className="goal">
              <div className="row-between"><span><b>{g.hi}</b> · {g.label}</span><span><b>{g.value}{g.unit || ''}</b> / {g.target}{g.unit || ''}</span></div>
              <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: pct + '%' }} /></div>
              {g.sub && <small className="muted">{g.sub}</small>}
            </div>
          );
        })}
      </section>
      <section className="tiles">
        {tiles.map(([en, hi, v]) => (
          <div key={en} className="tile"><b>{v}</b><span>{hi}</span><small>{en}</small></div>
        ))}
      </section>
    </div>
  );
}
