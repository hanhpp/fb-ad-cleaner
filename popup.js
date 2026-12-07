const DEFAULTS = globalThis.FBAC_DEFAULTS;
const $ = (s) => document.querySelector(s);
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
