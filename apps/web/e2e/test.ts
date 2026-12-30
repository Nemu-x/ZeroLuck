import { type BrowserContext, test as base } from '@playwright/test';

/**
 * Every browser test also proves that the security policy blocks nothing the site
 * needs: browsers report each violation on the console of the page. Afterwards everything
 * the test has opened is closed, or the machines of the CI run out of memory.
 */
export const test = base.extend<{ policy: undefined }>({
  policy: [
    async ({ browser, browserName }, use) => {
      const blocked: string[] = [];
      const watch = (context: BrowserContext) =>
        context.on('console', (message) => {
          const text = message.text();
          // Taking a picture in WebKit adds a stylesheet to the page.
          if (browserName === 'webkit' && text.startsWith('Refused to apply a stylesheet')) return;
          if (/Content[- ]Security[- ]Policy/i.test(text)) blocked.push(text);
        });
      browser.contexts().forEach(watch);
      const opened: BrowserContext[] = [];
      const { newContext } = browser;
      browser.newContext = async (options) => {
        const context = await newContext.call(browser, options);
        watch(context);
        opened.push(context);
        return context;
      };
      await use(undefined);
      browser.newContext = newContext;
      await Promise.all(opened.map((context) => context.close()));
      if (blocked.length) throw new Error(`blocked by the security policy:\n${blocked.join('\n')}`);
    },
    { auto: true },
  ],
});
