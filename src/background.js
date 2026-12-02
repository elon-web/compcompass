/* CompCompass — service worker: opens the dashboard / report pages. */
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'openDashboard') {
    const url = chrome.runtime.getURL('src/dashboard/dashboard.html') + (msg.hash ? '#' + msg.hash : '');
    chrome.tabs.create({ url }).then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/dashboard/dashboard.html') + '#welcome' });
  }
});
