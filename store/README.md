# Store submission package

Everything needed to publish FB Ad Cleaner to the Chrome Web Store or
Microsoft Edge Add-ons.

| File | Use |
|---|---|
| `fb-ad-cleaner-v1.3.1.zip` | The upload. Extension files only (manifest at root). |
| `listing.md` | Name, summary, description, category, single-purpose and permission justifications, data-use answers. |
| `privacy-policy.md` | Privacy policy as Markdown. |
| `privacy.html` | The same policy as a standalone page to host (e.g. GitHub Pages) and link in the listing. |
| `screenshot-1/2/3.png` | 1280×800 store screenshots. |

## Steps
1. Chrome: [developer dashboard](https://chrome.google.com/webstore/devconsole) (one-time $5). Edge: [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge) (free).
2. Upload the `.zip`.
3. Paste the text from `listing.md`; upload the three screenshots.
4. Host `privacy.html` and paste its URL into the privacy field; answer data-use as "does not collect".
5. Set visibility (Public, or Unlisted/Hidden for a private install link) and submit.

## Before submitting
- **Name:** "FB Ad Cleaner" uses Facebook's mark. A name that reads as
  "for Facebook" (e.g. "Feed Ad Cleaner for Facebook") is less likely to be
  rejected. Change it in `manifest.json` and `listing.md` if you want.
- **Contact email:** fill the placeholder in the privacy policy, and add a
  contact email on the developer account.
- **Rebuild the zip** if you change any extension file:
  `cd` to the project and zip the extension files (not `docs/`, `store/`,
  `README.md`, `.gitignore`).
