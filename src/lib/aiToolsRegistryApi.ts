import type { AiToolsRegistryData } from "./aiToolsRegistry";

export interface AiToolsRegistryResponse extends AiToolsRegistryData {
  revision: string;
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.ok) {
    let message = `AI Tools & Development request failed (${response.status}).`;
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") {
        message = body.error;
      }
    } catch {
      // Keep the HTTP status when the server does not return JSON.
    }
    throw new Error(message);
  }
  return response;
}

export async function loadAiToolsRegistry(): Promise<AiToolsRegistryResponse> {
  const value: unknown = await (await request("/api/ai-tools")).json();
  if (typeof value !== "object" || value === null ||
    !("revision" in value) || typeof value.revision !== "string" ||
    !("aiTools" in value) || !Array.isArray(value.aiTools) ||
    !("usage" in value) || !Array.isArray(value.usage) ||
    !("resetSchedules" in value) || !Array.isArray(value.resetSchedules) ||
    !("projects" in value) || !Array.isArray(value.projects) ||
    !("resources" in value) || !Array.isArray(value.resources) ||
    !("projectResourceLinks" in value) || !Array.isArray(value.projectResourceLinks) ||
    !("projectAiToolLinks" in value) || !Array.isArray(value.projectAiToolLinks)) {
    throw new Error("The server returned an invalid AI Tools & Development registry.");
  }
  return value as AiToolsRegistryResponse;
}

export async function saveAiToolsRegistry(
  data: AiToolsRegistryData,
  revision: string,
): Promise<string> {
  const value: unknown = await (await request("/api/ai-tools", {
    method: "PUT",
    body: JSON.stringify({ ...data, revision }),
  })).json();
  if (typeof value !== "object" || value === null ||
    !("revision" in value) || typeof value.revision !== "string") {
    throw new Error("The server did not confirm the saved AI Tools & Development revision.");
  }
  return value.revision;
}
