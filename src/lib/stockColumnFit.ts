/**
 * Fits the holdings table into the available width without horizontal scrolling by hiding the
 * least important columns first. The user's own column choices are never changed: this only
 * decides what is hidden for the current width.
 */
export const STOCK_COLUMN_MIN_WIDTHS = {
  exchange: 58,
  broker: 90,
  quantity: 65,
  averagePrice: 92,
  price: 92,
  invested: 100,
  value: 100,
  dayChange: 102,
  dayReturn: 82,
  profitLoss: 100,
  return: 78,
  updated: 112,
} as const;

export type StockColumnKey = keyof typeof STOCK_COLUMN_MIN_WIDTHS;

/** Columns are hidden in this order, first entry first. Stock name and Total P/L are never hidden. */
export const STOCK_COLUMN_HIDE_ORDER: readonly StockColumnKey[] = [
  "updated", "dayReturn", "exchange", "broker", "return", "averagePrice", "dayChange", "invested", "quantity", "price", "value",
];

const STOCK_NAME_MIN_WIDTH = 180;
const STOCK_ACTIONS_WIDTH = 120;
const STOCK_CHEVRON_WIDTH = 20;
export const STOCK_GRID_GAP = 8;

export function stockColumnsRequiredWidth(shown: readonly StockColumnKey[]): number {
  const columnWidths = shown.reduce((sum, key) => sum + STOCK_COLUMN_MIN_WIDTHS[key], 0);
  // Stock name + shown columns + actions + chevron, with a gap between each.
  return STOCK_NAME_MIN_WIDTH + STOCK_ACTIONS_WIDTH + STOCK_CHEVRON_WIDTH + columnWidths + (shown.length + 2) * STOCK_GRID_GAP;
}

export function stockColumnsHiddenToFit(enabled: readonly StockColumnKey[], availableWidth: number): Set<StockColumnKey> {
  const hidden = new Set<StockColumnKey>();
  if (!Number.isFinite(availableWidth) || availableWidth <= 0) return hidden;
  for (const key of STOCK_COLUMN_HIDE_ORDER) {
    if (stockColumnsRequiredWidth(enabled.filter((column) => !hidden.has(column))) <= availableWidth) break;
    if (enabled.includes(key)) hidden.add(key);
  }
  return hidden;
}
