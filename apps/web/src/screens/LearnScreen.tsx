import { useEffect, useMemo, useState } from 'react';
import { useGame } from '../app/game';
import { href } from '../app/router';
import { useReducedMotion } from '../app/settings';
import { playSound } from '../app/sound';
import { buttonsOf, choicesOf, freshHand, type Hand, selectedOf, tap, targetsOf } from '../play/hand';
import { answer, type AnyLesson, openLesson } from '../play/lesson';
import { BoardStage } from '../ui/BoardStage';
import { IconButton } from '../ui/controls';
import { Mark } from '../ui/icons';
import { Message, Page } from '../ui/Page';
import { ChoiceButtons } from '../ui/table';

const REPLY_MS = 700;
const MISTAKE_MS = 900;

interface Progress {
  readonly codes: readonly number[];
  /** Null right after a move: the hand is then whatever the position gives. */
  readonly hand: Hand | null;
  /** The last move was legal but not the one being taught; it is taken back. */
  readonly mistake: boolean;
  readonly retried: boolean;
}
const START: Progress = { codes: [], hand: null, mistake: false, retried: false };

export function LearnScreen({ number }: { number: number }) {
  const { game, t } = useGame();
  const lesson = game.lessons[number - 1];
  if (lesson) return <LessonTable lesson={lesson} number={number} />;
  return (
    <Page back={href.setup(game.id)}>
      <Message title={t('app.notFound')} />
    </Page>
  );
}

function LessonTable({ lesson, number }: { lesson: AnyLesson; number: number }) {
  const { game, t } = useGame();
  const { lessons } = game;
  const reducedMotion = useReducedMotion();
  const [progress, setProgress] = useState(START);
  const { codes, mistake, retried } = progress;
  const timeline = useMemo(() => openLesson(game, lesson, codes), [game, lesson, codes]);
  const { current } = timeline;
  const hand = progress.hand ?? freshHand(game, current);
  const done = !mistake && lesson.done(timeline);
  const waiting = current.player !== lesson.side;
  const canAct = !done && !mistake && !waiting;

  useEffect(() => {
    if (!mistake) return;
    const timer = setTimeout(
      () => setProgress((p) => ({ ...START, codes: p.codes.slice(0, -1), retried: true })),
      MISTAKE_MS,
    );
    return () => clearTimeout(timer);
  }, [mistake]);

  useEffect(() => {
    if (done || mistake || !waiting) return;
    const timer = setTimeout(() => {
      const next = openLesson(game, lesson, codes);
      answer(lesson, next);
      const reply = next.plies.at(-1);
      if (!reply) return;
      playSound(game.sound(next.current));
      setProgress({ ...START, codes: [...codes, reply.code] });
    }, REPLY_MS);
    return () => clearTimeout(timer);
  }, [game, lesson, codes, waiting, done, mistake]);

  const play = (code: number) => {
    const next = [...codes, code];
    const after = openLesson(game, lesson, next).current;
    const good = lesson.accepts(after);
    playSound(good ? game.sound(after) : 'refused');
    setProgress({ ...START, codes: next, mistake: !good });
  };
  const press = (point: number, aim: boolean) => {
    if (!canAct) return;
    const action = tap(game, current, hand, point, aim);
    if (action.type === 'play') return play(action.code);
    if (action.type === 'refuse') playSound('refused');
    setProgress({ ...progress, hand: action.hand });
  };

  const text = t(`learn.${lesson.id}${done ? '.done' : '.text'}`);
  const feedback = hand.notice
    ? t(`notice.${hand.notice}`)
    : hand.aimed
      ? t('turn.aim.text')
      : mistake || retried
        ? t('learn.retry')
        : '';

  const choices = canAct ? choicesOf(game, current, hand) : [];

  return (
    <div className="table lesson">
      <header className="table-bar">
        <a className="brand" href={href.home} aria-label={t('nav.home')} title={t('nav.home')}>
          <Mark />
        </a>
        <h1>{t('learn.title')}</h1>
        <p>{t('learn.step', { step: number, total: lessons.length })}</p>
      </header>
      <main id="content" tabIndex={-1} className="table-stage" aria-label={t('learn.title')}>
        <BoardStage
          flat
          view={current.view}
          player={current.player}
          selected={selectedOf(hand)}
          picked={hand.picked}
          targets={canAct ? targetsOf(game, current, hand) : new Set()}
          showHints
          lastMove={current.lastMove}
          winner={current.result?.winner ?? null}
          flipped={false}
          reducedMotion={reducedMotion}
          onPress={press}
        />
      </main>
      <section className="prompt" aria-labelledby="lesson-title">
        <h2 id="lesson-title">{t(`learn.${lesson.id}`)}</h2>
        <div role="status">
          <p>{text}</p>
          {feedback && <p className={hand.aimed ? '' : 'notice'}>{feedback}</p>}
        </div>
        {choices.length > 0 && <ChoiceButtons choices={choices} onPress={(point) => press(point, false)} />}
        <div className="row">
          {done &&
            (number === lessons.length ? (
              <a className="button primary" href={href.setup(game.id)}>
                {t('learn.finish')}
              </a>
            ) : (
              <a className="button primary" href={href.learn(game.id, number + 1)}>
                {t('learn.next')}
              </a>
            ))}
          {canAct &&
            buttonsOf(game, current).map(({ code, label }) => (
              <button key={code} type="button" className="button" onClick={() => play(code)}>
                {t(label)}
              </button>
            ))}
          <IconButton icon="restart" label={t('learn.again')} onClick={() => setProgress(START)} />
        </div>
      </section>
      <nav className="lessons" aria-label={t('learn.lessons')}>
        <ol>
          {lessons.map(({ id }, i) => (
            <li key={id}>
              <a href={href.learn(game.id, i + 1)} aria-current={i + 1 === number ? 'step' : undefined}>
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
