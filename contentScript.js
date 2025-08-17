
// contentScript.js
// Injected on all pages (idle). Will only run scraping when commanded via chrome.storage flag or message.
// Implements: custom selectors, pagination (next button or infinite scroll), dedupe, logging, throttling, error resilience.

const STATE_KEY = 'ecom_scraper_state';
const SETTINGS_KEY = 'ecom_scraper_settings';

function sleep(ms) {
  return new Promise(res => setTimeout(res, ms));
}

function jitter(base, variancePct=0.2) {
  const delta = base * variancePct;
  const val = base + (Math.random() * 2 - 1) * delta;
  return Math.max(0, Math.round(val));
}

async function log(level, msg, scope='content') {
  try {
    await chrome.runtime.sendMessage({ type: 'log', level, msg, scope });
  } catch {}
}

function selectAllSafe(selector, root=document) {
  if (!selector) return [];
  try { return Array.from(root.querySelectorAll(selector)); }
  catch { return []; }
}

function getText(el, selector) {
  let node = el;
  if (selector && selector.trim()) {
    const inner = el.querySelector(selector);
    if (!inner) return '';
    node = inner;
  }
  return (node.textContent || '').trim();
}

function getAttr(el, selector, attr) {
  let node = el;
  if (selector && selector.trim()) {
    const inner = el.querySelector(selector);
    if (!inner) return '';
    node = inner;
  }
  return (node.getAttribute(attr) || '').trim();
}

async function scrollToBottom({ step=1000, pause=800, maxScrolls=20 }) {
  for (let i=0;i<maxScrolls;i++) {
    window.scrollBy(0, step);
    await sleep(jitter(pause));
  }
}

async function scrapePage(settings, dedupeSet) {
  const items = [];
  const {
    productCardSelector,
    nameSelector,
    priceSelector,
    descSelector,
    urlSelector, urlAttr="href",
    imageSelector, imageAttr="src",
    additionalFields = []
  } = settings;

  const cards = selectAllSafe(productCardSelector);
  for (const card of cards) {
    const name = getText(card, nameSelector);
    const price = getText(card, priceSelector);
    const description = getText(card, descSelector);
    const url = getAttr(card, urlSelector, urlAttr) || (card.closest('a')?.href || '');
    const image = getAttr(card, imageSelector, imageAttr);

    // Build record
    const record = { name, price, description, url, image };

    // Additional custom fields
    for (const field of additionalFields) {
      const { label, selector, attr } = field;
      if (!label || !selector) continue;
      let value = '';
      try {
        if (attr && attr.trim()) {
          value = getAttr(card, selector, attr);
        } else {
          value = getText(card, selector);
        }
      } catch { value = ''; }
      record[label] = value;
    }

    // Deduplicate by URL+name (stable across pages)
    const key = (url || '') + '|' + (name || '');
    if (!dedupeSet.has(key) && (name || price || description)) {
      dedupeSet.add(key);
      items.push(record);
    }
  }

  await log('info', `Scraped ${items.length} items from page`, 'scrape');
  return items;
}

async function goToNextPage(nextBtnSelector) {
  const btn = document.querySelector(nextBtnSelector);
  if (!btn) return false;
  btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  btn.click();
  return true;
}

async function waitForNetworkIdle(timeout=8000) {
  // Lightweight heuristic: wait some time for DOM to settle.
  await sleep(timeout);
}

async function runScrapeSession() {
  const { [SETTINGS_KEY]: settings = {}, [STATE_KEY]: state = {} } = await chrome.storage.local.get([SETTINGS_KEY, STATE_KEY]);
  if (!settings || !settings.productCardSelector) {
    await log('error', 'Missing essential selectors. Configure in popup.', 'scrape');
    return;
  }

  const {
    mode='nextButton', // 'nextButton' | 'infiniteScroll' | 'singlePage'
    nextButtonSelector='',
    infiniteScrollSteps=25,
    maxPages=5,
    throttleMs=700,
    maxItems=500,
    errorRetry=2
  } = settings;

  await log('info', `Starting scrape mode=${mode} maxPages=${maxPages} maxItems=${maxItems}`, 'scrape');

  const all = [];
  const dedupeSet = new Set();
  let pageCount = 0;
  let retries = 0;

  while (true) {
    try {
      if (mode === 'infiniteScroll') {
        await scrollToBottom({ maxScrolls: settings.infiniteScrollSteps || infiniteScrollSteps });
      }
      const pageItems = await scrapePage(settings, dedupeSet);
      all.push(...pageItems);
      await log('info', `Total collected: ${all.length}`, 'scrape');

      if (all.length >= maxItems) break;

      if (mode === 'singlePage') break;

      pageCount++;
      if (pageCount >= maxPages) break;

      if (mode === 'nextButton') {
        const ok = await goToNextPage(nextButtonSelector);
        if (!ok) {
          await log('warn', 'Next button not found; stopping.', 'scrape');
          break;
        }
        await waitForNetworkIdle(jitter(1200, 0.3));
      } else if (mode === 'infiniteScroll') {
        // Additional pause for lazy loading
        await waitForNetworkIdle(jitter(1000, 0.3));
      }

      await sleep(jitter(throttleMs));
    } catch (e) {
      await log('error', `Scrape error: ${e?.message || e}`, 'scrape');
      if (retries < (settings.errorRetry || errorRetry)) {
        retries++;
        await sleep(jitter(1000));
        continue;
      }
      break;
    }
  }

  await chrome.storage.local.set({ ecom_scraper_results: all });
  await log('info', `Scrape finished. Items: ${all.length}`, 'scrape');
}

async function maybeStart() {
  const { [STATE_KEY]: state = {} } = await chrome.storage.local.get(STATE_KEY);
  if (state.trigger === 'start') {
    await runScrapeSession();
    await chrome.storage.local.set({ [STATE_KEY]: { trigger: 'idle' } });
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg?.type === 'startScrape') {
      await runScrapeSession();
      sendResponse({ ok: true });
    }
  })();
  return true;
});

// Try to start if popup requested
maybeStart();
