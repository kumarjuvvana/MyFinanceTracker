/**
 * Student notes are stored as one text field. Dated notes use a header line such as "22-Dec-2026"
 * followed by the note text, so existing free-form notes keep working: text before the first
 * header becomes a single "No date" note.
 */
export interface StudentNote {
  /** ISO date (YYYY-MM-DD) or "" for an undated note. */
  date: string;
  text: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const HEADER = /^\s*(\d{1,2})[-/ ]([A-Za-z]{3})[a-z]*[-/ ](\d{4})\s*$/;

export function isoToHeader(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return "";
  return `${match[3]}-${MONTHS[Number(match[2]) - 1]}-${match[1]}`;
}

function headerToIso(line: string): string | null {
  const match = HEADER.exec(line);
  if (!match) return null;
  const month = MONTHS.findIndex((name) => name.toLowerCase() === match[2].toLowerCase());
  const day = Number(match[1]);
  if (month < 0 || day < 1 || day > 31) return null;
  return `${match[3]}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseStudentNotes(raw: string): StudentNote[] {
  const notes: StudentNote[] = [];
  let current: StudentNote | null = null;
  for (const line of raw.replace(/\r\n/g, "\n").split("\n")) {
    const iso = headerToIso(line);
    if (iso) {
      current = { date: iso, text: "" };
      notes.push(current);
    } else {
      if (!current) {
        current = { date: "", text: "" };
        notes.push(current);
      }
      current.text += (current.text ? "\n" : "") + line;
    }
  }
  return notes.map((note) => ({ ...note, text: note.text.replace(/^\n+|\s+$/g, "") })).filter((note) => note.text || note.date);
}

export function serializeStudentNotes(notes: StudentNote[]): string {
  const undated = notes.filter((note) => !note.date);
  const dated = notes.filter((note) => note.date);
  return [
    ...undated.map((note) => note.text.trim()),
    ...dated.map((note) => `${isoToHeader(note.date)}\n${note.text.trim()}`),
  ].filter(Boolean).join("\n\n");
}
