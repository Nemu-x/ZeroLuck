import { type Level, LEVELS } from '@zeroluck/ai-worker';
import type { GameRecord } from '@zeroluck/storage';
import { useState } from 'react';
import { useT } from '../app/i18n';
import { sideName } from '../app/labels';
import { href, navigate } from '../app/router';
import { createGame } from '../app/services';
import { PieceIcon } from '../ui/Board2D';
import { Choices } from '../ui/controls';
import { HeroBoard } from '../ui/HeroBoard';
import { Page } from '../ui/Page';

const ALL_LEVELS = Object.keys(LEVELS).map(Number) as Level[];

export function SetupScreen() {
  const t = useT();
  const [opponent, setOpponent] = useState<'computer' | 'shared'>('computer');
  const [side, setSide] = useState<0 | 1>(0);
  const [level, setLevel] = useState<Level>(2);
  const [variant, setVariant] = useState<GameRecord['variant']>('standard');

  const start = async () => {
    const human = { kind: 'human' } as const;
    const other = opponent === 'computer' ? ({ kind: 'computer', level } as const) : human;
    navigate(href.game(await createGame({ variant, seats: side === 0 ? [human, other] : [other, human] })));
  };

  return (
    <Page back={href.home} className="setup">
      <div className="setup-art">
        <HeroBoard />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <h1>{t('morris.name')}</h1>
        <Choices
          legend={t('setup.opponent')}
          value={opponent}
          onChange={setOpponent}
          choices={[
            { value: 'computer', label: t('setup.computer') },
            { value: 'shared', label: t('setup.shared') },
          ]}
        />
        {opponent === 'computer' && (
          <>
            <Choices
              legend={`${t('setup.level')}: ${t(`level.${level}`)}`}
              value={level}
              onChange={setLevel}
              choices={ALL_LEVELS.map((value) => ({
                value,
                label: (
                  <>
                    <span aria-hidden="true">{value}</span>
                    <span className="sr-only">{t(`level.${value}`)}</span>
                  </>
                ),
              }))}
            />
            <Choices
              legend={t('setup.side')}
              value={side}
              onChange={setSide}
              choices={([0, 1] as const).map((value) => ({
                value,
                label: (
                  <span className="side-choice">
                    <PieceIcon side={value} />
                    {sideName(t, value)}
                  </span>
                ),
                hint: t(value === 0 ? 'setup.moves.first' : 'setup.moves.second'),
              }))}
            />
          </>
        )}
        <Choices
          legend={t('setup.rules')}
          value={variant}
          onChange={setVariant}
          choices={[
            { value: 'standard', label: t('setup.standard'), hint: t('setup.standard.hint') },
            { value: 'no-flying', label: t('setup.noFlying'), hint: t('setup.noFlying.hint') },
          ]}
        />
        <div className="row setup-actions">
          <button type="submit" className="button primary large">
            {t('setup.start')}
          </button>
          <a className="text-link" href={href.rules}>
            {t('setup.readRules')}
          </a>
        </div>
      </form>
    </Page>
  );
}
