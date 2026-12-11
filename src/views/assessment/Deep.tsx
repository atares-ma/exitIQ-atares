import { CheckboxGroup, Glossed, RadioGroup } from '../../components/ui';
import { neededFollows } from '../../model/answers';
import { endsFirstPart, firstIndexOfChapter, hasResponse, deepList, needsVisit, questionPosition } from '../../lib/journey';
import { chapterDone, go, reconfirm, setAnswer, setFollowUp, setMultiAnswer, setOptionAnswer, setPosition, useAssessment } from '../../lib/store';
import { CHAPTERS, INTERIM_AFTER_CHAPTER, QUESTION_BY_ID } from '../../model/catalogue';
import { buildResult } from '../../model/plan';
import { followUpQuestion, statusLabel, naLabel, questionText, statusLine } from '../../model/routing';
import type { Answer, FollowKey, Points } from '../../model/types';
import { Notice } from './Notice';
import { ProgressCounter } from './Progress';
import { TrackQuestion } from './TrackQuestion';

type Value = Points | 'clarify' | 'lookup' | 'na';

const valueOf = (a: Answer | undefined): Value | null => {
  if (!a || a.inactiveSince) return null;
  if (a.status === 'substantive') return a.points ?? null;
  if (a.status === 'not_applicable') return 'na';
  return a.status;
};

/** True when the interim result has at least one value to show (ER2: none → straight on to chapter 5). */
export function interimHasValue(ctx: Parameters<typeof buildResult>[0], answers: Parameters<typeof buildResult>[1]): boolean {
  const r = buildResult(ctx, answers);
  return r.dimensions.slice(0, 2).some((d) => d.displayIndex != null);
}

export function Deep() {
  const s = useAssessment();
  const list = deepList(s.ctx, s.answers);
  if (!list.length) return null;
  const qi = Math.min(s.qIdx, list.length - 1);
  const { q, chapter } = list[qi];
  const a = s.answers[q.id];
  const text = questionText(q, s.ctx, s.answers);
  const line = statusLine(q, s.ctx);
  const follow = followUpQuestion(q.id, s.answers);
  const value = valueOf(a);
  const done = hasResponse(q.id, a, s.answers);

  // Q03: own options (keys '1' to '4'); Q16: multiple choice, see below.
  const optionValue = q.options && a?.status === 'substantive' && !a.inactiveSince && !a.requiresReconfirmation ? (a.choice ?? null) : null;
  const choices = [
    ...(q.options
      ? q.options.map((o) => ({ value: `o${o.key}` as unknown as Value, label: <Glossed nested text={o.label} /> }))
      : q.multi ? [] : text.anchors.map((label, i) => ({ value: (i * 50) as Value, label: <Glossed nested text={label} /> }))),
    ...(line ? [{ value: line as Value, label: statusLabel(q, line), status: true }] : []),
    ...(q.naAllowed ? [{ value: 'na' as Value, label: naLabel(q), status: true }] : []),
  ];

  const choose = (v: Value) => {
    if (typeof v === 'string' && v.startsWith('o')) { setOptionAnswer(q.id, v.slice(1)); return; }
    if (v === 'na') setAnswer(q.id, { status: 'not_applicable' });
    else if (v === 'clarify' || v === 'lookup') setAnswer(q.id, { status: v });
    else setAnswer(q.id, { status: 'substantive', points: v });
  };

  // R2-15: in an open-questions run, "Weiter" skips answered questions and returns to the result after the last open one.
  const nextOpen = s.openRun ? list.findIndex((x, k) => k !== qi && needsVisit(x.q.id, s.answers)) : -1;
  const next = () => {
    if (s.openRun) {
      const fresh = deepList(s.ctx, s.answers);
      const i = fresh.findIndex((x) => x.q.id === q.id);
      const after = fresh.findIndex((x, k) => k > i && needsVisit(x.q.id, s.answers));
      const any = after >= 0 ? after : fresh.findIndex((x, k) => k !== i && needsVisit(x.q.id, s.answers));
      if (any >= 0) setPosition(any); else go(s.returnTo ?? 'result');
      return;
    }
    if (s.returnTo) { go(s.returnTo); return; }
    const fresh = deepList(s.ctx, s.answers); // an answer can change the list (Q53 → Q34)
    const i = fresh.findIndex((x) => x.q.id === q.id);
    if (fresh[i + 1]?.chapter !== chapter) chapterDone(chapter);
    if (i >= fresh.length - 1) { go('result'); return; }
    if (endsFirstPart(fresh, i) && interimHasValue(s.ctx, s.answers)) { go('interim'); return; }
    setPosition(i + 1);
  };
  const back = () => {
    if (qi === 0) { go('overview'); return; }
    if (chapter === INTERIM_AFTER_CHAPTER + 1 && qi === firstIndexOfChapter(list, chapter) && interimHasValue(s.ctx, s.answers)) { go('interim'); return; }
    setPosition(qi - 1);
  };

  return (
    <>
      <TrackQuestion id={q.id} />
      <div className="deep-top">
        <span className="kicker">Kapitel {chapter + 1} von {CHAPTERS.length} · {CHAPTERS[chapter].title}</span>
        <ProgressCounter label={`Frage ${questionPosition(s.ctx, qi)}`} />
        {/* Viktoria, 11.12.2026: from chapter 5 on, show how close the result is (late drop-offs). */}
        {chapter >= INTERIM_AFTER_CHAPTER + 1 && !s.openRun && !s.returnTo && (
          <p className="deep-remaining" aria-live="polite">
            {list.length - qi <= 1
              ? 'Letzte Frage – danach sehen Sie Ihr Ergebnis.'
              : `Noch ${list.length - qi} Fragen bis zu Ihrem Ergebnis`}
          </p>
        )}
      </div>
      <Notice />

      <section key={q.id} className="q-card fade-up" aria-labelledby="deep-q">
        <div className="q-head">
          <h1 id="deep-q" className="q-title"><Glossed text={text.question} /></h1>
          {text.hint && <p className="q-hint">{text.hint}</p>}
        </div>
        {a?.requiresReconfirmation && (
          <div className="banner banner-lime">
            <span>Wieder im Umfang, bitte erneut bestätigen.</span>
            <button type="button" className="btn btn-lime btn-sm" onClick={() => reconfirm(q.id)}>Unverändert bestätigen</button>
          </div>
        )}
        {q.multi && <MultiChoice qid={q.id} />}
        {(!q.multi || choices.length > 0) && (
          <RadioGroup<Value> layout="list" label={text.question} choices={choices} onChange={choose}
            value={a?.requiresReconfirmation ? null : q.options ? (optionValue ? (`o${optionValue}` as unknown as Value) : (value === 'clarify' || value === 'lookup' || value === 'na' ? value : null)) : q.multi ? (value === 'clarify' || value === 'lookup' || value === 'na' ? value : null) : value} />
        )}
        {follow && !a?.requiresReconfirmation && (
          <div className="followup">
            <h2 className="followup-label">{follow}</h2>
            <RadioGroup<'yes' | 'no'> label={follow} value={a?.followUp ?? null} min="140px"
              choices={[{ value: 'yes', label: 'Ja' }, { value: 'no', label: 'Nein' }]} onChange={(v) => setFollowUp(q.id, v)} />
          </div>
        )}
      </section>

      <div className="nav-row">
        <button type="button" className="btn btn-ghost" onClick={back}>Zurück</button>
        <div className="right">
          {!done && <span className="hint">Bitte wählen Sie eine Antwort.</span>}
          <button type="button" className="btn btn-lime" disabled={!done} onClick={next}>
            {s.openRun ? (nextOpen >= 0 ? 'Weiter' : 'Zurück zum Ergebnis') : s.returnTo === 'result' ? 'Zurück zum Ergebnis' : s.returnTo === 'interim' ? 'Zurück zum Zwischenergebnis' : s.returnTo === 'overview' ? 'Zurück zur Übersicht' : qi === list.length - 1 ? 'Zum Ergebnis' : 'Weiter'}
          </button>
        </div>
      </div>

      <details className="chapter-list">
        <summary>Alle Kapitel</summary>
        <ol>
          {CHAPTERS.map((ch, j) => {
            const items = list.map((x, k) => ({ ...x, k })).filter((x) => x.chapter === j);
            if (!items.length) return null;
            const n = items.filter((x) => !needsVisit(x.q.id, s.answers)).length;
            const target = items.find((x) => needsVisit(x.q.id, s.answers)) ?? items[0];
            return (
              <li key={ch.title}>
                <button type="button" className="chapter-link" aria-current={j === chapter} onClick={() => go('deep', { qIdx: target.k, returnTo: null })}>
                  <span>{j + 1}. {ch.title}</span><span className="chapter-n">{n} von {items.length}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </details>
    </>
  );
}

const FOLLOW_CHOICES: { value: Points; label: string }[] = [
  { value: 100, label: 'Ja' },
  { value: 50, label: 'Wird derzeit eingeführt' },
  { value: 0, label: 'Nein' },
];

/** Q16: multiple choice (answer 1 not combinable) with follow-up questions for answers 2 to 4 and 5. */
function MultiChoice({ qid }: { qid: string }) {
  const s = useAssessment();
  const q = QUESTION_BY_ID[qid];
  const a = s.answers[qid];
  if (!q.multi) return null;
  const m = q.multi;
  const live = a?.status === 'substantive' && !a.inactiveSince && !a.requiresReconfirmation;
  const choices = live ? a.choices ?? [] : [];
  const follows = (live ? a.follows : null) ?? {};
  const toggle = (key: string) => {
    let next = choices.includes(key) ? choices.filter((x) => x !== key) : [...choices, key];
    if (key === m.exclusive && next.includes(key)) next = [key];
    else if (key !== m.exclusive) next = next.filter((x) => x !== m.exclusive);
    next.sort();
    setMultiAnswer(qid, next, follows);
  };
  const setFollow = (k: FollowKey, v: Points) => setMultiAnswer(qid, choices, { ...follows, [k]: v });
  return (
    <>
      <CheckboxGroup label={q.base.question} layout="list" values={choices}
        choices={m.options.map((o) => ({ value: o.key, label: <Glossed nested text={o.label} /> }))} onToggle={toggle} />
      <p className="field-note" style={{ margin: 0 }}>Mehrfachauswahl möglich; „Nein“ ist nicht mit anderen Antworten kombinierbar.</p>
      {neededFollows(q, choices).map((k) => (
        <div key={k} className="followup">
          <h2 className="followup-label">{m.follows[k]}</h2>
          <RadioGroup<Points> label={m.follows[k]} value={follows[k] ?? null} min="160px" choices={FOLLOW_CHOICES} onChange={(v) => setFollow(k, v)} />
        </div>
      ))}
    </>
  );
}
