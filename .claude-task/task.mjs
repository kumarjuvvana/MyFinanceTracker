import fs from 'node:fs';

const file = 'src/components/DatabaseConnectionsPage.tsx';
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

replaceOnce(
  'import { Database, Eye, EyeOff, KeyRound, LockKeyhole, Pencil, Trash2 } from "lucide-react";',
  'import { Database, Eye, EyeOff, LockKeyhole } from "lucide-react";',
  'lucide import'
);
replaceOnce(
  'import { Badge, Button, Card, EmptyState, Field, Input, Select } from "./ui";',
  'import { Badge, Button, Card, EmptyState, Field, Input, Select } from "./ui";\nimport { SavedConnectionsGrid, type ConnectionGridRow } from "./SavedConnectionsGrid";',
  'grid import'
);

replaceOnce(
  'export function DatabaseConnectionsPage() {',
  `const CURRENT_APP_DATABASE_ROW: ConnectionGridRow = {
  id: CURRENT_APP_DATABASE_PROFILE_ID,
  name: CURRENT_APP_DATABASE.name,
  subtitle: "Built-in · application database",
  provider: "Supabase",
  projectId: CURRENT_APP_DATABASE.projectId,
  database: CURRENT_APP_DATABASE.database,
  host: CURRENT_APP_DATABASE.host,
  modules: ["Core application"],
  status: "Active",
  builtIn: true,
};

function connectionRowFromProfile(profile: DatabaseConnectionProfile): ConnectionGridRow {
  const record = registryRecordFromProfile(profile);
  return {
    id: profile.id,
    name: profile.name,
    provider: record.provider,
    projectId: record.project_id,
    database: record.database_name,
    host: record.host,
    modules: record.assigned_modules,
    status: record.status,
    builtIn: false,
  };
}

export function DatabaseConnectionsPage() {`,
  'row helpers'
);

const startMarker = '<Card className="connector-card"><div className="card-head"><div><h2 className="section-title">Saved connection profiles</h2>';
const endMarker = '\n          {browsingProfileId && <Card className="database-browser">';
const startCount = src.split(startMarker).length - 1;
const endCount = src.split(endMarker).length - 1;
const start = src.indexOf(startMarker);
const end = src.indexOf(endMarker);
if (startCount !== 1 || endCount !== 1 || end < start || !src.slice(start, end).trimEnd().endsWith('</Card>')) {
  console.log(`PATCH_FAIL grid block: start ${startCount}, end ${endCount}`);
  failed = true;
} else {
  const replacement = `<SavedConnectionsGrid
            rows={[CURRENT_APP_DATABASE_ROW, ...profiles.map(connectionRowFromProfile)]}
            busy={busy || profileBrowseBusy}
            expandedId={selectedRegistryId}
            onToggleExpand={(id) => setSelectedRegistryId(selectedRegistryId === id ? "" : id)}
            onRead={(id) => {
              const target = id === CURRENT_APP_DATABASE_PROFILE_ID ? CURRENT_APP_DATABASE : profiles.find((entry) => entry.id === id);
              if (target) void browseProfile(target);
            }}
            onEdit={(id) => {
              const target = profiles.find((entry) => entry.id === id);
              if (target) editProfile(target);
            }}
            onRemove={(id) => {
              const target = profiles.find((entry) => entry.id === id);
              if (target) void removeProfile(target);
            }}
            renderDetails={(id) => {
              const profile = profiles.find((entry) => entry.id === id);
              if (!profile) return null;
              const record = registryRecordFromProfile(profile);
              return <div className="database-connection-meta"><div><span>Project name</span><strong>{record.project_name}</strong></div><div><span>Project reference / ID</span><strong>{record.project_id || "Not detected"}</strong></div><div><span>Database account</span><strong>{record.database_user}</strong></div><div><span>Port</span><strong>{record.port}</strong></div><div><span>Region</span><strong>{record.region || "Not recorded"}</strong></div><div><span>Environment</span><strong>{record.environment}</strong></div><div><span>Project URL</span><strong>{record.project_url || "—"}</strong></div><div><span>Dashboard</span><strong>{record.dashboard_url ? <a href={record.dashboard_url} target="_blank" rel="noreferrer">Open dashboard</a> : "—"}</strong></div><div><span>SQL Editor</span><strong>{record.sql_editor_url ? <a href={record.sql_editor_url} target="_blank" rel="noreferrer">Open SQL Editor</a> : "—"}</strong></div><div><span>API URL</span><strong>{record.api_url || "—"}</strong></div><div><span>Storage URL / bucket</span><strong>{record.storage_url || "—"} · {record.storage_bucket || "—"}</strong></div><div><span>CA certificate</span><strong>{profile.caCertificate ? "Configured · encrypted" : "Not configured"}</strong></div><div><span>Storage secret</span><strong>{profile.storageServiceRoleKey ? "Configured · encrypted" : "Not configured"}</strong></div><div className="database-connection-uri"><span>Connection string · password masked</span><code>{connectionDetails(profile).maskedUri}</code></div></div>;
            }}
          />`;
  src = src.slice(0, start) + replacement + src.slice(end);
  console.log('patched grid block');
}

if (failed) {
  console.log('PATCH_ABORTED (file left unchanged)');
} else {
  fs.writeFileSync(file, src);
  console.log('PATCH_OK');
}
