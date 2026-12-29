/** Another port can be chosen when several checkouts are tested on one machine. */
export const PORT = Number(process.env['E2E_PORT'] ?? 4917);
export const ORIGIN = `http://localhost:${PORT}`;

/** Browser storage of a returning visitor with these settings. */
export const visitor = (settings: object) => ({
  cookies: [],
  origins: [{ origin: ORIGIN, localStorage: [{ name: 'zeroluck.settings', value: JSON.stringify(settings) }] }],
});
