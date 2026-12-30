import type { Locale } from '@zeroluck/localization';

const TEXTS: Record<Locale, { description: string; games: string }> = {
  en: { description: 'Strategy board games. No dice. No luck. Just skill.', games: 'My games' },
  ru: { description: 'Стратегические настольные игры. Без кубиков. Без удачи. Только мастерство.', games: 'Мои партии' },
};

const icon = (name: string, size: number, purpose: string) => ({
  src: `./${name}.png`,
  sizes: `${size}x${size}`,
  type: 'image/png',
  purpose,
});

/**
 * Relative addresses, so that it works in any folder. It has no `id`, because that
 * would be read from the root of the host, where two copies of the site would clash.
 */
export const manifest = (lang: Locale): string =>
  JSON.stringify(
    {
      name: 'ZeroLuck',
      short_name: 'ZeroLuck',
      description: TEXTS[lang].description,
      lang,
      dir: 'ltr',
      start_url: './',
      scope: './',
      display: 'standalone',
      // One window for everything. `src/pwa/launch.ts` decides where it goes.
      launch_handler: { client_mode: 'focus-existing' },
      background_color: '#0c1119',
      theme_color: '#0c1119',
      categories: ['games'],
      icons: [
        { src: './icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        icon('icon-192', 192, 'any'),
        icon('icon-512', 512, 'any'),
        icon('icon-maskable', 512, 'maskable'),
        icon('icon-monochrome', 512, 'monochrome'),
      ],
      shortcuts: [
        { name: TEXTS[lang].games, url: './#/games', icons: [icon('icon-192', 192, 'any')] },
      ],
    },
    null,
    2,
  );
