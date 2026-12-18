// The rules that turn a pull request description into the next version. Nothing here reads
// a file, git or the network, so every rule is tested without them.

import { z } from 'zod';
import { parseWith } from './parse.mts';

const scopeSchema = z.enum(['revision', 'minor', 'major']);

/** How much a change changes for a user of the package. It decides the next version. */
export type Scope = z.infer<typeof scopeSchema>;

// One part of a version: a whole number, without a zero in front of it.
const partSchema = z
  .string()
  .regex(/^(?:0|[1-9]\d*)$/u)
  .pipe(z.coerce.number<string>())
  .pipe(z.int());

// Three whole numbers of at most 16 digits, and two dots.
const MAX_VERSION_LENGTH = 50;

// A version X.Y.Z, as its three numbers.
const versionSchema = z
  .string()
  .max(MAX_VERSION_LENGTH)
  .transform(text => text.split('.'))
  .pipe(z.tuple([partSchema, partSchema, partSchema]))
  .readonly();

type Version = z.infer<typeof versionSchema>;

// Generous: no package name, version or version range comes near it.
const MAX_TEXT_LENGTH = 1000;

const textSchema = z.string().max(MAX_TEXT_LENGTH);

// The part of a package.json that these rules read. npm owns the format of the file, and
// the file holds much more, which passes.
const manifestSchema = z
  .object({
    version: textSchema,
    dependencies: z.record(textSchema, textSchema).readonly().optional(),
    peerDependencies: z.record(textSchema, textSchema).readonly().optional(),
  })
  .readonly();

/** The part of a package.json that these rules read. */
export type Manifest = z.infer<typeof manifestSchema>;

const FIELD = /^change_scope:(.*)$/iu;
const FENCE = /^\s*```/u;
const COMMENT = /<!--[\s\S]*?(?:-->|$)/gu;

/** The scope a text names. Throws when it names none. */
export function parseScope(text: string): Scope {
  const scope = scopeSchema.safeParse(text);
  if (!scope.success) {
    throw new Error(`scope "${text}" is not revision, minor or major`);
  }
  return scope.data;
}

/** The content of a package.json, from its text. Throws when it does not fit. */
export function parseManifest(text: string): Manifest {
  return parseWith(
    manifestSchema,
    JSON.parse(text),
    'package.json is not valid',
  );
}

// Comments and fenced code blocks are dropped, so the template can explain the field, or
// show an example of it, without that text counting as the author's choice.
function visibleLines(body: string): readonly string[] {
  const lines = body.replaceAll('\r', '').replaceAll(COMMENT, '').split('\n');
  const visible: string[] = [];
  let inFence = false;
  for (const line of lines) {
    if (FENCE.test(line)) {
      inFence = !inFence;
    } else if (!inFence) {
      visible.push(line);
    }
  }
  return visible;
}

// The scope of a description that does not have the field.
function scopeWithoutField(defaultScope?: string): Scope {
  const scope = scopeSchema.safeParse(defaultScope);
  if (!scope.success) {
    throw new Error(
      'change_scope: missing. Add one line to the description: ' +
        '"change_scope: revision", "change_scope: minor" or "change_scope: major".',
    );
  }
  return scope.data;
}

/**
 * The scope a pull request description declares. `defaultScope` is for authors that cannot
 * fill in the field, such as a dependency bot; it counts only when the field is missing.
 */
export function readChangeScope(body: string, defaultScope?: string): Scope {
  const values = visibleLines(body).flatMap(line => {
    const value = FIELD.exec(line)?.[1];
    return value === undefined ? [] : [value.trim()];
  });
  const [value, ...more] = values;
  if (value === undefined) {
    return scopeWithoutField(defaultScope);
  }
  if (more.length > 0) {
    throw new Error(
      `change_scope: given ${String(values.length)} times. Give it once.`,
    );
  }
  const scope = scopeSchema.safeParse(value);
  if (!scope.success) {
    throw new Error(
      `change_scope: "${value}" is not valid. Use revision, minor or major.`,
    );
  }
  return scope.data;
}

function parseVersion(text: string): Version {
  const parsed = versionSchema.safeParse(text);
  if (!parsed.success) {
    throw new Error(`version "${text}" is not X.Y.Z`);
  }
  return parsed.data;
}

/** The version that follows `current` for a change of the given scope. */
export function nextVersion(current: string, scope: Scope): string {
  const [major, minor, revision] = parseVersion(current);
  const next: Readonly<Record<Scope, Version>> = {
    revision: [major, minor, revision + 1],
    minor: [major, minor + 1, 0],
    major: [major + 1, 0, 0],
  };
  return next[scope].join('.');
}

function compare(a: Version, b: Version): number {
  if (a[0] !== b[0]) {
    return a[0] - b[0];
  }
  if (a[1] !== b[1]) {
    return a[1] - b[1];
  }
  return a[2] - b[2];
}

/**
 * The highest X.Y.Z in the list. Anything else in the list is skipped, so a tag with a
 * suffix such as -rc.1 never counts as a release.
 */
export function highestVersion(versions: readonly string[]): string {
  const sorted = versions
    .flatMap(version => {
      const parsed = versionSchema.safeParse(version);
      return parsed.success ? [parsed.data] : [];
    })
    .toSorted(compare);
  const highest = sorted.at(-1);
  return highest === undefined ? '0.0.0' : highest.join('.');
}

/** The npm tag a release is published under. */
export type PublishTag = 'latest' | 'previous';

/**
 * The tag to publish `version` under, given the version npm's latest tag points at now.
 * npm refuses to publish a version below latest without another tag ("Cannot implicitly
 * apply the latest tag"), so a version below latest, published later, gets the tag previous.
 */
export function publishTag(version: string, latest: string): PublishTag {
  const order = compare(parseVersion(version), parseVersion(latest));
  if (order === 0) {
    throw new Error(`${version} is already on npm`);
  }
  return order > 0 ? 'latest' : 'previous';
}

/**
 * The version just below `version` among the tagged versions, when it is not on npm yet.
 * Releases are published in the order of their versions, so this one has to wait for it.
 * Undefined when there is no version below, or it is published.
 */
export function unpublishedPredecessor(
  version: string,
  tagged: readonly string[],
  published: readonly string[],
): string | undefined {
  const current = versionSchema.parse(version);
  const below = highestVersion(
    tagged.filter(tag => {
      const parsed = versionSchema.safeParse(tag);
      return parsed.success && compare(parsed.data, current) < 0;
    }),
  );
  return below === '0.0.0' || published.includes(below) ? undefined : below;
}

// The major version a dependency range allows: the first number in it. A range without a
// number, such as a tag or an address, stands for itself.
function majorOf(range: string): string {
  const match = /\d+/u.exec(range);
  return match === null ? range : match[0];
}

// The order of the characters themselves, which is the same on every machine.
function byCharacters(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

type Ranges = Readonly<Record<string, string>>;

// The names in either list whose two ranges differ by the given measure. A name that only
// one list has differs.
function differing(
  before: Ranges,
  after: Ranges,
  measure: (range: string) => string,
): readonly string[] {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return names.filter(name => {
    const was = before[name];
    const now = after[name];
    return (
      was === undefined || now === undefined || measure(was) !== measure(now)
    );
  });
}

/**
 * The runtime dependencies that two package.json contents give different versions to,
 * including one that only exists on one side. Users of the package install these, so such
 * an update can break them while the tests of the package still pass. A dependency counts
 * when its major version differs. A peer dependency counts when its range differs at all:
 * the range says which versions the application of a user may have. Development
 * dependencies are left out: users never install them.
 */
export function majorRuntimeUpdates(
  base: Manifest,
  head: Manifest,
): readonly string[] {
  const own = differing(
    base.dependencies ?? {},
    head.dependencies ?? {},
    majorOf,
  );
  const peers = differing(
    base.peerDependencies ?? {},
    head.peerDependencies ?? {},
    range => range,
  );
  return [...new Set([...own, ...peers])].toSorted(byCharacters);
}
