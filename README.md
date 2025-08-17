
# Ecom Scraper Pro – Chrome Extension (MV3)

A professional, configurable product listing scraper for e-commerce sites.
- Custom selectors (name, price, description, image, url + extra fields)
- Pagination: next-button, infinite scroll, or single page
- De-duplication
- Throttling/jitter for anti-blocking
- Detailed logging
- Export: CSV and Excel-compatible (.xls via SpreadsheetML)

> Note: For strict `.xlsx` creation, bundle a library like SheetJS. This build ships a zero-dependency `.xls` exporter that opens perfectly in Microsoft Excel.

## Install (Developer Mode)
1. Download and unzip.
2. Open `chrome://extensions` → enable **Developer mode**.
3. Click **Load unpacked** → select the folder.
4. Pin **Ecom Scraper Pro** to the toolbar.

## Usage
1. Open a product listing page.
2. Click the extension → fill selectors:
   - **Product Card**: wraps one item (e.g., `.product-card`).
   - **Name**: inner selector inside card (e.g., `.title`).
   - **Price**: (e.g., `.price`).
   - **Description**: (e.g., `.desc`).
   - Optional **URL** (and attr, default `href`) and **Image** (attr, default `src`).
   - Add extra fields as needed (label + selector + optional attr).
3. Choose **mode** (Next Button / Infinite Scroll / Single Page) and limits.
4. Click **Start Scrape**. Watch logs.
5. Export to **Excel (.xls)** or **CSV**.

## Tips
- Test selectors in DevTools: `$$('.product-card')`
- If site uses lazy-load, prefer **Infinite Scroll** with more steps.
- Keep `Max Pages`/`Max Items` reasonable to reduce blocking.
- Logs panel helps diagnose issues.
