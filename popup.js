const DEFAULTS = globalThis.FBAC_DEFAULTS;
const $ = (s) => document.querySelector(s);

// Show the running version so a stale load is obvious at a glance.
try { $('#ver').textContent = 'v' + chrome.runtime.getManifest().version; } catch {}
const toggles = document.querySelectorAll('input[data-key]');
const labels = $('#labels');

chrome.storage.sync.get(DEFAULTS, (s) => {
  for (const t of toggles) t.checked = !!s[t.dataset.key];
  labels.value = s.customLabels || '';
  document.body.classList.toggle('off', !s.enabled);
});

for (const t of toggles) {
  t.addEventListener('change', () => {
    chrome.storage.sync.set({ [t.dataset.key]: t.checked });
    if (t.dataset.key === 'enabled') document.body.classList.toggle('off', !t.checked);
    setTimeout(refreshTabCount, 400);
  });
}

// ---- keyword filter ----
const kwMode = $('#kwMode');
const kwText = $('#keywords');
const kwErr = $('#kwErr');

function validateKeywords(text) {
  const bad = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^\/(.+)\/([a-z]*)$/);
    if (!m) continue;
    try { new RegExp(m[1], m[2].replace(/[gy]/g, '')); } catch (e) { bad.push(line.trim()); }
  }
  kwErr.textContent = bad.length ? 'Invalid regex, ignored: ' + bad.join(', ') : '';
}
const syncKwBox = () => $('#kwBox').classList.toggle('disabled', kwMode.value === 'off');

chrome.storage.sync.get(DEFAULTS, (s) => {
  kwMode.value = s.keywordMode || 'off';
  kwText.value = s.keywords || '';
  validateKeywords(kwText.value);
  syncKwBox();
});
kwMode.addEventListener('change', () => {
  chrome.storage.sync.set({ keywordMode: kwMode.value });
  syncKwBox();
  setTimeout(refreshTabCount, 400);
});
let kwTimer;
kwText.addEventListener('input', () => {
  validateKeywords(kwText.value);
  clearTimeout(kwTimer);
  kwTimer = setTimeout(() =>
    chrome.storage.sync.set({ keywords: kwText.value }, () => {
      // chrome.storage.sync caps one item at 8 KB
      if (chrome.runtime.lastError) kwErr.textContent = 'Not saved: ' + chrome.runtime.lastError.message;
    }), 500);
});

let labelTimer;
labels.addEventListener('input', () => {
  clearTimeout(labelTimer);
  labelTimer = setTimeout(() => chrome.storage.sync.set({ customLabels: labels.value }), 500);
});

function refreshTabCount() {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) return;
    chrome.tabs.sendMessage(tab.id, { type: 'getCount' }, (res) => {
      if (chrome.runtime.lastError || !res) {
        $('#tabCount').textContent = '–';
        $('#tabNote').textContent = 'open Facebook to see';
        return;
      }
      $('#tabCount').textContent = res.count;
      $('#tabNote').textContent = 'hidden on this tab';
    });
  });
}

function refreshTotal() {
  chrome.storage.local.get({ totalHidden: 0 }, (r) => ($('#total').textContent = r.totalHidden.toLocaleString()));
}

$('#reset').addEventListener('click', () => chrome.storage.local.set({ totalHidden: 0 }, refreshTotal));
chrome.storage.onChanged.addListener((c, area) => area === 'local' && c.totalHidden && refreshTotal());

refreshTabCount();
refreshTotal();
