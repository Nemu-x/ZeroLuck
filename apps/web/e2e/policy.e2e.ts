// Its own `test`, because here the policy is meant to block something. All other
// tests fail if it blocks anything, see test.ts.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type Page, test } from '@playwright/test';

declare global {
  interface Window {
    blocked: string[];
    hacked?: boolean;
    fetched?: Promise<boolean>;
  }
}

/** Collects what the policy blocks from the first moment. */
async function guarded(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    window.blocked = [];
    addEventListener('securitypolicyviolation', (e) => window.blocked.push(e.effectiveDirective));
  });
  return () => page.evaluate(() => window.blocked);
}

test('injected code does not run', async ({ page, browserName }) => {
  const blocked = await guarded(page);
  await page.goto('/');
  // The theme script is inline too, but its hash is known.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
  expect(await blocked()).toEqual([]);

  // A real server of another origin that allows everybody. (A route of Playwright gets past the policy in WebKit.)
  let requests = 0;
  const other = createServer((_, response) => {
    requests++;
    response.writeHead(200, { 'access-control-allow-origin': '*' }).end();
  });
  await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${(other.address() as AddressInfo).port}/`;
  await page.evaluate((url) => {
    const script = document.createElement('script');
    script.textContent = 'window.hacked = true';
    document.head.append(script);
    document.body.insertAdjacentHTML('beforeend', '<img src="./missing.png" onerror="window.hacked = true">');
    const foreign = document.createElement('script');
    foreign.src = 'https://example.com/x.js';
    document.head.append(foreign);
    const frame = document.createElement('iframe');
    frame.src = 'https://example.com/';
    document.body.append(frame);
    window.fetched = fetch(url).then(() => true, () => false);
  }, address);
  const expected = ['frame-src', 'script-src-attr', 'script-src-elem', 'script-src-elem'];
  // WebKit does not always report a blocked request, so its result is checked too.
  const seen = async () => (await blocked()).filter((d) => browserName !== 'webkit' || d !== 'connect-src').sort();
  await expect.poll(seen).toEqual(browserName === 'webkit' ? expected : ['connect-src', ...expected]);
  expect(await page.evaluate(() => window.fetched)).toBe(false);
  expect(requests).toBe(0);
  other.close();
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('an inline script of a changed page does not run', async ({ page }) => {
  await page.route('/', async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace('</body>', '<script>window.hacked = true</script></body>');
    await route.fulfill({ response, body: html });
  });
  const blocked = await guarded(page);
  await page.goto('/');
  await expect(page.locator('.library')).toBeVisible();
  expect(await blocked()).toEqual(['script-src-elem']);
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('the real transport may use relays and WebRTC', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'the WebKit of Playwright has no WebRTC');
  const blocked = await guarded(page);
  // The relays belong to others and may be away. Opening the socket is what counts.
  const relay = page.waitForEvent('websocket', (socket) => socket.url().startsWith('wss://'));
  await page.goto('/#/morris');
  await page.getByRole('radio', { name: /^Friend online/ }).press('Space');
  await page.getByRole('button', { name: 'Create a link' }).click();
  await relay;
  // Firefox finds no way to itself on the machines of the CI, with or without the policy.
  if (browserName === 'firefox' && process.env['CI']) return;
  const echo = await page.evaluate(async () => {
    const [a, b] = [new RTCPeerConnection(), new RTCPeerConnection()];
    a.onicecandidate = ({ candidate }) => void b.addIceCandidate(candidate ?? undefined);
    b.onicecandidate = ({ candidate }) => void a.addIceCandidate(candidate ?? undefined);
    const channel = a.createDataChannel('test');
    const received = new Promise((resolve) => {
      b.ondatachannel = (e) => (e.channel.onmessage = ({ data }) => resolve(data));
    });
    channel.onopen = () => channel.send('hello');
    await a.setLocalDescription();
    await b.setRemoteDescription(a.localDescription as RTCSessionDescription);
    await b.setLocalDescription();
    await a.setRemoteDescription(b.localDescription as RTCSessionDescription);
    const answer = await received;
    a.close();
    b.close();
    return answer;
  });
  expect(echo).toBe('hello');
  expect(await blocked()).toEqual([]);
});

test('links tell other sites nothing about where they were', async ({ page }) => {
  await page.goto('/#/settings');
  expect(await page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name=referrer]')?.content)).toBe('no-referrer');
  const request = page.waitForRequest('https://github.com/**');
  await page.route('https://github.com/**', (route) => route.fulfill({ body: 'ok' }));
  await page.getByRole('link', { name: /source/i }).click();
  expect((await request).headers()['referer']).toBeUndefined();
});
