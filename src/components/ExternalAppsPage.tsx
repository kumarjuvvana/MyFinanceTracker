import { useEffect, useMemo, useState, type CSSProperties, type DragEvent, type FormEvent } from "react";
import {
  AppWindow, Archive, ArchiveRestore, Banknote, BookOpen, Briefcase, CalendarDays, Car,
  Check, Code2, Copy, Database, Eye, FileText, GraduationCap, Grid2X2, GripVertical, Heart, LayoutDashboard, Link2, List, Mail, Monitor,
  Pencil, Plus, Search, Settings2, ShoppingBag, Sparkles, Star, Trash2, X,
  type LucideIcon,
} from "lucide-react";
import { Button, Card, EmptyState, Field, Input, LinkifiedText, Modal } from "./ui";
import { createId, isSafeHttpUrl } from "../lib/data";
import {
  DEFAULT_EXTERNAL_APP_CATEGORIES, MAX_EXTERNAL_APP_FIELDS, MAX_EXTERNAL_APPS, type ExternalAppField, type ExternalAppLink, type ExternalAppTitleFontFamily,
} from "../types";

const DEFAULT_BACKGROUND = "#dcebdd";
const TITLE_FONT_SIZES = [14, 16, 18, 20, 22, 24, 28, 32] as const;
const TITLE_FONT_FAMILIES = [
  { value: "system", label: "System" },
  { value: "dm-sans", label: "DM Sans" },
  { value: "serif", label: "Serif" },
  { value: "mono", label: "Monospace" },
  { value: "rounded", label: "Rounded" },
  { value: "arial", label: "Arial" },
  { value: "verdana", label: "Verdana" },
  { value: "tahoma", label: "Tahoma" },
  { value: "trebuchet", label: "Trebuchet MS" },
  { value: "times", label: "Times New Roman" },
  { value: "consolas", label: "Consolas" },
  { value: "impact", label: "Impact" },
] as const;
const TITLE_FONT_CSS: Record<ExternalAppTitleFontFamily, string> = {
  system: "system-ui, sans-serif",
  "dm-sans": '"DM Sans", Arial, sans-serif',
  serif: "Georgia, serif",
  mono: '"Courier New", monospace',
  rounded: '"Trebuchet MS", Arial, sans-serif',
  arial: "Arial, Helvetica, sans-serif",
  verdana: "Verdana, Geneva, sans-serif",
  tahoma: "Tahoma, Geneva, sans-serif",
  trebuchet: '"Trebuchet MS", Arial, sans-serif',
  times: '"Times New Roman", Times, serif',
  consolas: 'Consolas, "Courier New", monospace',
  impact: 'Impact, "Arial Narrow", sans-serif',
};
const PAGE_SIZE = 12;
const ICONS: Record<string, LucideIcon> = {
  AppWindow, Banknote, BookOpen, Briefcase, CalendarDays, Car, Code2, Database, FileText,
  GraduationCap, Heart, LayoutDashboard, Link2, Mail, Monitor, ShoppingBag, Sparkles, Settings2,
};
const CATEGORY_ICONS: Record<string, string> = {
  Personal: "Heart",
  Finance: "Banknote",
  Development: "Code2",
  "Vehicle Management": "Car",
  "Education & Career": "GraduationCap",
  Productivity: "CalendarDays",
  Other: "AppWindow",
};
type HubFilter = "all" | "favorites" | "recent" | "categories" | "archived";
const HUB_FILTERS: { id: HubFilter; label: string }[] = [
  { id: "all", label: "All Apps" },
  { id: "favorites", label: "Favorites" },
  { id: "recent", label: "Recently Used" },
  { id: "categories", label: "Categories" },
  { id: "archived", label: "Archived" },
];

function getAppCategory(app: Pick<ExternalAppLink, "name" | "url" | "category">) {
  if (app.category) return app.category;
  const identity = `${app.name} ${app.url}`.toLocaleLowerCase();
  if (/\\b(car|vehicle|automotive|garage|fuel|fleet|transport)\\b/.test(identity)) return "Vehicle Management";
  if (/\\b(school|college|course|education|learning|student|training|university)\\b/.test(identity)) return "Education & Career";
  if (/\\b(github|gitlab|vercel|lovable|supabase|developer|development|code|database|api)\\b/.test(identity)) return "Development";
  if (/\\b(bank|finance|money|payment|stock|invest|expense|account|budget|bill)\\b/.test(identity)) return "Finance";
  if (/\\b(calendar|task|project|notion|workspace|drive|mail|document|office)\\b/.test(identity)) return "Productivity";
  if (/\\b(personal|health|fitness|family|wellness)\\b/.test(identity)) return "Personal";
  return "Other";
}
