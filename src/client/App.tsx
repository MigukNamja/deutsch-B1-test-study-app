import { useState } from 'react';
import { trpc } from './api.js';
import { Dashboard } from './Dashboard.js';
import { Review } from './Review.js';

export function App() {
  const [mode, setMode] = useState<'dashboard' | 'review'>('dashboard');
  const summary = trpc.summary.useQuery();

  return (
    <div className="app">
      <header>
        <h1 onClick={() => setMode('dashboard')} title="Home — back to dashboard">
          Deutsch B1 <span className="subtitle">Vokabeln</span>
        </h1>
        {summary.data && (
          <p className="counts" title="cards due now / fresh cards in deck / total cards">
            Fällig: <b>{summary.data.due}</b> · Neu: <b>{summary.data.fresh}</b> · Gesamt:{' '}
            <b>{summary.data.total}</b>
          </p>
        )}
      </header>
      <main>
        {mode === 'dashboard' ? (
          <Dashboard onStart={() => setMode('review')} />
        ) : (
          <Review onDone={() => setMode('dashboard')} />
        )}
      </main>
    </div>
  );
}