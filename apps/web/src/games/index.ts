import type { Locale } from '@zeroluck/localization';
import { type ComponentType, lazy } from 'react';
import type { Game } from '../play/definition';

/**
 * What the library knows about a game before anyone opens it. Everything else,
 * its texts included, is fetched by `load` and `Art` when needed.
 */
export interface Card {
  readonly id: string;
  readonly name: Readonly<Record<Locale, string>>;
  readonly tagline: Readonly<Record<Locale, string>>;
  /** The picture on the home page. */
  readonly Art: ComponentType;
  readonly load: () => Promise<{ readonly default: Game }>;
}

/** Every game of the site, in the order the library shows them. */
export const GAMES: readonly [Card, ...Card[]] = [
  {
    id: 'morris',
    name: { en: 'Nine Men’s Morris', ru: 'Мельница' },
    tagline: {
      en: 'Line up three. Take one. Leave no way out.',
      ru: 'Собери три в ряд. Сними фишку. Не оставь выхода.',
    },
    Art: lazy(() => import('./morris/Art')),
    load: () => import('./morris'),
  },
  {
    id: 'twelve-mens-morris',
    name: { en: 'Twelve Men’s Morris', ru: 'Мельница на двенадцать' },
    tagline: {
      en: 'Twelve pieces each. The diagonals count too.',
      ru: 'По двенадцать фишек. Диагонали тоже в счёт.',
    },
    Art: lazy(() => import('./twelve-mens-morris/Art')),
    load: () => import('./twelve-mens-morris'),
  },
  {
    id: 'bagh-chal',
    name: { en: 'Bagh-Chal', ru: 'Багх-Чал' },
    tagline: {
      en: 'Four tigers hunt. Twenty goats close the circle.',
      ru: 'Четыре тигра охотятся. Двадцать коз смыкают круг.',
    },
    Art: lazy(() => import('./bagh-chal/Art')),
    load: () => import('./bagh-chal'),
  },
  {
    id: 'gomoku',
    name: { en: 'Gomoku', ru: 'Гомоку' },
    tagline: {
      en: 'Five in a row. Easy to learn, hard to stop.',
      ru: 'Пять в ряд. Легко понять, трудно остановить.',
    },
    Art: lazy(() => import('./gomoku/Art')),
    load: () => import('./gomoku'),
  },
  {
    id: 'hex',
    name: { en: 'Hex', ru: 'Гекс' },
    tagline: {
      en: 'Join your two sides. Someone always will.',
      ru: 'Соедини свои края. Кто-то сделает это всегда.',
    },
    Art: lazy(() => import('./hex/Art')),
    load: () => import('./hex'),
  },
  {
    id: 'fanorona',
    name: { en: 'Fanorona', ru: 'Фанорона' },
    tagline: {
      en: 'Step up or step back. Whole lines will fall.',
      ru: 'Шаг вперёд или назад. И падают целые ряды.',
    },
    Art: lazy(() => import('./fanorona/Art')),
    load: () => import('./fanorona'),
  },
  {
    id: 'hnefatafl',
    name: { en: 'Hnefatafl', ru: 'Хнефатафл' },
    tagline: {
      en: 'A king under siege. Break out, or close the ring.',
      ru: 'Король в осаде. Прорвись или замкни кольцо.',
    },
    Art: lazy(() => import('./hnefatafl/Art')),
    load: () => import('./hnefatafl'),
  },
  {
    id: 'raumschach',
    name: { en: 'Raumschach', ru: 'Раумшах' },
    tagline: {
      en: 'Chess on five floors. The mate may come from above.',
      ru: 'Шахматы в пять этажей. Мат может прийти сверху.',
    },
    Art: lazy(() => import('./raumschach/Art')),
    load: () => import('./raumschach'),
  },
];

export const cardOf = (id: string): Card | undefined => GAMES.find((card) => card.id === id);

const loading = new Map<string, Promise<Game>>();

/**
 * The same promise every time, so a component can `use` it. A fetch that fails is
 * tried once more. After that the failure stays, and the page offers to reload.
 */
export function loadGame(id: string): Promise<Game> {
  const known = loading.get(id);
  if (known) return known;
  const card = cardOf(id);
  if (!card) throw new Error(`unknown game ${id}`);
  const game = card
    .load()
    .catch(card.load)
    .then((module) => module.default);
  loading.set(id, game);
  return game;
}
