# Store listing copy

## Name
Feed Ad Cleaner for Facebook

> Chosen for the "<name> for Facebook" pattern: it reads as a third-party tool
> rather than a first-party app, which is the lower-risk construction at review.

## Summary (max 132 characters)
Hide sponsored posts and ads on Facebook. Optionally hide suggested posts and Reels, or filter the feed by your own keywords.

## Category
Suggested: Productivity (or Social & Communication)

## Detailed description
Feed Ad Cleaner for Facebook removes the clutter from your Facebook feed.

What it hides:
• Sponsored posts in the news feed, groups, and profiles (on by default)
• The ad block in the right column (on by default)
• Suggested posts — "Suggested for you", "People you may know" (optional)
• Reels in the feed (optional)

Keyword filter:
• Hide posts that contain your keywords, or show only posts that match.
• Matching ignores case and accents.
• Wrap a line in /slashes/ to use a regular expression.
• Only visible post text is checked — comments and buttons are ignored.
• "Home feed only" leaves groups, profiles, and pages untouched.

How it works:
Facebook disguises the "Sponsored" / "Ad" label by splitting it into single
letters, adding hidden decoy letters, and storing the real text in separate
elements. This extension checks several independent signals instead of a
simple text search, so it keeps working where naive filters fail. A Debug
mode outlines matched posts and shows which signal fired.

Privacy:
Everything runs in your browser. The extension makes no network requests,
loads no remote code, and collects no data. Your settings are stored locally
and synced by your own browser account. It requests only the "storage"
permission and no access to any site other than Facebook.

Not affiliated with, endorsed by, or sponsored by Meta or Facebook.

## Single purpose (store form)
Hide advertising and optional non-ad clutter (suggested posts, Reels) on
Facebook, and let the user filter feed posts by keyword.

## Permission justifications (store form)
storage: Saves the user's own settings — which toggles are enabled, the
keyword list, and a hidden-items counter — so they persist between sessions
and sync across the user's signed-in browsers. No other data is stored.

host permission (facebook.com): The content script is declared for
facebook.com and web.facebook.com only, to read and restyle feed posts and
hide ads and the optional matches. This host access is the extension's core
function. No other host is accessed and no network requests are made. Note:
content_scripts matches count as host permissions, so this triggers an
in-depth review.

Remote code: None. All code ships inside the package.

## Data use disclosures (Chrome form — answer "does not collect")
Does not collect or transmit any user data. No personally identifiable
information, no activity data, no web history — nothing leaves the browser.
