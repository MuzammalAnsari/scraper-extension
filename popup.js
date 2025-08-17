
const SETTINGS_KEY = 'ecom_scraper_settings';
const STATE_KEY = 'ecom_scraper_state';

const els = {
  productCardSelector: document.getElementById('productCardSelector'),
  nameSelector: document.getElementById('nameSelector'),
  priceSelector: document.getElementById('priceSelector'),
  descSelector: document.getElementById('descSelector'),
  urlSelector: document.getElementById('urlSelector'),
  urlAttr: document.getElementById('urlAttr'),
  imageSelector: document.getElementById('imageSelector'),
  imageAttr: document.getElementById('imageAttr'),
  mode: document.getElementById('mode'),
  nextButtonSelector: document.getElementById('nextButtonSelector'),
  infiniteScrollSteps: document.getElementById('infiniteScrollSteps'),
  maxPages: document.getElementById('maxPages'),
  maxItems: document.getElementById('maxItems'),
  throttleMs: document.getElementById('throttleMs'),
  errorRetry: document.getElementById('errorRetry'),
  save: document.getElementById('save'),
  start: document.getElementById('start'),
  logView: document.getElementById('logView'),
  refreshLogs: document.getElementById('refreshLogs'),
  clearLogs: document.getElementById('clearLogs'),
  exportCSV: document.getElementById('exportCSV'),
  exportXLS: document.getElementById('exportXLS'),
  exportStatus: document.getElementById('exportStatus'),
  customFieldsWrap: document.querySelector('#customFields .fields'),
  addField: document.getElementById('addField'),
  openOptions: document.getElementById('openOptions'),
};

function fieldRow({ label='', selector='', attr='' }={}) {
  const row = document.createElement('div');
  row.className = 'field-row';
  row.innerHTML = `
    <input placeholder="Field Label (e.g., rating)" value="${label}"/>
    <input placeholder="CSS Selector" value="${selector}"/>
    <input placeholder="Attr (optional)" value="${attr}"/>
    <button class="danger">Remove</button>
  `;
  row.querySelector('button').addEventListener('click', () => row.remove());
  return row;
}

async function saveSettings() {
  const additionalFields = Array.from(els.customFieldsWrap.querySelectorAll('.field-row')).map(r => {
    const [i1,i2,i3] = r.querySelectorAll('input');
    return { label: i1.value.trim(), selector: i2.value.trim(), attr: i3.value.trim() };
  });

  const settings = {
    productCardSelector: els.productCardSelector.value.trim(),
    nameSelector: els.nameSelector.value.trim(),
    priceSelector: els.priceSelector.value.trim(),
    descSelector: els.descSelector.value.trim(),
    urlSelector: els.urlSelector.value.trim(),
    urlAttr: els.urlAttr.value.trim() || 'href',
    imageSelector: els.imageSelector.value.trim(),
    imageAttr: els.imageAttr.value.trim() || 'src',
    mode: els.mode.value,
    nextButtonSelector: els.nextButtonSelector.value.trim(),
    infiniteScrollSteps: parseInt(els.infiniteScrollSteps.value, 10) || 25,
    maxPages: parseInt(els.maxPages.value, 10) || 5,
    maxItems: parseInt(els.maxItems.value, 10) || 500,
    throttleMs: parseInt(els.throttleMs.value, 10) || 700,
    errorRetry: parseInt(els.errorRetry.value, 10) || 2,
    additionalFields
  };
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  toast('Saved settings');
}

function toast(msg) {
  els.exportStatus.textContent = msg;
  setTimeout(() => { els.exportStatus.textContent = ''; }, 2500);
}

async function loadSettings() {
  const { [SETTINGS_KEY]: s = {} } = await chrome.storage.local.get(SETTINGS_KEY);
  for (const [k, v] of Object.entries(s)) {
    if (k === 'additionalFields') continue;
    if (els[k]) els[k].value = v;
  }
  (s.additionalFields || []).forEach(f => els.customFieldsWrap.appendChild(fieldRow(f)));
}

async function refreshLogs() {
  const res = await chrome.runtime.sendMessage({ type: 'getLogs' });
  const logs = (res?.logs || []).slice().reverse().slice(0, 200);
  els.logView.textContent = logs.map(l => `[${l.time}] [${l.level}] ${l.msg}`).join('\n');
}

async function clearLogs() {
  await chrome.runtime.sendMessage({ type: 'clearLogs' });
  await refreshLogs();
}

async function startScrape() {
  await saveSettings();
  // Signal content script in the active tab to run
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return toast('No active tab');
  await chrome.tabs.sendMessage(tab.id, { type: 'startScrape' });
  toast('Scrape started');
  setTimeout(refreshLogs, 1200);
}

function toCSV(rows) {
  if (!rows?.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (s) => {
    const v = (s ?? '').toString();
    if (/[",\n]/.test(v)) return '"' + v.replace(/"/g, '""') + '"';
    return v;
  };
  const lines = [headers.join(',')];
  for (const r of rows) lines.push(headers.map(h => esc(r[h])).join(','));
  return lines.join('\n');
}

// Minimal Excel export via SpreadsheetML (Excel 2003 XML) -> .xls
function toSpreadsheetML(rows) {
  if (!rows?.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const cells = (r) => headers.map(h => `<Cell><Data ss:Type="String">${esc(r[h])}</Data></Cell>`).join('');
  const headerRow = `<Row>${headers.map(h => `<Cell><Data ss:Type="String">${esc(h)}</Data></Cell>`).join('')}</Row>`;
  const dataRows = rows.map(r => `<Row>${cells(r)}</Row>`).join('');
  return `<?xml version="1.0"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Products">
  <Table>
   ${headerRow}
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;
}

async function exportCSV() {
  const { ecom_scraper_results: rows = [] } = await chrome.storage.local.get('ecom_scraper_results');
  if (!rows.length) return toast('No data to export');
  const csv = toCSV(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `products_${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast('CSV exported');
}

async function exportXLS() {
  const { ecom_scraper_results: rows = [] } = await chrome.storage.local.get('ecom_scraper_results');
  if (!rows.length) return toast('No data to export');
  const xml = toSpreadsheetML(rows);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `products_${Date.now()}.xls`; // Excel-compatible
  a.click();
  URL.revokeObjectURL(url);
  toast('Excel (.xls) exported');
}

els.save.addEventListener('click', saveSettings);
els.start.addEventListener('click', startScrape);
els.refreshLogs.addEventListener('click', refreshLogs);
els.clearLogs.addEventListener('click', clearLogs);
els.exportCSV.addEventListener('click', exportCSV);
els.exportXLS.addEventListener('click', exportXLS);
els.addField.addEventListener('click', () => els.customFieldsWrap.appendChild(fieldRow()));

els.openOptions.addEventListener('click', async () => {
  chrome.runtime.openOptionsPage();
});

loadSettings();
refreshLogs();


// ----- Presets -----
const presetSelect = document.getElementById('presetSelect');
const loadPresetBtn = document.getElementById('loadPreset');

const PRESETS = {
  daraz: {
    // These selectors were chosen to be resilient against Daraz's frequent class renames.
    // They use attribute and "contains" class matching to cover common layouts.
    productCardSelector: 'div[data-qa-locator="product-item"], li[data-qa-locator="product-item"], div[data-qa-locator="general-products"] div[class*="grid"], div[class*="gridItem"], div[class*="Bm3ON"], div[class*="box--"]',
    nameSelector: 'a[title], a[data-qa-locator="product-item"]',
    priceSelector: '[class*="price"], [data-qa-locator="product-item"] [class*="price"]',
    descSelector: '[class*="description"], [class*="subtitle"], [class*="detail"]',
    urlSelector: 'a[href*="/products/"]',
    urlAttr: 'href',
    imageSelector: 'img',
    imageAttr: 'src',
    mode: 'nextButton',
    nextButtonSelector: 'a[title*="Next"], a[aria-label*="Next"], a[rel="next"], li.ant-pagination-next a, .ant-pagination-next a, [class*="pagination"] a[aria-label*="Next"]',
    infiniteScrollSteps: 25,
    maxPages: 10,
    maxItems: 1000,
    throttleMs: 900,
    errorRetry: 3,
    additionalFields: [
      { label: 'rating', selector: '[class*=\"rating\"], [data-qa-locator*=\"rating\"]' },
      { label: 'reviews', selector: '[class*=\"reviews\"], [data-qa-locator*=\"review\"]' },
      { label: 'badge', selector: '[class*=\"badge\"], [class*=\"tag\"]' }
    ]
  }
};

function applyPreset(p) {
  const s = PRESETS[p];
  if (!s) return;
  // Fill the UI with preset values (users can tweak before saving).
  els.productCardSelector.value = s.productCardSelector;
  els.nameSelector.value = s.nameSelector;
  els.priceSelector.value = s.priceSelector;
  els.descSelector.value = s.descSelector;
  els.urlSelector.value = s.urlSelector;
  els.urlAttr.value = s.urlAttr;
  els.imageSelector.value = s.imageSelector;
  els.imageAttr.value = s.imageAttr;
  els.mode.value = s.mode;
  els.nextButtonSelector.value = s.nextButtonSelector;
  els.infiniteScrollSteps.value = s.infiniteScrollSteps;
  els.maxPages.value = s.maxPages;
  els.maxItems.value = s.maxItems;
  els.throttleMs.value = s.throttleMs;
  els.errorRetry.value = s.errorRetry;
  els.customFieldsWrap.innerHTML = '';
  (s.additionalFields || []).forEach(f => els.customFieldsWrap.appendChild(fieldRow(f)));
  toast('Preset loaded. Review & Save settings.');
}

if (loadPresetBtn) {
  loadPresetBtn.addEventListener('click', () => {
    const val = presetSelect.value;
    if (!val) return toast('Select a preset first');
    applyPreset(val);
  });
}
