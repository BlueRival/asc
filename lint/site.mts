// Checks site/, the project's folder for its pages on the website, against the website's
// specification of the folder: docs/oss-project-page.md in BlueRival/website, version 2. Each
// rule the folder can break gives a problem here, so a folder the website would refuse fails
// test/lint/site.test.mts before it is released. The Markdown rules are in site-markdown.mts,
// and the rules of a built page in site-page.mts.
//
// It checks what the folder holds today: project.yaml, the overview page, its examples (side
// by side or written as a guide) and its release history. A further page and a website part
// are refused until their rules are added here. Two rules of the folder need the website itself
// and are not checked: that the mascot is in the website's catalog and free, and that the
// folder name in the website's oss-sources.yaml is the name in lower case.

import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Lexer } from 'marked';
import type { Token } from 'marked';
import { parseDocument } from 'yaml';
import { z } from 'zod';
import { Overview, Project } from './site-schema.mts';
import {
  inlineProblems,
  isAddress,
  isHeading,
  markdownProblems,
  sectionIds,
} from './site-markdown.mts';
import type { PublicFiles } from './site-markdown.mts';
import {
  labelProblems,
  pageLineProblems,
  pageTextProblems,
} from './site-page.mts';

/** The files of the folder, by their path inside it, each with its text. */
export type Files = ReadonlyMap<string, string>;

const PROJECT = 'project.yaml';
const OVERVIEW = 'pages/overview/';
const PAGE = `${OVERVIEW}page.yaml`;
const POINTS = `${OVERVIEW}overview.md`;
const HISTORY = `${OVERVIEW}history.md`;
const EXAMPLE = /^pages\/overview\/examples\/[^/]+\.md$/u;
// Every file the specification names: project.yaml, the files of public/ but those of
// public/_mascot/, and the files of the overview page.
const PLACE =
  /^(?:project\.yaml|public\/(?!_mascot\/).+|pages\/overview\/(?:page\.yaml|overview\.md|history\.md|examples\/[^/]+\.md|public\/.+))$/u;
const FURTHER_PAGE = /^pages\/(?!overview\/)[^/]+\//u;

/** Why a path of the folder does not belong there, if it does not. */
function placeProblem(path: string): string | undefined {
  if (PLACE.test(path)) {
    return undefined;
  }
  if (path.startsWith('public/_mascot/')) {
    return `${path}: the folder public/_mascot belongs to the website.`;
  }
  return FURTHER_PAGE.test(path)
    ? `${path}: a further page is not checked by lint/site.mts yet: add the rules of its page type there first.`
    : `${path}: the specification names no such file, and the website refuses it.`;
}

function folderProblems(files: Files): readonly string[] {
  const found = [...files.keys()].flatMap(path => placeProblem(path) ?? []);
  if (!files.has(PROJECT)) {
    found.push(`${PROJECT}: is required.`);
  }
  const hasPages = [...files.keys()].some(path => path.startsWith('pages/'));
  if (hasPages && !files.has(PAGE)) {
    found.push(`${PAGE}: a page folder needs its page.yaml.`);
  }
  return found;
}

/** The files under a folder, by their path inside it. */
function publicOf(files: Files, folder: string): PublicFiles {
  return new Map(
    [...files]
      .filter(([path]) => path.startsWith(folder))
      .map(([path, text]) => [path.slice(folder.length), text]),
  );
}

function loadProblems(
  value: {
    readonly scripts?: readonly string[] | undefined;
    readonly styles?: readonly string[] | undefined;
  },
  files: PublicFiles,
  source: string,
): readonly string[] {
  return [...(value.scripts ?? []), ...(value.styles ?? [])]
    .filter(path => !isAddress(path) && !files.has(path))
    .map(path => `${source}: names ${path}, which is not in public/.`);
}

/** The value of a YAML file checked against its schema, or its problems. */
function readYaml<T>(
  schema: z.ZodType<T>,
  text: string,
  source: string,
): { readonly value?: T; readonly problems: readonly string[] } {
  const document = parseDocument(text);
  if (document.errors.length > 0) {
    return {
      problems: document.errors.map(error => `${source}: ${error.message}`),
    };
  }
  const read = schema.safeParse(document.toJS());
  return read.success
    ? { value: read.data, problems: [] }
    : { problems: [`${source}:\n${z.prettifyError(read.error)}`] };
}

/** The problems of a text field of YAML, as Markdown and on the built page. */
function fieldProblems(
  text: string | undefined,
  source: string,
): readonly string[] {
  return text === undefined
    ? []
    : [...inlineProblems(text, source), ...pageLineProblems(text, source)];
}

function projectProblems(files: Files): readonly string[] {
  const { value, problems } = readYaml(
    Project,
    files.get(PROJECT) ?? '',
    PROJECT,
  );
  if (value === undefined) {
    return problems;
  }
  const found = [
    ...loadProblems(value, publicOf(files, 'public/'), PROJECT),
    ...[
      value.tag_line,
      value.summary,
      ...Object.values(value.requirements ?? {}),
    ].flatMap(text => fieldProblems(text, PROJECT)),
    ...(value.pages ?? []).map(
      page => `${PROJECT}: pages names ${page}, which has no folder.`,
    ),
  ];
  if (value.early_access !== undefined && value.released) {
    found.push(`${PROJECT}: early_access is used only with released: false.`);
  }
  return found;
}

/** The problems of the links from the top of the page to its sections. */
function contentsProblems(
  contents: readonly Readonly<{ id: string; label?: string | undefined }>[],
  points: string,
): readonly string[] {
  const ids = sectionIds(points);
  return contents
    .filter(item => item.label === undefined && !ids.includes(item.id))
    .map(
      item =>
        `${PAGE}: contents names the section ${item.id}, which overview.md does not have.`,
    );
}

function pageProblems(files: Files): readonly string[] {
  const { value, problems } = readYaml(Overview, files.get(PAGE) ?? '', PAGE);
  if (value === undefined) {
    return problems;
  }
  const { hero } = value;
  const loads = loadProblems(
    value,
    publicOf(files, `${OVERVIEW}public/`),
    PAGE,
  );
  if (hero === undefined) {
    return loads;
  }
  return [
    ...loads,
    ...[hero.title, hero.lead, hero.said, hero.after].flatMap(text =>
      fieldProblems(text, PAGE),
    ),
    ...(hero.actions ?? []).flatMap(({ text }) => labelProblems(text, PAGE)),
    ...contentsProblems(hero.contents ?? [], files.get(POINTS) ?? ''),
  ];
}

// What a step of a guide may hold, besides its fourth-level headings: paragraphs, code blocks,
// website parts (code blocks too, refused by site-markdown.mts until their rules are added) and
// HTML.
const IN_STEP: readonly string[] = ['paragraph', 'code', 'html'];

function isHeadingAt(token: Token, depth: number): boolean {
  return isHeading(token) && token.depth === depth;
}

/** The problem of one block of the steps of a guide, if it has one. */
function stepBlockProblem(
  blocks: readonly Token[],
  place: number,
  source: string,
): readonly string[] {
  const token = blocks[place];
  if (
    token === undefined ||
    IN_STEP.includes(token.type) ||
    isHeadingAt(token, 3)
  ) {
    return [];
  }
  if (isHeadingAt(token, 4)) {
    return blocks[place + 1]?.type === 'code'
      ? []
      : [
          `${source}: a fourth-level heading names the file of the code block under it: ${token.raw.trim()}`,
        ];
  }
  return [
    `${source}: a step holds paragraphs, code blocks, website parts, HTML, and fourth-level headings each over a code block: ${token.raw.trim()}`,
  ];
}

/** The problems of the steps of a guide: the blocks from its first heading on. */
function stepProblems(
  blocks: readonly Token[],
  source: string,
): readonly string[] {
  const [first] = blocks;
  if (first !== undefined && !isHeadingAt(first, 3)) {
    return [
      `${source}: the steps of a guide start with a third-level heading.`,
    ];
  }
  return blocks.flatMap((_token, place) =>
    stepBlockProblem(blocks, place, source),
  );
}

/**
 * The problems of an example written as a guide: its first paragraph, then website parts and
 * HTML only, then one step for each third-level heading.
 */
function guideProblems(
  blocks: readonly Token[],
  source: string,
): readonly string[] {
  const [intro, ...rest] = blocks;
  if (intro?.type !== 'paragraph') {
    return [
      `${source}: a guide has a paragraph under its heading, then its steps.`,
    ];
  }
  const firstStep = rest.findIndex(isHeading);
  const before = firstStep === -1 ? rest : rest.slice(0, firstStep);
  return [
    ...(before.every(token => token.type === 'html')
      ? []
      : [
          `${source}: only website parts and HTML may come between the text and the first step.`,
        ]),
    ...stepProblems(rest.slice(before.length), source),
  ];
}

function exampleProblems(text: string, source: string): readonly string[] {
  const [title, ...blocks] = new Lexer()
    .lex(text)
    .filter(token => token.type !== 'space');
  const kinds = blocks.map(token =>
    isHeading(token) ? `h${String(token.depth)}` : token.type,
  );
  if (
    title === undefined ||
    !isHeading(title) ||
    title.depth !== 2 ||
    kinds.includes('h2')
  ) {
    return [
      `${source}: an example has one second-level heading, its title, and it comes first.`,
    ];
  }
  if (kinds.includes('h3')) {
    return guideProblems(blocks, source);
  }
  return kinds.join(' ') === 'paragraph code'
    ? []
    : [
        `${source}: an example has one second-level heading, then one paragraph and one code block.`,
      ];
}

function isCalendarDay(day: string): boolean {
  const read = new Date(`${day}T00:00:00Z`);
  return (
    !Number.isNaN(read.getTime()) && read.toISOString().slice(0, 10) === day
  );
}

const RELEASE = /^\S+ - (?<day>\d{4}-\d{2}-\d{2})$/u;

/** The day of one release heading, or its problem. */
function releaseDay(heading: string): {
  readonly day?: string;
  readonly problem?: string;
} {
  const day = RELEASE.exec(heading)?.groups?.['day'];
  if (day === undefined) {
    return {
      problem: `${HISTORY}: a release heading reads like "## 1.2.3 - 2026-12-09"; found: ${heading}`,
    };
  }
  return isCalendarDay(day)
    ? { day }
    : { problem: `${HISTORY}: ${day} is not a day of the calendar.` };
}

function isRelease(token: Token): boolean {
  return isHeading(token) && token.depth === 2;
}

/** The problems of the release headings, and the day of each one written right. */
function releaseHeadings(text: string): {
  readonly days: readonly string[];
  readonly problems: readonly string[];
} {
  const blocks = new Lexer().lex(text).filter(token => token.type !== 'space');
  const [first] = blocks;
  const start =
    first === undefined || isRelease(first)
      ? []
      : [
          `${HISTORY}: the file starts with a release heading, such as "## 1.2.3 - 2026-12-09".`,
        ];
  const read = blocks
    .filter(isHeading)
    .filter(isRelease)
    .map(token => releaseDay(token.text));
  return {
    days: read.flatMap(release => release.day ?? []),
    problems: [...start, ...read.flatMap(release => release.problem ?? [])],
  };
}

function historyProblems(text: string): readonly string[] {
  const { days, problems } = releaseHeadings(text);
  const found = [
    ...problems,
    ...markdownProblems(text, HISTORY, undefined),
    ...pageTextProblems(text, HISTORY),
  ];
  const [first] = days;
  if (first === undefined && problems.length === 0) {
    found.push(`${HISTORY}: has no release.`);
  }
  if (first !== undefined && days.some(day => day > first)) {
    found.push(
      `${HISTORY}: a release has a later day than the first one, ${first}.`,
    );
  }
  return found;
}

function markdownFileProblems(files: Files): readonly string[] {
  const own = publicOf(files, `${OVERVIEW}public/`);
  return [...files]
    .filter(([path]) => path === POINTS || EXAMPLE.test(path))
    .flatMap(([path, text]) => [
      ...markdownProblems(text, path, own),
      ...pageTextProblems(text, path),
      ...(path === POINTS ? [] : exampleProblems(text, path)),
    ]);
}

/** Every problem the website would find in the folder. */
export function siteProblems(files: Files): readonly string[] {
  const folder = folderProblems(files);
  if (folder.length > 0) {
    return folder;
  }
  const history = files.get(HISTORY);
  return [
    ...projectProblems(files),
    ...(files.has(PAGE) ? pageProblems(files) : []),
    ...markdownFileProblems(files),
    ...(history === undefined ? [] : historyProblems(history)),
  ];
}

/** One entry of a folder on disk: a folder, a file with its text, or a problem. */
interface Entry {
  readonly folder?: string;
  readonly file?: readonly [string, string];
  readonly problem?: string;
}

function readEntry(root: string, path: string): Entry {
  const entry = lstatSync(join(root, path));
  if (entry.isDirectory()) {
    return { folder: path };
  }
  return entry.isFile()
    ? { file: [path, readFileSync(join(root, path), 'utf8')] }
    : { problem: `${path}: site/ holds plain files only.` };
}

/**
 * The files of a folder on disk, and a problem for each entry that is not a plain file or
 * folder, such as a symbolic link, which the website refuses.
 */
export function readSite(root: string): {
  readonly files: Files;
  readonly problems: readonly string[];
} {
  const entries: Entry[] = [];
  const folders = [''];
  for (
    let folder = folders.pop();
    folder !== undefined;
    folder = folders.pop()
  ) {
    const inside = folder;
    const found = readdirSync(join(root, inside)).map(name =>
      readEntry(root, inside === '' ? name : `${inside}/${name}`),
    );
    entries.push(...found);
    folders.push(...found.flatMap(entry => entry.folder ?? []));
  }
  return {
    files: new Map(
      entries.flatMap(entry => (entry.file === undefined ? [] : [entry.file])),
    ),
    problems: entries.flatMap(entry => entry.problem ?? []),
  };
}
