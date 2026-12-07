# FB Ad Cleaner

A Manifest V3 extension for Chrome and Edge. It hides sponsored posts and right-column ads on Facebook. It can also hide suggested posts and Reels.

| Light | Dark |
|---|---|
| <img src="docs/popup-light.png" width="300" alt="FB Ad Cleaner popup, light theme"> | <img src="docs/popup-dark.png" width="300" alt="FB Ad Cleaner popup, dark theme"> |

## Defaults
| Setting | Default | |
|---|---|---|
| Sponsored posts | On | Recommended |
| Right-column ads | On | Recommended |
| Suggested posts | Off | Optional |
| Reels in feed | Off | Optional |
| Debug mode | Off | For troubleshooting |

Settings are saved with `chrome.storage.sync`, so they follow your browser profile. Once you change a toggle, your choice replaces the default.

## Install
1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick this folder.
4. Reload any open Facebook tab.

## How detection works (`content.js`)
Facebook hides the "Sponsored" label from simple filters in several ways, so the script checks several independent signals:

| Signal | What it catches |
|---|---|
| `attributionsrc` | Ad links carry this attribute for the browser's Attribution Reporting API |
| `ads-link` | Links to `/ads/about` and `/ads/...` |
| `aria-label` / `aria-labelledby` | The label kept in another element that only screen readers use |
| `svg-text` | The label drawn as SVG `<text>` through `<use href="#id">` |
| `obfuscated-text` | The label split into one span per letter, with decoy letters pushed out of view and letters reordered with flex `order`. The script rebuilds the visible text from on-screen positions. |

Hidden planted text (the "Sponsored" spans Facebook has put into normal posts) is ignored. Comment threads (`<ul>`) are skipped too.

Late in 2026 Facebook dropped `role="feed"`. The feed is now a plain `<div>` list whose organic posts carry `aria-posinset`, while ad slots don't. The script finds that list (the nearest ancestor with 3 or more numbered posts among its children) and treats each child as a post. The English label also changed from "Sponsored" to "Ad", and it now sits in a hidden label pool at the end of `<body>`. Posts point to it with `aria-labelledby` or SVG `<use href="#id">`. Hiding uses a `data-fbac-hidden="<reason>"` attribute plus CSS, so turning a toggle off brings the posts back at once.

## When Facebook changes its markup
1. Turn on **Debug mode** in the popup. Matched posts get a red outline and a tag such as `sponsored:obfuscated-text`.
2. If an ad gets through, inspect its label and add a selector or signal to `sponsoredSignal()`.
3. If your Facebook language is missing, add its ad label under **Extra "Sponsored" labels** in the popup.

## Firefox
Change `"background": { "service_worker": "background.js" }` to `"background": { "scripts": ["background.js"] }`. Then load the folder with `about:debugging` → **Load Temporary Add-on**.
