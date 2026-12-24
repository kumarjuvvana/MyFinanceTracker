def edit(path, pairs):
    s = open(path, encoding='utf-8').read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, s.count(old), old[:100])
        s = s.replace(old, new)
    open(path, 'w', encoding='utf-8').write(s)

HELPERS = '''const NOTE_COLUMN_PATTERN = /^(notes?|remarks?|comments?|description|details)$/i;
const NUMBER_COLUMN_TYPES = ["smallint", "integer", "bigint", "numeric", "real", "double precision"];

function isNoteColumn(column: VehicleProfileColumn): boolean {
  return NOTE_COLUMN_PATTERN.test(column.name);
}

function fieldLabel(name: string): string {
  return name.toLocaleLowerCase() === "vehicle_id" ? "Vehicle" : columnLabel(name);
}

'''

COMPONENTS = '''function ExpandableNote({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text || text === "\\u2014") return <span className="rider-note-empty">{"\\u2014"}</span>;
  const long = text.length > 90 || text.includes("\\n");
  return <div className={`rider-note${open ? " is-open" : ""}`}>
    <p title={open ? undefined : text}>{text}</p>
    {long && <button type="button" aria-expanded={open} onClick={() => setOpen((current) => !current)}>{open ? "Show less" : "Show more"}</button>}
  </div>;
}

function ColumnPicker({ columns, hidden, emptyCount, onChange }: {
  columns: VehicleProfileColumn[];
  hidden: string[];
  emptyCount: number;
  onChange: (hidden: string[]) => void;
}) {
  const shown = columns.filter((column) => !hidden.includes(column.name)).length;
  return <details className="rider-column-picker">
    <summary className="button button-outline button-md"><Columns3 size={14} />Columns<span className="rider-column-count">{shown}/{columns.length}</span></summary>
    <div className="rider-column-menu" role="group" aria-label="Choose visible columns">
      {columns.map((column) => <label key={column.name}><input type="checkbox" checked={!hidden.includes(column.name)} onChange={(event) => {
        const next = event.target.checked ? hidden.filter((name) => name !== column.name) : [...hidden, column.name];
        if (columns.length - next.length < 1) return;
        onChange(next);
      }} />{fieldLabel(column.name)}</label>)}
      <div className="rider-column-menu-foot">
        <button type="button" disabled={!hidden.length} onClick={() => onChange([])}>Show all columns</button>
        {emptyCount > 0 && <span>{emptyCount} empty {emptyCount === 1 ? "column is" : "columns are"} hidden automatically.</span>}
        <span>Use Save default to remember this choice.</span>
      </div>
    </div>
  </details>;
}

'''

COMPUTE = '''  const selectedSortColumn = visibleRecordColumns.find((column) => column.name === sortColumn) ?? visibleRecordColumns[0];
  const emptyColumnNames = new Set((activeTableData?.rows.length ? activeTableData.columns : [])
    .filter((column) => activeTableData?.rows.every((row) => row[column.name] === null || row[column.name] === undefined || String(row[column.name]).trim() === ""))
    .map((column) => column.name));
  const selectableColumns = visibleRecordColumns.filter((column) => !emptyColumnNames.has(column.name));
  const chosenColumns = selectableColumns.filter((column) => !hiddenColumns.includes(column.name));
  const shownRecordColumns = chosenColumns.length ? chosenColumns : selectableColumns.length ? selectableColumns : visibleRecordColumns;
  const fleetCellClass = (column: VehicleProfileColumn, tableName: VehicleProfileTableName): string | undefined => {
    if (isNoteColumn(column)) return "is-note";
    if (column.dataType === "date" || column.dataType.startsWith("timestamp")) return "is-date";
    if (NUMBER_COLUMN_TYPES.includes(column.dataType) && column.name.toLocaleLowerCase() !== "vehicle_id" && fleetCategoryLabel(tableName, column.name, 1) === undefined) return "is-number";
    return undefined;
  };
  const renderFleetCell = (row: VehicleProfileRow, column: VehicleProfileColumn, tableName: VehicleProfileTableName): ReactNode => {
    const text = displayFleetTableValue(row, column, vehicles, tableName);
    return isNoteColumn(column) ? <ExpandableNote text={text} /> : text;
  };'''

edit('src/components/VehiclesProfilePage.tsx', [
 ('ChevronDown, Copy, Database,', 'ChevronDown, Columns3, Copy, Database,'),
 ('function columnLabel(name: string): string {', HELPERS + 'function columnLabel(name: string): string {'),
 ('function VehicleStatus({ value, columnAvailable }', COMPONENTS + 'function VehicleStatus({ value, columnAvailable }'),
 ('  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");\n',
  '  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");\n  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);\n'),
 ('    setVehicleYear(savedView.vehicleYear ?? "all");\n    setPage(0);\n  }, [screenId, savedView]);',
  '    setVehicleYear(savedView.vehicleYear ?? "all");\n    setHiddenColumns(savedView.hiddenColumns ? savedView.hiddenColumns.split(",").filter(Boolean) : []);\n    setPage(0);\n  }, [screenId, savedView]);'),
 ('  const selectedSortColumn = visibleRecordColumns.find((column) => column.name === sortColumn) ?? visibleRecordColumns[0];', COMPUTE),
 ('<RecordViewToggle value={vehicleView} onChange={setVehicleView} label={TABLE_LABELS[activeTableData.name]} screen={screenId} settings={{ search, filterColumn, filterValue, filterMatch, sortColumn, sortDirection, relatedVehicleId, vehicleStatus, vehicleType, vehicleManufacturer, vehicleYear }} />',
  '<ColumnPicker columns={selectableColumns} hidden={hiddenColumns} emptyCount={visibleRecordColumns.length - selectableColumns.length} onChange={setHiddenColumns} />\n            <RecordViewToggle value={vehicleView} onChange={setVehicleView} label={TABLE_LABELS[activeTableData.name]} screen={screenId} settings={{ search, filterColumn, filterValue, filterMatch, sortColumn, sortDirection, relatedVehicleId, vehicleStatus, vehicleType, vehicleManufacturer, vehicleYear, hiddenColumns: hiddenColumns.join(",") }} />'),
 ('<thead><tr>{visibleRecordColumns.map((column) => <th key={column.name}>{columnLabel(column.name)}</th>)}<th><span className="sr-only">Actions</span></th></tr></thead>',
  '<thead><tr>{shownRecordColumns.map((column) => <th key={column.name} className={fleetCellClass(column, activeTableData.name)}>{fieldLabel(column.name)}</th>)}<th className="rider-fleet-actions-col"><span className="sr-only">Actions</span></th></tr></thead>'),
 ('{visibleRecordColumns.map((column) => <td key={column.name}>{displayFleetTableValue(row, column, vehicles, activeTableData.name)}</td>)}<td><VehicleRecordActions',
  '{shownRecordColumns.map((column) => <td key={column.name} className={fleetCellClass(column, activeTableData.name)}>{renderFleetCell(row, column, activeTableData.name)}</td>)}<td className="rider-fleet-actions-col"><VehicleRecordActions'),
 ('const summaryColumns = visibleRecordColumns.slice(0, 3);', 'const summaryColumns = shownRecordColumns.slice(0, 3);'),
 ('<span key={column.name}><strong>{columnLabel(column.name)}:</strong> {displayFleetTableValue(row, column, vehicles, activeTableData.name)}</span>',
  '<span key={column.name}><strong>{fieldLabel(column.name)}:</strong> {displayFleetTableValue(row, column, vehicles, activeTableData.name)}</span>'),
 ('<div className="database-fields">{visibleRecordColumns.map((column) => <div key={column.name}><span>{columnLabel(column.name)}</span><pre>{displayFleetTableValue(row, column, vehicles, activeTableData.name)}</pre></div>)}</div>',
  '<div className="database-fields">{shownRecordColumns.map((column) => <div key={column.name} className={isNoteColumn(column) ? "is-note" : undefined}><span>{fieldLabel(column.name)}</span>{isNoteColumn(column) ? renderFleetCell(row, column, activeTableData.name) : <pre>{displayFleetTableValue(row, column, vehicles, activeTableData.name)}</pre>}</div>)}</div>'),
])

css = '''
/* Vehicles tables: notes, column picker, sticky actions */
.rider-fleet-table th{white-space:nowrap}
.rider-fleet-table td.is-date,.rider-fleet-table td.is-number{white-space:nowrap}
.rider-fleet-table th.is-number,.rider-fleet-table td.is-number{text-align:right;font-variant-numeric:tabular-nums}
.rider-fleet-table td.is-note,.rider-fleet-table th.is-note{min-width:260px;max-width:380px}
.rider-fleet-table .rider-fleet-actions-col{position:sticky;right:0;z-index:1;background:var(--fleet-card,#fff);box-shadow:-8px 0 8px -8px rgba(0,0,0,.2)}
.rider-fleet-table th.rider-fleet-actions-col{z-index:2;background:var(--fleet-bg,#f6f7f5)}
.rider-note{display:grid;gap:3px;justify-items:start}
.rider-note p{display:-webkit-box;margin:0;overflow:hidden;color:var(--fleet-ink,#29322a);font-size:11px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.rider-note.is-open p{display:block;-webkit-line-clamp:unset}
.rider-note>button{padding:0;border:0;background:none;color:#1f8a70;font:600 10px "DM Sans",sans-serif;cursor:pointer}
.rider-note>button:hover{text-decoration:underline}
.rider-note-empty{color:var(--fleet-muted,#858d83)}
.database-fields>.is-note{grid-column:1/-1}
.rider-column-picker{position:relative}
.rider-column-picker>summary{display:inline-flex;align-items:center;gap:6px;list-style:none;cursor:pointer}
.rider-column-picker>summary::-webkit-details-marker{display:none}
.rider-column-count{padding:1px 7px;border-radius:10px;background:rgba(31,138,112,.16);font-size:10px;font-weight:700}
.rider-column-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:20;display:grid;gap:2px;min-width:240px;max-height:340px;overflow:auto;padding:8px;border:1px solid var(--fleet-line,#e3e8e1);border-radius:12px;background:var(--fleet-card,#fff);box-shadow:0 12px 30px rgba(0,0,0,.25)}
.rider-column-menu>label{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;color:var(--fleet-ink,#29322a);font-size:12px;cursor:pointer}
.rider-column-menu>label:hover{background:rgba(31,138,112,.1)}
.rider-column-menu-foot{display:grid;gap:4px;margin-top:6px;padding:8px 8px 2px;border-top:1px solid var(--fleet-line,#e3e8e1);color:var(--fleet-muted,#858d83);font-size:10px}
.rider-column-menu-foot>button{justify-self:start;padding:0;border:0;background:none;color:#1f8a70;font:600 11px "DM Sans",sans-serif;cursor:pointer}
.rider-column-menu-foot>button:disabled{opacity:.4;cursor:default}
@media(max-width:760px){.rider-column-menu{right:auto;left:0}}
'''
open('src/styles.css', 'a', encoding='utf-8').write(css)
