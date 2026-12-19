# Change log

## 3.0.6 - 2026-12-19

- Internal: the release job that asks bluerival.com to deploy now runs.

## 3.0.5 - 2026-12-19

- Internal: a release asks bluerival.com to deploy, so the home page shows the new version at once.

## 3.0.4 - 2026-12-19

- Removed: the setting `onError` and the types `OnError`, `Failure` and `Operation`. A layer handles its own errors.
- Changed: a layer that throws does not have the key. `get()` rejects only when the `get` of the config fails: with what it threw, as it was thrown.
- Withdrawn: version 3.0.3. Use this version or a newer one.

## 3.0.3 - 2026-12-19

- Changed: the optional `validate` function replaces the required `schema`. `schema: user` becomes `validate: value => user.parse(value)`.
- Changed: asc installs no other package. zod is no longer installed with it.
- Changed: what `validate` throws reaches your code as it is.
- Added: the types `ValidatedConfig` and `TrustedConfig`. The types need TypeScript 5.4 or newer.
- Withdrawn: versions 3.0.0 to 3.0.2. Use this version or a newer one.

## 3.0.2 - 2026-12-18

- Withdrawn. Do not use this version: use 3.0.3 or newer.

## 3.0.1 - 2026-12-18

- Withdrawn. Do not use this version: use 3.0.3 or newer.

## 3.0.0 - 2026-12-17

- Withdrawn. Do not use this version: use 3.0.3 or newer.

## 2.1.5 - 2024-10-26

## 2.1.4 - 2024-07-31

## 2.1.3 - 2024-07-31

## 2.1.2 - 2024-07-31

## 2.1.1 - 2024-07-31

## 2.1.0 - 2024-07-31

## 2.0.4 - 2024-07-30

## 2.0.3 - 2022-06-24

## 2.0.2 - 2019-08-08

## 2.0.1 - 2019-08-08

## 2.0.0 - 2019-05-23

## 1.1.1 - 2015-08-13

## 1.1.0 - 2015-06-24

## 1.0.0 - 2014-10-31

## 0.1.2 - 2013-04-30

## 0.1.1 - 2013-02-16

## 0.1.0 - 2013-02-16

## 0.0.3 - 2013-01-10

## 0.0.1 - 2012-12-09
