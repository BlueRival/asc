// The schemas of project.yaml and page.yaml, from the website's specification of a project's
// folder (sections 3 and 5 of docs/oss-project-page.md in BlueRival/website, version 2). The
// field names, such as tag_line, are the specification's.

import { z } from 'zod';
import { isAddress, isInside, isLink } from './site-markdown.mts';

const CATEGORIES = [
  'access',
  'accounting',
  'ai',
  'apis',
  'backup',
  'caching',
  'command-line',
  'configuration',
  'crm',
  'data',
  'databases',
  'design-systems',
  'file-systems',
  'location',
  'logging',
  'messaging',
  'networking',
  'releases',
  'running-apps',
  'testing',
] as const;

// A text field is one line.
const line = z
  .string()
  .min(1)
  .refine(text => !/[\r\n]/u.test(text), 'one line, without a line break');
const noneTwice = (items: readonly string[]): boolean =>
  new Set(items).size === items.length;
const asset = line.refine(
  path => (isAddress(path) ? isLink(path) : isInside(path)),
  'a path inside public/ without .. and without / at its start, or an address that starts with https://',
);
const href = line.refine(
  isLink,
  'a path that starts with /, or an address that starts with https://',
);
const loads = {
  scripts: z.array(asset).optional(),
  styles: z.array(asset).optional(),
};
const https = z.url({ protocol: /^https$/u });

const projectFields = {
  schema: z.literal(2),
  name: z.string().regex(/^[A-Za-z][A-Za-z0-9-]*$/u),
  released: z.boolean(),
  early_access: z.boolean().optional(),
  categories: z
    .array(z.enum(CATEGORIES))
    .min(1)
    .refine(noneTwice, 'a category is listed twice'),
  mascot: z.string().regex(/^[a-z][a-z0-9-]*$/u),
  tag_line: line,
  summary: line,
  pronounced: line.optional(),
  repository: https,
  license: line,
  first_released: z.int().optional(),
  requirements: z.record(line, line).optional(),
  pages: z.array(line).refine(noneTwice, 'a page is listed twice').optional(),
  badges: z
    .array(z.strictObject({ text: line, picture: https, href }))
    .min(1)
    .optional(),
  ...loads,
};

export const Project = z.discriminatedUnion('type', [
  z.strictObject({
    ...projectFields,
    type: z.literal('npm-package'),
    package: line.optional(),
    install_with: z.array(line).min(1).optional(),
  }),
  z.strictObject({
    ...projectFields,
    type: z.literal('os-package'),
    package_repository: https.optional(),
  }),
]);

export const Overview = z.strictObject({
  schema: z.literal(2),
  type: z.literal('overview'),
  title: line.optional(),
  description: line.optional(),
  hero: z
    .strictObject({
      title: line,
      lead: line,
      said: line.optional(),
      actions: z
        .array(
          z.strictObject({
            text: line,
            href,
            primary: z.boolean().optional(),
          }),
        )
        .min(1)
        .optional(),
      after: line.optional(),
      contents: z
        .array(
          z.strictObject({
            id: line,
            label: line.optional(),
            step: z.boolean().optional(),
          }),
        )
        .min(1)
        .optional(),
    })
    .optional(),
  ...loads,
});
