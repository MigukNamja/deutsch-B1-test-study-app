import { useCallback, useEffect, useState } from 'react';
import type { inferRouterOutputs } from '@trpc/server';
import { trpc } from './api.js';
import type { AppRouter } from '../server/router.js';

type DueCard = inferRouterOutputs<AppRouter>['due']['cards'][number];
type Grade = 'Again' | 'Hard' | 'Good' | 'Easy';

const GRADES: { grade: Grade; label: string; hint: string; key: string }[] = [
  { grade: 'Again', label: 'Nochmal', hint: 'Again — I got it wrong', key: '1' },
  { grade: 'Hard', label: 'Schwer', hint: 'Hard — I got it right, but with effort', key: '2' },
  { grade: 'Good', label: 'Gut', hint: 'Good — I got it right', key: '3' },
  { grade: 'Easy', label: 'Leicht', hint: 'Easy — too easy, show sooner less often', key: '4' },
];

export function Review({ onDone }: { onDone: () => void }) {
  const due = trpc.due.useQuery();
  const grade = trpc.grade.useMutation({
    onSuccess: () => due.refetch(),
  });
  const [flipped, setFlipped] = useState(false);
  const [direction, setDirection] = useState<'de-en' | 'en-de'>('de-en');

  const cards = due.data?.cards ?? [];
  const current: DueCard | undefined = cards[0];

  useEffect(() => {
    setFlipped(false);
    setDirection(Math.random() < 0.5 ? 'de-en' : 'en-de');
  }, [current?.card.id]);

  const submit = useCallback(
    (g: Grade) => {
      if (!current || !flipped) return;
      grade.mutate({ cardId: current.card.id, rating: g });
    },
    [current, flipped, grade],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
      }
      const g = GRADES.find((x) => x.key === e.key);
      if (g) submit(g.grade);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submit]);

  if (due.isLoading) return <p className="muted">Lade… (loading)</p>;
  if (!current)
    return (
      <div className="alldone">
        <p>
          Sitzung fertig! <span className="muted">(Session complete!)</span>
        </p>
        {due.data?.nextDueAt && (
          <p className="muted" title="when the next card becomes due">
            Nächste Karte: {new Date(due.data.nextDueAt).toLocaleString('de-DE')}
          </p>
        )}
        <button className="primary" onClick={onDone} title="Back to dashboard">
          Zur Übersicht
        </button>
      </div>
    );

  return (
    <div className="review">
      <p className="progress" title="cards remaining in this session">
        {cards.length} {cards.length === 1 ? 'Karte' : 'Karten'} übrig
      </p>
      <div className={`card ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped((f) => !f)}>
        {!flipped ? (
          <Prompt card={current} direction={direction} />
        ) : (
          <Answer card={current} direction={direction} />
        )}
      </div>
      {!flipped ? (
        <button className="primary" onClick={() => setFlipped(true)} title="Flip the card (Space)">
          Umdrehen <span className="muted">(flip — guess first!)</span>
        </button>
      ) : (
        <div className="grades">
          {GRADES.map((g) => (
            <button key={g.grade} title={`${g.hint} — key ${g.key}`} onClick={() => submit(g.grade)}>
              {g.label} <span className="muted">({g.key})</span>
            </button>
          ))}
        </div>
      )}
      {grade.error && <p className="error">{grade.error.message}</p>}
    </div>
  );
}

type GrammarForms = {
  kind: 'formula' | 'cloze' | 'error' | 'transform';
  topic: string;
  prompt?: string;
  sentence?: string;
  cue?: string;
  target?: string;
  answer?: string;
  reason?: string;
  rule?: string;
  explanation?: string;
  example?: string;
  examples?: string[];
};

function Prompt({ card, direction }: { card: DueCard; direction: 'de-en' | 'en-de' }) {
  const w = card.word;
  if (w.pos === 'grammar') {
    const f = w.forms ? (JSON.parse(w.forms) as GrammarForms) : null;
    if (!f || f.kind === 'formula')
      return (
        <span className="prompt-de">
          {w.lemma}
          <span className="prompt-sub" title="what this card expects from you">
            Deine Aufgabe: Regel + 1 Beispielsatz aus dem Kopf — dann umdrehen und vergleichen.{' '}
            <span className="muted">(Your task: recall the rule and one example sentence, then flip.)</span>
          </span>
        </span>
      );
    const sub =
      f.kind === 'cloze'
        ? `${f.cue ? `${f.cue} — ` : ''}Setz die richtige Form ein (fill the gap with the correct form)`
        : f.kind === 'error'
          ? 'Finde den Fehler und korrigiere den Satz (find the mistake and fix the sentence)'
          : `Schreib den Satz um → ${f.target} (rewrite the sentence in the ${f.target} form)`;
    return (
      <span className="prompt-sentence">
        {f.sentence}
        <span className="prompt-sub">{sub}</span>
      </span>
    );
  }
  if (direction === 'de-en') {
    const de = w.pos === 'noun' ? `${w.article} ${w.lemma}` : w.lemma;
    return (
      <span className="prompt-de">
        {de}
        <span className="prompt-sub" title="what this card expects from you">
          Was bedeutet das? <span className="muted">(What does it mean?)</span>
        </span>
      </span>
    );
  }
  return (
    <span className="prompt-en">
      {w.translation}
      <span className="prompt-sub" title="what this card expects from you">
        Wie sagt man das auf Deutsch? <span className="muted">(How do you say that in German?)</span>
      </span>
    </span>
  );
}

function Answer({ card, direction }: { card: DueCard; direction: 'de-en' | 'en-de' }) {
  const w = card.word;
  const german = w.pos === 'noun' ? `${w.article} ${w.lemma}` : w.lemma;
  const forms = w.forms ? JSON.parse(w.forms) : null;
  if (w.pos === 'grammar') {
    const f = forms as GrammarForms | null;
    return (
      <div className="answer">
        <p className="answer-main">
          <b>{w.lemma}</b> <span className="muted">({f?.kind})</span>
        </p>
        {f && f.kind === 'formula' ? (
          <div className="answer-detail">
            <p className="answer-rule" title="the rule"><b>Regel: {f.rule}</b></p>
            {f.explanation && (
              <>
                <p className="answer-heading">Was das bedeutet (what it means)</p>
                <p title="plain-language explanation">{f.explanation}</p>
              </>
            )}
            <p className="answer-heading">Beispiele (examples)</p>
            <ol className="answer-examples">
              {[f.example, ...(f.examples ?? [])].map((ex) => (
                <li key={ex} title="example with translation">{ex}</li>
              ))}
            </ol>
          </div>
        ) : (
          f && (
            <div className="answer-detail">
              <p className="answer-key" title="the expected answer">
                {f.answer}
              </p>
              {f.reason && <p title="why">{f.reason}</p>}
            </div>
          )
        )}
      </div>
    );
  }
  return (
    <div className="answer">
      <p className="answer-main">
        {direction === 'de-en' ? (
          <>
            <b>{w.translation}</b> <span className="muted">(EN)</span>
          </>
        ) : (
          <>
            <b>{german}</b> <span className="muted">(DE)</span>
          </>
        )}
      </p>
      {w.pos === 'noun' && (
        <p className="answer-detail" title="plural form">
          Plural: {w.plural}
        </p>
      )}
      {w.pos === 'verb' && forms && (
        <div className="answer-detail">
          <p title="present tense: ich, du, er/sie, wir, ihr, sie">Präsens: {forms.present.join(', ')}</p>
          <p title="simple past: ich, du, er/sie, wir, ihr, sie">Präteritum: {forms.praeteritum.join(', ')}</p>
          <p title="perfect: participle + auxiliary verb">
            Perfekt: {forms.auxiliary} … {forms.participle}
          </p>
        </div>
      )}
    </div>
  );
}