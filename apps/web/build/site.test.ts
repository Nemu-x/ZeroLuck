import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { licencesToHtml } from './licences';
import { policyFor } from './site';

test('the page of licences holds every package and no markup of its own', () => {
  const markdown = readFileSync(new URL('../../../THIRD_PARTY_LICENSES.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const html = licencesToHtml(markdown);
  const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;
  expect(count(html, /<h3>/g)).toBe(count(markdown, /^### /gm));
  expect(count(html, /<pre>/g)).toBe(count(markdown, /^````text$/gm));
  expect(html).not.toContain('````');
  expect(html.replace(/<\/?(h[1-3]|p|pre|code|a)( href="[^"]*")?>/g, '')).not.toMatch(/[<>]/);
  expect(licencesToHtml('# A\n\n````text\n# <b> & "c"\n\n## d\n````')).toBe('<h1>A</h1>\n<pre># &lt;b&gt; &amp; &quot;c&quot;\n\n## d</pre>');
});

test('the policy allows exactly the inline scripts of the page', () => {
  const policy = policyFor('<script>a()</script><script type="module" src="./b.js"></script>');
  const hash = createHash('sha256').update('a()').digest('base64');
  expect(policy).toContain(`script-src 'self' 'wasm-unsafe-eval' 'sha256-${hash}';`);
  expect(policy).not.toMatch(/unsafe-inline|'unsafe-eval'/);
});
