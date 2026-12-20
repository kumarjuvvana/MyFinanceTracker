import fs from 'node:fs';

const file = 'src/App.tsx';
let src = fs.readFileSync(file, 'utf8');
let failed = false;

function replaceOnce(from, to, label) {
  const count = src.split(from).length - 1;
  if (count !== 1) {
    console.log(`PATCH_FAIL ${label}: expected 1 match, found ${count}`);
    failed = true;
    return;
  }
  src = src.replace(from, () => to);
  console.log(`patched ${label}`);
}

// 1) Extra per-group totals (quantity, day change) computed next to the existing groupTotals.
replaceOnce(
  '}, { invested: 0, currentValue: 0, profitLoss: 0, positions: 0 });',
  [
    '}, { invested: 0, currentValue: 0, profitLoss: 0, positions: 0 });',
    '        const groupQuantity = group.stocks.reduce((sum, stock) => sum + (stock.quantity ?? 0), 0);',
    '        const groupDay = group.stocks.reduce((totals, stock) => {',
    '          const latest = latestQuotes.get(stock.id);',
    '          const quantity = stock.quantity ?? 0;',
    '          if (!latest || latest.currency !== "INR" || latest.marketState === "MANUAL" || !isCurrentIndianMarketDay(latest.timestamp) ||',
    '            latest.previousClose === null || !(latest.previousClose > 0) || !Number.isFinite(latest.previousClose) || quantity <= 0) return totals;',
    '          return { change: totals.change + (latest.price - latest.previousClose) * quantity, previous: totals.previous + latest.previousClose * quantity, count: totals.count + 1 };',
    '        }, { change: 0, previous: 0, count: 0 });',
    '        const groupMoney = (value: number) => formatQuote(value, "INR");',
    '        const groupSigned = (value: number) => `${value >= 0 ? "+" : ""}${groupMoney(value)}`;',
    '        const groupPercent = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;',
    '        const groupTone = (value: number) => value > 0 ? " positive" : value < 0 ? " negative" : "";',
    '        const groupCell = (key: string, label: string) => {',
    '          let text = "";',
    '          let tone = "";',
    '          if (key === "quantity") text = groupQuantity ? groupQuantity.toLocaleString("en-IN", { maximumFractionDigits: 4 }) : "";',
    '          else if (key === "invested" && groupTotals.positions) text = groupMoney(groupTotals.invested);',
    '          else if (key === "value" && groupTotals.positions) text = groupMoney(groupTotals.currentValue);',
    '          else if (key === "profitLoss" && groupTotals.positions) { text = groupSigned(groupTotals.profitLoss); tone = groupTone(groupTotals.profitLoss); }',
    '          else if (key === "return" && groupTotals.invested > 0) { const pct = groupTotals.profitLoss / groupTotals.invested * 100; text = groupPercent(pct); tone = groupTone(pct); }',
    '          else if (key === "dayChange" && groupDay.count) { text = groupSigned(groupDay.change); tone = groupTone(groupDay.change); }',
    '          else if (key === "dayReturn" && groupDay.count && groupDay.previous > 0) { const pct = groupDay.change / groupDay.previous * 100; text = groupPercent(pct); tone = groupTone(pct); }',
    '          if (!text && ["quantity", "invested", "value", "profitLoss", "return", "dayChange", "dayReturn"].includes(key)) text = "—";',
    '          return <span className={"stock-group-cell" + tone} data-label={label} key={key}>{text}</span>;',
    '        };',
  ].join('\n'),
  'group totals and cell helper'
);

// 2) Group heading: same column grid as the table header, totals under their columns.
const startMarker = '{stockGroupBy !== "none" && <button className="stock-group-heading" type="button"';
const endMarker = '{group.stocks.length === 1 ? "stock" : "stocks"}</span></button>}';
const startCount = src.split(startMarker).length - 1;
const endCount = src.split(endMarker).length - 1;
const start = src.indexOf(startMarker);
const end = src.indexOf(endMarker);
if (startCount !== 1 || endCount !== 1 || end < start) {
  console.log(`PATCH_FAIL group heading: start ${startCount}, end ${endCount}`);
  failed = true;
} else {
  const heading = [
    '{stockGroupBy !== "none" && <button className="stock-group-heading stock-group-heading-grid" type="button" aria-expanded={!collapsed} onClick={() => setCollapsedStockGroups((current) => {',
    '            const next = new Set(current);',
    '            if (next.has(group.key)) next.delete(group.key); else next.add(group.key);',
    '            return next;',
    '          })}><ChevronRight size={15} className={`stock-group-chevron ${collapsed ? "" : "expanded"}`} />',
    '            <span className="stock-group-grid" title={`${groupTotals.positions} of ${group.stocks.length} positions have average price, volume, and an INR quote`}>',
    '              <span className="stock-group-name"><strong>{group.label}</strong><span className="stock-group-count">{group.stocks.length} {group.stocks.length === 1 ? "stock" : "stocks"}</span></span>',
    '              {visibleStockColumnOptions.map(({ key, label }) => groupCell(key, label))}',
    '              <span /><span />',
    '            </span></button>}',
  ].join('\n');
  src = src.slice(0, start) + heading + src.slice(end + endMarker.length);
  console.log('patched group heading');
}

// 3) CSS (additive)
const css = `
/* Stocks: grouped holdings header aligned to the table columns */
.stock-group-heading.stock-group-heading-grid{padding:9px 0;gap:0;align-items:center;background:rgba(127,140,127,.07);border-radius:8px}
.stock-group-heading.stock-group-heading-grid span{margin-left:0}
.stock-group-heading-grid>.stock-group-chevron{flex:none;margin:0 7px}
.stock-group-grid{flex:1;min-width:0;display:grid;grid-template-columns:var(--stock-grid-columns);gap:var(--stock-grid-gap);align-items:center}
.stock-group-name{display:flex;align-items:center;gap:8px;min-width:0}
.stock-group-heading.stock-group-heading-grid .stock-group-name>strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
.stock-group-heading.stock-group-heading-grid .stock-group-count{flex:none;padding:1px 8px;border-radius:999px;background:rgba(127,140,127,.16);font-size:10px;font-weight:600;white-space:nowrap}
.stock-group-heading.stock-group-heading-grid .stock-group-cell{min-width:0;text-align:right;white-space:nowrap;font-size:11px;font-weight:700;color:#374238}
.stock-group-heading.stock-group-heading-grid .stock-group-cell.positive{color:#15803D}
.stock-group-heading.stock-group-heading-grid .stock-group-cell.negative{color:#DC2626}
.app-shell.dark .stock-group-heading.stock-group-heading-grid .stock-group-cell{color:#e3e8e2}
.app-shell.dark .stock-group-heading.stock-group-heading-grid .stock-group-cell.positive{color:#4ADE80}
.app-shell.dark .stock-group-heading.stock-group-heading-grid .stock-group-cell.negative{color:#F87171}
@media(max-width:600px){
  .stock-group-grid{display:flex;flex-wrap:wrap;gap:4px 14px}
  .stock-group-name{flex:1 1 100%}
  .stock-group-grid>span:empty{display:none}
  .stock-group-heading.stock-group-heading-grid .stock-group-cell:empty{display:none}
  .stock-group-heading.stock-group-heading-grid .stock-group-cell::before{content:attr(data-label) ": ";font-weight:600;font-size:9px;text-transform:uppercase;letter-spacing:.3px;color:#92998f}
}
`;
const cssFile = 'src/styles.css';
const cssSrc = fs.readFileSync(cssFile, 'utf8');

if (failed) {
  console.log('PATCH_ABORTED (files left unchanged)');
} else {
  fs.writeFileSync(file, src);
  fs.writeFileSync(cssFile, cssSrc.replace(/\s*$/, '\n') + css);
  console.log('PATCH_OK');
}
