# Security Policy

## Supported versions

Only the latest release is supported. Please reproduce any issue on the most
recent version before reporting.

| Version | Supported |
| ------- | --------- |
| latest `1.5.x` | ✅ |
| older | ❌ |

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Report it privately through GitHub's **private vulnerability reporting**:

> Repo → **Security** tab → **Report a vulnerability**

(If that isn't available, email **hanhphamit@gmail.com** with the details.)

Please include:

- what the problem is and the impact,
- steps to reproduce (a minimal page or the Facebook surface involved),
- the extension version (shown in the popup header) and your browser/version.

You can expect an acknowledgement within a few days. This is a personal
open-source project, so there is **no bug-bounty** and fixes are best-effort.

## Scope

In scope:

- the content script and filter engine running on `facebook.com` /
  `web.facebook.com` (`content.js`, `filters.js`),
- the rule-sync pipeline (`scripts/sync-fb-filters.mjs`) and the generated
  `filters-data.js`,
- the popup and background worker.

Good to know about the design, which bounds most risk:

- The extension requests only the `storage` permission and has **no host
  permissions beyond Facebook**; it makes **no network requests** and loads
  **no remote code**.
- Filter rules are treated as **data**: the engine only matches selectors and
  hides elements. It does **not** evaluate scriptlets or run fetched code, so a
  bad or hostile rule can at worst hide the wrong element — never execute code.
- The CI sync commits a visible, reviewable diff of `filters-data.js`; it does
  not fetch code at runtime.

Out of scope: issues in Facebook itself, in uBO/EasyList upstream lists, or in
GitHub Actions infrastructure.
