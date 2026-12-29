import type { MessageKey } from '@zeroluck/localization';
import { useEffect, useMemo, useState } from 'react';
import { useT } from '../app/i18n';
import { href } from '../app/router';
import { useReducedMotion } from '../app/settings';
import { playSound } from '../app/sound';
import { type Notice, tap, targetsOf } from '../morris/input';
import { answer, type Lesson, LESSONS, openLesson } from '../morris/lessons';
import { BoardStage } from '../ui/BoardStage';
import { IconButton } from '../ui/controls';
import { Mark } from '../ui/icons';

const REPLY_MS = 700;
const MISTAKE_MS = 900;

interface Progress {
  readonly codes: readonly number[];
  readonly selected: number | null;
  readonly notice: Notice | null;
  /** The last move was legal but not the one being taught; it is taken back. */
  readonly mistake: boolean;
  readonly retried: boolean;
}
const START: Progress = { codes: [], selected: null, notice: null, mistake: false, retried: false };

export function LearnScreen({ number }: { number: number }) {
  const t = useT();
  const lesson = LESSONS[number - 1] as Lesson;
  const reducedMotion = useReducedMotion();
  const [progress, setProgress] = useState(START);
  const { codes, selected, notice, mistake, retried } = progress;
  const timeline = useMemo(() => openLesson(lesson, codes), [lesson, codes]);
  const { current } = timeline;
  const done = !mistake && lesson.done(timeline);
  const canAct = !done && !mistake && current.player === 0;

  useEffect(() => {
    if (!mistake) return;
    const timer = setTimeout(
      () => setProgress((p) => ({ ...START, codes: p.codes.slice(0, -1), retried: true })),
      MISTAKE_MS,
    );
    return () => clearTimeout(timer);
  }, [mistake]);

  useEffect(() => {
    if (done || mistake || current.player === 0) return;
    const timer = setTimeout(() => {
      const next = openLesson(lesson, codes);
      answer(lesson, next);
      const reply = next.plies.at(-1);
      if (!reply) return;
      playSound(reply.move.type);
      setProgress({ ...START, codes: [...codes, reply.code] });
    }, REPLY_MS);
    return () => clearTimeout(timer);
  }, [lesson, codes, current, done, mistake]);

  const press = (point: number) => {
    if (!canAct) return;
    const action = tap(current, selected, point);
    if (action.type === 'select') setProgress({ ...progress, selected: action.point, notice: null });
    else if (action.type === 'refuse') {
      playSound('refused');
      setProgress({ ...progress, notice: action.why });
    } else {
      const next = [...codes, action.code];
      const after = openLesson(lesson, next);
      const move = after.plies.at(-1)?.move;
      const good = move?.type === 'capture' || lesson.accepts(after.current);
      playSound(!good ? 'refused' : after.current.view.capturing ? 'mill' : (move?.type ?? 'place'));
      setProgress({ ...START, codes: next, mistake: !good });
    }
  };

  const text = t(`learn.${lesson.id}${done ? '.done' : '.text'}` as MessageKey);
  const feedback = notice ? t(`notice.${notice}`) : mistake || retried ? t('learn.retry') : '';
  const last = number === LESSONS.length;

  return (
    <div className="table lesson">
      <header className="table-bar">
        <a className="brand" href={href.home} aria-label={t('nav.home')} title={t('nav.home')}>
          <Mark />
        </a>
        <h1>{t('learn.title')}</h1>
        <p>{t('learn.step', { step: number, total: LESSONS.length })}</p>
      </header>
      <main id="content" tabIndex={-1} className="table-stage" aria-label={t('learn.title')}>
        <BoardStage flat
          view={current.view}
          player={current.player}
          selected={selected}
          targets={canAct ? targetsOf(current, selected) : new Set()}
          showHints
          lastMove={current.lastMove}
          closedMill={current.closedMill}
          winner={current.result?.winner ?? null}
          flipped={false}
          reducedMotion={reducedMotion}
          onPoint={press}
        />
      </main>
      <section className="prompt" aria-labelledby="lesson-title">
        <h2 id="lesson-title">{t(`learn.${lesson.id}`)}</h2>
        <div role="status">
          <p>{text}</p>
          {feedback && <p className="notice">{feedback}</p>}
        </div>
        <div className="row">
          {done &&
            (last ? (
              <a className="button primary" href={href.setup}>
                {t('learn.finish')}
              </a>
            ) : (
              <a className="button primary" href={href.learn(number + 1)}>
                {t('learn.next')}
              </a>
            ))}
          <IconButton icon="restart" label={t('learn.again')} onClick={() => setProgress(START)} />
        </div>
      </section>
      <nav className="lessons" aria-label={t('learn.lessons')}>
        <ol>
          {LESSONS.map(({ id }, i) => (
            <li key={id}>
              <a href={href.learn(i + 1)} aria-current={i + 1 === number ? 'step' : undefined}>
                <b>{i + 1}</b>
                <span>{t(`learn.${id}`)}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
