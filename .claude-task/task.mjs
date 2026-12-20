import fs from 'node:fs';

let failed = false;
const files = {};
const read = (path) => (files[path] ??= fs.readFileSync(path, 'utf8'));

function replaceOnce(path, from, to, label) {
  const src = read(path);
  const count = src.split(from).length - 1;
  if (count !== 1) {
    console.log(`PATCH_FAIL ${label}: expected 1 match, found ${count}`);
    failed = true;
    return;
  }
  files[path] = src.replace(from, () => to);
  console.log(`patched ${label}`);
}

const APP = 'src/App.tsx';
const API = 'api/asset-prices.ts';
const CSS = 'src/styles.css';

// Server: allow 15 rows and make it the default.
replaceOnce(API, 'historyPageSize: pageSize(url.searchParams.get("historyPageSize"), [25, 50, 100], 25),',
  'historyPageSize: pageSize(url.searchParams.get("historyPageSize"), [15, 25, 50, 100], 15),', 'api history page size');
replaceOnce(API, 'runPageSize: pageSize(url.searchParams.get("runPageSize"), [10, 25, 50], 10),',
  'runPageSize: pageSize(url.searchParams.get("runPageSize"), [15, 25, 50], 15),', 'api run page size');

// Client: default page size 15 for both lists.
replaceOnce(APP, 'const [historyPageSize, setHistoryPageSize] = useState(25);',
  'const [historyPageSize, setHistoryPageSize] = useState(15);', 'history default');
replaceOnce(APP, 'const [runPageSize, setRunPageSize] = useState(10);',
  'const [runPageSize, setRunPageSize] = useState(15);', 'run default');
replaceOnce(APP,
  '<Select aria-label="Price history rows per page" value={String(historyPageSize)} onChange={(event) => { setHistoryPageSize(Number(event.target.value)); setHistoryPage(0); }}><option value="25">25</option>',
  '<Select aria-label="Price history rows per page" value={String(historyPageSize)} onChange={(event) => { setHistoryPageSize(Number(event.target.value)); setHistoryPage(0); }}><option value="15">15</option><option value="25">25</option>',
  'history rows options');
replaceOnce(APP,
  '<Select aria-label="Job history rows per page" value={String(runPageSize)} onChange={(event) => { setRunPageSize(Number(event.target.value)); setRunPage(0); }}><option value="10">10</option><option value="25">25</option>',
  '<Select aria-label="Job history rows per page" value={String(runPageSize)} onChange={(event) => { setRunPageSize(Number(event.target.value)); setRunPage(0); }}><option value="15">15</option><option value="25">25</option>',
  'run rows options');

// Client: compact controls on this page.
replaceOnce(APP, '<div className="asset-price-automation">', '<div className="asset-price-automation asset-price-compact">', 'compact root class');
replaceOnce(APP, '<Button type="button" variant="outline" onClick={() => void runNow()}',
  '<Button type="button" size="sm" variant="outline" onClick={() => void runNow()}', 'run now button size');
replaceOnce(APP, '<Button type="button" onClick={() => void saveSchedules()}',
  '<Button type="button" size="sm" onClick={() => void saveSchedules()}', 'save button size');

const compactCss = `
/* Asset Manager > Price automation: compact controls */
.asset-price-compact{gap:10px}
.asset-price-compact .field{height:30px;padding-block:0;font-size:12px;border-radius:7px}
.asset-price-compact .field:focus{box-shadow:0 0 0 3px var(--user-accent-soft,rgba(86,129,93,.18))}
.asset-price-compact .field-wrap{gap:3px}
.asset-price-compact .field-label{font-size:10.5px}
.asset-price-compact .search-wrap svg{width:13px;height:13px}
.asset-price-compact .button{height:30px;padding:0 11px;font-size:12px;border-radius:7px;gap:6px}
.asset-price-compact .button-sm{height:26px;padding:0 9px;font-size:11px}
.asset-price-compact .asset-price-filter-toolbar{gap:7px}
.asset-price-compact .asset-price-pagination{gap:7px}
.asset-price-compact .asset-price-pagination>div{gap:6px}
.asset-price-compact .asset-price-pagination .field-wrap{width:64px}
.asset-price-compact .asset-price-history-section{gap:7px}
.asset-price-compact .asset-price-schedule-list{gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))}
.asset-price-compact .asset-price-schedule-card,.asset-price-compact .asset-price-unsupported,.asset-price-compact .asset-price-run-card{padding:9px 11px}
.asset-price-compact .asset-price-schedule-card{gap:5px}
.asset-price-compact .asset-price-run-list{gap:6px}
.asset-price-compact .asset-price-run-card{gap:3px 10px}
.asset-price-compact .asset-price-schedule-title input[type=checkbox],.asset-price-compact .asset-price-unsupported input[type=checkbox]{width:14px;height:14px}
.asset-price-compact .alert{padding:7px 10px;font-size:11.5px}
@media(min-width:901px){.asset-price-compact .asset-price-filter-toolbar{grid-template-columns:minmax(190px,2fr) repeat(4,minmax(105px,1fr))}}
@media(min-width:601px){.asset-price-compact .data-table th,.asset-price-compact .data-table td{padding-top:6px;padding-bottom:6px;font-size:11.5px}}
`;
files[CSS] = read(CSS).replace(/\s*$/, '\n') + compactCss;
console.log('appended compact css');

if (failed) {
  console.log('PATCH_ABORTED (files left unchanged)');
} else {
  for (const [path, content] of Object.entries(files)) fs.writeFileSync(path, content);
  console.log('PATCH_OK');
}
