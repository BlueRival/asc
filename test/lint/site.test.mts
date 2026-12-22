import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';
import { parse } from 'yaml';
import { scratchIn } from '../../.github/scripts/scratch.mts';
import { Project } from '../../lint/site-schema.mts';
import { readSite, siteProblems } from '../../lint/site.mts';

const scratch = scratchIn(tmpdir());

const SITE = fileURLToPath(new URL('../../site/', import.meta.url));

const PROJECT = [
  'schema: 2',
  'type: npm-package',
  'name: example',
  'released: true',
  'categories: [data]',
  'mascot: bison',
  'tag_line: example does one thing.',
  'summary: example does one thing well.',
  'repository: https://github.com/BlueRival/example',
  'license: MIT',
].join('\n');

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

// A small folder that breaks no rule. Each case below changes it in one place.
const VALID: ReadonlyMap<string, string> = new Map([
  ['project.yaml', PROJECT],
  ['public/theme.js', ''],
  ['pages/overview/page.yaml', 'schema: 2\ntype: overview\n'],
  [
    'pages/overview/overview.md',
    '## Points {#points}\n\n### Fast\n\nIt is fast. [Read more](/oss).\n\n![A map.](map.svg "wide")\n',
  ],
  ['pages/overview/public/map.svg', SVG],
  [
    'pages/overview/examples/example.md',
    '## Example\n\nIt looks a number up.\n\n```javascript Example of example\nconsole.log(1);\n```\n',
  ],
  [
    'pages/overview/history.md',
    '## 1.1.0 - 2026-12-17\n\nFixed a bug.\n\n## 1.0.0 - 2019-02-20\n',
  ],
]);

const PAGE = 'pages/overview/page.yaml';
const POINTS = 'pages/overview/overview.md';
const EXAMPLE = 'pages/overview/examples/example.md';
const HISTORY = 'pages/overview/history.md';

/** The valid folder with some files replaced, and those given as undefined removed. */
function changed(
  files: Readonly<Record<string, string | undefined>>,
): ReadonlyMap<string, string> {
  const result = new Map(VALID);
  for (const [path, text] of Object.entries(files)) {
    if (text === undefined) {
      result.delete(path);
    } else {
      result.set(path, text);
    }
  }
  return result;
}

const withProject = (more: string): ReadonlyMap<string, string> =>
  changed({ 'project.yaml': `${PROJECT}\n${more}` });

const withPage = (more: string): ReadonlyMap<string, string> =>
  changed({ [PAGE]: `schema: 2\ntype: overview\n${more}` });

const withPoints = (more: string): ReadonlyMap<string, string> =>
  changed({ [POINTS]: `## Points\n\n${more}\n` });

const withHistory = (text: string): ReadonlyMap<string, string> =>
  changed({ [HISTORY]: text });

describe('site/, checked against the specification of the website', () => {
  it('finds no problem in the folder of this project', () => {
    const { files, problems } = readSite(SITE);
    expect(problems).toEqual([]);
    expect(siteProblems(files)).toEqual([]);
  });

  it('lists the badges of the README, in its order', () => {
    const readme = readFileSync(join(SITE, '..', 'README.md'), 'utf8');
    const inReadme = [
      ...readme.matchAll(
        /^\[!\[(?<text>[^\]]+)\]\((?<picture>[^)]+)\)\]\((?<href>[^)]+)\)$/gmu,
      ),
    ].map(match => ({ ...match.groups }));
    const project = Project.parse(
      parse(readFileSync(join(SITE, 'project.yaml'), 'utf8')),
    );
    expect(inReadme.length).toBeGreaterThan(0);
    expect(project.badges).toEqual(inReadme);
  });

  it('finds no problem in a folder that keeps every rule', () => {
    expect(siteProblems(VALID)).toEqual([]);
    expect(
      siteProblems(
        changed({
          [EXAMPLE]: [
            '## Example',
            'It shows a guide.',
            '<div>Own HTML.</div>',
            '### One',
            'Run it.',
            '```javascript Example of one\nx\n```',
            '<div>More HTML.</div>',
            '### Two',
            '#### two.js',
            '```javascript two.js\nx\n```',
          ].join('\n\n'),
        }),
      ),
    ).toEqual([]);
    expect(
      siteProblems(
        withPage(
          'hero:\n  title: T\n  lead: L\n  actions: [{ text: Go, href: /oss }]\n  contents: [{ id: points }, { id: other, label: Other }]',
        ),
      ),
    ).toEqual([]);
  });

  it('takes a badge, a paragraph of 260 characters, and a quoted or unnumbered "about"', () => {
    expect(
      siteProblems(
        withProject(
          'badges: [{ text: CI, picture: "https://x.example/a.svg", href: "https://x.example" }]',
        ),
      ),
    ).toEqual([]);
    expect(
      siteProblems(
        withPoints(
          `${'a'.repeat(260)}\n\nThey said <b>"about 5 minutes"</b>. Read about caches.`,
        ),
      ),
    ).toEqual([]);
  });

  // Each case breaks one rule, and the problem must name it.
  it.each([
    // Section 1: the folder.
    [
      'a file the folder does not name',
      changed({ 'notes.txt': '' }),
      'names no such file',
    ],
    [
      'a nested example',
      changed({ 'pages/overview/examples/a/b.md': '' }),
      'names no such file',
    ],
    [
      'public/_mascot',
      changed({ 'public/_mascot/a.png': '' }),
      'belongs to the website',
    ],
    [
      'a further page',
      changed({ 'pages/guide/page.yaml': '' }),
      'further page',
    ],
    ['no project.yaml', changed({ 'project.yaml': undefined }), 'is required'],
    [
      'a page without page.yaml',
      changed({ [PAGE]: undefined }),
      'needs its page.yaml',
    ],
    // Section 3: project.yaml.
    [
      'YAML that does not parse',
      withProject('pronounced: [x'),
      'Flow sequence',
    ],
    [
      'a key given twice',
      withProject('license: MIT'),
      'Map keys must be unique',
    ],
    [
      'a field the schema does not know',
      withProject('color: blue'),
      'Unrecognized key: "color"',
    ],
    [
      'an unknown type',
      changed({ 'project.yaml': PROJECT.replace('npm-package', 'gem') }),
      'Invalid discriminator',
    ],
    [
      'an unknown category',
      changed({ 'project.yaml': PROJECT.replace('[data]', '[toys]') }),
      'at categories[0]',
    ],
    [
      'a category twice',
      changed({ 'project.yaml': PROJECT.replace('[data]', '[data, data]') }),
      'listed twice',
    ],
    [
      'a repository on http',
      changed({
        'project.yaml': PROJECT.replace('https://github', 'http://github'),
      }),
      'at repository',
    ],
    [
      'early_access on a released project',
      withProject('early_access: true'),
      'early_access',
    ],
    ['a page with no folder', withProject('pages: [guide]'), 'has no folder'],
    [
      'a script that is not in public/',
      withProject('scripts: [gone.js]'),
      'gone.js, which is not in public/',
    ],
    [
      'a script on http',
      withProject('scripts: ["http://x.example/a.js"]'),
      'without .. and without /',
    ],
    [
      'a script outside public/',
      withProject('scripts: [../a.js]'),
      'without .. and without /',
    ],
    [
      'a link in a text field that is not allowed',
      withProject(
        'pronounced: x\nrequirements: { Node.js: "[docs](http://x.example)" }',
      ),
      'a link goes to',
    ],
    [
      'an em dash in a text field',
      changed({
        'project.yaml': PROJECT.replace(
          'does one thing.',
          'does \u2014 one thing.',
        ),
      }),
      'An em dash',
    ],
    [
      'a text field of two lines',
      withProject('pronounced: "one\\ntwo"'),
      'without a line break',
    ],
    [
      'a badge whose picture is a file',
      withProject('badges: [{ text: CI, picture: ci.svg, href: /oss }]'),
      'at badges[0].picture',
    ],
    [
      'a badge with an unknown field',
      withProject(
        'badges: [{ text: CI, picture: "https://x.example/a.svg", href: /oss, size: 2 }]',
      ),
      'Unrecognized key: "size"',
    ],
    // Section 5: page.yaml.
    [
      'a page type other than overview',
      changed({ [PAGE]: 'schema: 2\ntype: content\n' }),
      'expected "overview"',
    ],
    [
      'an action href without /',
      withPage(
        'hero: { title: T, lead: L, actions: [{ text: Go, href: oss }] }',
      ),
      'a path that starts with /',
    ],
    [
      'a section that overview.md does not have',
      withPage('hero: { title: T, lead: L, contents: [{ id: gone }] }'),
      'the section gone',
    ],
    [
      'a style that is not in public/',
      withPage('styles: [gone.css]'),
      'gone.css, which is not in public/',
    ],
    // Section 7: Markdown.
    [
      'a heading mark that is not allowed',
      changed({ [POINTS]: '## Points {.wide}\n' }),
      'a heading may carry only',
    ],
    ['a link to #top', withPoints('[Top](#top)'), 'a link goes to'],
    [
      'a bare email address',
      withPoints('Write to me@example.com.'),
      'a link goes to',
    ],
    [
      'a script element',
      withPoints('<script>alert(1)</script>'),
      'a script element',
    ],
    [
      'a code block without its label',
      withPoints('```javascript\nx\n```'),
      'then its label',
    ],
    [
      'a website part',
      withPoints('```oss-fit\ncolumns: []\n```'),
      'website part oss-fit',
    ],
    [
      'a figure without its caption',
      withPoints('![](map.svg)'),
      'caption as its alt text',
    ],
    [
      'a figure title other than wide',
      withPoints('![A map.](map.svg "big")'),
      '"wide"',
    ],
    [
      'a figure that is not in public/',
      withPoints('![A map.](gone.svg)'),
      'not in public/: gone.svg',
    ],
    [
      'a figure on http',
      withPoints('![A map.](http://x.example/a.png)'),
      'https:// address',
    ],
    [
      'an SVG with a script',
      changed({ 'pages/overview/public/map.svg': '<svg onload="x()"></svg>' }),
      'without scripts',
    ],
    [
      'a badge from public/',
      withPoints('Look: ![A map.](map.svg) here.'),
      'names an address that starts with https://',
    ],
    [
      'a badge without alt text',
      withPoints('Look: ![](https://x.example/a.svg) here.'),
      'needs its alt text',
    ],
    ['struck text', withPoints('This is ~~gone~~.'), 'inside a line'],
    ['a curly quote', withPoints('It is \u201Cfast\u201D.'), 'A curly quote'],
    ['an emoji', withPoints('It is fast \u{1F680}.'), 'An emoji'],
    // Section 2, step 5: the rules of a built page.
    [
      'a paragraph of 261 characters',
      withPoints('a'.repeat(261)),
      'a paragraph has 261 characters',
    ],
    [
      'a paragraph of 261 characters in the release history',
      withHistory(`## 1.0.0 - 2026-12-17\n\n${'a'.repeat(261)}\n`),
      'a paragraph has 261 characters',
    ],
    [
      'a lead of 261 characters',
      withPage(`hero: { title: T, lead: ${'a'.repeat(261)} }`),
      'a paragraph has 261 characters',
    ],
    [
      'a softened number',
      withPoints('It takes about 5 minutes.'),
      '"about 5" softens',
    ],
    ['a phone number', withPoints('Call 303-555-0100.'), 'a phone number'],
    ['a main heading', withPoints('# Main'), 'has a main heading'],
    [
      'a link that sets its target',
      withPoints('<a href="https://x.example" target="_blank">x</a>'),
      'a link sets its target',
    ],
    [
      'text that explains a link',
      withPoints('This link opens the guide.'),
      'explains what a button or a link does',
    ],
    ['qBasic with a capital Q', withPoints('It runs QBasic.'), 'capital Q'],
    [
      'an unclear button in page.yaml',
      withPage(
        'hero: { title: T, lead: L, actions: [{ text: Get it, href: /oss }] }',
      ),
      'the label of a button',
    ],
    [
      'an unclear button in HTML',
      withPoints('<a class="br-button" href="/oss">Click <b>here</b></a>'),
      'the label of a button',
    ],
    // Section 6: an example.
    [
      'an example with two paragraphs',
      changed({
        [EXAMPLE]: '## Example\n\nOne.\n\nTwo.\n\n```javascript Ex\nx\n```\n',
      }),
      'one paragraph and one code block',
    ],
    // Section 6: an example written as a guide.
    [
      'a guide that does not start with a paragraph',
      changed({ [EXAMPLE]: '## Example\n\n### Step\n\nText.\n' }),
      'a paragraph under its heading',
    ],
    [
      // Issue #98: 2.0.37 put a code block here, and the website refused the folder.
      'a code block between the text of a guide and its first step',
      changed({
        [EXAMPLE]:
          '## Example\n\nText.\n\n```javascript Ex\nx\n```\n\n### Step\n\nMore.\n',
      }),
      'between the text and the first step',
    ],
    [
      'a list in a step',
      changed({ [EXAMPLE]: '## Example\n\nText.\n\n### Step\n\n- one\n' }),
      'a step holds paragraphs, code blocks',
    ],
    [
      'a fourth-level heading with no code block under it',
      changed({
        [EXAMPLE]: '## Example\n\nText.\n\n### Step\n\n#### a.js\n\nMore.\n',
      }),
      'names the file of the code block under it',
    ],
    [
      'a fifth-level heading in a step',
      changed({
        [EXAMPLE]: '## Example\n\nText.\n\n### Step\n\n##### Note\n',
      }),
      'a step holds paragraphs, code blocks',
    ],
    // Section 8: the release history.
    [
      'text before the first release',
      withHistory('Releases.\n\n## 1.0.0 - 2026-12-17\n'),
      'starts with a release heading',
    ],
    [
      'a release heading written another way',
      withHistory('## Version 1.0.0\n'),
      'reads like',
    ],
    [
      'a day that is not on the calendar',
      withHistory('## 1.0.0 - 2026-02-31\n'),
      'not a day of the calendar',
    ],
    [
      'a release later than the first',
      withHistory('## 1.0.0 - 2026-01-01\n\n## 1.1.0 - 2026-02-01\n'),
      'later day than the first',
    ],
    ['no release', withHistory(''), 'has no release'],
    [
      'a picture from public/ in the notes',
      withHistory('## 1.0.0 - 2026-12-17\n\n![A map.](map.svg)\n'),
      'names an address that starts with https://',
    ],
  ])('refuses %s', (_name, files, problem) => {
    expect(siteProblems(files).join('\n')).toContain(problem);
  });

  it('reads nested files, and refuses a symbolic link', () => {
    const root = scratch.make();
    onTestFinished(() => {
      scratch.remove(root);
    });
    mkdirSync(join(root, 'public', 'deep'), { recursive: true });
    writeFileSync(join(root, 'public', 'deep', 'a.txt'), 'a');
    symlinkSync('deep/a.txt', join(root, 'public', 'link.txt'));
    const { files, problems } = readSite(root);
    expect([...files]).toEqual([['public/deep/a.txt', 'a']]);
    expect(problems).toEqual([
      'public/link.txt: site/ holds plain files only.',
    ]);
  });
});
