import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

/** Saved views store multi-filters as "A||B"; legacy single values and the "all" label mean no filter. */
export function parseMultiFilter(value: unknown, allLabel: string): string[] {
  if (typeof value !== "string" || !value || value === allLabel) return [];
  return value.split("||").filter(Boolean);
}

type MultiSelectProps = {
  options: string[];
  value: string[];
  onChange: (next: string[]) => void;
  allLabel: string;
  ariaLabel: string;
};

const SEARCH_THRESHOLD = 8;

export function MultiSelect({ options, value, onChange, allLabel, ariaLabel }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number }>({ top: 0, left: 0, width: 0, maxHeight: 320 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const close = () => setOpen(false);
    // Scrolling inside the dropdown list must not close it; only scrolling of the page behind it does.
    const closeOnPageScroll = (event: Event) => {
      if (panelRef.current && event.target instanceof Node && panelRef.current.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", closeOnPageScroll, true);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", closeOnPageScroll, true);
    };
  }, [open]);

  function toggleOpen() {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(160, Math.min(360, openUp ? spaceAbove : spaceBelow));
      setPosition(openUp
        ? { bottom: window.innerHeight - rect.top + 4, left: rect.left, width: rect.width, maxHeight }
        : { top: rect.bottom + 4, left: rect.left, width: rect.width, maxHeight });
      setQuery("");
    }
    setOpen((current) => !current);
  }

  function toggle(option: string) {
    onChange(value.includes(option) ? value.filter((entry) => entry !== option) : [...value, option]);
  }

  const visibleOptions = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return needle ? options.filter((option) => option.toLocaleLowerCase().includes(needle)) : options;
  }, [options, query]);
  const allSelected = options.length > 0 && options.every((option) => value.includes(option));
  const allVisibleSelected = visibleOptions.length > 0 && visibleOptions.every((option) => value.includes(option));

  function selectAllVisible() {
    onChange([...value, ...visibleOptions.filter((option) => !value.includes(option))]);
  }
  function unselectAllVisible() {
    const hidden = new Set(visibleOptions);
    onChange(value.filter((entry) => !hidden.has(entry)));
  }

  const summary = value.length === 0 ? allLabel : allSelected ? `All selected (${options.length})` : value.length <= 2 ? value.join(", ") : `${value.length} selected`;
  const filtering = query.trim().length > 0;

  return (
    <div ref={rootRef} style={{ position: "relative", minWidth: 0 }}>
      <button
        ref={triggerRef}
        type="button"
        className="field"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, textAlign: "left", cursor: "pointer", background: "var(--input-background, #fff)" }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{summary}</span>
        <ChevronDown size={14} style={{ flex: "none" }} />
      </button>
      {open && (
        <div
          ref={panelRef}
          style={{
            position: "fixed",
            top: position.top,
            bottom: position.bottom,
            left: position.left,
            minWidth: Math.max(position.width, 220),
            maxHeight: position.maxHeight,
            display: "flex",
            flexDirection: "column",
            zIndex: 1000,
            borderRadius: 10,
            border: "1px solid var(--border-color, #e1e8e2)",
            background: "var(--card-background, #fff)",
            color: "var(--text-primary, inherit)",
            boxShadow: "0 8px 24px var(--shadow-color, rgba(0,0,0,.15))",
            overflow: "hidden",
          }}
        >
          <div style={{ flex: "none", display: "grid", gap: 6, padding: 8, borderBottom: "1px solid var(--border-color, #e1e8e2)" }}>
            {options.length > SEARCH_THRESHOLD && (
              <label style={{ position: "relative", display: "block" }}>
                <Search size={13} aria-hidden="true" style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", opacity: 0.6 }} />
                <input
                  type="search"
                  className="field"
                  aria-label={`Search ${ariaLabel}`}
                  placeholder="Search…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  style={{ height: 32, paddingLeft: 28, fontSize: 12 }}
                />
              </label>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <button type="button" onClick={selectAllVisible} disabled={visibleOptions.length === 0 || allVisibleSelected} style={actionStyle}>
                {filtering ? "Select all shown" : "Select all"}
              </button>
              <button type="button" onClick={filtering ? unselectAllVisible : () => onChange([])} disabled={value.length === 0} style={actionStyle}>
                {filtering ? "Unselect shown" : "Unselect all"}
              </button>
              <span style={{ marginLeft: "auto", fontSize: 11, opacity: 0.7, whiteSpace: "nowrap" }}>
                {value.length === 0 ? `${allLabel}` : `${value.length} of ${options.length}`}
              </span>
            </div>
          </div>
          <div
            role="listbox"
            aria-multiselectable="true"
            aria-label={ariaLabel}
            onWheel={(event) => event.stopPropagation()}
            style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: 4 }}
          >
            {visibleOptions.length === 0 && <div style={{ padding: "10px", fontSize: 12, opacity: 0.7 }}>No matches</div>}
            {visibleOptions.map((option) => {
              const selected = value.includes(option);
              return (
                <button key={option} type="button" role="option" aria-selected={selected} onClick={() => toggle(option)} style={optionStyle(selected)}>
                  <span
                    aria-hidden="true"
                    style={{
                      display: "inline-grid",
                      placeItems: "center",
                      flex: "none",
                      width: 16,
                      height: 16,
                      borderRadius: 4,
                      border: "1px solid var(--border-color, #c9d3cb)",
                      background: selected ? "var(--primary-color, #155f3d)" : "transparent",
                      color: "#fff",
                    }}
                  >
                    {selected && <Check size={12} />}
                  </span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{option}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

const actionStyle = {
  border: "1px solid var(--border-color, #e1e8e2)",
  borderRadius: 7,
  padding: "4px 9px",
  fontSize: 11,
  fontWeight: 600,
  cursor: "pointer",
  color: "inherit",
  background: "transparent",
} as const;

function optionStyle(selected: boolean) {
  return {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "8px 10px",
    border: 0,
    borderRadius: 8,
    textAlign: "left" as const,
    cursor: "pointer",
    color: "inherit",
    background: selected ? "var(--hover-background, #edf4ef)" : "transparent",
  };
}
