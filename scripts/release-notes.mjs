// Prints the part of CHANGELOG.md about one version. usage: release-notes.mjs v0.1.0
import { readFileSync } from 'node:fs';

const version = process.argv[2]?.replace(/^v/, '');
const sections = readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n').split(/^## /m);
const notes = sections.find((section) => section.startsWith(`[${version}]`));
if (!notes) {
  console.error(`CHANGELOG.md has no section for ${version}`);
  process.exit(1);
}
// Without the heading and the link targets at the end of the file.
console.log(notes.replace(/^.*\n/, '').replace(/^\[[^\]]+\]: .*$/gm, '').trim());
