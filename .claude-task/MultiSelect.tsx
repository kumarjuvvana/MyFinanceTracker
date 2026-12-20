import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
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

type Placement = { sheet: boolean; top?: number; bottom?: number; left: number; width: number; maxHeight: number };

const SEARCH_THRESHOLD = 8;
const SHEET_BREAKPOINT = 560;

/**
 * Compact multi-select dropdown.
 * - The panel is rendered in a portal (inside .app-shell so theme variables apply). That keeps it out of the
 *   surrounding <label> (a click on blank panel space would otherwise re-click the trigger and close it) and out of
 *   filter drawers / scroll containers that clip or transform fixed children.
 * - Elements carry data-multiselect so FilterDrawer does not treat clicks / typing in here as "close the drawer".
 * - It stays open while choosing, repositions on scroll / resize instead of closing, and becomes a bottom sheet on phones.
 */
export function MultiSelect({ options, value, onChange, allLabel, ariaLabel }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [placement, setPlacement] = useState<Placement>({ sheet: false, top: 0, left: 0, width: 220, maxHeight: 280 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const computePlacement = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    if (viewportWidth <= SHEET_BREAKPOINT) {
      setPlacement({ sheet: true, left: 0, width: viewportWidth, maxHeight: Math.round(viewportHeight * 0.7) });
      return;
    }
    const width = Math.min(Math.max(rect.width, 220), viewportWidth - 16);
    const left = Math.min(Math.max(8, rect.left), viewportWidth - width - 8);
    const spaceBelow = viewportHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUp = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(150, Math.min(300, openUp ? spaceAbove : spaceBelow));
    setPlacement(openUp
      ? { sheet: false, bottom: viewportHeight - rect.top + 4, left, width, maxHeight }
      : { sheet: false, top: rect.bottom + 4, left, width, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (open) computePlacement();
  }, [open, computePlacement]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: Event) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Close only the dropdown, not the filter drawer or modal behind it.
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    const reposition = (event: Event) => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      computePlacement();
    };
    document.addEventListener("pointerdown", closeOnOutside, true);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside, true);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open, computePlacement]);

  function openPanel() {
    setQuery("");
    setOpen(true);
  }

  function focusOption(index: number) {
    const items = listRef.current?.querySelectorAll<HTMLButtonElement>("button[role=option]");
    if (!items || items.length === 0) return;
    items[Math.max(0, Math.min(items.length - 1, index))].focus();
  }

  // Keep selections in the same order as the options (stale saved values stay at the end so they still apply).
  function emit(next: string[]) {
    onChange([...options.filter((option) => next.includes(option)), ...next.filter((entry) => !options.includes(entry))]);
  }

  function toggle(option: string) {
    emit(value.includes(option) ? value.filter((entry) => entry !== option) : [...value, option]);
  }

  const visibleOptions = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return needle ? options.filter((option) => option.toLocaleLowerCase().includes(needle)) : options;
  }, [options, query]);
  const filtering = query.trim().length > 0;
  const allSelected = options.length > 0 && options.every((option) => value.includes(option));
  const allVisibleSelected = visibleOptions.length > 0 && visibleOptions.every((option) => value.includes(option));
  const anyVisibleSelected = visibleOptions.some((option) => value.includes(option));

  function selectAllVisible() {
    emit([...value, ...visibleOptions.filter((option) => !value.includes(option))]);
  }
  function clearVisible() {
    if (!filtering) {
      onChange([]);
      return;
    }
    const hidden = new Set(visibleOptions);
    emit(value.filter((entry) => !hidden.has(entry)));
  }

  const summary = value.length === 0
    ? allLabel
    : allSelected
      ? `All selected (${options.length})`
      : value.length <= 2
        ? value.join(", ")
        : `${value.length} selected`;

  const portalHost = (triggerRef.current?.closest(".app-shell") as HTMLElement | null) ?? document.body;

  const panel = open ? (
    <>
      {placement.sheet && <div className="ms-sheet-backdrop" data-multiselect="" onPointerDown={() => setOpen(false)} />}
      <div
        ref={panelRef}
        data-multiselect=""
        className={`ms-panel${placement.sheet ? " ms-sheet" : ""}`}
        role="dialog"
        aria-label={ariaLabel}
        style={placement.sheet
          ? { maxHeight: placement.maxHeight }
          : { top: placement.top, bottom: placement.bottom, left: placement.left, width: placement.width, maxHeight: placement.maxHeight }}
      >
        <div className="ms-head">
          {placement.sheet && (
            <div className="ms-sheet-title">
              <strong>{allLabel.replace(/^All\s+/i, "") || ariaLabel}</strong>
              <button type="button" className="ms-link" onClick={() => setOpen(false)}>Done</button>
            </div>
          )}
          {options.length > SEARCH_THRESHOLD && (
            <div className="ms-search-wrap">
              <Search size={12} aria-hidden="true" />
              <input
                type="search"
                className="field ms-search"
                aria-label={`Search ${ariaLabel}`}
                placeholder="Search…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    focusOption(0);
                  }
                }}
              />
            </div>
          )}
          <div className="ms-bar">
            <span className="ms-status">{value.length === 0 ? allLabel : `${value.length} of ${options.length}`}</span>
            <button type="button" className="ms-link" onClick={selectAllVisible} disabled={visibleOptions.length === 0 || allVisibleSelected}>
              {filtering ? "All shown" : "All"}
            </button>
            <button type="button" className="ms-link" onClick={clearVisible} disabled={filtering ? !anyVisibleSelected : value.length === 0}>
              {filtering ? "Clear shown" : "Clear"}
            </button>
          </div>
        </div>
        <div
          ref={listRef}
          className="ms-list"
          role="listbox"
          aria-multiselectable="true"
          aria-label={ariaLabel}
          onKeyDown={(event) => {
            const items = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("button[role=option]") ?? []);
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            if (event.key === "ArrowDown") {
              event.preventDefault();
              focusOption(index + 1);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              focusOption(index - 1);
            } else if (event.key === "Home") {
              event.preventDefault();
              focusOption(0);
            } else if (event.key === "End") {
              event.preventDefault();
              focusOption(items.length - 1);
            }
          }}
        >
          {visibleOptions.length === 0 && <div className="ms-empty">No matches</div>}
          {visibleOptions.map((option) => {
            const selected = value.includes(option);
            return (
              <button key={option} type="button" role="option" aria-selected={selected} className="ms-option" onClick={() => toggle(option)}>
                <span className={`ms-box${selected ? " is-on" : ""}`} aria-hidden="true">{selected && <Check size={11} strokeWidth={3} />}</span>
                <span className="ms-option-text">{option}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  ) : null;

  return (
    <div className="ms-root" data-multiselect="">
      <button
        ref={triggerRef}
        type="button"
        className="field ms-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={value.length > 2 ? value.join(", ") : undefined}
        onClick={(event) => {
          // The trigger sits inside a <label>; keep the click from being re-dispatched to it.
          event.preventDefault();
          if (open) setOpen(false);
          else openPanel();
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            openPanel();
            window.setTimeout(() => focusOption(0), 0);
          }
        }}
      >
        <span className={`ms-summary${value.length === 0 ? " is-placeholder" : ""}`}>{summary}</span>
        {value.length > 2 && <span className="ms-count" aria-hidden="true">{value.length}</span>}
        <ChevronDown size={14} className="ms-chevron" aria-hidden="true" />
      </button>
      {panel && createPortal(panel, portalHost)}
    </div>
  );
}
