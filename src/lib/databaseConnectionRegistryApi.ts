export interface DatabaseConnectionRegistryRecord {
  id: string;
  name: string;
  provider: string;
  project_name: string;
  project_id: string;
  database_name: string;
  database_user: string;
  host: string;
  port: number;
  region: string;
  environment: string;
  project_url: string;
  dashboard_url: string;
  sql_editor_url: string;
  api_url: string;
  storage_url: string;
  storage_bucket: string;
  assigned_modules: string[];
  status: "Active" | "Inactive" | "Archived";
  notes: string;
  created_at?: string;
  updated_at?: string;
}

async function registryRequest(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  if (!response.ok) {
    let message = `Database registry request failed (${response.status}).`;
    try { const body: unknown = await response.json(); if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") message = body.error; } catch { /* retain status */ }
    throw new Error(message);
  }
  return response;
}

export async function loadDatabaseConnectionRegistry(): Promise<DatabaseConnectionRegistryRecord[]> {
  const response = await registryRequest("/api/data?resource=database-connection-registry");
  const payload: unknown = await response.json();
  if (typeof payload !== "object" || payload === null || !("records" in payload) || !Array.isArray(payload.records)) {
    throw new Error("The database registry response is invalid.");
  }
  return payload.records as DatabaseConnectionRegistryRecord[];
}

export async function saveDatabaseConnectionRegistry(records: DatabaseConnectionRegistryRecord[]): Promise<void> {
  const response = await registryRequest("/api/data", {
    method: "POST",
    body: JSON.stringify({ resource: "database-connection-registry", records }),
  });
  const payload: unknown = await response.json();
  if (typeof payload !== "object" || payload === null || !("saved" in payload) || payload.saved !== true) {
    throw new Error("The server did not confirm the database registry save.");
  }
}
