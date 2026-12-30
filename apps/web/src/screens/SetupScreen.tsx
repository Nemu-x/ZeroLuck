import { type Level, LEVELS } from '@zeroluck/ai-worker';
import { useState } from 'react';
import { useGame } from '../app/game';
import { sideName } from '../app/labels';
import { href, navigate } from '../app/router';
import { createGame, createRoom } from '../app/services';
import { Choices } from '../ui/controls';
import { GameArt } from '../ui/GameArt';
import { Page } from '../ui/Page';

const ALL_LEVELS = Object.keys(LEVELS).map(Number) as Level[];

function SideLabel({ side }: { side: 0 | 1 }) {
  const { game, t } = useGame();
  return (
    <span className="side-choice">
      <game.Piece side={side} />
      {sideName(t, side)}
    </span>
  );
}

export function SetupScreen() {
  const { game, name, t } = useGame();
  const [opponent, setOpponent] = useState<'computer' | 'shared' | 'online'>('computer');
  const [side, setSide] = useState<0 | 1>(0);
  const [onlineSide, setOnlineSide] = useState<0 | 1 | 'random'>('random');
  const [level, setLevel] = useState<Level>(2);
  const [variant, setVariant] = useState(
    () => game.suggested?.(matchMedia('(max-width: 599px)').matches) ?? game.variants[0],
  );

  const start = async () => {
    if (opponent === 'online') {
      navigate(href.room(game.id, createRoom(game, { variant, side: onlineSide })));
      return;
    }
    const human = { kind: 'human' } as const;
    const other = opponent === 'computer' ? ({ kind: 'computer', level } as const) : human;
    const seats = side === 0 ? ([human, other] as const) : ([other, human] as const);
    navigate(href.game(game.id, await createGame(game, { variant, seats })));
  };

  return (
    <Page back={href.home} className="setup">
      <GameArt id={game.id} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <h1>{name}</h1>
        <Choices
          legend={t('setup.opponent')}
          value={opponent}
          onChange={setOpponent}
          choices={[
            { value: 'computer', label: t('setup.computer') },
            { value: 'online', label: t('setup.online'), hint: t('setup.online.hint') },
            { value: 'shared', label: t('setup.shared'), hint: t('setup.shared.hint') },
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
                label: <SideLabel side={value} />,
                hint: t(value === 0 ? 'setup.moves.first' : 'setup.moves.second'),
              }))}
            />
          </>
        )}
        {opponent === 'online' && (
          <p className="fine">
            {t('setup.online.text')} {t('room.ip')}
          </p>
        )}
        {opponent === 'online' && (
          <Choices
            legend={t('setup.side')}
            value={onlineSide}
            onChange={setOnlineSide}
            choices={[
              { value: 0, label: <SideLabel side={0} />, hint: t('setup.moves.first') },
              { value: 'random', label: t('setup.random'), hint: t('setup.random.hint') },
              { value: 1, label: <SideLabel side={1} />, hint: t('setup.moves.second') },
            ]}
          />
        )}
        {game.variants.length > 1 && (
          <Choices
            legend={t('setup.rules')}
            value={variant}
            onChange={setVariant}
            choices={game.variants.map((value) => ({
              value,
              label: t(`variant.${value}`),
              hint: t(`variant.${value}.hint`),
            }))}
          />
        )}
        <div className="row setup-actions">
          <button type="submit" className="button primary large">
            {t(opponent === 'online' ? 'setup.invite' : 'setup.start')}
          </button>
          <a className="text-link" href={href.rules(game.id)}>
            {t('setup.readRules')}
          </a>
        </div>
      </form>
    </Page>
  );
}
