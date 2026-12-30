import type { Side } from '@zeroluck/engine';
import type { Analysis } from '@zeroluck/storage';
import { type PointerEvent, useMemo } from 'react';
import { type GameContextValue, useGame } from '../app/game';
import { useI18n } from '../app/i18n';
import { sideName } from '../app/labels';
import { type Standing, standingOf, stretchesOf, type TurningPoint, turningPoints } from '../play/analysis';
import type { TableState } from '../play/controller';
import { buttonsOf } from '../play/hand';
import { notationOf } from '../play/timeline';
import type { ReviewControl } from './useAnalysis';

interface ViewProps {
  readonly state: TableState;
  readonly shown: number;
  /** The side whose half of the chart is the upper one. */
  readonly up: Side;
  readonly onShow: (ply: number) => void;
}

const sayStanding = ({ t }: GameContextValue, { edge, side }: Standing): string =>
  t(`analysis.${edge}`, { side: side === null ? '' : sideName(t, side) });

/** The standing at one position, for the slider. Empty once the game is over there. */
export function sayPosition(context: GameContextValue, { shares, best }: Analysis, ply: number): string {
  return best[ply] == null ? '' : sayStanding(context, standingOf(shares[ply] ?? 500));
}

/** The analysis of a finished game: a button, the progress, then what the engine thinks. */
export function AnalysisPanel({ control, ...view }: ViewProps & { control: ReviewControl }) {
  const { t } = useGame();
  const { review, start, cancel } = control;
  if (view.state.plies.length === 0) return null;
  return (
    <div className="analysis">
      {review.step === 'running' ? (
        <div className="analysis-run">
          <label>
            <span>{t('analysis.running')}</span>
            <progress value={review.done} max={review.total} />
          </label>
          <button type="button" className="button" onClick={cancel}>
            {t('game.cancel')}
          </button>
        </div>
      ) : review.step === 'ready' ? (
        <Findings {...view} analysis={review.analysis} />
      ) : (
        <button type="button" className="button" onClick={start}>
          {t(review.step === 'failed' ? 'turn.retry' : 'analysis.start')}
        </button>
      )}
      <p className={review.step === 'failed' ? 'notice' : 'sr-only'} role="status">
        {review.step === 'failed' ? t('analysis.failed') : review.step === 'ready' ? t('analysis.ready') : ''}
      </p>
    </div>
  );
}

function Findings({ analysis, ...view }: ViewProps & { analysis: Analysis }) {
  const context = useGame();
  const { game, t } = context;
  const { locale } = useI18n();
  const { state, shown, onShow } = view;
  const { plies } = state;
  const points = useMemo(() => turningPoints(game, plies, analysis), [game, plies, analysis]);
  const best = analysis.best[shown] ?? null;
  const played = plies[shown];
  const position = state.positions[shown];
  const names = useMemo(() => {
    // A move that is made with a button is called by it, not by the engine's short form.
    const buttons = position ? buttonsOf(game, position) : [];
    return (code: number) => {
      const label = buttons.find((button) => button.code === code)?.label;
      return label ? t('analysis.button', { name: t(label) }) : notationOf(game, code);
    };
  }, [game, position, t]);
  const preferred = useMemo(() => (best === null ? '' : names(best)), [names, best]);
  return (
    <>
      <p className="analysis-now">
        <strong>{sayPosition(context, analysis, shown) || t('analysis.over')}</strong>
        {preferred && (
          <span>
            {t(played?.code === best ? 'analysis.same' : 'analysis.best', { move: preferred })}
            {played && played.code !== best && `. ${t('analysis.played', { move: names(played.code) })}`}
          </span>
        )}
      </p>
      <Chart {...view} analysis={analysis} points={points} />
      <h3>{t('analysis.points')}</h3>
      {points.length === 0 ? (
        <p>{t('analysis.points.none')}</p>
      ) : (
        <ol className="turning-points">
          {points.map((point) => (
            <li key={point.ply}>
              <button
                type="button"
                aria-current={point.ply === shown ? 'step' : undefined}
                onClick={() => onShow(point.ply)}
              >
                <b>
                  {point.ply + 1}. {sideName(t, point.player)}: {point.text}
                </b>
                <span>
                  {t('analysis.change', {
                    before: sayStanding(context, point.before),
                    after: sayStanding(context, point.after),
                  })}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <details>
        <summary>{t('analysis.words')}</summary>
        <ul>
          {stretchesOf(analysis).map((s) => (
            <li key={s.from}>
              {s.to === 0
                ? t('replay.start')
                : t(s.from >= s.to ? 'analysis.stretch.one' : 'analysis.stretch', { from: s.from || 1, to: s.to })}
              {': '}
              {sayStanding(context, s)}
            </li>
          ))}
        </ul>
      </details>
      <p className="fine">
        {t('analysis.limits', { count: new Intl.NumberFormat(locale).format(analysis.nodes) })}{' '}
        {t('analysis.honest')}
      </p>
    </>
  );
}

const HEIGHT = 100;

/** Only for the eye and the pointer: the slider and the words say the same. */
function Chart({
  analysis: { shares },
  points,
  shown,
  up,
  onShow,
}: ViewProps & { analysis: Analysis; points: readonly TurningPoint[] }) {
  const { t } = useGame();
  const total = shares.length - 1;
  // Leaves a little room, so that the line can be seen at the very edge.
  const heightOf = (ply: number) => {
    const share = shares[ply] ?? 500;
    return 4 + ((up === 0 ? 1000 - share : share) / 1000) * (HEIGHT - 8);
  };
  const line = shares.map((_, ply) => `${ply},${heightOf(ply).toFixed(1)}`).join(' ');
  const place = (ply: number) => ({ left: `${(ply / total) * 100}%`, top: `${heightOf(ply)}%` });
  const jump = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onShow(Math.min(total, Math.max(0, Math.round(((event.clientX - box.left) / box.width) * total))));
  };
  return (
    <div className="chart-frame" aria-hidden="true">
      <small>{t('analysis.better', { side: sideName(t, up) })}</small>
      <div
        className="chart"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          jump(event);
        }}
        onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && jump(event)}
      >
        <svg viewBox={`0 0 ${total} ${HEIGHT}`} preserveAspectRatio="none">
          <polygon points={`0,${HEIGHT / 2} ${line} ${total},${HEIGHT / 2}`} />
          <line x1="0" x2={total} y1={HEIGHT / 2} y2={HEIGHT / 2} />
          <polyline points={line} />
        </svg>
        <i className="chart-cursor" style={{ left: place(shown).left }} />
        {points.map(({ ply }) => (
          <i key={ply} className="chart-point" style={place(ply)} />
        ))}
        <i className="chart-now" style={place(shown)} />
      </div>
      <small>{t('analysis.better', { side: sideName(t, up === 0 ? 1 : 0) })}</small>
    </div>
  );
}
