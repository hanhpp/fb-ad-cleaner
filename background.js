// Shows the per-tab hidden count on the toolbar icon.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== 'count' || sender.tab?.id == null) return;
  const tabId = sender.tab.id;
  chrome.action.setBadgeText({ tabId, text: msg.count ? String(msg.count) : '' });
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#e11d48' });
});
