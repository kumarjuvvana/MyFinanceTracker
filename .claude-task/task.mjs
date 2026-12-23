import fs from 'node:fs';

const FILE = 'src/components/VehiclesProfilePage.tsx';
const CSS = 'src/styles.css';
let s = fs.readFileSync(FILE, 'utf8');
let css = fs.readFileSync(CSS, 'utf8');
const fail = (m) => { console.log('PATCH_FAILED: ' + m); process.exit(0); };
const count = (hay, needle) => hay.split(needle).length - 1;
function rep(oldText, newText, expected = 1) {
  const c = count(s, oldText);
  if (c !== expected) fail(`expected ${expected} of [${oldText.slice(0, 70)}] but found ${c}`);
  s = s.split(oldText).join(newText);
}

if (s.includes('parseMultiFilter')) { console.log('ALREADY_APPLIED'); process.exit(0); }
if (!s.includes('rider-fleet-inline-field')) fail('inline label patch is missing on this branch');

// 0) import
rep('import { VehicleFleetIntelligence } from "./VehicleFleetIntelligence";',
  'import { VehicleFleetIntelligence } from "./VehicleFleetIntelligence";\nimport { MultiSelect, parseMultiFilter } from "./MultiSelect";');

// 1) state: single value -> list of selected values (empty list = no filter)
rep('const [vehicleStatus, setVehicleStatus] = useState("all");', 'const [vehicleStatus, setVehicleStatus] = useState<string[]>([]);');
rep('const [vehicleType, setVehicleType] = useState("all");', 'const [vehicleType, setVehicleType] = useState<string[]>([]);');
rep('const [vehicleManufacturer, setVehicleManufacturer] = useState("all");', 'const [vehicleManufacturer, setVehicleManufacturer] = useState<string[]>([]);');
rep('const [vehicleYear, setVehicleYear] = useState("all");', 'const [vehicleYear, setVehicleYear] = useState<string[]>([]);');
rep('const [relatedVehicleId, setRelatedVehicleId] = useState("all");', 'const [relatedVehicleId, setRelatedVehicleId] = useState<string[]>([]);');

// 2) saved views (legacy single values and "all" still load correctly)
rep('setRelatedVehicleId(savedView.relatedVehicleId ?? "all");', 'setRelatedVehicleId(parseMultiFilter(savedView.relatedVehicleId, "all"));');
rep('setVehicleStatus(savedView.vehicleStatus ?? "all");', 'setVehicleStatus(parseMultiFilter(savedView.vehicleStatus, "all"));');
rep('setVehicleType(savedView.vehicleType ?? "all");', 'setVehicleType(parseMultiFilter(savedView.vehicleType, "all"));');
rep('setVehicleManufacturer(savedView.vehicleManufacturer ?? "all");', 'setVehicleManufacturer(parseMultiFilter(savedView.vehicleManufacturer, "all"));');
rep('setVehicleYear(savedView.vehicleYear ?? "all");', 'setVehicleYear(parseMultiFilter(savedView.vehicleYear, "all"));');

// 3) clearing filters
rep('setVehicleStatus("all")', 'setVehicleStatus([])');
rep('setVehicleType("all")', 'setVehicleType([])');
rep('setVehicleManufacturer("all")', 'setVehicleManufacturer([])');
rep('setVehicleYear("all")', 'setVehicleYear([])');
rep('setRelatedVehicleId("all")', 'setRelatedVehicleId([])', 2);

// 4) row matching
rep('relatedVehicleId === "all" || (activeTable === "vehicles"', 'relatedVehicleId.length === 0 || (activeTable === "vehicles"');
rep('? String(row.id) === relatedVehicleId', '? relatedVehicleId.includes(String(row.id))');
rep(': String(row.vehicle_id) === relatedVehicleId);', ': relatedVehicleId.includes(String(row.vehicle_id)));');
rep('vehicleStatus === "all" || rowValue(row[vehicleStatusColumn.name]) === vehicleStatus)', 'vehicleStatus.length === 0 || vehicleStatus.includes(rowValue(row[vehicleStatusColumn.name])))');
rep('vehicleType === "all" || vehicleTypeLabel(row[vehicleTypeColumn.name]) === vehicleType)', 'vehicleType.length === 0 || vehicleType.includes(vehicleTypeLabel(row[vehicleTypeColumn.name])))');
rep('vehicleManufacturer === "all" || rowValue(row[vehicleManufacturerColumn.name]) === vehicleManufacturer)', 'vehicleManufacturer.length === 0 || vehicleManufacturer.includes(rowValue(row[vehicleManufacturerColumn.name])))');
rep('vehicleYear === "all" || dateValue(row[vehiclePurchaseColumn.name]).startsWith(vehicleYear)));', 'vehicleYear.length === 0 || vehicleYear.some((year) => dateValue(row[vehiclePurchaseColumn.name]).startsWith(year))));');

// 5) active filter count
rep('vehicleStatus !== "all"),', 'vehicleStatus.length > 0),');
rep('vehicleType !== "all"),', 'vehicleType.length > 0),');
rep('vehicleManufacturer !== "all"),', 'vehicleManufacturer.length > 0),');
rep('vehicleYear !== "all"),', 'vehicleYear.length > 0),');
rep('relatedVehicleId !== "all"),', 'relatedVehicleId.length > 0),');

// 6) VehicleRegistryView prop types
rep('relatedVehicleId: string;', 'relatedVehicleId: string[];');
rep('onRelatedVehicleChange: (value: string) => void;', 'onRelatedVehicleChange: (value: string[]) => void;');
rep('vehicleStatus: string;', 'vehicleStatus: string[];');
rep('vehicleType: string;', 'vehicleType: string[];');
rep('vehicleManufacturer: string;', 'vehicleManufacturer: string[];');
rep('vehicleYear: string;', 'vehicleYear: string[];');
rep('onVehicleStatusChange: (value: string) => void;', 'onVehicleStatusChange: (value: string[]) => void;');
rep('onVehicleTypeChange: (value: string) => void;', 'onVehicleTypeChange: (value: string[]) => void;');
rep('onVehicleManufacturerChange: (value: string) => void;', 'onVehicleManufacturerChange: (value: string[]) => void;');
rep('onVehicleYearChange: (value: string) => void;', 'onVehicleYearChange: (value: string[]) => void;');

// 7) saved-view settings are stored as "A||B" strings
rep('settings={{ search, vehicleStatus, vehicleType, vehicleManufacturer, vehicleYear, relatedVehicleId, filterColumn, filterValue, filterMatch, sortColumn, sortDirection }}',
  'settings={{ search, vehicleStatus: vehicleStatus.join("||"), vehicleType: vehicleType.join("||"), vehicleManufacturer: vehicleManufacturer.join("||"), vehicleYear: vehicleYear.join("||"), relatedVehicleId: relatedVehicleId.join("||"), filterColumn, filterValue, filterMatch, sortColumn, sortDirection }}');
rep('settings={{ search, filterColumn, filterValue, filterMatch, sortColumn, sortDirection, relatedVehicleId, vehicleStatus, vehicleType, vehicleManufacturer, vehicleYear }}',
  'settings={{ search, filterColumn, filterValue, filterMatch, sortColumn, sortDirection, relatedVehicleId: relatedVehicleId.join("||"), vehicleStatus: vehicleStatus.join("||"), vehicleType: vehicleType.join("||"), vehicleManufacturer: vehicleManufacturer.join("||"), vehicleYear: vehicleYear.join("||") }}');

// 8) helpers: vehicle names <-> ids
const helpers = (indent, setter) => `${indent}const vehicleNameOptions = [...new Set(vehicles.map((vehicle) => vehicleDisplayName(vehicle)))].sort((a, b) => a.localeCompare(b));
${indent}const selectedVehicleNames = [...new Set(vehicles.filter((vehicle) => relatedVehicleId.includes(String(vehicle.id))).map((vehicle) => vehicleDisplayName(vehicle)))];
${indent}const changeVehicleNames = (names: string[]) => ${setter};
`;
rep('  const analytics = useMemo(() => {',
  helpers('  ', '{ setRelatedVehicleId(vehicles.filter((vehicle) => names.includes(vehicleDisplayName(vehicle))).map((vehicle) => String(vehicle.id))); setPage(0); }') + '\n  const analytics = useMemo(() => {');
rep('  const countValue = table?.totalRows ?? "0";',
  helpers('  ', 'onRelatedVehicleChange(vehicles.filter((vehicle) => names.includes(vehicleDisplayName(vehicle))).map((vehicle) => String(vehicle.id)))') + '  const countValue = table?.totalRows ?? "0";');

// 9) the dropdowns themselves
rep('<div className="rider-fleet-inline-field"><span>Vehicle name</span><Select aria-label="Vehicle name" value={relatedVehicleId} onChange={(event) => onRelatedVehicleChange(event.target.value)}><option value="all">All vehicle names</option>{vehicles.map((vehicle) => <option key={String(vehicle.id)} value={String(vehicle.id)}>{vehicleDisplayName(vehicle)}</option>)}</Select></div>',
  '<div className="rider-fleet-inline-field"><span>Vehicle name</span><MultiSelect ariaLabel="Vehicle name" allLabel="All vehicle names" options={vehicleNameOptions} value={selectedVehicleNames} onChange={changeVehicleNames} /></div>');
rep('<div className="rider-fleet-inline-field"><span>Vehicle name</span><Select aria-label="Vehicle name" value={relatedVehicleId} onChange={(event) => { setRelatedVehicleId(event.target.value); setPage(0); }}><option value="all">All vehicles</option>{vehicles.map((vehicle) => <option key={String(vehicle.id)} value={String(vehicle.id)}>{vehicleDisplayName(vehicle)}</option>)}</Select></div>',
  '<div className="rider-fleet-inline-field"><span>Vehicle name</span><MultiSelect ariaLabel="Vehicle name" allLabel="All vehicles" options={vehicleNameOptions} value={selectedVehicleNames} onChange={changeVehicleNames} /></div>');
rep('<Field label="Status"><Select value={vehicleStatus} onChange={(event) => onVehicleStatusChange(event.target.value)}><option value="all">All statuses</option>{statusOptions.map((option) => <option key={option} value={option}>{option}</option>)}</Select></Field>',
  '<Field label="Status"><MultiSelect ariaLabel="Status" allLabel="All statuses" options={statusOptions} value={vehicleStatus} onChange={onVehicleStatusChange} /></Field>');
rep('<Field label="Vehicle type"><Select value={vehicleType} onChange={(event) => onVehicleTypeChange(event.target.value)}><option value="all">All types</option>{typeOptions.map((option) => <option key={option} value={option}>{option}</option>)}</Select></Field>',
  '<Field label="Vehicle type"><MultiSelect ariaLabel="Vehicle type" allLabel="All types" options={typeOptions} value={vehicleType} onChange={onVehicleTypeChange} /></Field>');
rep('<Field label="Manufacturer"><Select value={vehicleManufacturer} onChange={(event) => onVehicleManufacturerChange(event.target.value)}><option value="all">All manufacturers</option>{manufacturerOptions.map((option) => <option key={option} value={option}>{option}</option>)}</Select></Field>',
  '<Field label="Manufacturer"><MultiSelect ariaLabel="Manufacturer" allLabel="All manufacturers" options={manufacturerOptions} value={vehicleManufacturer} onChange={onVehicleManufacturerChange} /></Field>');
rep('<Field label="Purchase year"><Select value={vehicleYear} onChange={(event) => onVehicleYearChange(event.target.value)}><option value="all">All years</option>{yearOptions.map((option) => <option key={option} value={option}>{option}</option>)}</Select></Field>',
  '<Field label="Purchase year"><MultiSelect ariaLabel="Purchase year" allLabel="All years" options={yearOptions} value={vehicleYear} onChange={onVehicleYearChange} /></Field>');

// 10) CSS
if (!css.includes('.rider-fleet-inline-field .ms-root')) css += '\n.rider-fleet-inline-field .ms-root{min-width:190px;max-width:260px}\n';

fs.writeFileSync(FILE, s);
fs.writeFileSync(CSS, css);
console.log('PATCH_APPLIED: fleet filters are multi-select');
