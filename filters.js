/*
 * FB Ad Cleaner: a small procedural cosmetic-filter engine.
 *
 * It applies the subset of uBO/EasyList Facebook cosmetic rules that a
 * content script can evaluate: native CSS (including :has(), :not(), :is(),
 * now supported by Chrome) plus the procedural operators those rules use:
 *   :matches-path(x)  gate on the page URL
 *   :has-text(x)      element text contains / matches x   (plain or /regex/)
 *   :matches-attr(n=x) an attribute matches x             (plain or /regex/)
 *   :matches-css(p:v) a computed style matches v
 *   :min-text-length(n)
 *   :upward(n|sel)    walk up to an ancestor
 *   :style(css) / :remove()   action (default action is hide)
 *
 * Scriptlet (##+js), network (||) and exception (#@#) rules are not handled;
 * the generator already drops them. Rules this engine cannot parse are skipped
 * (counted), never thrown.
 *
 * globalThis.FBAC_compileFilters(rules) -> compiled[]
 * globalThis.FBAC_runFilters(compiled)  -> [{el, label}]   (elements to hide)
 */
(() => {
  'use strict';

  const NATIVE = new Set([
    'has', 'not', 'is', 'where', 'scope',
    'first-child', 'last-child', 'nth-child', 'nth-of-type', 'first-of-type',
    'last-of-type', 'only-child', 'empty'
  ]);
  const PROC = new Set(['has-text', '-abp-contains', 'matches-attr', 'matches-css', 'matches-path', 'min-text-length', 'upward', 'others']);

  // Read a balanced (...) group starting at s[i] === '('. Returns [inner, nextIndex].
  function readParens(s, i) {
    let depth = 0, inner = '';
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === '(') { if (depth++ > 0) inner += c; continue; }
      if (c === ')') { if (--depth === 0) return [inner, i + 1]; inner += c; continue; }
      if (depth > 0) inner += c;
    }
    throw new Error('unbalanced');
  }

  // Tokenize a rule body into css segments, procedural ops, and an action.
  function tokenize(body) {
    const tokens = [];
    let css = '';
    let i = 0;
    let bracket = 0; // inside [...]
    let quote = '';
    while (i < body.length) {
      const c = body[i];
      if (quote) { css += c; if (c === quote) quote = ''; i++; continue; }
      if (c === '"' || c === "'") { quote = c; css += c; i++; continue; }
      if (c === '[') { bracket++; css += c; i++; continue; }
      if (c === ']') { bracket--; css += c; i++; continue; }
      if (c === ':' && bracket === 0) {
        // read pseudo name
        let j = i + 1, name = '';
        while (j < body.length && /[a-z-]/i.test(body[j])) { name += body[j]; j++; }
        const lname = name.toLowerCase();
        if (body[j] === '(') {
          const [inner, next] = readParens(body, j);
          if (lname === 'style' || lname === 'remove') {
            tokens.push({ t: 'action', name: lname, arg: inner });
          } else if (PROC.has(lname)) {
            if (css.trim()) { tokens.push({ t: 'css', sel: css.trim() }); css = ''; }
            tokens.push({ t: 'op', name: lname, arg: inner });
          } else if (NATIVE.has(lname)) {
            css += ':' + name + '(' + inner + ')';
          } else {
            // unknown pseudo with args: keep as css and hope it's native
            css += ':' + name + '(' + inner + ')';
          }
          i = next;
          continue;
        }
        css += ':' + name; // pseudo without args (e.g. :remove shorthand handled above)
        i = j;
        continue;
      }
      css += c;
      i++;
    }
    if (css.trim()) tokens.push({ t: 'css', sel: css.trim() });
    return tokens;
  }

  // "/pat/flags" -> RegExp; otherwise a plain substring test.
  function toMatcher(raw) {
    let s = raw.trim();
    // unwrap a surrounding quote pair first: matches-attr values arrive as
    // name="/regex/", so the /regex/ is inside quotes.
    if ((s[0] === '"' && s.endsWith('"')) || (s[0] === "'" && s.endsWith("'"))) s = s.slice(1, -1);
    const m = s.match(/^\/(.*)\/([a-z]*)$/is);
    if (m) {
      try { const re = new RegExp(m[1], m[2]); return (v) => re.test(v || ''); } catch { /* fall through */ }
    }
    return (v) => (v || '').includes(s);
  }

  function compileOne(body) {
    const tokens = tokenize(body);
    let gate = null;
    let baseSel = null;
    const ops = [];
    let action = 'hide';
    let styleText = '';
    for (const tk of tokens) {
      if (tk.t === 'css') {
        if (baseSel === null) baseSel = tk.sel;
        else baseSel += ' ' + tk.sel; // extra css segment after an op is rare; approximate
      } else if (tk.t === 'action') {
        action = tk.name === 'remove' ? 'remove' : 'style';
        styleText = tk.arg;
      } else {
        // op
        if (tk.name === 'matches-path') {
          gate = toMatcher(tk.arg);
        } else {
          ops.push(tk);
        }
      }
    }
    if (!baseSel) return { skip: true };
    // pre-build op matchers
    const compiledOps = ops.map((o) => {
      if (o.name === 'has-text' || o.name === '-abp-contains') return { kind: 'text', test: toMatcher(o.arg) };
      if (o.name === 'min-text-length') { const n = parseInt(o.arg, 10) || 0; return { kind: 'minlen', n }; }
      if (o.name === 'upward') {
        const n = parseInt(o.arg, 10);
        return Number.isFinite(n) && String(n) === o.arg.trim() ? { kind: 'upN', n } : { kind: 'upSel', sel: o.arg.trim() };
      }
      if (o.name === 'matches-attr') {
        const mm = o.arg.match(/^\s*([^=]+?)\s*=\s*(.+)$/s);
        if (!mm) return { kind: 'skip' };
        return { kind: 'attr', name: mm[1].replace(/^["']|["']$/g, '').trim(), test: toMatcher(mm[2]) };
      }
      if (o.name === 'matches-css') {
        const mm = o.arg.match(/^\s*([^:]+?)\s*:\s*(.+)$/s);
        if (!mm) return { kind: 'skip' };
        return { kind: 'css', prop: mm[1].trim(), test: toMatcher(mm[2]) };
      }
      return { kind: 'skip' };
    });
    if (compiledOps.some((o) => o.kind === 'skip')) return { skip: true };
    return { skip: false, gate, baseSel, ops: compiledOps, action, styleText, src: body };
  }

  function compile(rules) {
    const out = [];
    let skipped = 0;
    for (const r of rules || []) {
      try {
        const c = compileOne(r);
        if (c.skip) skipped++;
        else out.push(c);
      } catch { skipped++; }
    }
    out._skipped = skipped;
    return out;
  }

  function applyOp(els, op) {
    const out = [];
    for (const el of els) {
      try {
        if (op.kind === 'text') { if (op.test(el.textContent)) out.push(el); }
        else if (op.kind === 'minlen') { if ((el.textContent || '').length >= op.n) out.push(el); }
        else if (op.kind === 'attr') { for (const a of el.attributes) if (a.name === op.name && op.test(a.value)) { out.push(el); break; } }
        else if (op.kind === 'css') { if (op.test(getComputedStyle(el)[op.prop])) out.push(el); }
        else if (op.kind === 'upN') { let e = el; for (let k = 0; k < op.n && e; k++) e = e.parentElement; if (e) out.push(e); }
        else if (op.kind === 'upSel') { const e = el.parentElement && el.parentElement.closest(op.sel); if (e) out.push(e); }
      } catch { /* bad selector at runtime: skip element */ }
    }
    return out;
  }

  function run(compiled) {
    const path = location.pathname + location.search;
    const hits = [];
    const seen = new Set();
    for (const c of compiled) {
      if (c.gate && !c.gate(path)) continue;
      let els;
      try { els = [...document.querySelectorAll(c.baseSel)]; } catch { continue; }
      for (const op of c.ops) els = applyOp(els, op);
      for (const el of els) {
        if (!el || seen.has(el)) continue;
        seen.add(el);
        hits.push({ el, label: c.src.slice(0, 50) });
      }
    }
    return hits;
  }

  globalThis.FBAC_compileFilters = compile;
  globalThis.FBAC_runFilters = run;
})();
