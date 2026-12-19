import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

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

export function MultiSelect({ options, value, onChange, allLabel, ariaLabel }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0, width: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  function toggleOpen() {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPosition({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    }
    setOpen((current) => !current);
  }

  function toggle(option: string) {
    onChange(value.includes(option) ? value.filter((entry) => entry !== option) : [...value, option]);
  }

  const summary = value.length === 0 ? allLabel : value.length <= 2 ? value.join(", ") : `${value.length} selected`;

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
          role="listbox"
          aria-multiselectable="true"
          aria-label={ariaLabel}
          onClick={(event) => event.preventDefault()}
          style={{
            position: "fixed",
            top: position.top,
            left: position.left,
            minWidth: Math.max(position.width, 180),
            maxHeight: 280,
            overflowY: "auto",
            zIndex: 1000,
            padding: 4,
            borderRadius: 10,
            border: "1px solid var(--border-color, #e1e8e2)",
            background: "var(--card-background, #fff)",
            color: "var(--text-primary, inherit)",
            boxShadow: "0 8px 24px var(--shadow-color, rgba(0,0,0,.15))",
          }}
        >
          {value.length > 0 && (
            <button type="button" onClick={() => onChange([])} style={optionStyle(false)}>
              <span style={{ fontWeight: 600 }}>Clear selection ({allLabel})</span>
            </button>
          )}
          {options.map((option) => {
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
      )}
    </div>
  );
}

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
