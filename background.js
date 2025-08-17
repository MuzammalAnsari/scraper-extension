
// background.js (MV3 service worker)
// Handles logging, central message bus, and persistence helpers.
// Note: Long computations remain in contentScript; background is stateless except storage/log.

const LOG_KEY = 'ecom_scraper_logs';

async function addLog(entry) {
  const time = new Date().toISOString();
  const logEntry = { time, ...entry };
  const { [LOG_KEY]: logs = [] } = await chrome.storage.local.get(LOG_KEY);
  logs.push(logEntry);
  await chrome.storage.local.set({ [LOG_KEY]: logs.slice(-2000) }); // keep last 2000
}

chrome.runtime.onInstalled.addListener(async () => {
  await addLog({ level: 'info', msg: 'Extension installed/updated.' });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message.type === 'log') {
      await addLog({ level: message.level || 'info', msg: message.msg, scope: message.scope || 'general' });
      sendResponse({ ok: true });
    } else if (message.type === 'getLogs') {
      const { [LOG_KEY]: logs = [] } = await chrome.storage.local.get(LOG_KEY);
      sendResponse({ logs });
    } else if (message.type === 'clearLogs') {
      await chrome.storage.local.set({ [LOG_KEY]: [] });
      sendResponse({ ok: true });
    } else {
      // pass-through
      sendResponse({ ok: false, error: 'Unknown message type' });
    }
  })();
  return true;
});
