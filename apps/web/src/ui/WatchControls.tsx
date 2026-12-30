import { useState } from 'react';
import { useT } from '../app/i18n';
import type { GameController } from '../play/controller';
import { Choices } from './controls';
import { Icon } from './icons';

const SPEEDS = [
  { name: 'slow', pace: 2_200 },
  { name: 'normal', pace: 1_100 },
  { name: 'fast', pace: 350 },
] as const;
/** Time enough to see what a move has changed. */
export const WATCH_PACE_MS = SPEEDS[0].pace;

/** For a game the computer plays against itself. */
export function WatchControls({ controller, paused }: { controller: GameController; paused: boolean }) {
  const t = useT();
  const [pace, setPace] = useState<number>(WATCH_PACE_MS);
  return (
    <div className="watch">
      <div className="row">
        <button
          type="button"
          className={paused ? 'button primary' : 'button'}
          onClick={paused ? controller.resume : controller.pause}
        >
          <Icon name={paused ? 'play' : 'pause'} />
          {t(paused ? 'clock.resume' : 'clock.pause')}
        </button>
        <button type="button" className="button" onClick={controller.step}>
          <Icon name="step" />
          {t('watch.step')}
        </button>
      </div>
      <Choices
        legend={t('watch.speed')}
        value={pace}
        onChange={(next) => {
          setPace(next);
          controller.setPace(next);
        }}
        choices={SPEEDS.map(({ name, pace: value }) => ({ value, label: t(`watch.speed.${name}`) }))}
      />
    </div>
  );
}
