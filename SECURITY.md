# Security policy

## Use at your own risk

- Version 0 of any software from BlueRival or its subsidiaries is strictly for non-production use.
  You use it at your own risk.
- You also use our production software, version 1 and newer, at your own risk. None of our software
  has a warranty.

## Reporting a vulnerability

Do not open a public issue for a vulnerability.

Report it privately through GitHub: https://github.com/BlueRival/asc/security/advisories/new
(the **Security** tab of the repository, then **Report a vulnerability**). Include the version of
ASC and of Node.js, what goes wrong, and, if you can, the steps to reproduce it.

## What happens next

- You get an answer within 5 working days.
- A confirmed vulnerability is fixed and released within 30 days.
- The advisory is published when the fix is released, or after 90 days at the latest, whichever
  comes first. The reporter is credited, unless they ask not to be.

## What ASC protects, and what it does not

When the config has `validate`, ASC validates every value from a cache layer and never returns or caches an invalid one. A layer that throws counts as a miss. ASC has no network, file or process
access of its own.

ASC does not protect you from:

- values your layers return when the config has no `validate`: you chose to trust them;
- the security of your layers and your origin, such as who else can write to a shared cache;
- memory use when the config has no `memory.maxBytes`: the memory layer then keeps every value until its time to live
  is up;
- code that already runs in your process.

`docs/assurance-case.md` in the repository argues each of these in full:
https://github.com/BlueRival/asc/blob/main/docs/assurance-case.md

## Verifying a release

Each GitHub release has the package exactly as npm has it. Its build provenance is signed through Sigstore, which
needs no key of ours: GitHub's command line tool gets what it needs and checks the signature.

```sh
gh release download v<version> --repo BlueRival/asc --pattern 'asc-*.tgz'
gh attestation verify asc-<version>.tgz --repo BlueRival/asc --signer-repo BlueRival/.github-oss
```

## Supported versions

| Version     | Security fixes              |
| ----------- | --------------------------- |
| 3           | Yes, in the latest release. |
| 2 and older | No.                         |
