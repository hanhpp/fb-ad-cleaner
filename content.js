/*
 * FB Ad Cleaner: content script
 *
 * Facebook works hard to stop simple "find the word Sponsored" filters:
 *   - the label is split into one <span> per character, with decoy letters
 *     pushed out of view (position:absolute; top:3em) or hidden with CSS,
 *   - letters are reordered visually with flex `order`,
 *   - the text sits in another element referenced by aria-labelledby,
 *     or in an SVG <text> referenced by <use href="#id">.
 * So this script looks for several independent signals and records which one fired
 * (turn on Debug mode in the popup to see it on the page).
 *
 * Flow: MutationObserver collects changed feed units into a dirty set, then a
 * debounced flush classifies them (DOM reads), then hides them (DOM writes).
 * Hiding is done with a data attribute plus CSS, so turning a toggle off
 * brings the posts back at once.
 */
(() => {
  'use strict';
  // No window.__flag guard: the page can clobber named window properties with
  // <div id="..."> (they show up in the isolated world too) and switch the
  // extension off. Chrome already injects a declared content script once per frame.

  const DEFAULTS = globalThis.FBAC_DEFAULTS;
  const RAIL_SEL = '[data-pagelet="RightRail"], [role="complementary"]';
  const MARKER_SEL = 'a[attributionsrc], a[href*="/ads/about"], a[href^="/ads/"]';
  const UNIT_SEL = '[role="feed"] > *, [data-pagelet^="FeedUnit"], [aria-posinset]';

  let settings = { ...DEFAULTS };
  let sponsoredSet = new Set();
  let sponsoredCounts = [];
  let shortLabels = new Set();
  let compiledFilters = null;
  let suggestedSet = new Set();
  let reelsSet = new Set();

  // ---------- text helpers ----------

  const norm = (s) =>
    (s || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[\s ​-‏⁠﻿·•|,.:]+/g, '');

  function charCounts(s) {
    const m = new Map();
    for (const ch of s) m.set(ch, (m.get(ch) || 0) + 1);
    return m;
  }

  function rebuildLabels() {
    const custom = (settings.customLabels || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const labels = [...new Set([...globalThis.FBAC_SPONSORED_LABELS, ...custom].map(norm))].filter(Boolean);
    sponsoredSet = new Set(labels);
    // Very short labels ("Ad") are only matched exactly: as loose letter bags
    // they would match half the words on the page and cost a layout read each.
    shortLabels = new Set(
      [...globalThis.FBAC_SPONSORED_LABELS, ...custom].map((s) => s.trim()).filter((s) => [...norm(s)].length < 4)
    );
    sponsoredCounts = labels.filter((l) => [...l].length >= 4).map((l) => [l, charCounts(l)]);
    suggestedSet = new Set(globalThis.FBAC_SUGGESTED_LABELS.map(norm));
    reelsSet = new Set(globalThis.FBAC_REELS_LABELS.map(norm));
  compiledFilters = globalThis.FBAC_compileFilters ? globalThis.FBAC_compileFilters(globalThis.FBAC_FB_FILTERS || []) : [];
  }

  const isSponsoredText = (t) => sponsoredSet.has(norm(t));

  // ---------- keyword filter ----------

  // Case- and accent-insensitive: "khuyen mai" matches "Khuyến mãi".
  const fold = (s) =>
    s.normalize('NFD').replace(/\p{M}+/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ');

  let kwMatchers = [];
  function rebuildKeywords() {
    kwMatchers = [];
    for (const line of (settings.keywords || '').split(/\r?\n/)) {
      const s = line.trim();
      if (!s) continue;
      const m = s.match(/^\/(.+)\/([a-z]*)$/);
      if (m) {
        try {
          // drop g/y: stateful lastIndex would make .test() flip between calls
          const re = new RegExp(m[1], m[2].replace(/[gy]/g, '') || 'i');
          kwMatchers.push({ label: s, test: (raw) => re.test(raw) });
        } catch {
          /* invalid regex: the popup shows it in red */
        }
      } else {
        const f = fold(s);
        kwMatchers.push({ label: s, test: (_raw, folded) => folded.includes(f) });
      }
    }
  }

  const keywordActive = () =>
    settings.keywordMode !== 'off' &&
    kwMatchers.length > 0 &&
    (!settings.keywordHomeOnly || location.pathname === '/' || location.pathname === '/home.php');

  // What a reader sees in the post: text nodes inside the post's own box.
  // Facebook's decoy text sits thousands of pixels off-screen, so it falls out;
  // comments (<ul>) and button labels ("Like", "Share", "See more") are skipped.
  const textCache = new WeakMap();
  function postText(unit) {
    const sig = unit.textContent.length;
    const hit = textCache.get(unit);
    if (hit && hit.sig === sig) return hit.text;
    const box = unit.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return '';
    const parts = [];
    const range = document.createRange();
    const tw = document.createTreeWalker(unit, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        !n.nodeValue.trim() || n.parentElement?.closest('ul, [role="button"]')
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT
    });
    let len = 0;
    for (let n = tw.nextNode(); n && len < 6000; n = tw.nextNode()) {
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom) continue;
      parts.push(n.nodeValue);
      len += n.nodeValue.length;
    }
    const text = parts.join(' ');
    textCache.set(unit, { sig, text });
    return text;
  }

  // "Show only matches" would hide a post whose body hasn't loaded yet, and a
  // hidden post can't be measured again. So wait until its text stops changing.
  const settled = new WeakMap();
  function isSettled(unit) {
    const sig = unit.textContent.length;
    const now = performance.now();
    const s = settled.get(unit);
    if (!s || s.sig !== sig) {
      settled.set(unit, { sig, t: now });
      fullScanSoon();
      return false;
    }
    return now - s.t >= 1500;
  }

  function keywordReason(unit) {
    if (!keywordActive()) return null;
    if (settings.keywordMode === 'allow' && !isSettled(unit)) return null;
    const raw = postText(unit);
    if (raw.replace(/\s/g, '').length < 15) return null; // still a skeleton
    const folded = fold(raw);
    const hit = kwMatchers.find((m) => m.test(raw, folded));
    if (settings.keywordMode === 'block' && hit) return 'keyword:' + hit.label.slice(0, 40);
    if (settings.keywordMode === 'allow' && !hit) return 'keyword:no-match';
    return null;
  }

  // Cheap prefilter: decoys only ADD characters and CSS `order` only reorders,
  // so every letter of the real label must still be in the raw textContent.
  function mayHideLabel(rawNorm) {
    if (!rawNorm) return false;
    if (sponsoredSet.has(rawNorm)) return true;
    const c = charCounts(rawNorm);
    return sponsoredCounts.some(
      ([l, lc]) =>
        rawNorm.length <= l.length * 4 + 6 &&
        [...lc].every(([ch, k]) => (c.get(ch) || 0) >= k)
    );
  }

  // Text as a human sees it: hidden or clipped text nodes are dropped, and the
  // rest is sorted by on-screen position, which undoes flex `order` shuffling.
  let styleCache = new Map();
  function styleOf(el) {
    let cs = styleCache.get(el);
    if (!cs) styleCache.set(el, (cs = getComputedStyle(el)));
    return cs;
  }

  function styleVisible(el, stop) {
    const own = styleOf(el);
    if (parseFloat(own.fontSize) === 0) return false;
    if (/rgba\([^)]*,\s*0\)$/.test(own.color) || own.color === 'transparent') return false;
    for (let e = el; e; e = e.parentElement) {
      const cs = styleOf(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
      if (parseFloat(cs.opacity) === 0) return false;
      if (e === stop) break;
    }
    return true;
  }

  function visibleText(el) {
    const box = el.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return '';
    const parts = [];
    const range = document.createRange();
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      const p = n.parentElement;
      if (!p || !styleVisible(p, el)) continue;
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      // Decoys pushed outside the label's own box are not visible text.
      if (r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom) continue;
      parts.push({ t: n.nodeValue, x: r.left, y: r.top });
    }
    parts.sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x));
    return parts.map((p) => p.t).join('');
  }

  // ---------- locating the post ("unit") ----------

  const isTooBig = (el) =>
    !el ||
    el === document.body ||
    el.matches('[role="main"], [role="feed"]') ||
    !!el.querySelector('[role="feed"]');

  // Late 2026 Facebook dropped role="feed". Posts are now unlabeled siblings in a
  // plain <div> list, and only organic posts carry aria-posinset (ads do not).
  // So find the list itself: the nearest ancestor of the numbered posts that
  // has 3 or more post-bearing children.
  let feedLists = new Set();
  const isFeedList = (p) => !!p && (feedLists.has(p) || p.getAttribute('role') === 'feed');

  function refreshFeedLists() {
    const next = new Set(document.querySelectorAll('[role="feed"]'));
    const hasPost = (ch) => ch.matches('[aria-posinset]') || !!ch.querySelector('[aria-posinset]');
    for (const u of document.querySelectorAll('[aria-posinset]')) {
      for (let e = u, k = 0; e.parentElement && k < 14; e = e.parentElement, k++) {
        const p = e.parentElement;
        if (next.has(p)) break;
        let n = 0;
        for (const ch of p.children) if (hasPost(ch) && ++n >= 3) break;
        if (n >= 3) {
          next.add(p);
          break;
        }
      }
    }
    feedLists = next;
  }

  function unitOf(start) {
    let pagelet = null;
    let outerArticle = null;
    for (let e = start; e && e !== document.body; e = e.parentElement) {
      if (isFeedList(e.parentElement)) return isTooBig(e) ? null : e;
      if (!pagelet && e.dataset?.pagelet?.startsWith('FeedUnit')) pagelet = e;
      if (e.getAttribute?.('role') === 'article' || e.hasAttribute?.('aria-posinset')) outerArticle = e;
    }
    const u = pagelet || outerArticle;
    return isTooBig(u) ? null : u;
  }

  function allUnits() {
    refreshFeedLists();
    const set = new Set();
    for (const list of feedLists) for (const ch of list.children) if (ch.childElementCount) set.add(ch);
    for (const el of document.querySelectorAll(UNIT_SEL)) {
      const u = unitOf(el);
      if (u) set.add(u);
    }
    return set;
  }

  // Comment threads are rendered as <ul>; skip them so a comment that says
  // "Sponsored" does not hide the post.
  const inComments = (el, unit) => {
    const ul = el.closest('ul');
    return !!ul && unit.contains(ul);
  };

  // ---------- classifiers ----------

  // Structural ad signal for the current feed: organic posts carry an
  // aria-posinset, sponsored posts do not. An ad is a feed-list child with no
  // aria-posinset but with an author link that has a long __cft__ click-tracking
  // token (ads carry a long one; this avoids hiding non-post trays that lack a
  // posinset but also lack the token). Catches ads whose "Ad" label is fully
  // obfuscated, which reading the label cannot.
  function isFeedChildAd(unit) {
    if (!isFeedList(unit.parentElement)) return false;
    if (unit.matches('[aria-posinset]') || unit.querySelector('[aria-posinset]')) return false;
    for (const a of unit.querySelectorAll('a[href*="__cft__"]')) {
      if (/__cft__\[0\]=[-\w]{180,}/.test(a.getAttribute('href') || '')) return true;
    }
    return false;
  }

  // Aggressive mode signal: a feed-list child that has not (yet) earned an
  // aria-posinset. Real posts carry one from the moment they render; ads never
  // do, and neither do some non-post trays (stories, "People you may know").
  // Unlike isFeedChildAd this needs no __cft__ token, so it catches an ad at
  // first paint, before Facebook hydrates any of its markers. The catch: it also
  // hides those trays, and a real post that renders a frame before its posinset
  // lands blanks until the posinset arrives (then it is revealed). Opt-in only.
  function isUnprovenFeedChild(unit) {
    if (!isFeedList(unit.parentElement)) return false;
    return !(unit.matches('[aria-posinset]') || unit.querySelector('[aria-posinset]'));
  }

  function sponsoredSignal(unit) {
    if (unit.querySelector('a[attributionsrc]')) return 'attributionsrc';
    if (unit.querySelector('a[href*="/ads/about"], a[href^="/ads/"]')) return 'ads-link';
    if (isFeedChildAd(unit)) return 'no-posinset-cft';

    // Structured signals are NOT comment-guarded: a comment never carries a
    // "Sponsored"/"Ad" accessibility label, and Facebook sometimes wraps the
    // post's own header actor row in a <ul>, which would wrongly look like a
    // comment thread and hide the real label from the filter.
    for (const el of unit.querySelectorAll('[aria-label]')) {
      if (isSponsoredText(el.getAttribute('aria-label'))) return 'aria-label';
    }
    // Labels now live in a hidden pool at the end of <body>; posts point at them by id.
    for (const el of [unit, ...unit.querySelectorAll('[aria-labelledby]')]) {
      if (!el.hasAttribute('aria-labelledby')) continue;
      for (const id of el.getAttribute('aria-labelledby').split(/\s+/)) {
        const ref = id && document.getElementById(id);
        if (ref && isSponsoredText(ref.textContent)) return 'aria-labelledby';
      }
    }
    for (const use of unit.querySelectorAll('svg use')) {
      const href = use.getAttribute('href') || use.getAttribute('xlink:href') || '';
      if (href[0] !== '#') continue;
      const ref = document.getElementById(href.slice(1));
      if (ref && isSponsoredText(ref.textContent)) return 'svg-text';
    }
    // Each visibleText() call forces layout reads. Cap them per post so a page
    // cannot stall the scan with thousands of label look-alikes.
    let layoutBudget = 40;
    for (const el of unit.querySelectorAll('a, span')) {
      if (el.childElementCount > 80) continue;
      const raw = el.textContent;
      if (raw.length < 2 || raw.length > 160) continue;
      const rn = norm(raw);
      if (!mayHideLabel(rn) || inComments(el, unit)) continue;
      // Always check what is actually rendered: Facebook has also planted hidden
      // "Sponsored" text in normal posts to trip naive filters.
      if (--layoutBudget < 0) break;
      const vt = visibleText(el);
      if (!isSponsoredText(vt)) continue;
      // "Ad" is also a word fragment ("ad"vert): for short labels require the exact
      // casing and that it is a link, as Facebook's header label is.
      if ([...norm(vt)].length < 4 && !(shortLabels.has(vt.trim()) && el.closest('a') && unit.contains(el.closest('a')))) continue;
      return sponsoredSet.has(rn) ? 'text' : 'obfuscated-text';
    }
    return null;
  }

  function hasLabel(unit, set) {
    for (const el of unit.querySelectorAll('span, h2, h3, h4')) {
      if (el.childElementCount > 3) continue;
      const t = el.textContent;
      if (t.length > 60 || inComments(el, unit)) continue;
      if (set.has(norm(t))) return true;
    }
    return false;
  }

  function classify(unit) {
    if (settings.hideSponsored) {
      const r = sponsoredSignal(unit);
      if (r) return 'sponsored:' + r;
    }
    if (settings.hideSuggested && hasLabel(unit, suggestedSet)) return 'suggested';
    if (settings.hideReels && (hasLabel(unit, reelsSet) || unit.querySelectorAll('a[href*="/reel/"]').length >= 3)) {
      return 'reels';
    }
    const kw = keywordReason(unit);
    if (kw) return kw;
    // Last resort, opt-in: anything in the feed list with no post marker. Collapsed
    // now, revealed later if it earns a posinset (see the reveal pass in flush()).
    if (settings.aggressiveMode && isUnprovenFeedChild(unit)) return 'aggressive:no-posinset';
    return null;
  }

  // Right column: climb from the "Sponsored" heading (or an ad link) to the block
  // that holds the ads, but stop before swallowing Birthdays or Contacts.
  function railSection(el, rail) {
    let e = el;
    while (e.parentElement && e.parentElement !== rail) {
      if (e !== el && e.querySelector('a[href]') && e.parentElement.childElementCount > 1) break;
      e = e.parentElement;
    }
    if (e === rail || e.querySelectorAll('a[href]').length > 8) return null;
    return e;
  }

  function scanRails(out) {
    for (const rail of document.querySelectorAll(RAIL_SEL)) {
      if (rail.closest('[data-fbac-hidden]')) continue;
      for (const el of rail.querySelectorAll('h2, h3, h4, span')) {
        if (el.childElementCount > 3) continue;
        const t = el.textContent;
        if (t.length > 40 || !isSponsoredText(t)) continue;
        const sec = railSection(el, rail);
        if (sec) out.push([sec, 'rightrail:heading']);
      }
      for (const m of rail.querySelectorAll(MARKER_SEL)) {
        const sec = railSection(m, rail);
        if (sec) out.push([sec, 'rightrail:ad-link']);
      }
    }
  }

  // ---------- scan loop ----------

  const dirty = new Set();
  let fullScan = true;
  let scheduled = false;
  let lastCount = -1;
  let pendingTotal = 0;

  let soonTimer = null;
  function fullScanSoon() {
    if (soonTimer) return;
    soonTimer = setTimeout(() => {
      soonTimer = null;
      fullScan = true;
      schedule();
    }, 1600);
  }

  function schedule(fast) {
    if (scheduled) return;
    scheduled = true;
    if (fast) {
      // Hide before the next paint where possible, to cut the brief flash of an
      // ad that enters view before it is classified.
      requestAnimationFrame(() => (window.requestIdleCallback || ((f) => f()))(flush, { timeout: 120 }));
    } else {
      setTimeout(() => (window.requestIdleCallback || ((f) => f()))(flush, { timeout: 300 }), 120);
    }
  }

  // Classify a post ~300px before it scrolls into view, so a lazily-rendered ad
  // is hidden just ahead of being visible instead of flashing. Units are handed
  // to this observer as they are discovered or inserted.
  const observed = new WeakSet();
  const viewObserver =
    'IntersectionObserver' in window
      ? new IntersectionObserver(
          (entries) => {
            let hit = false;
            for (const e of entries) if (e.isIntersecting) { dirty.add(e.target); hit = true; }
            if (hit) schedule(true);
          },
          { rootMargin: '300px 0px' }
        )
      : null;
  function watch(el) {
    if (viewObserver && el && el.nodeType === 1 && !observed.has(el)) {
      observed.add(el);
      viewObserver.observe(el);
    }
  }

  // Optional: cloak a freshly inserted post until it is classified, so an ad
  // never paints. A safety timer reveals it even if the scan is delayed.
  function cloak(el) {
    if (!settings.enabled || !(settings.hideUntilChecked || settings.aggressiveMode)) return;
    if (el.nodeType !== 1 || el.dataset.fbacHidden || el.hasAttribute('data-fbac-pending')) return;
    el.setAttribute('data-fbac-pending', '');
    setTimeout(() => el.removeAttribute('data-fbac-pending'), 1200);
  }

  function flush() {
    scheduled = false;
    if (!settings.enabled) {
      dirty.clear();
      return;
    }
    styleCache = new Map();
    const wasFullScan = fullScan;
    const units = fullScan ? allUnits() : new Set(dirty);
    fullScan = false;
    dirty.clear();
    for (const u of units) watch(u);

    // Aggressive mode reveal pass: a feed item collapsed for lacking a post
    // marker is brought back the moment it earns one. A real post that hydrated
    // its aria-posinset a frame late gets revealed; an ad never earns one, so it
    // stays collapsed. React writes the attribute even on a display:none node, so
    // this works though the unit is hidden.
    if (settings.aggressiveMode) {
      for (const u of units) {
        if (
          u.nodeType === 1 &&
          typeof u.dataset.fbacHidden === 'string' &&
          u.dataset.fbacHidden.startsWith('aggressive:') &&
          (u.matches('[aria-posinset]') || u.querySelector('[aria-posinset]'))
        ) {
          delete u.dataset.fbacHidden;
        }
      }
    }

    // Phase 1: read
    const decisions = [];
    for (const u of units) {
      if (!u.isConnected || u.closest('[data-fbac-hidden]')) continue;
      const reason = classify(u);
      if (reason) decisions.push([u, reason]);
    }
    if (settings.hideSponsored) {
      // Catch ad links in units the observer never handed us.
      for (const m of document.querySelectorAll(MARKER_SEL)) {
        if (m.closest('[data-fbac-hidden]') || m.closest(RAIL_SEL)) continue;
        const u = unitOf(m);
        if (u) decisions.push([u, 'sponsored:marker']);
      }
    }
    if (settings.hideRightRail) scanRails(decisions);

    // Community filter rules (uBO/EasyList Facebook cosmetic rules). These scan
    // the whole document, so run them on full scans only. They catch ads our own
    // signals miss — e.g. a sponsored post with no readable label but a long
    // __cft__ tracking token on its author link.
    if ((wasFullScan || settings.hideUntilChecked || settings.aggressiveMode) && settings.uboFilters && compiledFilters && compiledFilters.length && globalThis.FBAC_runFilters) {
      for (const { el, label } of globalThis.FBAC_runFilters(compiledFilters)) {
        if (el && el.isConnected && !el.dataset.fbacHidden && !el.closest('[data-fbac-hidden]') && !isTooBig(el)) {
          decisions.push([el, 'ubo:' + label]);
        }
      }
    }

    // Phase 2: write
    for (const [el, reason] of decisions) {
      if (el.dataset.fbacHidden) continue;
      el.dataset.fbacHidden = reason;
      pendingTotal++;
      if (settings.debug) console.debug('[FB Ad Cleaner] hid', reason, el);
    }
    // Reveal every post we just classified that was cloaked and isn't an ad.
    for (const u of units) {
      if (u.nodeType === 1 && u.hasAttribute('data-fbac-pending')) u.removeAttribute('data-fbac-pending');
    }
    reportCount();
  }

  function reportCount() {
    const count = document.querySelectorAll('[data-fbac-hidden]').length;
    if (count === lastCount) return;
    lastCount = count;
    try {
      chrome.runtime.sendMessage({ type: 'count', count })?.catch?.(() => {});
    } catch {
      /* extension reloaded; this page's script is orphaned */
    }
  }

  setInterval(() => {
    if (pendingTotal && chrome.runtime?.id) {
      const add = pendingTotal;
      pendingTotal = 0;
      chrome.storage.local.get({ totalHidden: 0 }, (r) =>
        chrome.storage.local.set({ totalHidden: r.totalHidden + add })
      );
    }
  }, 3000);

  // Safety net for lazy labels and SPA navigation.
  setInterval(() => {
    if (!document.hidden) {
      fullScan = true;
      schedule();
    }
  }, 4000);

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      const t = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!t) continue;
      if (isFeedList(t)) {
        for (const n of r.addedNodes) if (n.nodeType === 1) { dirty.add(n); watch(n); cloak(n); }
      } else {
        const u = unitOf(t);
        if (u) dirty.add(u);
        // The "Ad"/"Sponsored" label pool lives at the end of <body>, outside any
        // unit, and resolves after the post mounts — a childList/text change there
        // maps to no unit, so nudge a full rescan. Attribute churn outside a unit
        // is irrelevant and must not trigger rescans.
        else if (r.type !== 'attributes') fullScanSoon();
      }
    }
    schedule(settings.hideUntilChecked || settings.aggressiveMode);
  });

  // Facebook renders an ad's label lazily, often only once the post enters the
  // viewport, so an off-screen scan finds no label. Re-scan as the user scrolls
  // (passive, debounced, capturing so inner scrollers count too) so the ad is
  // caught as it comes into view rather than only after a click.
  let scrollTimer = null;
  addEventListener(
    'scroll',
    () => {
      if (scrollTimer) return;
      scrollTimer = setTimeout(() => {
        scrollTimer = null;
        fullScan = true;
        schedule();
      }, 250);
    },
    { passive: true, capture: true }
  );

  // ---------- settings ----------

  function applyRootFlags() {
    const h = document.documentElement;
    h.toggleAttribute('data-fbac-on', !!settings.enabled);
    h.toggleAttribute('data-fbac-debug', !!settings.debug);
    h.toggleAttribute('data-fbac-precloak', !!(settings.enabled && (settings.hideUntilChecked || settings.aggressiveMode)));
  }

  function resetAndRescan() {
    for (const el of document.querySelectorAll('[data-fbac-hidden]')) delete el.dataset.fbacHidden;
    for (const el of document.querySelectorAll('[data-fbac-pending]')) el.removeAttribute('data-fbac-pending');
    rebuildLabels();
    rebuildKeywords();
    applyRootFlags();
    fullScan = true;
    schedule();
  }

  chrome.storage.sync.get(DEFAULTS, (s) => {
    settings = { ...DEFAULTS, ...s };
    resetAndRescan();
    // characterData too: the label pool often fills in its text after mount.
    // attributes too: Facebook hydrates an ad's author-link href with the __cft__
    // token, and its label refs, after the post mounts (often only on
    // interaction). Watching these attributes re-scans the post the moment the
    // ad markers appear, instead of waiting for a click.
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['href', 'aria-labelledby', 'aria-label', 'attributionsrc', 'aria-posinset']
    });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [k, { newValue }] of Object.entries(changes)) settings[k] = newValue;
    resetAndRescan();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type === 'getCount') {
      reply({ count: document.querySelectorAll('[data-fbac-hidden]').length, enabled: settings.enabled });
    }
  });
})();
