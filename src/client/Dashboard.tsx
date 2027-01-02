import { trpc } from './api.js';
import { MixPicker } from './MixPicker.js';

export function Dashboard({ onStart }: { onStart: () => void }) {
  const summary = trpc.summary.useQuery();
  const due = trpc.due.useQuery();

  if (!summary.data) return <p className="muted">Lade… (loading)</p>;

  const s = summary.data;
  const nextDue = due.data?.nextDueAt;

  return (
    <div className="dashboard">
      <section className="stats">
        <Stat label="Fällig" hint="due now" value={s.due} />
        <Stat label="Neu" hint="not studied yet" value={s.fresh} />
        <Stat label="Am Lernen" hint="in learning steps" value={s.learning} />
        <Stat label="Gelernt" hint="in long-term review" value={s.review} />
        <Stat label="Heute reviews" hint="reviews completed today" value={s.reviewsToday} />
      </section>

      <MixPicker />

      {s.due > 0 ? (
        <button className="primary" onClick={onStart} title="Start reviewing the due cards">
          Review starten ({s.due})
        </button>
      ) : (
        <div className="alldone">
          <p>
            Alle Karten erledigt! <span className="muted">(All caught up!)</span>
          </p>
          {nextDue && (
            <p className="muted" title="when the next card becomes due">
              Nächste Karte: {new Date(nextDue).toLocaleString('de-DE')}
            </p>
          )}
          <button onClick={onStart} title="Open the review screen anyway">
            trotzdem öffnen
          </button>
        </div>
      )}
    </div>
  );
}

function Stat({ label, hint, value }: { label: string; hint: string; value: number }) {
  return (
    <div className="stat" title={hint}>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}