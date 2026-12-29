import type { MessageKey } from '@zeroluck/localization';
import { useT } from '../app/i18n';
import { href } from '../app/router';
import { Diagram } from '../ui/Board2D';
import { Page } from '../ui/Page';

interface Section {
  readonly key: 'goal' | 'mill' | 'capture' | 'phases' | 'fly' | 'draw';
  readonly ivory?: readonly number[];
  readonly graphite?: readonly number[];
  readonly mill?: readonly number[];
}

const SECTIONS: readonly Section[] = [
  { key: 'goal' },
  { key: 'mill', ivory: [0, 1, 2, 15], graphite: [9, 12, 20], mill: [0, 1, 2] },
  { key: 'capture', ivory: [1, 9, 17], graphite: [10, 11, 12, 15], mill: [10, 11, 12] },
  { key: 'phases', ivory: [1, 9, 11], graphite: [8, 13, 3] },
  { key: 'fly', ivory: [0, 1, 20], graphite: [3, 9, 11, 13, 15] },
  { key: 'draw' },
];

export function RulesScreen() {
  const t = useT();
  return (
    <Page back={href.setup} className="rules">
      <h1>{t('rules.title')}</h1>
      <p className="lead">{t('morris.name')}</p>
      {SECTIONS.map(({ key, ivory, graphite = [], mill }) => (
        <section key={key} className={ivory ? 'with-diagram' : ''}>
          <div>
            <h2>{t(`rules.${key}`)}</h2>
            <p>{t(`rules.${key}.text` as MessageKey)}</p>
          </div>
          {ivory && (
            <Diagram
              closedMill={mill ?? []}
              view={{
                points: Array.from({ length: 24 }, (_, p) =>
                  ivory.includes(p) ? 1 : graphite.includes(p) ? 2 : 0,
                ),
                reserve: [0, 0],
                capturing: false,
              }}
            />
          )}
        </section>
      ))}
      <div className="row">
        <a className="button primary" href={href.learn(1)}>
          {t('home.learn')}
        </a>
        <a className="button" href={href.setup}>
          {t('home.play')}
        </a>
      </div>
      <p className="fine">{t('rules.version')}</p>
    </Page>
  );
}
