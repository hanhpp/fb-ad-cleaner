# Store submission package

Everything needed to publish Feed Ad Cleaner for Facebook to the Chrome Web
Store (Chrome is the current target; Edge is left for later).

| File | Use |
|---|---|
| (the upload zip) | Built and published to **GitHub Releases** by `.github/workflows/release.yml` — download it from the repo's Releases page, not from here. |
| `listing.md` | Name, summary, description, category, single-purpose and permission justifications, data-use answers. |
| `privacy-policy.md` | Privacy policy as Markdown. |
| `privacy.html` | The policy as a standalone page. Served via githack (CDN for public GitHub files): https://rawcdn.githack.com/hanhpp/fb-ad-cleaner/main/store/privacy.html |
| `screenshot-1/2/3.png` | 1280×800 store screenshots. |

## Steps
1. Open the Chrome [developer dashboard](https://chrome.google.com/webstore/devconsole) and pay the one-time $5 registration fee if you have not already.
2. Upload the `.zip` from the latest GitHub Release (repo → Releases).
3. Paste the text from `listing.md`; upload the three screenshots.
4. Privacy field URL: https://rawcdn.githack.com/hanhpp/fb-ad-cleaner/main/store/privacy.html (githack serves the repo file as HTML). Answer data-use as "does not collect".
5. Set visibility (Public, or Unlisted/Hidden for a private install link) and submit.

## Before submitting
- **Name:** set to "Feed Ad Cleaner for Facebook" (the "<name> for Facebook"
  pattern, lower trademark risk than leading with the mark). The GitHub repo
  slug stays `fb-ad-cleaner`.
- **Contact email:** fill the placeholder in the privacy policy, and add a
  contact email on the developer account.
- **Releases:** push a tag like `v1.4.6` (after bumping `manifest.json`), or run the Release workflow manually. CI builds the zip and attaches it to the release; the repo no longer stores zips.
