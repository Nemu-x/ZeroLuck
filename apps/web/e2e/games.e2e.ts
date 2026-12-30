import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { GAME_IDS, type GameId, HEX_SWAP, newEngine, noOverflow, point, press, savedMoves, selfPlay, start } from './helpers';
import { heading, invite, join, Lab, playOn } from './lab';
import { ORIGIN, visitor } from './origin';
import { test } from './test';

/** Plays the person's side with the engine until the game is over. */
async function playToTheEnd(page: Page, game: GameId, person: 0 | 1, depth: number): Promise<string> {
  for (;;) {
    await expect(heading(page, 'Computer is thinking')).toHaveCount(0, { timeout: 15_000 });
    const engine = await newEngine(await savedMoves(page), game);
    if (engine.outcome !== 'ongoing') return engine.outcome;
    if (engine.player !== person) continue;
    await press(page, engine.search(depth, 100_000, 2_000).best as number, game);
  }
}

test('Bagh-Chal: a full game as tigers against the computer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, [/^Computer$/, /Novice/, /^Tigers/], 'bagh-chal');
  const outcome = await playToTheEnd(page, 'bagh-chal', 1, 4);
  expect(outcome).toBe('win:1:captures');
  await expect(heading(page, 'You win')).toBeVisible();
  await expect(page.getByText('Five goats were caught').first()).toBeVisible();

  // One game was played, so its own statistics are shown, apart for each side.
  await page.goto('/#/games');
  await expect(page.getByRole('table')).toHaveCount(1);
  await expect(page.getByRole('table', { name: 'Against the computer: Tigers' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Novice/ })).toHaveText(/Novice100/);
  expect(errors).toEqual([]);
});

test('Gomoku: a full game against the computer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, [/^Computer$/, /Novice/, /^Black/], 'gomoku');
  await playToTheEnd(page, 'gomoku', 0, 6);
  await expect(heading(page, 'You win')).toBeVisible();
  await expect(page.getByText('Five in a row').first()).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Replay' })).toBeVisible();
  await page.goto('/#/games');
  await expect(page.getByRole('table', { name: 'Against the computer' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Hex: a full game against the computer', async ({ page }) => {
  await start(page, [/^Computer$/, /Novice/, /^White/], 'hex');
  await playToTheEnd(page, 'hex', 0, 1);
  await expect(heading(page, 'You win')).toBeVisible();
  await expect(page.getByText('The chain joins both sides').first()).toBeVisible();
  await expect(page.locator('.chain').first()).toBeAttached();
});

test('Hex: the swap by a press, by its button and from the keyboard', async ({ page }) => {
  await page.goto('/#/hex');
  await expect(page.getByRole('radio', { name: /^11 × 11/ })).toBeChecked();
  await start(page, [/^One device/], 'hex');
  const swap = page.getByRole('button', { name: 'Swap: take the stone' });
  const status = page.locator('p[role=status]');
  await point(page, 'c2').click();
  await expect(heading(page, 'Swap or place a stone?')).toBeVisible();
  await expect(point(page, 'c2')).toHaveAccessibleName('c2, white stone, can be taken over');
  await point(page, 'c2').click();
  await expect(status).toContainText('Black swaps and takes over the stone. It moves from c2 to b3.');
  await expect(point(page, 'b3')).toHaveAccessibleName('b3, black stone');
  await expect(point(page, 'c2')).toHaveAccessibleName('c2, empty');
  await expect(heading(page, 'Black has swapped')).toBeVisible();
  expect(await savedMoves(page)).toEqual([(1 << 4) | 2, HEX_SWAP]);
  await expect(swap).toHaveCount(0);

  await start(page, [/^One device/], 'hex');
  await point(page, 'g1').focus();
  await page.keyboard.press('Enter');
  await swap.press('Enter');
  await expect(point(page, 'a7')).toHaveAccessibleName('a7, black stone, White’s side, Black’s side');

  await start(page, [/^One device/], 'hex');
  await point(page, 'c2').click();
  await point(page, 'd4').click();
  await expect(point(page, 'd4')).toHaveAccessibleName('d4, black stone');
  await expect(swap).toHaveCount(0);
});

test('Hex: the keyboard and what it says', async ({ page }) => {
  await start(page, [/^One device/], 'hex');
  await page.locator('.point[tabindex="0"]').focus();
  await expect(point(page, 'd4')).toBeFocused();
  for (const [key, name] of [['ArrowDown', 'd5'], ['ArrowRight', 'e5'], ['ArrowUp', 'e4'], ['ArrowUp', 'e3']] as const) {
    await page.keyboard.press(key);
    await expect(point(page, name)).toBeFocused();
  }
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowUp');
  await expect(point(page, 'e1')).toHaveAccessibleName('e1, empty, White’s side');
  await page.keyboard.press('Space');
  await expect(page.locator('p[role=status]')).toContainText('White places on e1. Black to move Swap or place a stone?');
});

const turnAfter = async (moves: readonly number[]) => {
  const engine = await newEngine(moves, 'fanorona');
  return { player: engine.player, codes: [...engine.legalMoves()] };
};

test('Fanorona: a full game against the computer', async ({ page }) => {
  await start(page, [/^Computer$/, /Novice/, /^White/], 'fanorona');
  await playToTheEnd(page, 'fanorona', 0, 2);
  await expect(heading(page, 'You win')).toBeVisible();
});

test('Fanorona: the choice between two groups', async ({ page }) => {
  await start(page, [/^One device/], 'fanorona');
  // The very first step along the third row has a black man in front and one behind.
  await point(page, 'd3').click();
  await point(page, 'e3').click();
  await expect(heading(page, 'Which men do you take?')).toBeVisible();
  await expect(point(page, 'f3')).toHaveAccessibleName('f3, black man, would be taken by approach, available');
  await expect(point(page, 'c3')).toHaveAccessibleName('c3, black man, would be taken by withdrawal, available');
  await point(page, 'g3').click();
  await expect(page.getByText('Press one of the marked men, or the empty point to go back').first()).toBeVisible();
  expect(await savedMoves(page)).toEqual([]);
  // The empty point takes the step back.
  await point(page, 'e3').click();
  await expect(heading(page, 'Choose where to go')).toBeVisible();
  await point(page, 'e3').click();
  await point(page, 'c3').click();
  await expect(page.locator('p[role=status]')).toContainText('White moves d3 to e3 and takes by withdrawal: c3.');
  await expect(point(page, 'f3')).toHaveAccessibleName(/^f3, black man/);
  expect(await savedMoves(page)).toEqual([(2 << 12) | (21 << 6) | 22]);
});

test('Hnefatafl: a full game against the computer', async ({ page }) => {
  await start(page, [/^Computer$/, /Novice/, /^Defenders/], 'hnefatafl');
  await playToTheEnd(page, 'hnefatafl', 1, 3);
  await expect(heading(page, 'You win')).toBeVisible();
});

test('Hnefatafl: the whole tutorial', async ({ page }) => {
  await page.goto('/#/hnefatafl/learn/5');
  await point(page, 'h6').click();
  await point(page, 'h8').click();
  await expect(page.getByText('Not quite. Try another move.')).toBeVisible();
  await tutorial(page, 'hnefatafl', [
    ['e9', 'e5'],
    ['c4', 'c1'],
    ['g6', 'g1'],
    ['d2', 'd6'],
    ['d3', 'a3'],
    ['f1', 'f4'],
    ['f3', 'f1', 'f1', 'k1'],
  ]);
});

test('Hnefatafl: the keyboard, the throne and what it says', async ({ page }) => {
  await start(page, [/^One device/], 'hnefatafl');
  const status = page.locator('p[role=status]');
  await expect(point(page, 'f6')).toHaveAccessibleName('f6, king');
  await expect(point(page, 'a1')).toHaveAccessibleName('a1, empty, for the king only');
  await point(page, 'd1').focus();
  await page.keyboard.press('Enter');
  await expect(point(page, 'd1')).toHaveAccessibleName('d1, attacker, selected');
  await point(page, 'a1').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Only the king may stop on the throne and in the corners').first()).toBeVisible();
  await point(page, 'd1').focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(point(page, 'd3')).toHaveAccessibleName('d3, empty, available');
  await page.keyboard.press('Space');
  await expect(status).toContainText('Attackers move d1 to d3. Defenders to move');
});

test('Raumschach: a full game against the computer', async ({ page }) => {
  await start(page, [/^Computer$/, /Novice/, /^White/], 'raumschach');
  await playToTheEnd(page, 'raumschach', 0, 4);
  await expect(heading(page, 'You win')).toBeVisible();
  await expect(page.getByText('Checkmate').first()).toBeVisible();
});

test('Raumschach: the whole tutorial', async ({ page }) => {
  await page.goto('/#/raumschach/learn/4');
  await point(page, 'Cc3').click();
  await point(page, 'Dc5').click();
  await expect(page.getByText('Not quite. Try another move.')).toBeVisible();
  await tutorial(page, 'raumschach', [
    ['Ac3', 'Ec3'],
    ['Bb2', 'Db4'],
    ['Ba1', 'Dc3'],
    ['Cc3', 'Ec4'],
    ['Bc2', 'Cc3'],
    ['Cc1', 'Ea1'],
    ['Da5', 'Ea5', 'Queen'],
    ['Aa4', 'Dd4'],
  ]);
});

test('Raumschach: the keyboard, a pawn that turns back and what it becomes', async ({ page }) => {
  await start(page, [/^One device/], 'raumschach');
  const status = page.locator('p[role=status]');
  await expect(point(page, 'Ac1')).toHaveAccessibleName('Ac1, white king');
  await point(page, 'Ab1').focus();
  await page.keyboard.press('Enter');
  await expect(point(page, 'Ab1')).toHaveAccessibleName('Ab1, white knight, selected');
  await point(page, 'Ac3').focus();
  await expect(point(page, 'Ac3')).toHaveAccessibleName('Ac3, empty, available');
  await page.keyboard.press('Space');
  await expect(status).toContainText('White: knight Ab1 to Ac3. Black to move');

  await page.goto('/#/raumschach/learn/7');
  for (const name of ['Da5', 'Ea5']) await point(page, name).press('Enter');
  const unicorn = page.getByRole('button', { name: 'Unicorn' });
  await expect(unicorn).toBeVisible();
  await point(page, 'Ea5').press('Enter');
  await expect(unicorn).toHaveCount(0);
  await expect(point(page, 'Da5')).toHaveAccessibleName('Da5, white pawn, selected');
  await point(page, 'Ea5').press('Enter');
  await unicorn.press('Enter');
  await expect(point(page, 'Ea5')).toHaveAccessibleName('Ea5, white unicorn');
});

test('Raumschach: promotion in a game survives a refresh', async ({ page }) => {
  test.setTimeout(150_000);
  let moves: number[] = [];
  for (const depth of [[2, 3], [1, 4], [2, 1], [1, 2]] as const) {
    moves = (await selfPlay(depth, 'raumschach')).moves;
    moves = moves.slice(0, moves.findIndex((code) => code >> 14 > 0) + 1);
    if (moves.length > 0) break;
  }
  expect(moves.length).toBeGreaterThan(0);
  await start(page, [/^One device/], 'raumschach');
  for (const code of moves) await press(page, code, 'raumschach');
  await expect(page.locator('p[role=status]')).toContainText(/becomes a (queen|rook|bishop|knight|unicorn)/);
  await expect.poll(() => savedMoves(page)).toEqual(moves);
  await page.reload();
  const cell = (moves.at(-1) as number) >> 7 & 127;
  const name = `${'ABCDE'[Math.floor(cell / 25)]}${'abcde'[cell % 5]}${(Math.floor(cell / 5) % 5) + 1}`;
  await expect(point(page, name)).toHaveAccessibleName(/(queen|rook|bishop|knight|unicorn)/);
});

test('Twelve Men’s Morris: a full game against the computer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, [/^Computer$/, /Novice/, /^Ivory/], 'twelve-mens-morris');
  await expect(page.getByRole('img', { name: /12/ })).toHaveCount(2);
  await playToTheEnd(page, 'twelve-mens-morris', 0, 6);
  await expect(heading(page, 'You win')).toBeVisible();
  await page.goto('/#/games');
  await expect(page.getByRole('table', { name: 'Against the computer' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Novice/ })).toHaveText(/Novice100/);
  await expect(page.getByText('Twelve Men’s Morris').first()).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [game, depth, titles] of [
  ['bagh-chal', [3, 4], ['Goats win', 'Tigers win']],
  ['gomoku', [4, 2], ['Black wins', 'White wins']],
  ['hex', [2, 1], ['White wins', 'Black wins']],
  ['fanorona', [3, 1], ['White wins', 'Black wins']],
  ['twelve-mens-morris', [4, 2], ['Ivory wins', 'Graphite wins']],
  ['hnefatafl', [1, 3], ['The attackers win', 'The defenders win']],
  ['raumschach', [1, 3], ['White wins', 'Black wins']],
] as const) {
  test(`${game}: a game on one device, a refresh and the replay`, async ({ page }) => {
    const { moves, outcome } = await selfPlay(depth, game);
    await start(page, [/^One device/], game);
    const half = Math.floor(moves.length / 2);
    for (const code of moves.slice(0, half)) await press(page, code, game);
    await expect.poll(async () => (await savedMoves(page)).length).toBe(half);
    await page.reload();
    for (const code of moves.slice(half)) await press(page, code, game);
    const title = outcome.startsWith('draw') ? 'Draw' : titles[outcome.startsWith('win:0') ? 0 : 1];
    await expect(heading(page, title)).toBeVisible();
    await expect.poll(() => savedMoves(page)).toEqual(moves);

    await page.getByRole('button', { name: 'To the start' }).click();
    await expect(page.getByText('Start position')).toBeVisible();
    const slider = page.getByRole('slider', { name: 'Replay' });
    await slider.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuetext', new RegExp(`Move 1 of ${moves.length}`));
    await page.getByRole('button', { name: 'To the end' }).click();
    await page.getByRole('button', { name: 'Previous move' }).click();
    await expect(page.getByText(`Move ${moves.length - 1} of ${moves.length}`)).toBeVisible();
    await page.getByRole('button', { name: 'Play again' }).click();
    await expect(page.getByRole('slider')).toHaveCount(0);
    expect(await savedMoves(page)).toEqual([]);
  });

  test(`${game}: a whole game by link with a reload and a rematch`, async ({ browser }) => {
    test.setTimeout(150_000);
    const { moves, outcome } = await selfPlay(depth, game);
    const lab = new Lab(browser);
    const [host, guest] = [await lab.visitor(), await lab.visitor()];
    const link = await invite(host, game);
    expect(link).toContain(`/#/${game}/room/`);
    await join(guest, link);
    const half = Math.floor(moves.length / 2);
    await playOn(host, guest, [], moves.slice(0, half), game);
    await guest.reload();
    await playOn(host, guest, moves.slice(0, half), moves.slice(half), game);
    const [mine, theirs] = outcome.startsWith('draw')
      ? ['Draw', 'Draw']
      : outcome.startsWith('win:0')
        ? ['You win', 'Opponent wins']
        : ['Opponent wins', 'You win'];
    await expect(heading(host, mine)).toBeVisible();
    await expect(heading(guest, theirs)).toBeVisible();

    await host.getByRole('button', { name: 'Play again' }).click();
    await guest.getByRole('button', { name: 'Play again' }).click();
    await expect(guest.locator('.seat-bottom .seat.active')).toBeVisible();
    await guest.goto('/#/games');
    await expect(guest.getByRole('table', { name: 'Against people online' })).toContainText('1');
    await expect(guest.getByRole('listitem')).toHaveCount(2);
  });
}

async function tutorial(page: Page, game: GameId, lessons: readonly (readonly string[])[]): Promise<void> {
  await page.goto(`/#/${game}/learn/1`);
  for (const [i, names] of lessons.entries()) {
    await expect(page.getByText(`Lesson ${i + 1} of ${lessons.length}`)).toBeVisible();
    for (const name of names) {
      const isButton = name.length > 3;
      if (!isButton) await expect(page.locator('.point.target').first()).toBeAttached();
      const target = isButton ? page.getByRole('button', { name }) : point(page, name);
      await expect(target).toBeVisible();
      await target.click();
    }
    await page.getByRole('link', { name: i < lessons.length - 1 ? 'Next lesson' : 'Play a game' }).click();
  }
  await expect(page).toHaveURL(new RegExp(`#/${game}$`));
}

test('Bagh-Chal: the whole tutorial', async ({ page }) => {
  await page.goto('/#/bagh-chal/learn/2');
  await point(page, 'c2').click();
  await expect(page.getByText('Not quite. Try another move.')).toBeVisible();
  await expect(point(page, 'c2')).toHaveAccessibleName('c2, empty, available');
  await tutorial(page, 'bagh-chal', [
    ['c1', 'c5'],
    ['c3'],
    ['a1', 'c3'],
    ['b2', 'c3', 'c3', 'c5'],
    ['e1', 'd1'],
    ['e4', 'e2'],
    ['c3'],
  ]);
});

test('Gomoku: the whole tutorial', async ({ page }) => {
  await tutorial(page, 'gomoku', [['g8', 'g9'], ['j10'], ['j9'], ['g10'], ['f8', 'j8'], ['h8', 'e8', 'i8']]);
});

test('Hex: the whole tutorial', async ({ page }) => {
  await page.goto('/#/hex/learn/3');
  await point(page, 'c1').click();
  await expect(page.getByText('Not quite. Try another move.')).toBeVisible();
  await tutorial(page, 'hex', [['a5'], ['e2'], ['c3'], ['c3', 'd1', 'a5'], ['b4'], ['c3', 'c4'], ['c4']]);
});

test('Fanorona: the whole tutorial', async ({ page }) => {
  await page.goto('/#/fanorona/learn/3');
  await point(page, 'e3').click();
  await point(page, 'f3').click();
  await point(page, 'g3').click();
  await expect(page.getByText('Not quite. Try another move.')).toBeVisible();
  await tutorial(page, 'fanorona', [
    ['d2', 'd3'],
    ['e3', 'f3'],
    ['e3', 'f3', 'b3'],
    ['b2', 'c3'],
    ['b2', 'b3', 'c3'],
    ['g2', 'f2', 'End turn'],
    ['e2', 'e3', 'f3'],
  ]);
});

test('Fanorona: the keyboard and what it says', async ({ page }) => {
  await start(page, [/^One device/], 'fanorona');
  await page.locator('.point[tabindex="0"]').focus();
  await expect(point(page, 'a5')).toHaveAccessibleName('a5, black man');
  await point(page, 'd2').focus();
  const status = page.locator('p[role=status]');
  await page.keyboard.press('Enter');
  await expect(point(page, 'd2')).toHaveAccessibleName('d2, white man, selected');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  await expect(point(page, 'e3')).toHaveAccessibleName('e3, empty, available');
  await page.keyboard.press('Space');
  await expect(status).toContainText('White moves d2 to e3 and takes by approach: f4, g5. Black to move');
});

test('Twelve Men’s Morris: the whole tutorial, with the draw on a full board', async ({ page }) => {
  await page.goto('/#/twelve-mens-morris/learn/8');
  await point(page, 'b2').click();
  await expect(page.getByText('Not quite. Try another move.')).toBeVisible();
  await expect(point(page, 'b2')).toHaveAccessibleName('b2, empty, available');
  await point(page, 'g1').click();
  await expect(page.getByText(/nobody can move: a draw/)).toBeVisible();
  await tutorial(page, 'twelve-mens-morris', [
    ['a1', 'g1'],
    ['c5'],
    ['a7', 'g4'],
    ['d6'],
    ['b6', 'a7'],
    ['a7', 'b6', 'g1', 'b6', 'a7', 'd2'],
    ['d2', 'e5'],
    ['g1'],
    ['c4', 'c3', 'g4'],
  ]);
});

test('Twelve Men’s Morris: the keyboard and what it says', async ({ page }) => {
  await start(page, [/^One device/], 'twelve-mens-morris');
  await page.locator('.point[tabindex="0"]').focus();
  await expect(point(page, 'a7')).toBeFocused();
  const status = page.locator('p[role=status]');
  // Ivory takes the diagonal a7, b6, c5 and Graphite answers on d7 and g7.
  await page.keyboard.press('Enter');
  await expect(status).toContainText('Ivory places on a7. Graphite to move');
  for (const name of ['d7', 'b6', 'g7', 'c5']) {
    await point(page, name).focus();
    await page.keyboard.press('Space');
  }
  await expect(status).toContainText('Mill! Take a piece');
  await page.keyboard.press('Enter');
  await expect(status).toContainText('You cannot do that here');
  await point(page, 'd7').focus();
  await expect(point(page, 'd7')).toHaveAccessibleName('d7, graphite piece, available');
  await page.keyboard.press('Enter');
  await expect(status).toContainText('Ivory takes d7.');
});

test('Bagh-Chal: the keyboard and what it says', async ({ page }) => {
  await start(page, [/^One device/], 'bagh-chal');
  await page.locator('.point[tabindex="0"]').focus();
  await expect(point(page, 'a5')).toBeFocused();
  await expect(point(page, 'a5')).toHaveAccessibleName('a5, tiger');
  for (const key of ['ArrowRight', 'ArrowDown', 'Enter']) await page.keyboard.press(key);
  const status = page.locator('p[role=status]');
  await expect(status).toContainText('Goats place on b4. Tigers to move A goat is within reach');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(point(page, 'a5')).toHaveAccessibleName('a5, tiger, selected');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(status).toContainText('To take a goat, choose the empty point right behind it');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(status).toContainText('Tigers jump a5 to c3 and take the goat on b4. Goats to move');
  await expect(page.getByRole('img', { name: 'Goats caught: 1' })).toBeVisible();
});

test('Gomoku: the keyboard and what it says', async ({ page }) => {
  await start(page, [/^One device/], 'gomoku');
  await page.locator('.point[tabindex="0"]').focus();
  await expect(point(page, 'h8')).toBeFocused();
  await page.keyboard.press('Enter');
  const status = page.locator('p[role=status]');
  await expect(status).toContainText('Black places on h8. White to move Place a stone');
  await page.keyboard.press('Enter');
  await expect(status).toContainText('That point is taken');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await expect(point(page, 'h9')).toHaveAccessibleName('h9, white stone');
});

test('every game stands in the library and none loads before it is needed', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (r) => scripts.push(r.url()));
  await page.goto('/');
  await expect(page.locator('.hero-board')).toHaveCount(GAME_IDS.length);
  await page.waitForLoadState('networkidle');
  expect(scripts.filter((url) => /\/(morris|family|twelve-mens-morris|bagh-chal|gomoku|hex|fanorona|hnefatafl|raumschach)-|wasm/.test(url))).toEqual([]);
  await page.getByRole('link', { name: 'Play Gomoku' }).click();
  await expect(page.getByRole('heading', { name: 'Gomoku' })).toBeVisible();
  expect(scripts.filter((url) => /\/(morris|family|twelve-mens-morris|bagh-chal)-/.test(url))).toEqual([]);
});

test('a game that cannot be loaded says so and comes back after a reload', async ({ page }) => {
  const chunk = '**/assets/gomoku-*.js';
  await page.route(chunk, (route) => route.abort());
  await page.goto('/#/gomoku');
  await expect(heading(page, 'The game could not be loaded')).toBeVisible();
  await page.unroute(chunk);
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('radio', { name: /^One device/ })).toBeVisible();
});

test('games, statistics and a match saved by version 0.1 open unchanged', async ({ browser }) => {
  const saved = JSON.parse(await readFile(new URL('../fixtures/v0.1.json', import.meta.url), 'utf8'));
  const context = await browser.newContext({ baseURL: ORIGIN, storageState: visitor({ board: 'flat' }) });
  const page = await context.newPage();
  await page.goto('/#/settings');
  const file = { name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved.export)) };
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText('Added: 7. Already here: 0. Rejected: 0.')).toBeVisible();
  await page.goto('/#/games');
  await expect(page.getByRole('listitem')).toHaveCount(7);
  await expect(page.getByRole('row', { name: /Novice/ })).toHaveText('Novice100');
  await expect(page.getByRole('row', { name: /Casual/ })).toHaveText('Casual010');
  await expect(page.getByRole('row', { name: /Master/ })).toHaveText('Master001');
  await page.goto('/#/morris/game/won-by-pieces');
  await expect(heading(page, 'You win')).toBeVisible();
  // The address of one game does not open another one's.
  await page.goto('/#/gomoku/game/won-by-pieces');
  await expect(page).toHaveURL(/#\/morris\/game\/won-by-pieces$/);
  await expect(heading(page, 'You win')).toBeVisible();
  await context.close();
});

test.describe('with a finger on a small phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test('Gomoku: a tap aims, a second one or the button places', async ({ page }) => {
    await start(page, [/^One device/], 'gomoku');
    const before = await point(page, 'h8').boundingBox();
    await point(page, 'h8').tap();
    await expect(heading(page, 'Aiming at h8')).toBeVisible();
    // The board must not move between the two taps.
    expect(await point(page, 'h8').boundingBox()).toEqual(before);
    await expect(point(page, 'h8')).toHaveAccessibleName('h8, empty, selected');
    await point(page, 'i8').tap();
    await expect(heading(page, 'Aiming at i8')).toBeVisible();
    await page.screenshot({ path: 'test-results/screens/aim-360.png' });
    expect(await savedMoves(page)).toEqual([]);
    await page.getByRole('button', { name: 'Place here' }).click();
    await expect(point(page, 'i8')).toHaveAccessibleName('i8, black stone');
    await point(page, 'i9').tap();
    await point(page, 'i9').tap();
    await expect(point(page, 'i9')).toHaveAccessibleName('i9, white stone');
    expect(await savedMoves(page)).toHaveLength(2);
  });

  for (const size of [/^9 × 9/, /^11 × 11/, /^13 × 13/]) {
    test(`Hex: a tap aims on ${size.source.slice(1)}, also at the stone to swap`, async ({ page }) => {
      await page.goto('/#/hex');
      await expect(page.getByRole('radio', { name: /^9 × 9/ })).toBeChecked();
      await noOverflow(page);
      await start(page, [/^One device/, size], 'hex');
      const still = async (name: string, title: string) => {
        const before = await point(page, name).boundingBox();
        await point(page, name).tap();
        await expect(heading(page, title)).toBeVisible();
        expect(await point(page, name).boundingBox()).toEqual(before);
      };
      await still('f4', 'Aiming at f4');
      await point(page, 'f4').tap();
      await expect(heading(page, 'Swap or place a stone?')).toBeVisible();
      await still('e5', 'Aiming at e5');
      await still('f4', 'Aiming at f4');
      await page.screenshot({ path: `test-results/screens/hex-aim-${size.source.replace(/\D/g, '')}.png` });
      await expect(page.getByRole('button', { name: 'Place here' })).toHaveCount(0);
      await point(page, 'f4').tap();
      await expect(point(page, 'd6')).toHaveAccessibleName('d6, black stone');
      await still('g7', 'Aiming at g7');
    });
  }

  test('Fanorona: the board stays under the finger while a man goes on', async ({ page }) => {
    await start(page, [/^One device/], 'fanorona');
    const before = await point(page, 'a1').boundingBox();
    const still = async () => expect(await point(page, 'a1').boundingBox()).toEqual(before);
    await point(page, 'd3').tap();
    await point(page, 'e3').tap();
    await expect(heading(page, 'Which men do you take?')).toBeVisible();
    await still();
    await point(page, 'f3').tap();
    // Play on until a man may capture again, which brings the button.
    const moves = await savedMoves(page);
    for (let goesOn = false; !goesOn; ) {
      const { player, codes } = await turnAfter(moves);
      const again = [];
      for (const code of codes) if ((await turnAfter([...moves, code])).player === player) again.push(code);
      goesOn = again.length > 0;
      const code = (again[0] ?? codes[0]) as number;
      await press(page, code, 'fanorona');
      moves.push(code);
    }
    await expect(page.getByRole('button', { name: 'End turn' })).toBeVisible();
    await still();
    await page.getByRole('button', { name: 'End turn' }).tap();
    await expect(page.getByRole('button', { name: 'End turn' })).toHaveCount(0);
    await still();
  });

  test('Bagh-Chal: points are large enough for a single tap', async ({ page }) => {
    await start(page, [/^One device/], 'bagh-chal');
    await point(page, 'c3').tap();
    await expect(point(page, 'c3')).toHaveAccessibleName(/goat/);
  });
});

test('a dropped connection while the engine loads does not stop the game', async ({ page }) => {
  let drops = 0;
  // Only the first download fails.
  await page.route('**/assets/wasm_engine_bg-*.wasm', (route) => (drops++ < 1 ? route.abort() : route.continue()));
  await start(page, [/One device/]);
  await point(page, 'a7').click();
  await expect(point(page, 'a7')).toHaveAccessibleName('a7, ivory piece');
  expect(drops).toBeGreaterThan(1);
});
