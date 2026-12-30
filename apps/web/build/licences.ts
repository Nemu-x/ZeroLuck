const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const inline = (text: string) =>
  escape(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    // The only link leads to the licence of the repository, which the site does not hold.
    .replace(/\[([^\]]+)\]\(LICENSE\)/g, '<a href="https://github.com/Nemu-x/ZeroLuck/blob/main/LICENSE">$1</a>');

/** Knows only the few forms `scripts/licenses.mjs` writes. */
export function licencesToHtml(markdown: string): string {
  const out: string[] = [];
  const parts = markdown.replace(/\r\n/g, '\n').split(/^````text\n([\s\S]*?)\n````$/m);
  parts.forEach((part, i) => {
    if (i % 2) return out.push(`<pre>${escape(part)}</pre>`);
    for (const block of part.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean)) {
      const [, marks, title] = /^(#{1,3}) (.*)$/.exec(block) ?? [];
      out.push(marks ? `<h${marks.length}>${inline(title as string)}</h${marks.length}>` : `<p>${inline(block)}</p>`);
    }
    return undefined;
  });
  return out.join('\n');
}

export const LICENCES_STYLE = `
:root { color-scheme: light dark; background: light-dark(#e9edf2, #0c1119); color: light-dark(#121a26, #f3efe4); font: 400 1rem/1.5 system-ui, sans-serif; }
body { max-width: 720px; margin: 0 auto; padding: 20px; }
h1, h2, h3 { line-height: 1.2; overflow-wrap: anywhere; }
h3 { margin-top: 2.5rem; }
a { color: inherit; }
a:focus-visible, pre:focus-visible { outline: 3px solid light-dark(#0a6b4d, #5fd6a8); outline-offset: 3px; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.85rem; }
`;

export const licencesPage = (markdown: string, policy: string): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${policy}" />
    <meta name="referrer" content="no-referrer" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="icon" href="./icon.svg" type="image/svg+xml" />
    <title>Third-party licences · ZeroLuck</title>
    <style>${LICENCES_STYLE}</style>
  </head>
  <body>
    <p><a href="./#/settings">Back to ZeroLuck</a></p>
${licencesToHtml(markdown)}
  </body>
</html>
`;
