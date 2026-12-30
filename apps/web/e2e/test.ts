import { type BrowserContext, test as base } from '@playwright/test';

/**
 * Every browser test also proves that the security policy blocks nothing the site
 * needs: Chromium reports each violation on the console of the page.
 */
export const test = base.extend<{ policy: undefined }>({
  policy: [
    async ({ browser }, use) => {
      const blocked: string[] = [];
      const watch = (context: BrowserContext) =>
        context.on('console', (message) => {
          if (/Content Security Policy/i.test(message.text())) blocked.push(message.text());
        });
      browser.contexts().forEach(watch);
      const { newContext } = browser;
      browser.newContext = async (options) => {
        const context = await newContext.call(browser, options);
        watch(context);
        return context;
      };
      await use(undefined);
      browser.newContext = newContext;
      if (blocked.length) throw new Error(`blocked by the security policy:\n${blocked.join('\n')}`);
    },
    { auto: true },
  ],
});
