#!/usr/bin/env node
// Usage: node hooks/link-references.test.mjs
import assert from 'node:assert/strict';
import { linkReferences, repoFromRemote } from './lib/link-references.mjs';

let pass = 0;
let fail = 0;
function step(label, fn) {
  try { fn(); pass++; console.log(`  ok   ${label}`); }
  catch (e) { fail++; console.log(`  FAIL ${label}\n       ${e.message}`); }
}
const url = (repo, n) => `https://github.com/${repo}/issues/${n}`;
const becomes = (input, expected, repo = 'o/r') => step(JSON.stringify(input), () => assert.equal(linkReferences(input, repo), expected));
const unchanged = (input, repo) => becomes(input, input, repo);

console.log('\nlinks - references become links');
becomes('PR #57 is ready', `PR [#57](${url('o/r', 57)}) is ready`);
becomes('see a-b/c.d#12, then #3.', `see [a-b/c.d#12](${url('a-b/c.d', 12)}), then [#3](${url('o/r', 3)}).`);
becomes('(#4)', `([#4](${url('o/r', 4)}))`);
becomes('https://github.com/o/r/pull/9.', '[o/r#9](https://github.com/o/r/pull/9).');
becomes('- **#5** done', `- **[#5](${url('o/r', 5)})** done`);

console.log('\nlinks - everything else is left as written');
unchanged('`#57` and `o/r#5`');
unchanged('[#57](https://example.com/x)');
unchanged('```sh\ngit log #57\n```');
unchanged('~~~\n#1\n```\n#2\n~~~');
unchanged('color #123abc and page.html#12');
unchanged('# 12 things\n## Heading');
unchanged('https://github.com/o/r/pull/9/files');
unchanged('https://github.com/o/r/pull/9#discussion_r1');
unchanged('<https://github.com/o/r/pull/9>');
unchanged('PR #57', null);
unchanged('background #000 and #123456');
step('a huge line is skipped quickly', () => {
  const started = Date.now();
  linkReferences(`#1 ${'['.repeat(200000)}`, 'o/r');
  assert.ok(Date.now() - started < 200);
});
becomes('```\n#1\n```\n#2', `\`\`\`\n#1\n\`\`\`\n[#2](${url('o/r', 2)})`);

console.log('\nlinks - the repo of a remote');
for (const remote of ['https://github.com/o/r.git', 'git@github.com:o/r.git', 'https://github.com/o/r', 'ssh://git@github.com/o/r.git\n']) {
  step(remote.trim(), () => assert.equal(repoFromRemote(remote), 'o/r'));
}
step('another host', () => assert.equal(repoFromRemote('https://gitlab.com/o/r.git'), null));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
