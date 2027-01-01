import type { IssueRecord } from "../types";

/**
 * Helpers for the task hierarchy. A task's parent is stored in the database column
 * issue_records.parent_task_id (self-referencing foreign key) and reaches the app as `parentTaskId`.
 */
type TaskNode = { id: string; parentTaskId?: string };

export interface TaskRow<T extends TaskNode> {
  record: T;
  /** Indentation level inside the list being shown (0 = top of this list). */
  depth: number;
  /** Direct sub-tasks that are part of the list being shown. */
  childCount: number;
  /** For a task whose parent is not in the list (other group or filtered out): "Parent › Grandparent" path. */
  parentPath: string;
}

function indexById<T extends TaskNode>(records: T[]): Map<string, T> {
  return new Map(records.map((record) => [record.id, record]));
}

/** Ids of every task below `id`, at any depth. */
export function descendantIds<T extends TaskNode>(records: T[], id: string): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const record of records) {
    if (!record.parentTaskId) continue;
    const list = childrenOf.get(record.parentTaskId) ?? [];
    list.push(record.id);
    childrenOf.set(record.parentTaskId, list);
  }
  const found = new Set<string>();
  const stack = [...(childrenOf.get(id) ?? [])];
  while (stack.length) {
    const next = stack.pop() as string;
    if (found.has(next) || next === id) continue;
    found.add(next);
    stack.push(...(childrenOf.get(next) ?? []));
  }
  return found;
}

/** Parents from the top-most task down to the direct parent. */
export function ancestorChain<T extends TaskNode>(records: T[], id: string): T[] {
  const byId = indexById(records);
  const chain: T[] = [];
  const seen = new Set<string>([id]);
  let current = byId.get(id)?.parentTaskId;
  while (current && !seen.has(current)) {
    const parent = byId.get(current);
    if (!parent) break;
    chain.unshift(parent);
    seen.add(current);
    current = parent.parentTaskId;
  }
  return chain;
}

/** Drops parents that do not exist, point at the task itself, or form a loop, so the data is always a valid tree. */
export function repairTaskParents<T extends TaskNode>(records: T[]): T[] {
  const byId = indexById(records);
  let changed = false;
  const repaired = records.map((record) => {
    if (!record.parentTaskId) return record;
    let invalid = record.parentTaskId === record.id || !byId.has(record.parentTaskId);
    if (!invalid) {
      const seen = new Set<string>([record.id]);
      let current: string | undefined = record.parentTaskId;
      while (current) {
        if (seen.has(current)) { invalid = true; break; }
        seen.add(current);
        current = byId.get(current)?.parentTaskId;
      }
    }
    if (!invalid) return record;
    changed = true;
    const { parentTaskId, ...rest } = record;
    void parentTaskId;
    return rest as T;
  });
  return changed ? repaired : records;
}

/**
 * Orders `entries` (already sorted/grouped for display) as a forest: every task is followed by its
 * sub-tasks. Sub-tasks of a collapsed task are left out. A task whose parent is not among `entries`
 * is shown at the top level with its parent path.
 */
export function taskForest<T extends TaskNode & { title: string }>(entries: T[], all: T[], collapsed: Set<string>): TaskRow<T>[] {
  const inList = new Set(entries.map((entry) => entry.id));
  const childrenOf = new Map<string, T[]>();
  const roots: T[] = [];
  for (const entry of entries) {
    if (entry.parentTaskId && inList.has(entry.parentTaskId) && entry.parentTaskId !== entry.id) {
      const list = childrenOf.get(entry.parentTaskId) ?? [];
      list.push(entry);
      childrenOf.set(entry.parentTaskId, list);
    } else roots.push(entry);
  }
  // Sub-tasks follow their saved (manual) order; top-level tasks keep the order the list is sorted in.
  const savedOrder = new Map(all.map((record, index) => [record.id, index]));
  for (const list of childrenOf.values()) list.sort((a, b) => (savedOrder.get(a.id) ?? 0) - (savedOrder.get(b.id) ?? 0));
  const rows: TaskRow<T>[] = [];
  const visited = new Set<string>();
  const walk = (record: T, depth: number) => {
    if (visited.has(record.id)) return;
    visited.add(record.id);
    const kids = childrenOf.get(record.id) ?? [];
    const parentPath = depth === 0 && record.parentTaskId ? ancestorChain(all, record.id).map((entry) => entry.title).join(" › ") : "";
    rows.push({ record, depth, childCount: kids.length, parentPath });
    if (collapsed.has(record.id)) return;
    for (const kid of kids) walk(kid, depth + 1);
  };
  for (const root of roots) walk(root, 0);
  // Safety net: tasks caught in a loop (unsaved bad data) are not reachable from any top-level task; still show them.
  const reachable = new Set<string>();
  const mark = (record: T) => { if (reachable.has(record.id)) return; reachable.add(record.id); (childrenOf.get(record.id) ?? []).forEach(mark); };
  roots.forEach(mark);
  for (const entry of entries) if (!reachable.has(entry.id)) walk(entry, 0);
  return rows;
}

/** Tasks a record can be moved under: everything except itself and its own sub-tasks, in tree order. */
export function parentChoices<T extends TaskNode & { title: string }>(records: T[], editingId?: string): { record: T; depth: number }[] {
  const blocked = editingId ? new Set([editingId, ...descendantIds(records, editingId)]) : new Set<string>();
  const allowed = records.filter((record) => !blocked.has(record.id));
  return taskForest(allowed, allowed, new Set()).map((row) => ({ record: row.record, depth: row.depth }));
}

export interface TaskRollup {
  /** Sub-tasks at any depth below the task. */
  subTaskCount: number;
  subTasksDone: number;
  /** Estimated / actual cost of the task plus all its sub-tasks; null when nothing has a value. */
  estimatedCost: number | null;
  actualCost: number | null;
}

export function taskRollup(records: IssueRecord[], id: string, isClosed: (status: string) => boolean): TaskRollup {
  const byId = indexById(records);
  const below = [...descendantIds(records, id)].map((childId) => byId.get(childId)).filter((entry): entry is IssueRecord => Boolean(entry));
  const members = [byId.get(id), ...below].filter((entry): entry is IssueRecord => Boolean(entry));
  const sum = (pick: (entry: IssueRecord) => number | null) => {
    const values = members.map(pick).filter((value): value is number => value !== null);
    return values.length ? values.reduce((total, value) => total + value, 0) : null;
  };
  return {
    subTaskCount: below.length,
    subTasksDone: below.filter((entry) => isClosed(entry.status)).length,
    estimatedCost: sum((entry) => entry.estimatedCost),
    actualCost: sum((entry) => entry.actualCost),
  };
}

export type TaskMove = "up" | "down" | "outdent" | "indent";

/**
 * Moves a sub-task and returns the new record order, or null when that move is not possible.
 * up / down   : swap places with the previous / next sibling (same parent).
 * outdent     : becomes a sibling of its parent, placed right after it.
 * indent      : becomes the last sub-task of the sibling above it.
 * `visible` limits "sibling" to the tasks currently shown (filters), so a move is never lost on a hidden task.
 * Sub-task order is the order of the records, which is what gets saved (position column).
 */
export function moveTask<T extends TaskNode>(records: T[], id: string, kind: TaskMove, visible?: Set<string>): T[] | null {
  const task = records.find((record) => record.id === id);
  if (!task || !task.parentTaskId) return null;
  const parent = records.find((record) => record.id === task.parentTaskId);
  if (!parent) return null;
  const siblings = records.filter((record) => record.parentTaskId === task.parentTaskId && (!visible || visible.has(record.id) || record.id === id)).map((record) => record.id);
  const at = siblings.indexOf(id);
  const rest = records.filter((record) => record.id !== id);
  const place = (moved: T, refId: string, after: boolean): T[] => {
    const index = rest.findIndex((record) => record.id === refId);
    if (index < 0) return null as unknown as T[];
    const next = [...rest];
    next.splice(after ? index + 1 : index, 0, moved);
    return next;
  };
  if (kind === "up") return at > 0 ? place(task, siblings[at - 1], false) : null;
  if (kind === "down") return at >= 0 && at < siblings.length - 1 ? place(task, siblings[at + 1], true) : null;
  if (kind === "outdent") {
    const { parentTaskId, ...plain } = task;
    void parentTaskId;
    const moved = (parent.parentTaskId ? { ...plain, parentTaskId: parent.parentTaskId } : plain) as T;
    return place(moved, parent.id, true);
  }
  if (at <= 0) return null;
  const newParentId = siblings[at - 1];
  const moved = { ...task, parentTaskId: newParentId } as T;
  const lastChild = [...rest].reverse().find((record) => record.parentTaskId === newParentId);
  return place(moved, (lastChild ?? rest.find((record) => record.id === newParentId) as T).id, true);
}

/** The sibling a task would be moved under by "indent" (the visible sibling just above it). */
export function indentTargetId<T extends TaskNode>(records: T[], id: string, visible?: Set<string>): string | null {
  const task = records.find((record) => record.id === id);
  if (!task?.parentTaskId) return null;
  const siblings = records.filter((record) => record.parentTaskId === task.parentTaskId && (!visible || visible.has(record.id) || record.id === id)).map((record) => record.id);
  const at = siblings.indexOf(id);
  return at > 0 ? siblings[at - 1] : null;
}

export type TaskDrop = "before" | "after" | "inside";

/**
 * Drag and drop: puts `dragId` before / after `targetId` (as its sibling, under the same parent)
 * or inside it (as its last sub-task). A task can never be dropped onto itself or one of its own sub-tasks.
 */
export function dropTask<T extends TaskNode>(records: T[], dragId: string, targetId: string, where: TaskDrop): T[] | null {
  if (dragId === targetId) return null;
  const dragged = records.find((record) => record.id === dragId);
  const target = records.find((record) => record.id === targetId);
  if (!dragged || !target) return null;
  if (descendantIds(records, dragId).has(targetId)) return null;
  const rest = records.filter((record) => record.id !== dragId);
  const newParent = where === "inside" ? target.id : target.parentTaskId;
  const { parentTaskId, ...plain } = dragged;
  void parentTaskId;
  const moved = (newParent ? { ...plain, parentTaskId: newParent } : plain) as T;
  let index: number;
  if (where === "inside") {
    const lastChild = [...rest].reverse().find((record) => record.parentTaskId === target.id);
    index = rest.findIndex((record) => record.id === (lastChild ?? target).id) + 1;
  } else {
    const at = rest.findIndex((record) => record.id === target.id);
    index = where === "before" ? at : at + 1;
  }
  const next = [...rest];
  next.splice(index, 0, moved);
  return next;
}
