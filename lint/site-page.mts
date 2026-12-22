// The rules that the website checks on each built page (section 2, step 5, of
// docs/oss-project-page.md in BlueRival/website), for lint/site.mts. They read the HTML that
// the text of the folder becomes. Four kinds of rule are not here, because they need the whole
// website or its build: that an address on bluerival.com exists, that a link to a part of a
// page has its target, how a link to a game opens, and the subjects of email links.

import { marked } from 'marked';

const MOST_IN_PARAGRAPH = 260;
const SHOWN = 70;
const ELEMENTS = {
  paragraph: /<p(?: [^>]*)?>(?<inside>.*?)<\/p>/gsu,
  button: /<a class="br-button[^>]*>(?<inside>.*?)<\/a>/gsu,
};
const UNCLEAR_LABEL = /\b(?:it|this|that|here)\b/iu;
// "Almost as good" is not about a number, so these words count only in front of one.
const SOFTENED =
  /\b(?:approximately|approx|roughly|(?:nearly|almost|about|around) (?:\d|one|two|a year))/giu;
// The words of a source, in quotation marks, stay as the source wrote them.
const QUOTED = /"[^"<>]*"/gu;

// What the HTML itself may not hold, each with why.
const REFUSED: readonly (readonly [RegExp, string])[] = [
  [/href="tel:|\d{3}[.-]\d{3}[.-]\d{4}/u, 'shows a phone number'],
  [
    /<h1[ >]/u,
    'has a main heading: the page gives it, so the text uses ## and smaller headings',
  ],
  [
    /<a [^>]*target=/u,
    'a link sets its target: the website marks it, so a page does not',
  ],
  [
    /(?:button|link) (?:opens|takes|leads|sends)|opens (?:an email|in a new)/iu,
    'explains what a button or a link does',
  ],
  [/QBasic|Qbasic|QBASIC/u, 'writes qBasic with a capital Q'],
];

/**
 * What the reader sees of some HTML: the text between its tags, with each character reference
 * as one character. It is only measured and searched, never put into a page.
 */
function shownText(html: string): string {
  return html
    .split(/<[^>]+>/u)
    .join('')
    .replaceAll(/&[#\w]+;/gu, '.');
}

function insideOf(
  html: string,
  element: keyof typeof ELEMENTS,
): readonly string[] {
  return [...html.matchAll(ELEMENTS[element])].map(match =>
    shownText(match.groups?.['inside'] ?? '').trim(),
  );
}

/** HTML as the website writes it: marked writes a quotation mark in text as a reference. */
function withQuotes(html: string): string {
  return html.replaceAll('&quot;', '"');
}

/** The problem of the label of a button, if it does not say what the button is about. */
export function labelProblems(
  label: string,
  source: string,
): readonly string[] {
  return UNCLEAR_LABEL.test(label)
    ? [
        `${source}: the label of a button says what it is about without "it", "this", "that" or "here": ${label}`,
      ]
    : [];
}

function htmlProblems(html: string, source: string): readonly string[] {
  const long = insideOf(html, 'paragraph')
    .filter(text => text.length > MOST_IN_PARAGRAPH)
    .map(
      text =>
        `${source}: a paragraph has ${String(text.length)} characters, and at most ${String(MOST_IN_PARAGRAPH)} are allowed: ${text.slice(0, SHOWN)}...`,
    );
  const softened = [
    ...shownText(html).replaceAll(QUOTED, '').matchAll(SOFTENED),
  ].map(([found]) => `${source}: "${found}" softens a number or a date`);
  return [
    ...long,
    ...softened,
    ...REFUSED.flatMap(([pattern, why]) =>
      pattern.test(html) ? [`${source}: ${why}`] : [],
    ),
    ...insideOf(html, 'button').flatMap(label => labelProblems(label, source)),
  ];
}

/** The problems of a Markdown file on its built page. */
export function pageTextProblems(
  markdown: string,
  source: string,
): readonly string[] {
  const html = marked.parse(markdown, { async: false });
  return htmlProblems(withQuotes(html), source);
}

/** The problems of a text field of YAML on its built page, where it is one paragraph. */
export function pageLineProblems(
  text: string,
  source: string,
): readonly string[] {
  const inside = marked.parseInline(text, { async: false });
  return htmlProblems(`<p>${withQuotes(inside)}</p>`, source);
}
