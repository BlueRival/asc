// The Markdown rules of the website's specification of a project's folder (section 7 of
// docs/oss-project-page.md in BlueRival/website), for lint/site.mts. Each function returns
// the problems it finds, as the website would report them; an empty list means none.

import { Lexer, marked } from 'marked';
import type { Token, Tokens } from 'marked';

/** The files of a page's public/ folder, by their path inside it. */
export type PublicFiles = ReadonlyMap<string, string>;

const LANGUAGES: readonly string[] = ['javascript', 'shell', 'markup', 'basic'];
const HEADING_MARKS = /\s*\{(?<marks>(?:\s*[#.][\w-]+)+)\s*\}\s*$/u;
const CLASSES: readonly string[] = ['.tint', '.step'];
const SCRIPT = /<script[\s>/]/iu;
const UNSAFE_SVG = /<script|foreignObject|\son\w+\s*=|javascript:/iu;
const NOT_INLINE: readonly string[] = ['br', 'del'];
const COPY: readonly (readonly [RegExp, string])[] = [
  [/\u2014/u, 'An em dash'],
  [/[\u2018\u2019\u201C\u201D]/u, 'A curly quote'],
  [/\p{Extended_Pictographic}/u, 'An emoji'],
];

/** Whether a link goes to a path on the website, or to an address that starts with https://. */
export function isLink(target: string): boolean {
  return target.startsWith('/') ? !target.startsWith('//') : isHttps(target);
}

function isHttps(target: string): boolean {
  return target.startsWith('https://') && URL.canParse(target);
}

/** Whether a path names a file inside a public/ folder, with no way out of it. */
export function isInside(path: string): boolean {
  return (
    path !== '' &&
    !path.startsWith('/') &&
    !path.includes('\\') &&
    !path.split('/').includes('..')
  );
}

/** Whether a path the folder names is read as an address: it starts with a scheme. */
export function isAddress(path: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/iu.test(path);
}

/** Each line of text that breaks the website's copy rules. */
export function copyProblems(text: string, source: string): readonly string[] {
  return text
    .split('\n')
    .flatMap((line, index) =>
      COPY.filter(([pattern]) => pattern.test(line)).map(
        ([, what]) =>
          `${source} line ${String(index + 1)}: ${what} breaks the copy rules.`,
      ),
    );
}

function isImage(token: Token): token is Tokens.Image {
  return token.type === 'image';
}

function isLinkToken(token: Token): token is Tokens.Link {
  return token.type === 'link';
}

function isCode(token: Token): token is Tokens.Code {
  return token.type === 'code';
}

export function isHeading(token: Token): token is Tokens.Heading {
  return token.type === 'heading';
}

/** The marks written after a heading, such as {#id .tint}, and the text before them. */
function headingParts(raw: string): {
  readonly text: string;
  readonly marks: readonly string[];
} {
  const found = HEADING_MARKS.exec(raw);
  const marks = found?.groups?.['marks']?.trim().split(/\s+/u) ?? [];
  return { text: raw.slice(0, found?.index ?? raw.length), marks };
}

/** The ids of the second-level sections of a Markdown file. */
export function sectionIds(markdown: string): readonly string[] {
  return new Lexer()
    .lex(markdown)
    .filter(isHeading)
    .filter(token => token.depth === 2)
    .map(token => {
      const { text, marks } = headingParts(token.text);
      const id = marks.find(mark => mark.startsWith('#'));
      return id === undefined
        ? text
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/gu, '-')
        : id.slice(1);
    });
}

function badgeProblems(image: Tokens.Image): readonly string[] {
  const found: string[] = [];
  if (!isHttps(image.href)) {
    found.push(
      `a picture inside text, a list, a table or the notes of a release names an address that starts with https://: ${image.raw}`,
    );
  }
  if (image.text.trim() === '') {
    found.push(`a picture needs its alt text: ${image.raw}`);
  }
  return found;
}

function svgProblems(svg: string): readonly string[] {
  return svg.trimStart().startsWith('<svg') && !UNSAFE_SVG.test(svg)
    ? []
    : ['must be an SVG without scripts'];
}

function figureFileProblems(
  image: Tokens.Image,
  files: PublicFiles,
): readonly string[] {
  if (isAddress(image.href)) {
    return isHttps(image.href)
      ? []
      : [
          `a picture names a file in public/ or an https:// address: ${image.raw}`,
        ];
  }
  const file = isInside(image.href) ? files.get(image.href) : undefined;
  if (file === undefined) {
    return [`a picture names a file that is not in public/: ${image.href}`];
  }
  return image.href.endsWith('.svg')
    ? svgProblems(file).map(problem => `${image.href} ${problem}`)
    : [];
}

function figureProblems(
  image: Tokens.Image,
  files: PublicFiles,
): readonly string[] {
  const found = [...figureFileProblems(image, files)];
  if (image.text.trim() === '') {
    found.push(`a picture needs its caption as its alt text: ${image.raw}`);
  }
  if ((image.title ?? 'wide') !== 'wide') {
    found.push(`the only title a picture takes is "wide": ${image.raw}`);
  }
  return found;
}

function codeProblems(code: Tokens.Code): readonly string[] {
  if (code.codeBlockStyle === 'indented') {
    return [];
  }
  const info = code.lang ?? '';
  const [language = '', ...label] = info.split(' ');
  if (language.startsWith('oss-')) {
    return [
      `the website part ${language} is not checked by lint/site.mts yet: add its rules there first`,
    ];
  }
  return LANGUAGES.includes(language) && label.length > 0
    ? []
    : [
        `a code block starts with one of ${LANGUAGES.join(', ')} and then its label, as in "javascript Example of x": ${info}`,
      ];
}

function headingProblems(heading: Tokens.Heading): readonly string[] {
  const { marks } = headingParts(heading.text);
  return marks.every(mark => mark.startsWith('#') || CLASSES.includes(mark))
    ? []
    : [`a heading may carry only {#id}, {.tint} and {.step}: ${heading.text}`];
}

/** The problems of one token, whatever it holds. */
function tokenProblems(token: Token): readonly string[] {
  if (isLinkToken(token)) {
    return isLink(token.href)
      ? []
      : [
          `a link goes to a path on the website that starts with /, or to an address that starts with https://: ${token.raw}`,
        ];
  }
  if (isCode(token)) {
    return codeProblems(token);
  }
  if (isHeading(token)) {
    return headingProblems(token);
  }
  if (token.type === 'html' && SCRIPT.test(token.raw)) {
    return [
      `a script element is not allowed; list the script in scripts: ${token.raw.trim()}`,
    ];
  }
  return NOT_INLINE.includes(token.type)
    ? [
        `only emphasis, strong text, code, links and HTML are allowed inside a line: ${token.raw}`,
      ]
    : [];
}

/** The pictures that stand alone in their paragraph: each becomes a figure. */
function figures(tokens: readonly Token[]): ReadonlySet<Token> {
  return new Set(
    tokens.flatMap(token => {
      const inside = token.type === 'paragraph' ? (token.tokens ?? []) : [];
      const [only] = inside;
      return inside.length === 1 && only !== undefined && isImage(only)
        ? [only]
        : [];
    }),
  );
}

function walkProblems(
  tokens: readonly Token[],
  figured: ReadonlySet<Token>,
  files: PublicFiles | undefined,
): readonly string[] {
  const found: string[] = [];
  // The callback returns nothing, so neither does the walk: there is no promise to wait for.
  void marked.walkTokens([...tokens], token => {
    if (isImage(token)) {
      found.push(
        ...(files !== undefined && figured.has(token)
          ? figureProblems(token, files)
          : badgeProblems(token)),
      );
    } else {
      found.push(...tokenProblems(token));
    }
  });
  return found;
}

/**
 * The problems of a Markdown file. `files` is the public/ folder of its page; without it, as in
 * the notes of a release, every picture must be a badge.
 */
export function markdownProblems(
  markdown: string,
  source: string,
  files: PublicFiles | undefined,
): readonly string[] {
  const tokens = new Lexer().lex(markdown);
  return [
    ...copyProblems(markdown, source),
    ...walkProblems(tokens, figures(tokens), files).map(
      problem => `${source}: ${problem}`,
    ),
  ];
}

/** The problems of one line of Markdown, such as a text field of YAML. */
export function inlineProblems(
  text: string,
  source: string,
): readonly string[] {
  return [
    ...copyProblems(text, source),
    ...walkProblems(Lexer.lexInline(text), new Set(), undefined).map(
      problem => `${source}: ${problem}`,
    ),
  ];
}
