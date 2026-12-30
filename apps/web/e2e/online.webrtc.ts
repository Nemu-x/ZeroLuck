import { expect, type Page } from '@playwright/test';
import { newEngine, press, selfPlay } from './helpers';
import { ORIGIN, visitor } from './origin';
import { test } from './test';

/** Both players sit on this machine, so success says nothing about two different networks. */
test('a real game over WebRTC and public relays', async ({ browser }) => {
  test.setTimeout(240_000);
  const open = async () => {
    const context = await browser.newContext({ baseURL: ORIGIN, storageState: visitor({ board: 'flat' }) });
    return context.newPage();
  };
  const [host, guest] = [await open(), await open()];
  const relays = new Set<string>();
  host.on('websocket', (socket) => socket.on('framereceived', () => relays.add(new URL(socket.url()).host)));
  const myTurn = (page: Page, timeout: number) =>
    expect(page.locator('.seat-bottom .seat.active')).toBeVisible({ timeout });
  const timed = async (what: string, wait: Promise<unknown>) => {
    const from = performance.now();
    await wait;
    console.log(`${what}: ${Math.round(performance.now() - from)} ms`);
  };

  await host.goto('/#/morris');
  await host.getByRole('radio', { name: 'Friend online' }).press('Space');
  await host.getByRole('radio', { name: /^Ivory/ }).press('Space');
  await host.getByRole('button', { name: 'Create a link' }).click();
  await guest.goto(await host.getByRole('textbox').inputValue());
  await guest.getByRole('button', { name: 'Join the game' }).click();
  await timed('paired after', myTurn(host, 60_000));

  const { moves, outcome } = await selfPlay([4, 1]);
  const engine = await newEngine();
  for (const [i, code] of moves.entries()) {
    const page = engine.player === 0 ? host : guest;
    if (i === Math.floor(moves.length / 2)) {
      await guest.reload();
      await timed('back after a reload in', expect(guest.locator('.actions button').last()).toBeEnabled({ timeout: 60_000 }));
    }
    await myTurn(page, 60_000);
    await expect(page.getByRole('heading', { name: /Opponent’s turn|Reconnecting/ })).toHaveCount(0, { timeout: 60_000 });
    await press(page, code);
    engine.apply(code);
  }
  const hostWon = outcome.startsWith('win:0');
  const draw = outcome.startsWith('draw');
  await expect(host.getByRole('heading', { name: draw ? 'Draw' : hostWon ? 'You win' : 'Opponent wins' })).toBeVisible();
  await expect(guest.getByRole('heading', { name: draw ? 'Draw' : hostWon ? 'Opponent wins' : 'You win' })).toBeVisible();
  console.log(`${moves.length} moves, ${outcome}, relays: ${[...relays].sort().join(', ')}`);
});
