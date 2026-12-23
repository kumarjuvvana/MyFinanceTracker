export interface StudentNote {
  id: string;
  profileId: string;
  noteDate: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

const ENDPOINT = "/api/data?resource=student-notes";

function isNote(value: unknown): value is StudentNote {
  return typeof value === "object" && value !== null &&
    "id" in value && typeof value.id === "string" &&
    "profileId" in value && typeof value.profileId === "string" &&
    "noteDate" in value && typeof value.noteDate === "string" &&
    "body" in value && typeof value.body === "string" &&
    "createdAt" in value && typeof value.createdAt === "string" &&
    "updatedAt" in value && typeof value.updatedAt === "string";
}

async function request(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    cache: "no-store",
    credentials: "same-origin",
  });
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Fall through to the status message below.
  }
  if (!response.ok) {
    const message = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
      ? payload.error
      : `Student notes request failed (${response.status}).`;
    throw new Error(message);
  }
  return payload;
}

function readNote(payload: unknown): StudentNote {
  if (typeof payload === "object" && payload !== null && "note" in payload && isNote(payload.note)) return payload.note;
  throw new Error("The server returned an invalid student note.");
}

export async function listStudentNotes(profileId: string): Promise<StudentNote[]> {
  const payload = await request(`${ENDPOINT}&profileId=${encodeURIComponent(profileId)}`);
  if (typeof payload === "object" && payload !== null && "notes" in payload && Array.isArray(payload.notes) && payload.notes.every(isNote)) {
    return payload.notes;
  }
  throw new Error("The server returned an invalid student notes list.");
}

export async function createStudentNote(profileId: string, noteDate: string, body: string): Promise<StudentNote> {
  return readNote(await request(ENDPOINT, { method: "POST", body: JSON.stringify({ action: "create", profileId, noteDate, body }) }));
}

export async function updateStudentNote(id: string, noteDate: string, body: string): Promise<StudentNote> {
  return readNote(await request(ENDPOINT, { method: "POST", body: JSON.stringify({ action: "update", id, noteDate, body }) }));
}

export async function deleteStudentNote(id: string): Promise<void> {
  await request(ENDPOINT, { method: "POST", body: JSON.stringify({ action: "delete", id }) });
}
