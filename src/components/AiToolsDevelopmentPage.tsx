import { useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Activity, Bell, Boxes, CalendarClock, Check, ChevronDown, ChevronRight, ChevronUp, CircleHelp, Cloud, Code2, Copy, Cpu, Database, ExternalLink, GitBranch, Layers3, Pencil, PencilLine, Plus, Search, Trash2, WandSparkles, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, ScreenViewPreferencesContext, Select, useSavedScreenView } from "./ui";
import { MultiSelect, parseMultiFilter } from "./MultiSelect";
import {
  emptyAiToolsRegistry,
  type AiResetSchedule,
  type AiToolRecord,
  type AiToolsRegistryData,
  type AiUsageRecord,
  type DevProject,
  type DevResource,
  type RegistryResourceType,
} from "../lib/aiToolsRegistry";
import { loadAiToolsRegistry, saveAiToolsRegistry } from "../lib/aiToolsRegistryApi";
import "./AiToolsDevelopmentPage.css";

type RegistryTab = "Overview" | "AI Tools & Usage" | "Projects" | "Resources";
type RecordRef = { kind: "tool" | "project" | "resource"; id: string };
type ToolSort = "next-reset-soonest" | "next-reset-latest" | "recently-updated" |
  "provider-az" | "provider-za" | "plan-az" | "plan-za" | "consumed-low" | "consumed-high" |
  "limit-low" | "limit-high" | "remaining-low" | "remaining-high" | "renewal-soonest" | "renewal-latest";
type ProjectSort = "recently-updated" | "project-az" | "project-za";
type ResourceSort = "recently-updated" | "provider-az" | "provider-za" | "type";
type ToolGroupBy = "none" | "provider" | "plan" | "account" | "reset-type";
type ResetDraft = { resetType: string; resetDate: string; resetTime: string };
type AiToolsViewSettings = {
  toolSort: ToolSort;
  projectSort: ProjectSort;
  resourceSort: ResourceSort;
  groupBy: ToolGroupBy;
  hideLimitRemaining: string;
  providerFilter: string;
};
type EditorState =
  | { kind: "tool"; record: AiToolRecord | null; isCopy?: boolean }
  | { kind: "project"; record: DevProject | null; aiToolIds: string[]; resourceIds: string[]; isCopy?: boolean }
  | { kind: "resource"; record: DevResource | null; projectIds: string[]; isCopy?: boolean }
  | { kind: "usage"; tool: AiToolRecord; record?: AiUsageRecord };

const TABS: RegistryTab[] = ["Overview", "AI Tools & Usage", "Projects", "Resources"];
const RESOURCE_TYPES: RegistryResourceType[] = ["Git repository", "Database", "Hosting", "Other"];
const TOOL_SORT_OPTIONS: Array<{ value: ToolSort; label: string }> = [
  { value: "next-reset-soonest", label: "Next reset (soonest)" },
  { value: "next-reset-latest", label: "Next reset (latest)" },
  { value: "recently-updated", label: "Recently updated" },
  { value: "provider-az", label: "Provider (A–Z)" },
  { value: "provider-za", label: "Provider (Z–A)" },
  { value: "plan-az", label: "Plan (A–Z)" },
  { value: "plan-za", label: "Plan (Z–A)" },
  { value: "consumed-high", label: "Consumed (high to low)" },
  { value: "consumed-low", label: "Consumed (low to high)" },
  { value: "limit-high", label: "Limit (high to low)" },
  { value: "limit-low", label: "Limit (low to high)" },
  { value: "remaining-high", label: "Remaining (high to low)" },
  { value: "remaining-low", label: "Remaining (low to high)" },
  { value: "renewal-soonest", label: "Renewal (soonest)" },
  { value: "renewal-latest", label: "Renewal (latest)" },
];
const PROJECT_SORT_OPTIONS: Array<{ value: ProjectSort; label: string }> = [
  { value: "recently-updated", label: "Recently updated" },
  { value: "project-az", label: "Project (A–Z)" },
  { value: "project-za", label: "Project (Z–A)" },
];
const RESOURCE_SORT_OPTIONS: Array<{ value: ResourceSort; label: string }> = [
  { value: "recently-updated", label: "Recently updated" },
  { value: "provider-az", label: "Provider (A–Z)" },
  { value: "provider-za", label: "Provider (Z–A)" },
  { value: "type", label: "Resource type" },
];
const TOOL_GROUP_OPTIONS: Array<{ value: ToolGroupBy; label: string }> = [
  { value: "none", label: "No grouping" },
  { value: "provider", label: "Provider" },
  { value: "plan", label: "Plan" },
  { value: "account", label: "Account" },
  { value: "reset-type", label: "Reset type" },
];
const IST_TIME_ZONE = "Asia/Kolkata";
const IST_TIME_ZONE_LABEL = "Indian Standard Time (IST)";
const displayTimeZone = (timeZone: string) =>
  timeZone === IST_TIME_ZONE ? IST_TIME_ZONE_LABEL : timeZone;
const storedTimeZone = (timeZone: string) =>
  timeZone === IST_TIME_ZONE_LABEL ? IST_TIME_ZONE : timeZone;
const blankTool = (): AiToolRecord => ({
  id: crypto.randomUUID(), provider: "", plan: "", accountIdentifier: "", billingAmount: null,
  billingCycle: "", usageLimit: null, consumedAmount: null, remainingAmount: null,
  resetType: "", resetDate: null, resetTime: "", timezone: "Asia/Kolkata",
  renewalDate: null, notes: "", customFields: {}, createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});
const blankProject = (): DevProject => ({
  id: crypto.randomUUID(), name: "", description: "", status: "Active", projectUrl: "",
  notes: "", customFields: {}, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
});
const blankResource = (): DevResource => ({
  id: crypto.randomUUID(), resourceType: "Git repository", provider: "", projectName: "",
  account: "", projectId: "", repositoryOwner: "", branch: "", repositoryUrl: "",
  databaseName: "", region: "", deploymentUrl: "", environment: "", connectionStatus: "",
  notes: "", customFields: {}, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
});
const blankUsage = (tool: AiToolRecord): AiUsageRecord => ({
  id: crypto.randomUUID(), aiToolId: tool.id, measuredAt: new Date().toISOString(),
  consumedAmount: 0, limitAmount: tool.usageLimit, remainingAmount: null,
  source: "manual", notes: "", createdAt: new Date().toISOString(),
});
const blankReset = (tool: AiToolRecord): AiResetSchedule => ({
  id: crypto.randomUUID(), aiToolId: tool.id, resetType: tool.resetType,
  resetDate: tool.resetDate ?? "", resetTime: tool.resetTime, timezone: tool.timezone,
  enabled: true, notes: "", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
});

// Keys live inside the existing custom_fields JSON column under a reserved name, so no database change is needed.
const KEYS_FIELD = "__keys";
const KEYS_MAX_LENGTH = 1000;

function toolKeys(fields: Record<string, string>): string[] {
  return (fields[KEYS_FIELD] ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function withoutKeys(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(fields).filter(([key]) => key !== KEYS_FIELD));
}

function withKeys(fields: Record<string, string>, keysText: string): Record<string, string> {
  const next = withoutKeys(fields);
  const keys = keysText.split(/[\r\n,]+/).map((line) => line.trim()).filter(Boolean).join("\n").slice(0, KEYS_MAX_LENGTH);
  if (keys) next[KEYS_FIELD] = keys;
  return next;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 1600);
  }
  return <button type="button" className={`icon-button ai-registry-copy-value${state === "copied" ? " is-copied" : ""}`}
    aria-label={`Copy ${label}`} title={state === "copied" ? "Copied" : state === "failed" ? "Copy failed — clipboard unavailable" : `Copy ${label}`}
    onClick={(event) => { event.stopPropagation(); void copy(); }}>
    {state === "copied" ? <Check size={13} /> : state === "failed" ? <X size={13} /> : <Copy size={13} />}
  </button>;
}

function customFieldsText(fields: Record<string, string>) {
  return Object.entries(withoutKeys(fields)).map(([key, value]) => `${key}=${value}`).join("\n");
}

function parseCustomFields(value: string): Record<string, string> {
  return Object.fromEntries(value.split(/\r?\n/).map((line) => {
    const splitAt = line.indexOf("=");
    return splitAt > 0 ? [line.slice(0, splitAt).trim(), line.slice(splitAt + 1).trim()] : ["", ""];
  }).filter(([key]) => key.length > 0));
}

function recordLabel(resource: DevResource) {
  return resource.resourceType === "Git repository"
    ? resource.repositoryUrl || resource.provider
    : resource.projectName || resource.provider;
}

function formatResetTime(time: string) {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(time);
  if (!match) return time;
  const hour = Number(match[1]);
  if (hour > 23) return time;
  const hour12 = hour % 12 || 12;
  const period = hour >= 12 ? "PM" : "AM";
  return `${match[1].padStart(2, "0")}:${match[2]} (${hour12}:${match[2]} ${period})`;
}

function formatResetDateTime(date: string, time: string) {
  return `${date}${time ? ` · ${formatResetTime(time)}` : ""}`;
}

function resetSortKey(schedules: AiResetSchedule[], toolId: string) {
  const reset = schedules.find((entry) => entry.aiToolId === toolId && entry.enabled);
  return reset ? `${reset.resetDate}T${reset.resetTime || "23:59:59"}` : null;
}

function compareNullableNumbers(first: number | null, second: number | null, descending: boolean) {
  if (first === null) return second === null ? 0 : 1;
  if (second === null) return -1;
  return descending ? second - first : first - second;
}

function compareNullableDates(first: string | null, second: string | null, descending: boolean) {
  if (!first) return second ? 1 : 0;
  if (!second) return -1;
  const comparison = first.localeCompare(second);
  return descending ? -comparison : comparison;
}

function resetPeriodMilliseconds(resetType: string) {
  const normalized = resetType.trim().toLocaleLowerCase();
  if (normalized.includes("daily") || normalized === "day") return 24 * 60 * 60 * 1000;
  if (normalized.includes("weekly") || normalized === "week") return 7 * 24 * 60 * 60 * 1000;
  if (normalized.includes("monthly") || normalized === "month") return 30 * 24 * 60 * 60 * 1000;
  if (normalized.includes("quarterly") || normalized === "quarter") return 90 * 24 * 60 * 60 * 1000;
  if (normalized.includes("annual") || normalized.includes("year")) return 365 * 24 * 60 * 60 * 1000;
  return null;
}

function resetCountdown(reset: AiResetSchedule, now: number) {
  const rawTime = reset.resetTime.slice(0, 8);
  const time = /^\d{2}:\d{2}$/.test(rawTime) ? `${rawTime}:00`
    : /^\d{2}:\d{2}:\d{2}$/.test(rawTime) ? rawTime : "23:59:59";
  const target = Date.parse(`${reset.resetDate}T${time}+05:30`);
  if (!Number.isFinite(target)) return { label: "Not available", progress: null };
  const remaining = target - now;
  if (remaining <= 0) return { label: "Reset time reached", progress: 100 };
  const totalMinutes = Math.ceil(remaining / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const label = days ? `${days}d ${hours}h remaining`
    : hours ? `${hours}h ${minutes}m remaining` : `${minutes}m remaining`;
  const period = resetPeriodMilliseconds(reset.resetType);
  const progress = period ? Math.max(0, Math.min(100, ((period - remaining) / period) * 100)) : null;
  return { label, progress };
}

function resourceIcon(type: RegistryResourceType): ReactNode {
  if (type === "Git repository") return <GitBranch size={14} />;
  if (type === "Database") return <Database size={14} />;
  if (type === "Hosting") return <Cloud size={14} />;
  return <Boxes size={14} />;
}

function openExternal(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      window.open(parsed.href, "_blank", "noopener,noreferrer");
    }
  } catch {
    // An invalid optional URL is shown as text and is never opened.
  }
}

export function AiToolsDevelopmentPage() {
  const [data, setData] = useState<AiToolsRegistryData>(() => emptyAiToolsRegistry());
  const [revision, setRevision] = useState("");
  const [tab, setTab] = useState<RegistryTab>("AI Tools & Usage");
  const savedView = useSavedScreenView("ai-tools-development");
  const { save: saveScreenView } = useContext(ScreenViewPreferencesContext);
  const [search, setSearch] = useState("");
  const [toolSort, setToolSort] = useState<ToolSort>(() =>
    TOOL_SORT_OPTIONS.find((option) => option.value === savedView.toolSort)?.value ?? "next-reset-soonest");
  const [projectSort, setProjectSort] = useState<ProjectSort>(() =>
    PROJECT_SORT_OPTIONS.find((option) => option.value === savedView.projectSort)?.value ?? "recently-updated");
  const [resourceSort, setResourceSort] = useState<ResourceSort>(() =>
    RESOURCE_SORT_OPTIONS.find((option) => option.value === savedView.resourceSort)?.value ?? "recently-updated");
  const [groupBy, setGroupBy] = useState<ToolGroupBy>(() =>
    TOOL_GROUP_OPTIONS.find((option) => option.value === savedView.groupBy)?.value ?? "none");
  const [hideLimitRemaining, setHideLimitRemaining] = useState(savedView.hideLimitRemaining === "true");
  const [providerFilter, setProviderFilter] = useState<string[]>(() => parseMultiFilter(savedView.providerFilter, "all"));
  const [expandedTools, setExpandedTools] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [details, setDetails] = useState<RecordRef | null>(null);
  const [inlineResetToolId, setInlineResetToolId] = useState<string | null>(null);
  const [inlineResetDraft, setInlineResetDraft] = useState<ResetDraft | null>(null);
  const [quickResetTool, setQuickResetTool] = useState<AiToolRecord | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const savedToolSort = TOOL_SORT_OPTIONS.find((option) => option.value === savedView.toolSort);
    const savedProjectSort = PROJECT_SORT_OPTIONS.find((option) => option.value === savedView.projectSort);
    const savedResourceSort = RESOURCE_SORT_OPTIONS.find((option) => option.value === savedView.resourceSort);
    const savedGroupBy = TOOL_GROUP_OPTIONS.find((option) => option.value === savedView.groupBy);
    if (savedToolSort) setToolSort(savedToolSort.value);
    if (savedProjectSort) setProjectSort(savedProjectSort.value);
    if (savedResourceSort) setResourceSort(savedResourceSort.value);
    if (savedGroupBy) setGroupBy(savedGroupBy.value);
    if (savedView.hideLimitRemaining !== undefined) setHideLimitRemaining(savedView.hideLimitRemaining === "true");
    if (savedView.providerFilter !== undefined && !providerFilterTouched.current) setProviderFilter(parseMultiFilter(savedView.providerFilter, "all"));
  }, [savedView]);

  useEffect(() => {
    const interval = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  function saveViewSettings(patch: Partial<AiToolsViewSettings>) {
    const settings: AiToolsViewSettings = {
      toolSort,
      projectSort,
      resourceSort,
      groupBy,
      hideLimitRemaining: hideLimitRemaining ? "true" : "false",
      providerFilter: providerFilter.length ? providerFilter.join("||") : "all",
      ...patch,
    };
    setError("");
    void saveScreenView("ai-tools-development", settings).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : "Could not save this screen's view preferences.");
    });
  }

  // The provider dropdown stays open while several providers are ticked, so save once the selection settles
  // and keep a late-arriving saved view from overwriting a selection the user has already changed.
  const latestSaveViewSettings = useRef(saveViewSettings);
  latestSaveViewSettings.current = saveViewSettings;
  const providerFilterTouched = useRef(false);
  const providerSaveTimer = useRef<number | undefined>(undefined);
  function changeProviderFilter(next: string[]) {
    providerFilterTouched.current = true;
    setProviderFilter(next);
    window.clearTimeout(providerSaveTimer.current);
    providerSaveTimer.current = window.setTimeout(() => {
      latestSaveViewSettings.current({ providerFilter: next.length ? next.join("||") : "all" });
    }, 600);
  }

  async function reload() {
    setLoading(true);
    setError("");
    try {
      const saved = await loadAiToolsRegistry();
      const { revision: nextRevision, ...registry } = saved;
      setRevision(nextRevision);
      setData(registry);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load the AI Tools & Development registry.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void reload(); }, []);

  async function persist(next: AiToolsRegistryData): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const nextRevision = await saveAiToolsRegistry(next, revision);
      setData(next);
      setRevision(nextRevision);
      setEditor(null);
      setNotice("Registry changes saved to Supabase.");
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the registry.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const matches = (values: Array<string | null | undefined>) =>
    !normalizedSearch || values.some((value) => value?.toLocaleLowerCase().includes(normalizedSearch));
  const providerOptions = useMemo<string[]>(() => [...new Set<string>(data.aiTools.map((tool) => tool.provider).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b)), [data.aiTools]);
  // A saved selection may name providers that were since renamed or deleted; ignore those so the grid never ends up empty by accident.
  const activeProviders = useMemo(() => providerFilter.filter((name) => providerOptions.includes(name)), [providerFilter, providerOptions]);
  const visibleTools = useMemo(() => data.aiTools.filter((tool) => (activeProviders.length === 0 || activeProviders.includes(tool.provider)) && (
    matches([tool.provider, tool.plan, tool.accountIdentifier, tool.notes]) ||
    data.projectAiToolLinks.filter((link) => link.aiToolId === tool.id).some((link) => {
      const project = data.projects.find((item) => item.id === link.projectId);
      if (!project) return false;
      const projectMatches = matches([project.name, project.description, project.status, project.projectUrl]);
      return projectMatches || data.projectResourceLinks.filter((item) => item.projectId === project.id).some((resourceLink) => {
        const resource = data.resources.find((item) => item.id === resourceLink.resourceId);
        return resource ? matches([resource.resourceType, resource.provider, resource.projectName,
          resource.account, resource.repositoryUrl, resource.deploymentUrl, resource.environment]) : false;
      });
    }))), [data.aiTools, data.projects, data.resources, data.projectAiToolLinks, data.projectResourceLinks, normalizedSearch, activeProviders]);
  const latestUsageByTool = useMemo(() => {
    const latest = new Map<string, AiUsageRecord>();
    for (const entry of data.usage) {
      const current = latest.get(entry.aiToolId);
      if (!current || entry.measuredAt > current.measuredAt) latest.set(entry.aiToolId, entry);
    }
    return latest;
  }, [data.usage]);
  const sortedVisibleTools = useMemo(() => [...visibleTools].sort((a, b) => {
      if (toolSort === "recently-updated") return b.updatedAt.localeCompare(a.updatedAt);
      if (toolSort === "provider-az") return a.provider.localeCompare(b.provider);
      if (toolSort === "provider-za") return b.provider.localeCompare(a.provider);
      if (toolSort === "plan-az") return a.plan.localeCompare(b.plan) || a.provider.localeCompare(b.provider);
      if (toolSort === "plan-za") return b.plan.localeCompare(a.plan) || a.provider.localeCompare(b.provider);
      const aUsage = latestUsageByTool.get(a.id);
      const bUsage = latestUsageByTool.get(b.id);
      if (toolSort === "consumed-low" || toolSort === "consumed-high") {
        return compareNullableNumbers(aUsage?.consumedAmount ?? a.consumedAmount ?? null,
          bUsage?.consumedAmount ?? b.consumedAmount ?? null, toolSort === "consumed-high") || a.provider.localeCompare(b.provider);
      }
      if (toolSort === "limit-low" || toolSort === "limit-high") {
        return compareNullableNumbers(aUsage?.limitAmount ?? a.usageLimit ?? null,
          bUsage?.limitAmount ?? b.usageLimit ?? null, toolSort === "limit-high") || a.provider.localeCompare(b.provider);
      }
      if (toolSort === "remaining-low" || toolSort === "remaining-high") {
        return compareNullableNumbers(aUsage?.remainingAmount ?? a.remainingAmount ?? null,
          bUsage?.remainingAmount ?? b.remainingAmount ?? null, toolSort === "remaining-high") || a.provider.localeCompare(b.provider);
      }
      if (toolSort === "renewal-soonest" || toolSort === "renewal-latest") {
        return compareNullableDates(a.renewalDate, b.renewalDate, toolSort === "renewal-latest") || a.provider.localeCompare(b.provider);
      }
      const aReset = resetSortKey(data.resetSchedules, a.id);
      const bReset = resetSortKey(data.resetSchedules, b.id);
      if (!aReset || !bReset) return aReset ? -1 : bReset ? 1 : a.provider.localeCompare(b.provider);
      const comparison = aReset.localeCompare(bReset);
      return toolSort === "next-reset-latest" ? -comparison : comparison;
  }), [visibleTools, data.resetSchedules, latestUsageByTool, toolSort]);
  const groupedVisibleTools = useMemo(() => {
    if (groupBy === "none") return [{ label: "", items: sortedVisibleTools }];
    const groups = new Map<string, AiToolRecord[]>();
    for (const tool of sortedVisibleTools) {
      const reset = data.resetSchedules.find((entry) => entry.aiToolId === tool.id && entry.enabled);
      const label = groupBy === "provider" ? tool.provider || "Unspecified provider"
        : groupBy === "plan" ? tool.plan || "Unspecified plan"
          : groupBy === "account" ? tool.accountIdentifier || "Unspecified account"
            : reset?.resetType || tool.resetType || "No reset type";
      groups.set(label, [...(groups.get(label) ?? []), tool]);
    }
    return [...groups.entries()].sort(([first], [second]) => first.localeCompare(second))
      .map(([label, items]) => ({ label, items }));
  }, [sortedVisibleTools, groupBy, data.resetSchedules]);
  const visibleProjects = useMemo(() => data.projects.filter((project) =>
      matches([project.name, project.description, project.status, project.projectUrl, project.notes])), [data.projects, normalizedSearch]);
  const sortedVisibleProjects = useMemo(() => [...visibleProjects].sort((a, b) =>
      projectSort === "recently-updated" ? b.updatedAt.localeCompare(a.updatedAt)
        : projectSort === "project-za" ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)),
  [visibleProjects, projectSort]);
  const visibleResources = useMemo(() => data.resources.filter((resource) =>
    matches([resource.resourceType, resource.provider, resource.projectName, resource.account,
      resource.repositoryOwner, resource.repositoryUrl, resource.databaseName, resource.deploymentUrl,
      resource.environment, resource.notes])), [data.resources, normalizedSearch]);
  const sortedVisibleResources = useMemo(() => [...visibleResources].sort((a, b) =>
      resourceSort === "recently-updated" ? b.updatedAt.localeCompare(a.updatedAt)
        : resourceSort === "provider-za" ? b.provider.localeCompare(a.provider)
          : resourceSort === "type" ? a.resourceType.localeCompare(b.resourceType) || a.provider.localeCompare(b.provider)
            : a.provider.localeCompare(b.provider)),
  [visibleResources, resourceSort]);

  function projectsForTool(toolId: string) {
    const projectIds = new Set(data.projectAiToolLinks.filter((link) => link.aiToolId === toolId).map((link) => link.projectId));
    return data.projects.filter((project) => projectIds.has(project.id));
  }

  function resourcesForProject(projectId: string) {
    const resourceIds = new Set(data.projectResourceLinks.filter((link) => link.projectId === projectId).map((link) => link.resourceId));
    return data.resources.filter((resource) => resourceIds.has(resource.id));
  }

  function openEditor(ref: RecordRef) {
    if (ref.kind === "tool") {
      setEditor({ kind: "tool", record: data.aiTools.find((item) => item.id === ref.id) ?? null });
    } else if (ref.kind === "project") {
      setEditor({
        kind: "project",
        record: data.projects.find((item) => item.id === ref.id) ?? null,
        aiToolIds: data.projectAiToolLinks.filter((link) => link.projectId === ref.id).map((link) => link.aiToolId),
        resourceIds: data.projectResourceLinks.filter((link) => link.projectId === ref.id).map((link) => link.resourceId),
      });
    } else {
      setEditor({
        kind: "resource",
        record: data.resources.find((item) => item.id === ref.id) ?? null,
        projectIds: data.projectResourceLinks.filter((link) => link.resourceId === ref.id).map((link) => link.projectId),
      });
    }
  }

  function openNew(kind: "tool" | "project" | "resource") {
    if (kind === "tool") setEditor({ kind, record: null });
    else if (kind === "project") setEditor({ kind, record: null, aiToolIds: [], resourceIds: [] });
    else setEditor({ kind, record: null, projectIds: [] });
  }

  function copyTool(tool: AiToolRecord) {
    const now = new Date().toISOString();
    setEditor({ kind: "tool", record: { ...tool, id: crypto.randomUUID(), createdAt: now, updatedAt: now }, isCopy: true });
  }

  function copyProject(project: DevProject) {
    const now = new Date().toISOString();
    setEditor({
      kind: "project",
      record: { ...project, id: crypto.randomUUID(), createdAt: now, updatedAt: now },
      aiToolIds: data.projectAiToolLinks.filter((link) => link.projectId === project.id).map((link) => link.aiToolId),
      resourceIds: data.projectResourceLinks.filter((link) => link.projectId === project.id).map((link) => link.resourceId),
      isCopy: true,
    });
  }

  function copyResource(resource: DevResource) {
    const now = new Date().toISOString();
    setEditor({
      kind: "resource",
      record: { ...resource, id: crypto.randomUUID(), createdAt: now, updatedAt: now },
      projectIds: data.projectResourceLinks.filter((link) => link.resourceId === resource.id).map((link) => link.projectId),
      isCopy: true,
    });
  }

  function copyUsage(entry: AiUsageRecord) {
    const tool = data.aiTools.find((item) => item.id === entry.aiToolId);
    if (!tool) return;
    const now = new Date().toISOString();
    setEditor({
      kind: "usage",
      tool,
      record: { ...entry, id: crypto.randomUUID(), measuredAt: now, createdAt: now, source: "manual" },
    });
  }

  function saveTool(record: AiToolRecord): Promise<boolean> {
    const savedRecord = { ...record, updatedAt: new Date().toISOString() };
    const tools = data.aiTools.some((tool) => tool.id === savedRecord.id)
      ? data.aiTools.map((tool) => tool.id === savedRecord.id ? savedRecord : tool)
      : [...data.aiTools, savedRecord];
    let resetSchedules = data.resetSchedules.filter((entry) => entry.aiToolId !== savedRecord.id);
    if (savedRecord.resetDate) {
      const previous = data.resetSchedules.find((entry) => entry.aiToolId === savedRecord.id);
      resetSchedules = [...resetSchedules, {
        ...(previous ?? blankReset(savedRecord)),
        aiToolId: savedRecord.id,
        resetType: savedRecord.resetType || "Scheduled",
        resetDate: savedRecord.resetDate,
        resetTime: savedRecord.resetTime,
        timezone: savedRecord.timezone || "Asia/Kolkata",
        updatedAt: new Date().toISOString(),
      }];
    }
    return persist({ ...data, aiTools: tools, resetSchedules });
  }

  function resetDraftForTool(tool: AiToolRecord): ResetDraft {
    const reset = data.resetSchedules.find((entry) => entry.aiToolId === tool.id && entry.enabled);
    return {
      resetType: reset?.resetType ?? tool.resetType,
      resetDate: reset?.resetDate ?? tool.resetDate ?? "",
      resetTime: reset?.resetTime ?? tool.resetTime,
    };
  }

  function openInlineResetEditor(tool: AiToolRecord) {
    setInlineResetToolId(tool.id);
    setInlineResetDraft(resetDraftForTool(tool));
  }

  async function saveResetFields(tool: AiToolRecord, draft: ResetDraft) {
    const saved = await saveTool({
      ...tool,
      resetType: draft.resetType,
      resetDate: draft.resetDate || null,
      resetTime: draft.resetTime,
    });
    if (!saved) return;
    setInlineResetToolId(null);
    setInlineResetDraft(null);
    setQuickResetTool(null);
  }

  function saveProject(record: DevProject, aiToolIds: string[], resourceIds: string[]) {
    const savedRecord = { ...record, updatedAt: new Date().toISOString() };
    const projects = data.projects.some((item) => item.id === savedRecord.id)
      ? data.projects.map((item) => item.id === savedRecord.id ? savedRecord : item)
      : [...data.projects, savedRecord];
    const projectAiToolLinks = [
      ...data.projectAiToolLinks.filter((link) => link.projectId !== savedRecord.id),
      ...aiToolIds.map((aiToolId) => ({ projectId: savedRecord.id, aiToolId })),
    ];
    const projectResourceLinks = [
      ...data.projectResourceLinks.filter((link) => link.projectId !== savedRecord.id),
      ...resourceIds.map((resourceId) => ({ projectId: savedRecord.id, resourceId, relationship: "" })),
    ];
    void persist({ ...data, projects, projectAiToolLinks, projectResourceLinks });
  }

  function saveResource(record: DevResource, projectIds: string[]) {
    const savedRecord = { ...record, updatedAt: new Date().toISOString() };
    const resources = data.resources.some((item) => item.id === savedRecord.id)
      ? data.resources.map((item) => item.id === savedRecord.id ? savedRecord : item)
      : [...data.resources, savedRecord];
    const projectResourceLinks = [
      ...data.projectResourceLinks.filter((link) => link.resourceId !== savedRecord.id),
      ...projectIds.map((projectId) => ({ projectId, resourceId: savedRecord.id, relationship: "" })),
    ];
    void persist({ ...data, resources, projectResourceLinks });
  }

  function saveUsage(record: AiUsageRecord) {
    const tool = data.aiTools.find((item) => item.id === record.aiToolId);
    if (!tool) return;
    const updatedTool = {
      ...tool,
      consumedAmount: record.consumedAmount,
      usageLimit: record.limitAmount ?? tool.usageLimit,
      remainingAmount: record.remainingAmount,
      updatedAt: new Date().toISOString(),
    };
    void persist({
      ...data,
      usage: [record, ...data.usage],
      aiTools: data.aiTools.map((item) => item.id === tool.id ? updatedTool : item),
    });
  }

  function deleteRecord(ref: RecordRef) {
    const label = ref.kind === "tool" ? data.aiTools.find((item) => item.id === ref.id)?.provider
      : ref.kind === "project" ? data.projects.find((item) => item.id === ref.id)?.name
        : data.resources.find((item) => item.id === ref.id)?.provider;
    if (!window.confirm(`Delete "${label ?? "this record"}" and its linked records?`)) return;
    if (ref.kind === "tool") {
      void persist({
        ...data,
        aiTools: data.aiTools.filter((item) => item.id !== ref.id),
        usage: data.usage.filter((item) => item.aiToolId !== ref.id),
        resetSchedules: data.resetSchedules.filter((item) => item.aiToolId !== ref.id),
        projectAiToolLinks: data.projectAiToolLinks.filter((item) => item.aiToolId !== ref.id),
      });
    } else if (ref.kind === "project") {
      void persist({
        ...data,
        projects: data.projects.filter((item) => item.id !== ref.id),
        projectAiToolLinks: data.projectAiToolLinks.filter((item) => item.projectId !== ref.id),
        projectResourceLinks: data.projectResourceLinks.filter((item) => item.projectId !== ref.id),
      });
    } else {
      void persist({
        ...data,
        resources: data.resources.filter((item) => item.id !== ref.id),
        projectResourceLinks: data.projectResourceLinks.filter((item) => item.resourceId !== ref.id),
      });
    }
    setDetails(null);
  }

  const selectedDetails = details?.kind === "tool" ? data.aiTools.find((item) => item.id === details.id)
    : details?.kind === "project" ? data.projects.find((item) => item.id === details.id)
      : details?.kind === "resource" ? data.resources.find((item) => item.id === details.id) : undefined;
  const activeSortOptions = tab === "Projects" ? PROJECT_SORT_OPTIONS
    : tab === "Resources" ? RESOURCE_SORT_OPTIONS : TOOL_SORT_OPTIONS;
  const activeSortValue = tab === "Projects" ? projectSort : tab === "Resources" ? resourceSort : toolSort;
  function changeSort(value: string) {
    if (tab === "Projects") {
      const option = PROJECT_SORT_OPTIONS.find((item) => item.value === value);
      if (option) {
        setProjectSort(option.value);
        saveViewSettings({ projectSort: option.value });
      }
    } else if (tab === "Resources") {
      const option = RESOURCE_SORT_OPTIONS.find((item) => item.value === value);
      if (option) {
        setResourceSort(option.value);
        saveViewSettings({ resourceSort: option.value });
      }
    } else {
      const option = TOOL_SORT_OPTIONS.find((item) => item.value === value);
      if (option) {
        setToolSort(option.value);
        saveViewSettings({ toolSort: option.value });
      }
    }
  }

  function toggleToolSort(ascending: ToolSort, descending: ToolSort) {
    const next = toolSort === ascending ? descending : ascending;
    setToolSort(next);
    saveViewSettings({ toolSort: next });
  }

  return <div className="ai-registry-page">
    <header className="ai-registry-heading">
      <div className="page-head-with-icon">
        <span className="page-head-icon" aria-hidden="true"><Cpu size={20} /></span>
        <div className="page-head-text">
          <p className="ai-registry-eyebrow">Data &amp; Tools</p>
          <h1 className="page-title">AI Tools &amp; Development</h1>
          <p className="page-subtitle">A compact map of providers, projects, repositories, databases, and deployments.</p>
        </div>
      </div>
      <div className="ai-registry-heading-actions">
        <Button type="button" variant="outline" onClick={() => void reload()} disabled={loading || saving}>Refresh</Button>
        <Button type="button" onClick={() => openNew(tab === "Projects" ? "project" : tab === "Resources" ? "resource" : "tool")} disabled={loading || saving}>
          <Plus size={15} />Add {tab === "Projects" ? "project" : tab === "Resources" ? "resource" : "AI tool"}
        </Button>
      </div>
    </header>

    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {notice && <div className="alert alert-success" role="status">{notice}</div>}

    <nav className="ai-registry-tabs" aria-label="AI Tools & Development sections">
      {TABS.map((item) => <button key={item} type="button" className={tab === item ? "active" : ""}
        aria-current={tab === item ? "page" : undefined} onClick={() => setTab(item)}>{item}</button>)}
    </nav>

    <div className="ai-registry-toolbar">
      <div className="search-wrap"><Search size={15} /><Input aria-label="Search AI tools and development records" placeholder="Search providers, projects, accounts, resources..." value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <div className="ai-registry-toolbar-actions">
        <Field label="Sort by"><Select value={activeSortValue} onChange={(event) => changeSort(event.target.value)}>
          {activeSortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </Select></Field>
        {(tab === "Overview" || tab === "AI Tools & Usage") && <Field label="Providers"><MultiSelect ariaLabel="Filter by provider" allLabel="All providers"
          options={providerOptions} value={activeProviders} onChange={changeProviderFilter} /></Field>}
        {tab === "AI Tools & Usage" && <>
          <Field label="Group by"><Select value={groupBy} onChange={(event) => {
            const option = TOOL_GROUP_OPTIONS.find((item) => item.value === event.target.value);
            if (option) {
              setGroupBy(option.value);
              saveViewSettings({ groupBy: option.value });
            }
          }}>
            {TOOL_GROUP_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </Select></Field>
          <label className="ai-registry-hide-limit"><input type="checkbox" checked={hideLimitRemaining} onChange={(event) => {
            setHideLimitRemaining(event.target.checked);
            saveViewSettings({ hideLimitRemaining: event.target.checked ? "true" : "false" });
          }} />Hide Limit / remaining</label>
        </>}
        <span>{activeProviders.length ? `${sortedVisibleTools.length} of ${data.aiTools.length}` : data.aiTools.length} providers · {data.projects.length} projects · {data.resources.length} resources</span>
      </div>
    </div>

    {loading ? <Card><p className="section-description">Loading saved registry records…</p></Card> : <>
      {tab === "Overview" && <div className="ai-registry-overview">
        <div className="ai-registry-summary">
          <Card><span>AI providers</span><strong>{data.aiTools.length}</strong></Card>
          <Card><span>Projects</span><strong>{data.projects.length}</strong></Card>
          <Card><span>Linked resources</span><strong>{data.resources.length}</strong></Card>
          <Card><span>Upcoming resets</span><strong>{data.resetSchedules.filter((entry) => entry.enabled && entry.resetDate >= new Date().toISOString().slice(0, 10)).length}</strong></Card>
        </div>
        <section>
          <div className="ai-registry-section-title"><div><h2>Provider → project → environment</h2><p>Open any row for details and edit its saved information.</p></div></div>
          {sortedVisibleTools.length ? <div className="ai-registry-tree">{sortedVisibleTools.map((tool) => {
            const toolMatches = matches([tool.provider, tool.plan, tool.accountIdentifier, tool.notes]);
            const toolProjects = projectsForTool(tool.id).filter((project) =>
              toolMatches || matches([project.name, project.description, project.status]) ||
              resourcesForProject(project.id).some((resource) => matches([
                resource.resourceType, resource.provider, resource.projectName,
                resource.account, resource.repositoryUrl, resource.deploymentUrl, resource.environment,
              ])));
            const expanded = expandedTools.has(tool.id);
            return <Card className="ai-registry-tree-card" key={tool.id}>
              <div className="ai-registry-tree-row ai-registry-tool-row">
                <button className="ai-registry-expand" type="button" aria-label={`${expanded ? "Collapse" : "Expand"} ${tool.provider}`} aria-expanded={expanded}
                  onClick={() => setExpandedTools((current) => { const next = new Set(current); expanded ? next.delete(tool.id) : next.add(tool.id); return next; })}>
                  {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                <WandSparkles size={16} className="ai-registry-tree-icon" />
                <button className="ai-registry-record-name" type="button" onClick={() => setDetails({ kind: "tool", id: tool.id })}>
                  <strong>{tool.provider}</strong><span>{[tool.plan, tool.accountIdentifier].filter(Boolean).join(" · ") || "Account and plan not added"}</span>
                </button>
                <Badge>{toolProjects.length} {toolProjects.length === 1 ? "project" : "projects"}</Badge>
                <button className="icon-button" aria-label={`Copy ${tool.provider} as new`} title="Copy as new" onClick={() => copyTool(tool)}><Copy size={14} /></button>
                <button className="icon-button" aria-label={`Edit ${tool.provider}`} onClick={() => openEditor({ kind: "tool", id: tool.id })}><Pencil size={14} /></button>
              </div>
              {expanded && <div className="ai-registry-tree-children">{toolProjects.map((project) => {
                const projectMatches = matches([project.name, project.description, project.status]);
                const linkedResources = resourcesForProject(project.id).filter((resource) =>
                  toolMatches || projectMatches || matches([
                    resource.provider, resource.projectName, resource.repositoryUrl, resource.environment,
                  ]));
                return <div className="ai-registry-tree-project" key={project.id}>
                  <div className="ai-registry-tree-row">
                    <Layers3 size={15} className="ai-registry-tree-icon" />
                    <button className="ai-registry-record-name" type="button" onClick={() => setDetails({ kind: "project", id: project.id })}>
                      <strong>{project.name}</strong><span>{project.status}{project.description ? ` · ${project.description}` : ""}</span>
                    </button>
                    <span className="ai-registry-tree-count">{linkedResources.length} linked</span>
                    <button className="icon-button" aria-label={`Copy ${project.name} as new`} title="Copy as new" onClick={() => copyProject(project)}><Copy size={14} /></button>
                    <button className="icon-button" aria-label={`Edit ${project.name}`} onClick={() => openEditor({ kind: "project", id: project.id })}><Pencil size={14} /></button>
                  </div>
                  {linkedResources.length > 0 && <div className="ai-registry-resource-chips">{linkedResources.map((resource) =>
                    <div className="ai-registry-resource-chip-row" key={resource.id}>
                      <button type="button" className="ai-registry-resource-chip" onClick={() => setDetails({ kind: "resource", id: resource.id })}>
                        {resourceIcon(resource.resourceType)}<span>{resource.provider}</span><small>{resource.projectName || resource.environment || resource.repositoryOwner || "Resource"}</small>
                      </button>
                      <button className="icon-button" aria-label={`Copy ${resource.provider} as new`} title="Copy as new" onClick={() => copyResource(resource)}><Copy size={13} /></button>
                    </div>)}</div>}
                </div>;
              })}{toolProjects.length === 0 && <p className="ai-registry-tree-empty">No linked projects. Add a project and connect this provider.</p>}</div>}
            </Card>;
          })}</div> : <Card><EmptyState icon={<WandSparkles size={18} />} title={data.aiTools.length ? "No matching providers" : "Start with an AI provider"} description={data.aiTools.length ? "Try another search." : "Add a provider, then connect it to projects, Git repositories, databases, or hosting environments."} /></Card>}
        </section>
        <section className="ai-registry-upcoming">
          <div className="ai-registry-section-title"><div><h2>Upcoming reset dates</h2><p>Dates are shown as entered; no provider usage is fetched automatically.</p></div></div>
          {data.resetSchedules.filter((entry) => entry.enabled && entry.resetDate >= new Date().toISOString().slice(0, 10))
            .sort((a, b) => `${a.resetDate}T${a.resetTime || "23:59:59"}`.localeCompare(`${b.resetDate}T${b.resetTime || "23:59:59"}`)).slice(0, 6).map((entry) => {
              const provider = data.aiTools.find((tool) => tool.id === entry.aiToolId);
              return <button type="button" className="ai-registry-reset-row" key={entry.id} onClick={() => provider && setDetails({ kind: "tool", id: provider.id })}>
                <Bell size={14} /><strong>{provider?.provider ?? "Provider"}</strong><span>{entry.resetType}</span><time>{formatResetDateTime(entry.resetDate, entry.resetTime)}</time>
              </button>;
            })}
          {data.resetSchedules.filter((entry) => entry.enabled && entry.resetDate >= new Date().toISOString().slice(0, 10)).length === 0 &&
            <Card><p className="section-description">No upcoming resets are recorded.</p></Card>}
        </section>
      </div>}

      {tab === "AI Tools & Usage" && <section className="ai-registry-section">
        <div className="ai-registry-section-title"><div><h2>Providers and usage</h2><p>Manual entries are always available. Provider API synchronization is not enabled.</p></div></div>
        {sortedVisibleTools.length ? <Card className="ai-registry-table-card"><table className="data-table mobile-card-table">
          <thead><tr>
            <SortHeader label="Provider / account" sort={toolSort === "provider-az" ? "ascending" : toolSort === "provider-za" ? "descending" : "none"}
              onClick={() => toggleToolSort("provider-az", "provider-za")} />
            <th>Keys</th>
            <SortHeader label="Plan" sort={toolSort === "plan-az" ? "ascending" : toolSort === "plan-za" ? "descending" : "none"}
              onClick={() => toggleToolSort("plan-az", "plan-za")} />
            <SortHeader label="Consumed" sort={toolSort === "consumed-low" ? "ascending" : toolSort === "consumed-high" ? "descending" : "none"}
              onClick={() => toggleToolSort("consumed-low", "consumed-high")} />
            {!hideLimitRemaining && <SortHeader label="Limit / remaining" sort={toolSort === "limit-low" ? "ascending" : toolSort === "limit-high" ? "descending" : "none"}
              onClick={() => toggleToolSort("limit-low", "limit-high")} />}
            <SortHeader label="Next reset" sort={toolSort === "next-reset-soonest" ? "ascending" : toolSort === "next-reset-latest" ? "descending" : "none"}
              onClick={() => toggleToolSort("next-reset-soonest", "next-reset-latest")} />
            <th>Time to reset</th>
            <SortHeader label="Renewal" sort={toolSort === "renewal-soonest" ? "ascending" : toolSort === "renewal-latest" ? "descending" : "none"}
              onClick={() => toggleToolSort("renewal-soonest", "renewal-latest")} />
            <th>Actions</th>
          </tr></thead>
          {groupedVisibleTools.map((group) => <tbody key={group.label || "all-tools"}>
            {groupBy !== "none" && <tr className="ai-registry-group-heading">
              <th colSpan={hideLimitRemaining ? 8 : 9} scope="rowgroup">{group.label}<span>{group.items.length}</span></th>
            </tr>}
            {group.items.map((tool) => {
              const latest = latestUsageByTool.get(tool.id);
              const reset = data.resetSchedules.find((entry) => entry.aiToolId === tool.id && entry.enabled);
              const countdown = reset ? resetCountdown(reset, clockNow) : null;
              const editingReset = inlineResetToolId === tool.id && inlineResetDraft;
              return <tr key={tool.id}>
                <td data-label="Provider / account"><button type="button" className="ai-registry-table-link" onClick={() => setDetails({ kind: "tool", id: tool.id })}>{tool.provider}</button><small className="ai-registry-account-id ai-registry-copyable">
                  <span title={tool.accountIdentifier || undefined}>{tool.accountIdentifier || "Account not set"}</span>
                  {tool.accountIdentifier && <CopyButton value={tool.accountIdentifier} label={`account identifier for ${tool.provider}`} />}
                </small></td>
                <td data-label="Keys">{toolKeys(tool.customFields).length
                  ? <div className="ai-registry-keys-list">{toolKeys(tool.customFields).map((key, index) => <div className="ai-registry-copyable" key={`${index}-${key}`}>
                    <code title={key}>{key}</code><CopyButton value={key} label={`key ${index + 1} for ${tool.provider}`} />
                  </div>)}</div>
                  : <span className="ai-registry-keys-empty">—</span>}</td>
                <td data-label="Plan">{tool.plan || "—"}</td>
                <td data-label="Consumed">{latest?.consumedAmount ?? tool.consumedAmount ?? "—"} <small>{latest?.source === "api-verified" ? "API verified" : latest ? "Manual" : ""}</small></td>
                {!hideLimitRemaining && <td data-label="Limit / remaining">{latest?.limitAmount ?? tool.usageLimit ?? "—"} / {latest?.remainingAmount ?? tool.remainingAmount ?? "—"}</td>}
                <td data-label="Next reset">
                  {editingReset ? <div className="ai-registry-inline-reset">
                    <Input aria-label={`Reset type for ${tool.provider}`} maxLength={50} placeholder="Reset type" value={inlineResetDraft.resetType}
                      onChange={(event) => setInlineResetDraft((current) => current ? { ...current, resetType: event.target.value } : current)} />
                    <Input aria-label={`Reset date for ${tool.provider}`} type="date" value={inlineResetDraft.resetDate}
                      onChange={(event) => setInlineResetDraft((current) => current ? { ...current, resetDate: event.target.value } : current)} />
                    <Input aria-label={`Reset time for ${tool.provider}`} type="time" value={inlineResetDraft.resetTime}
                      onChange={(event) => setInlineResetDraft((current) => current ? { ...current, resetTime: event.target.value } : current)} />
                    <span className="ai-registry-inline-reset-actions">
                      <button type="button" className="icon-button" aria-label={`Save reset for ${tool.provider}`} title="Save reset" disabled={saving}
                        onClick={() => saveResetFields(tool, inlineResetDraft)}><Check size={14} /></button>
                      <button type="button" className="icon-button" aria-label={`Cancel reset edit for ${tool.provider}`} title="Cancel" disabled={saving}
                        onClick={() => { setInlineResetToolId(null); setInlineResetDraft(null); }}><X size={14} /></button>
                    </span>
                  </div> : reset ? formatResetDateTime(reset.resetDate, reset.resetTime) : "Not recorded"}
                </td>
                <td data-label="Time to reset">
                  {countdown ? <div className="ai-registry-countdown">
                    {countdown.progress !== null && <progress max={100} value={countdown.progress}
                      aria-label={`${Math.round(countdown.progress)} percent of reset cycle elapsed`} />}
                    <small>{countdown.label}</small>
                  </div> : "—"}
                </td>
                <td data-label="Renewal">{tool.renewalDate || "—"}</td>
                <td data-label="Actions"><div className="table-actions">
                  <button className="icon-button" aria-label={`Add manual usage for ${tool.provider}`} title="Add manual usage" onClick={() => setEditor({ kind: "usage", tool })}><Activity size={14} /></button>
                  <button className="icon-button" aria-label={`Inline edit reset for ${tool.provider}`} title="Inline edit reset" disabled={saving}
                    onClick={() => openInlineResetEditor(tool)}><PencilLine size={14} /></button>
                  <button className="icon-button" aria-label={`Quick edit reset for ${tool.provider}`} title="Quick edit reset" disabled={saving}
                    onClick={() => setQuickResetTool(tool)}><CalendarClock size={14} /></button>
                  <button className="icon-button" aria-label={`Copy ${tool.provider} as new`} title="Copy as new" onClick={() => copyTool(tool)}><Copy size={14} /></button>
                  <button className="icon-button" aria-label={`Edit ${tool.provider}`} title="Edit AI tool" onClick={() => openEditor({ kind: "tool", id: tool.id })}><Pencil size={14} /></button>
                </div></td>
              </tr>;
            })}
          </tbody>)}
        </table></Card> : <Card><EmptyState icon={<Activity size={18} />} title="No AI providers saved" description="Add an AI tool to keep account, plan, usage, and reset details together." /></Card>}
        {data.usage.length > 0 && <div className="ai-registry-section-title"><div><h2>Recent usage entries</h2><p>Usage data is labeled manual or API-verified.</p></div></div>}
        {data.usage.length > 0 && <Card className="ai-registry-table-card"><table className="data-table mobile-card-table">
          <thead><tr><th>Provider</th><th>Recorded</th><th>Consumed</th><th>Limit</th><th>Remaining</th><th>Source</th><th>Actions</th></tr></thead>
          <tbody>{data.usage.filter((entry) => {
            const tool = data.aiTools.find((item) => item.id === entry.aiToolId);
            return matches([tool?.provider, entry.notes]);
          }).slice(0, 30).map((entry) => <tr key={entry.id}>
            <td data-label="Provider">{data.aiTools.find((item) => item.id === entry.aiToolId)?.provider ?? "Provider"}</td>
            <td data-label="Recorded">{new Date(entry.measuredAt).toLocaleString()}</td>
            <td data-label="Consumed">{entry.consumedAmount}</td><td data-label="Limit">{entry.limitAmount ?? "—"}</td>
            <td data-label="Remaining">{entry.remainingAmount ?? "—"}</td><td data-label="Source"><Badge tone={entry.source === "api-verified" ? "green" : "neutral"}>{entry.source === "manual" ? "Manual" : "API verified"}</Badge></td>
            <td data-label="Actions"><button className="icon-button" aria-label="Copy usage entry as new" title="Copy as new" onClick={() => copyUsage(entry)}><Copy size={14} /></button></td>
          </tr>)}</tbody>
        </table></Card>}
      </section>}

      {tab === "Projects" && <section className="ai-registry-section">
        <div className="ai-registry-section-title"><div><h2>Development projects</h2><p>Each project can link to multiple AI providers and infrastructure resources.</p></div></div>
        {sortedVisibleProjects.length ? <Card className="ai-registry-table-card"><table className="data-table mobile-card-table">
          <thead><tr><th>Project</th><th>Status</th><th>AI tools</th><th>Resources</th><th>Project URL</th><th>Actions</th></tr></thead>
          <tbody>{sortedVisibleProjects.map((project) => {
            const tools = data.projectAiToolLinks.filter((link) => link.projectId === project.id).map((link) => data.aiTools.find((tool) => tool.id === link.aiToolId)?.provider).filter(Boolean);
            const resources = resourcesForProject(project.id);
            return <tr key={project.id}>
              <td data-label="Project"><button type="button" className="ai-registry-table-link" onClick={() => setDetails({ kind: "project", id: project.id })}>{project.name}</button><small>{project.description || "No description"}</small></td>
              <td data-label="Status"><Badge>{project.status}</Badge></td><td data-label="AI tools">{tools.join(", ") || "—"}</td>
              <td data-label="Resources">{resources.length ? resources.map((item) => item.provider).join(", ") : "—"}</td>
              <td data-label="Project URL">{project.projectUrl ? <button className="ai-registry-open-link" onClick={() => openExternal(project.projectUrl)}><ExternalLink size={13} />Open</button> : "—"}</td>
              <td data-label="Actions"><div className="table-actions"><button className="icon-button" aria-label={`Copy ${project.name} as new`} title="Copy as new" onClick={() => copyProject(project)}><Copy size={14} /></button><button className="icon-button" aria-label={`Edit ${project.name}`} onClick={() => openEditor({ kind: "project", id: project.id })}><Pencil size={14} /></button></div></td>
            </tr>;
          })}</tbody>
        </table></Card> : <Card><EmptyState icon={<Code2 size={18} />} title="No projects saved" description="Add a project and link it to AI providers, repositories, databases, and hosting." /></Card>}
      </section>}

      {tab === "Resources" && <section className="ai-registry-section">
        <div className="ai-registry-section-title"><div><h2>Repositories and environments</h2><p>Store links and non-secret configuration references. Do not enter credentials or API keys.</p></div></div>
        {sortedVisibleResources.length ? <Card className="ai-registry-table-card"><table className="data-table mobile-card-table">
          <thead><tr><th>Type</th><th>Provider / account</th><th>Project</th><th>Environment</th><th>URL</th><th>Actions</th></tr></thead>
          <tbody>{sortedVisibleResources.map((resource) => {
            const linkedProjects = data.projectResourceLinks.filter((link) => link.resourceId === resource.id).map((link) => data.projects.find((project) => project.id === link.projectId)?.name).filter(Boolean);
            const href = resource.resourceType === "Git repository" ? resource.repositoryUrl : resource.deploymentUrl;
            return <tr key={resource.id}>
              <td data-label="Type"><span className="ai-registry-resource-type">{resourceIcon(resource.resourceType)}{resource.resourceType}</span></td>
              <td data-label="Provider / account"><button type="button" className="ai-registry-table-link" onClick={() => setDetails({ kind: "resource", id: resource.id })}>{resource.provider}</button><small className="ai-registry-account-id">{resource.account || resource.repositoryOwner || "Account not set"}</small></td>
              <td data-label="Project">{resource.projectName || linkedProjects.join(", ") || "—"}</td>
              <td data-label="Environment">{resource.environment || resource.connectionStatus || "—"}</td>
              <td data-label="URL">{href ? <button className="ai-registry-open-link" onClick={() => openExternal(href)}><ExternalLink size={13} />Open</button> : "—"}</td>
              <td data-label="Actions"><div className="table-actions"><button className="icon-button" aria-label={`Copy ${resource.provider} as new`} title="Copy as new" onClick={() => copyResource(resource)}><Copy size={14} /></button><button className="icon-button" aria-label={`Edit ${resource.provider}`} onClick={() => openEditor({ kind: "resource", id: resource.id })}><Pencil size={14} /></button></div></td>
            </tr>;
          })}</tbody>
        </table></Card> : <Card><EmptyState icon={<Boxes size={18} />} title="No resources saved" description="Add a Git repository, database, hosting environment, or another project resource." /></Card>}
      </section>}
    </>}

    {editor?.kind === "tool" && <ToolEditor key={editor.record?.id ?? "new-tool"} initial={editor.record} isCopy={editor.isCopy}
      saving={saving} onClose={() => setEditor(null)} onSave={saveTool} />}
    {editor?.kind === "project" && <ProjectEditor key={editor.record?.id ?? "new-project"} initial={editor.record}
      tools={data.aiTools} resources={data.resources} aiToolIds={editor.aiToolIds} resourceIds={editor.resourceIds}
      isCopy={editor.isCopy} saving={saving} onClose={() => setEditor(null)} onSave={saveProject} />}
    {editor?.kind === "resource" && <ResourceEditor key={editor.record?.id ?? "new-resource"} initial={editor.record} isCopy={editor.isCopy}
      projects={data.projects} projectIds={editor.projectIds} saving={saving} onClose={() => setEditor(null)} onSave={saveResource} />}
    {editor?.kind === "usage" && <UsageEditor key={editor.record?.id ?? editor.tool.id} tool={editor.tool} initial={editor.record} saving={saving}
      onClose={() => setEditor(null)} onSave={saveUsage} />}
    {quickResetTool && <QuickResetEditor key={quickResetTool.id} tool={quickResetTool} initial={resetDraftForTool(quickResetTool)}
      saving={saving} onClose={() => setQuickResetTool(null)} onSave={(draft) => saveResetFields(quickResetTool, draft)} />}
    {details && selectedDetails && <Modal title="Registry record" wide className="ai-registry-modal" onClose={() => setDetails(null)}>
      <RecordDetails reference={details} data={data} onEdit={() => { const target = details; setDetails(null); openEditor(target); }}
        onOpenRecord={setDetails} onDelete={() => deleteRecord(details)} />
    </Modal>}
  </div>;
}

function SortHeader({ label, sort, onClick }: {
  label: string;
  sort: "ascending" | "descending" | "none";
  onClick: () => void;
}) {
  return <th aria-sort={sort}>
    <button type="button" className="ai-registry-sort-header" onClick={onClick}>
      {label}{sort === "ascending" ? <ChevronUp size={13} /> : sort === "descending" ? <ChevronDown size={13} /> : null}
    </button>
  </th>;
}

function QuickResetEditor({ tool, initial, saving, onClose, onSave }: {
  tool: AiToolRecord;
  initial: ResetDraft;
  saving: boolean;
  onClose: () => void;
  onSave: (draft: ResetDraft) => void;
}) {
  const [draft, setDraft] = useState(initial);
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave(draft);
  }
  return <Modal title={`Quick reset · ${tool.provider}`} onClose={onClose}>
    <form className="form-grid ai-registry-form" onSubmit={submit}>
      <Field label="Reset type"><Input maxLength={50} value={draft.resetType} onChange={(event) =>
        setDraft((current) => ({ ...current, resetType: event.target.value }))} placeholder="Daily, weekly, monthly…" /></Field>
      <Field label="Reset date"><Input type="date" value={draft.resetDate} onChange={(event) =>
        setDraft((current) => ({ ...current, resetDate: event.target.value }))} /></Field>
      <Field label="Reset time (IST)"><Input type="time" value={draft.resetTime} onChange={(event) =>
        setDraft((current) => ({ ...current, resetTime: event.target.value }))} /></Field>
      <div className="modal-actions full">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save reset"}</Button>
      </div>
    </form>
  </Modal>;
}

function CustomFields({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <Field className="full" label="Additional custom fields (one key=value per line)">
    <textarea className="field textarea" rows={3} value={value} onChange={(event) => onChange(event.target.value)} placeholder={"deployment=production\nowner=team"} />
  </Field>;
}

function SecretNotice({ hasKeysField = false }: { hasKeysField?: boolean }) {
  return <p className="ai-registry-secret-notice"><CircleHelp size={13} />{hasKeysField
    ? "Use the Keys field for API keys. Do not save passwords, access tokens, or database credentials in notes or custom fields."
    : "Do not save API keys, passwords, access tokens, or database credentials in notes or custom fields."}</p>;
}

function ToolEditor({ initial, isCopy = false, saving, onClose, onSave }: {
  initial: AiToolRecord | null; isCopy?: boolean; saving: boolean; onClose: () => void; onSave: (record: AiToolRecord) => void;
}) {
  const [record, setRecord] = useState<AiToolRecord>(() => initial ? { ...initial } : blankTool());
  const [customText, setCustomText] = useState(() => customFieldsText(initial?.customFields ?? {}));
  const [keysText, setKeysText] = useState(() => toolKeys(initial?.customFields ?? {}).join(", "));
  function field<K extends keyof AiToolRecord>(key: K, value: AiToolRecord[K]) {
    setRecord((current) => ({ ...current, [key]: value }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({ ...record, customFields: withKeys(parseCustomFields(customText), keysText) });
  }
  return <Modal title={`${isCopy ? "Copy AI tool" : initial ? "Edit AI tool" : "Add AI tool"}${initial?.accountIdentifier ? ` · ${initial.accountIdentifier}` : ""}`} wide className="ai-registry-modal" onClose={onClose}>
    <form className="form-grid ai-registry-form" onSubmit={submit}>
      <Field label="Provider name"><Input required maxLength={100} autoFocus value={record.provider} onChange={(event) => field("provider", event.target.value)} placeholder="Claude, ChatGPT, Gemini, Copilot…" /></Field>
      <Field label="Plan"><Input maxLength={100} value={record.plan} onChange={(event) => field("plan", event.target.value)} /></Field>
      <details className="ai-registry-advanced full" open><summary>Advanced details</summary><div className="form-grid">
        <Field label="Account identifier"><Input maxLength={200} value={record.accountIdentifier} onChange={(event) => field("accountIdentifier", event.target.value)} /></Field>
        <Field label="Keys (comma separated)"><Input maxLength={KEYS_MAX_LENGTH} spellCheck={false} autoComplete="off" title="Shown in the grid with a copy button. Stored as plain text."
          value={keysText} onChange={(event) => setKeysText(event.target.value)} placeholder="API key, token…" /></Field>
        <Field label="Billing amount"><Input type="number" min="0" step="0.01" value={record.billingAmount ?? ""} onChange={(event) => field("billingAmount", event.target.value === "" ? null : Number(event.target.value))} /></Field>
        <Field label="Billing cycle"><Input maxLength={50} value={record.billingCycle} onChange={(event) => field("billingCycle", event.target.value)} placeholder="Monthly, annual…" /></Field>
        <Field label="Usage limit"><Input type="number" min="0" step="0.01" value={record.usageLimit ?? ""} onChange={(event) => field("usageLimit", event.target.value === "" ? null : Number(event.target.value))} /></Field>
        <Field label="Consumed amount"><Input type="number" min="0" step="0.01" value={record.consumedAmount ?? ""} onChange={(event) => field("consumedAmount", event.target.value === "" ? null : Number(event.target.value))} /></Field>
        <Field label="Remaining amount"><Input type="number" min="0" step="0.01" value={record.remainingAmount ?? ""} onChange={(event) => field("remainingAmount", event.target.value === "" ? null : Number(event.target.value))} /></Field>
        <Field label="Reset type"><Input maxLength={50} value={record.resetType} onChange={(event) => field("resetType", event.target.value)} placeholder="Daily, weekly, monthly…" /></Field>
        <Field label="Reset date"><Input type="date" value={record.resetDate ?? ""} onChange={(event) => field("resetDate", event.target.value || null)} /></Field>
        <Field label="Reset time"><Input type="time" value={record.resetTime} onChange={(event) => field("resetTime", event.target.value)} /></Field>
        <Field label="Timezone"><Input maxLength={100} value={displayTimeZone(record.timezone)} onChange={(event) => field("timezone", storedTimeZone(event.target.value))} /></Field>
        <Field label="Subscription renewal"><Input type="date" value={record.renewalDate ?? ""} onChange={(event) => field("renewalDate", event.target.value || null)} /></Field>
        <Field className="full" label="Notes"><textarea className="field textarea" rows={3} maxLength={5000} value={record.notes} onChange={(event) => field("notes", event.target.value)} /></Field>
        <CustomFields value={customText} onChange={setCustomText} /><SecretNotice hasKeysField />
      </div></details>
      <div className="modal-actions full"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save AI tool"}</Button></div>
    </form>
  </Modal>;
}

function ProjectEditor({ initial, tools, resources, aiToolIds, resourceIds, isCopy = false, saving, onClose, onSave }: {
  initial: DevProject | null; tools: AiToolRecord[]; resources: DevResource[];
  aiToolIds: string[]; resourceIds: string[]; isCopy?: boolean; saving: boolean; onClose: () => void;
  onSave: (record: DevProject, aiToolIds: string[], resourceIds: string[]) => void;
}) {
  const [record, setRecord] = useState<DevProject>(() => initial ? { ...initial } : blankProject());
  const [toolIds, setToolIds] = useState(aiToolIds);
  const [resourceIdsSelected, setResourceIdsSelected] = useState(resourceIds);
  const [customText, setCustomText] = useState(() => customFieldsText(initial?.customFields ?? {}));
  function toggle(values: string[], setValues: (value: string[]) => void, id: string) {
    setValues(values.includes(id) ? values.filter((item) => item !== id) : [...values, id]);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({ ...record, customFields: parseCustomFields(customText) }, toolIds, resourceIdsSelected);
  }
  return <Modal title={isCopy ? "Copy project" : initial ? "Edit project" : "Add project"} wide className="ai-registry-modal" onClose={onClose}>
    <form className="form-grid ai-registry-form" onSubmit={submit}>
      <Field label="Project name"><Input required maxLength={160} autoFocus value={record.name} onChange={(event) => setRecord((current) => ({ ...current, name: event.target.value }))} /></Field>
      <Field label="Status"><Select value={record.status} onChange={(event) => setRecord((current) => ({ ...current, status: event.target.value }))}><option>Active</option><option>Planning</option><option>Paused</option><option>Completed</option><option>Archived</option></Select></Field>
      <Field className="full" label="Description"><textarea className="field textarea" rows={2} maxLength={2000} value={record.description} onChange={(event) => setRecord((current) => ({ ...current, description: event.target.value }))} /></Field>
      <Field className="full" label="Project URL"><Input type="url" maxLength={2048} value={record.projectUrl} onChange={(event) => setRecord((current) => ({ ...current, projectUrl: event.target.value }))} placeholder="https://" /></Field>
      <details className="ai-registry-advanced full" open><summary>Linked AI tools and infrastructure</summary><div className="ai-registry-link-selectors">
        <SelectionList title="AI providers" empty="Add an AI provider first." items={tools.map((tool) => [tool.id, tool.provider, tool.accountIdentifier])} selected={toolIds} onToggle={(id) => toggle(toolIds, setToolIds, id)} />
        <SelectionList title="Resources / environments" empty="Add a repository, database, or hosting resource first." items={resources.map((resource) => [resource.id, resource.provider, recordLabel(resource)])} selected={resourceIdsSelected} onToggle={(id) => toggle(resourceIdsSelected, setResourceIdsSelected, id)} />
      </div></details>
      <details className="ai-registry-advanced full"><summary>Advanced details</summary><div className="form-grid">
        <Field className="full" label="Notes"><textarea className="field textarea" rows={3} maxLength={5000} value={record.notes} onChange={(event) => setRecord((current) => ({ ...current, notes: event.target.value }))} /></Field>
        <CustomFields value={customText} onChange={setCustomText} /><SecretNotice />
      </div></details>
      <div className="modal-actions full"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save project"}</Button></div>
    </form>
  </Modal>;
}

function SelectionList({ title, empty, items, selected, onToggle }: {
  title: string; empty: string; items: string[][]; selected: string[]; onToggle: (id: string) => void;
}) {
  return <fieldset className="ai-registry-selection">
    <legend>{title}</legend>
    {items.length ? items.map(([id, name, detail]) => <label key={id}><input type="checkbox" checked={selected.includes(id)} onChange={() => onToggle(id)} /><span><strong>{name}</strong><small>{detail}</small></span></label>)
      : <p>{empty}</p>}
  </fieldset>;
}

function ResourceEditor({ initial, projects, projectIds, isCopy = false, saving, onClose, onSave }: {
  initial: DevResource | null; projects: DevProject[]; projectIds: string[]; isCopy?: boolean; saving: boolean; onClose: () => void;
  onSave: (record: DevResource, projectIds: string[]) => void;
}) {
  const [record, setRecord] = useState<DevResource>(() => initial ? { ...initial } : blankResource());
  const [linkedProjectIds, setLinkedProjectIds] = useState(projectIds);
  const [customText, setCustomText] = useState(() => customFieldsText(initial?.customFields ?? {}));
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({ ...record, customFields: parseCustomFields(customText) }, linkedProjectIds);
  }
  const update = (patch: Partial<DevResource>) => setRecord((current) => ({ ...current, ...patch }));
  return <Modal title={isCopy ? "Copy resource" : initial ? "Edit resource" : "Add resource"} wide className="ai-registry-modal" onClose={onClose}>
    <form className="form-grid ai-registry-form" onSubmit={submit}>
      <Field label="Resource type"><Select value={record.resourceType} onChange={(event) => update({ resourceType: event.target.value as RegistryResourceType })}>{RESOURCE_TYPES.map((type) => <option key={type}>{type}</option>)}</Select></Field>
      <Field label="Provider"><Input required maxLength={120} autoFocus value={record.provider} onChange={(event) => update({ provider: event.target.value })} placeholder="GitHub, Supabase, Cloudflare, Vercel…" /></Field>
      {record.resourceType === "Git repository" && <>
        <Field className="full" label="Repository URL"><Input type="url" required maxLength={2048} value={record.repositoryUrl} onChange={(event) => update({ repositoryUrl: event.target.value })} placeholder="https://github.com/owner/repository" /></Field>
        <Field label="Repository owner"><Input maxLength={160} value={record.repositoryOwner} onChange={(event) => update({ repositoryOwner: event.target.value })} /></Field>
        <Field label="Branch"><Input maxLength={160} value={record.branch} onChange={(event) => update({ branch: event.target.value })} /></Field>
      </>}
      {(record.resourceType === "Database" || record.resourceType === "Hosting") && <>
        <Field label="Provider project name"><Input required maxLength={160} value={record.projectName} onChange={(event) => update({ projectName: event.target.value })} /></Field>
        <Field label="Account"><Input maxLength={200} value={record.account} onChange={(event) => update({ account: event.target.value })} /></Field>
      </>}
      <details className="ai-registry-advanced full" open><summary>Linked projects</summary>
        <SelectionList title="Development projects" empty="Add a project first." items={projects.map((project) => [project.id, project.name, project.status])} selected={linkedProjectIds}
          onToggle={(id) => setLinkedProjectIds((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id])} />
      </details>
      <details className="ai-registry-advanced full"><summary>Advanced details</summary><div className="form-grid">
        <Field label="Project ID"><Input maxLength={200} value={record.projectId} onChange={(event) => update({ projectId: event.target.value })} /></Field>
        <Field label="Database name"><Input maxLength={160} value={record.databaseName} onChange={(event) => update({ databaseName: event.target.value })} /></Field>
        <Field label="Region"><Input maxLength={120} value={record.region} onChange={(event) => update({ region: event.target.value })} /></Field>
        <Field label="Deployment URL"><Input type="url" maxLength={2048} value={record.deploymentUrl} onChange={(event) => update({ deploymentUrl: event.target.value })} placeholder="https://" /></Field>
        <Field label="Environment"><Input maxLength={80} value={record.environment} onChange={(event) => update({ environment: event.target.value })} placeholder="Production, staging…" /></Field>
        <Field label="Connection status"><Input maxLength={60} value={record.connectionStatus} onChange={(event) => update({ connectionStatus: event.target.value })} /></Field>
        <Field label="Account"><Input maxLength={200} value={record.account} onChange={(event) => update({ account: event.target.value })} /></Field>
        <Field className="full" label="Notes"><textarea className="field textarea" rows={3} maxLength={5000} value={record.notes} onChange={(event) => update({ notes: event.target.value })} /></Field>
        <CustomFields value={customText} onChange={setCustomText} /><SecretNotice />
      </div></details>
      <div className="modal-actions full"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save resource"}</Button></div>
    </form>
  </Modal>;
}

function UsageEditor({ tool, initial, saving, onClose, onSave }: {
  tool: AiToolRecord; initial?: AiUsageRecord; saving: boolean; onClose: () => void; onSave: (record: AiUsageRecord) => void;
}) {
  const [record, setRecord] = useState<AiUsageRecord>(() => initial ? { ...initial } : blankUsage(tool));
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave(record);
  }
  return <Modal title={`${initial ? "Copy manual usage" : "Manual usage"} · ${tool.provider}`} onClose={onClose}>
    <form className="form-grid ai-registry-form" onSubmit={submit}>
      <Field label="Consumed amount"><Input type="number" min="0" step="0.01" required value={record.consumedAmount} onChange={(event) => setRecord((current) => ({ ...current, consumedAmount: Number(event.target.value) }))} /></Field>
      <Field label="Usage limit"><Input type="number" min="0" step="0.01" value={record.limitAmount ?? ""} onChange={(event) => setRecord((current) => ({ ...current, limitAmount: event.target.value === "" ? null : Number(event.target.value) }))} /></Field>
      <Field label="Remaining amount"><Input type="number" min="0" step="0.01" value={record.remainingAmount ?? ""} onChange={(event) => setRecord((current) => ({ ...current, remainingAmount: event.target.value === "" ? null : Number(event.target.value) }))} /></Field>
      <Field className="full" label="Notes"><textarea className="field textarea" rows={3} maxLength={2000} value={record.notes} onChange={(event) => setRecord((current) => ({ ...current, notes: event.target.value }))} /></Field>
      <div className="ai-registry-manual-note full"><Activity size={14} />This entry will be saved as manual. No provider API is contacted.</div>
      <div className="modal-actions full"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save usage"}</Button></div>
    </form>
  </Modal>;
}

function RecordDetails({ reference, data, onEdit, onOpenRecord, onDelete }: {
  reference: RecordRef; data: AiToolsRegistryData; onEdit: () => void;
  onOpenRecord: (reference: RecordRef) => void; onDelete: () => void;
}) {
  let title = "";
  let facts: Array<[string, string]> = [];
  let links: Array<{ label: string; id: string; kind: RecordRef["kind"] }> = [];
  if (reference.kind === "tool") {
    const tool = data.aiTools.find((item) => item.id === reference.id);
    if (tool) {
      title = tool.provider;
      facts = [["Plan", tool.plan], ["Account", tool.accountIdentifier], ["Billing", [tool.billingAmount, tool.billingCycle].filter((value) => value !== null && value !== "").join(" · ")],
        ["Usage", [tool.consumedAmount, tool.usageLimit, tool.remainingAmount].filter((value) => value !== null).join(" / ")],
        ["Reset", [tool.resetType, tool.resetDate
          ? formatResetDateTime(tool.resetDate, tool.resetTime)
          : tool.resetTime ? formatResetTime(tool.resetTime) : "", displayTimeZone(tool.timezone)].filter(Boolean).join(" · ")],
        ["Renewal", tool.renewalDate ?? ""], ["Keys", toolKeys(tool.customFields).join("\n")], ["Notes", tool.notes],
        ["Custom fields", Object.entries(withoutKeys(tool.customFields)).map(([key, value]) => `${key}: ${value}`).join("\n")]];
      links = data.projectAiToolLinks.filter((link) => link.aiToolId === tool.id)
        .map((link) => data.projects.find((project) => project.id === link.projectId))
        .filter((project): project is DevProject => Boolean(project))
        .map((project) => ({ label: project.name, id: project.id, kind: "project" }));
    }
  } else if (reference.kind === "project") {
    const project = data.projects.find((item) => item.id === reference.id);
    if (project) {
      title = project.name;
      facts = [["Status", project.status], ["Description", project.description], ["Project URL", project.projectUrl], ["Notes", project.notes],
        ["Custom fields", Object.entries(project.customFields).map(([key, value]) => `${key}: ${value}`).join("\n")]];
      links = [
        ...data.projectAiToolLinks.filter((link) => link.projectId === project.id)
          .map((link) => data.aiTools.find((tool) => tool.id === link.aiToolId))
          .filter((tool): tool is AiToolRecord => Boolean(tool)).map((tool) => ({ label: tool.provider, id: tool.id, kind: "tool" as const })),
        ...data.projectResourceLinks.filter((link) => link.projectId === project.id)
          .map((link) => data.resources.find((resource) => resource.id === link.resourceId))
          .filter((resource): resource is DevResource => Boolean(resource))
          .map((resource) => ({ label: `${resource.provider} · ${recordLabel(resource)}`, id: resource.id, kind: "resource" as const })),
      ];
    }
  } else {
    const resource = data.resources.find((item) => item.id === reference.id);
    if (resource) {
      title = resource.provider;
      facts = [["Type", resource.resourceType], ["Project", resource.projectName], ["Account", resource.account],
        ["Project ID", resource.projectId], ["Repository URL", resource.repositoryUrl], ["Owner / branch", [resource.repositoryOwner, resource.branch].filter(Boolean).join(" · ")],
        ["Database", [resource.databaseName, resource.region].filter(Boolean).join(" · ")],
        ["Environment", resource.environment], ["Connection status", resource.connectionStatus],
        ["Deployment URL", resource.deploymentUrl], ["Notes", resource.notes],
        ["Custom fields", Object.entries(resource.customFields).map(([key, value]) => `${key}: ${value}`).join("\n")]];
      links = data.projectResourceLinks.filter((link) => link.resourceId === resource.id)
        .map((link) => data.projects.find((project) => project.id === link.projectId))
        .filter((project): project is DevProject => Boolean(project))
        .map((project) => ({ label: project.name, id: project.id, kind: "project" }));
    }
  }
  const filteredFacts = facts.filter(([, value]) => value.trim());
  return <div className="ai-registry-details">
    <h3>{title}</h3>
    <dl>{filteredFacts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{label.endsWith("URL") && value
      ? <button type="button" className="ai-registry-detail-url" onClick={() => openExternal(value)}><ExternalLink size={12} />{value}</button>
      : value}</dd></div>)}</dl>
    {links.length > 0 && <div className="ai-registry-detail-links"><h4>Linked records</h4>{links.map((link) =>
      <button type="button" key={`${link.kind}:${link.id}`} onClick={() => onOpenRecord({ kind: link.kind, id: link.id })}>
        <Layers3 size={13} />{link.label}<ChevronRight size={13} />
      </button>)}</div>}
    <SecretNotice />
    <div className="modal-actions">
      <Button type="button" variant="danger" onClick={onDelete}><Trash2 size={14} />Delete</Button>
      <Button type="button" variant="outline" onClick={onEdit}><Pencil size={14} />Edit</Button>
    </div>
  </div>;
}
