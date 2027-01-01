# GitHub Workflows Review Guidelines (`.github/workflows/**`)

When reviewing `.github/workflows/**` (especially `auto-merge.yml`, `ci.yml`, `codeql.yml`, and `secret-scan.yml`):

- Enforce least-privilege `GITHUB_TOKEN` permissions at workflow or job level.
- Ensure third-party GitHub Actions are pinned to immutable commit SHAs or verified version tags.
- Audit `auto-merge.yml` to guarantee it cannot merge untrusted fork PRs or bypass required CI, CodeQL, or secret-scan checks.
