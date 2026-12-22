import { useCallback, useSyncExternalStore } from "react";

/**
 * One application-level master key (the database connection vault passphrase).
 *
 * Every screen that needs it (Data Manager, Documents / Personal documents / hosting storage, Family, Vehicles,
 * Bank analytics, Saved profile usage, Database manager) reads it from here, so it is asked for once. It lives in
 * this tab's session storage; "Keep me connected on this device" additionally keeps one copy in local storage.
 * Locking or signing out clears it everywhere at once.
 */
const SESSION_KEY = "myfinance-tracker.master-key";
const DEVICE_KEY = "myfinance-tracker.master-key.remembered";
const CHANGE_EVENT = "myfinance-tracker:master-key-changed";

/** Per-screen copies used before the master key existed. They are migrated once, then removed. */
const LEGACY_SESSION_KEYS = [
  "myfinance-tracker.document-modules-profile-passphrase",
  "myfinance-tracker.family-profile-passphrase",
  "myfinance-tracker.vehicles-profile-passphrase",
];
const LEGACY_DEVICE_KEYS = [
  "myfinance-tracker.document-modules-profile-passphrase.remembered",
  "myfinance-tracker.family-profile-passphrase.remembered",
  "mft.bankAnalytics.pass",
];

export interface MasterKeyState {
  value: string | null;
  /** True when a copy is also kept on this device (local storage), so it survives closing the tab. */
  remembered: boolean;
}

type StorageName = "sessionStorage" | "localStorage";

function read(storage: StorageName, key: string): string | null {
  try {
    return window[storage].getItem(key);
  } catch {
    return null;
  }
}

function write(storage: StorageName, key: string, value: string | null): boolean {
  try {
    if (value === null) window[storage].removeItem(key);
    else window[storage].setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function announce() {
  try {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch { /* no window */ }
}

function removeLegacyCopies(): boolean {
  let ok = true;
  for (const key of LEGACY_SESSION_KEYS) ok = write("sessionStorage", key, null) && ok;
  for (const key of LEGACY_DEVICE_KEYS) ok = write("localStorage", key, null) && ok;
  return ok;
}

function readLegacy(): MasterKeyState {
  for (const key of LEGACY_SESSION_KEYS) {
    const value = read("sessionStorage", key);
    if (value) return { value, remembered: LEGACY_DEVICE_KEYS.some((deviceKey) => read("localStorage", deviceKey) === value) };
  }
  for (const key of LEGACY_DEVICE_KEYS) {
    const value = read("localStorage", key);
    if (value) return { value, remembered: true };
  }
  return { value: null, remembered: false };
}

export function readMasterKey(): MasterKeyState {
  const session = read("sessionStorage", SESSION_KEY);
  const device = read("localStorage", DEVICE_KEY);
  const value = session || device;
  if (value) return { value, remembered: Boolean(device) };
  const legacy = readLegacy();
  if (legacy.value) {
    // Migrate once so the old per-screen copies disappear.
    saveMasterKey(legacy.value, legacy.remembered);
    return legacy;
  }
  return { value: null, remembered: false };
}

/** Saves the master key for this tab and, when `rememberOnDevice` is true, on this device too. */
export function saveMasterKey(value: string, rememberOnDevice: boolean): boolean {
  let ok = write("sessionStorage", SESSION_KEY, value);
  ok = write("localStorage", DEVICE_KEY, rememberOnDevice ? value : null) && ok;
  removeLegacyCopies();
  announce();
  return ok;
}

/** Forgets the device copy only (the key stays available for this tab session). */
export function forgetMasterKeyOnDevice(): boolean {
  const ok = write("localStorage", DEVICE_KEY, null) && removeLegacyDeviceCopies();
  announce();
  return ok;
}

function removeLegacyDeviceCopies(): boolean {
  let ok = true;
  for (const key of LEGACY_DEVICE_KEYS) ok = write("localStorage", key, null) && ok;
  return ok;
}

/** Locks everything: clears the master key (and any legacy copies) from this tab and this device. */
export function clearMasterKey(): boolean {
  let ok = write("sessionStorage", SESSION_KEY, null);
  ok = write("localStorage", DEVICE_KEY, null) && ok;
  ok = removeLegacyCopies() && ok;
  announce();
  return ok;
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function snapshot(): string {
  const state = readMasterKey();
  return `${state.remembered ? "1" : "0"}${state.value ?? ""}`;
}

/** React hook: the current master key, kept in sync across screens and tabs. */
export function useMasterKey() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "0");
  const remembered = raw.startsWith("1");
  const key = raw.length > 1 ? raw.slice(1) : null;
  const save = useCallback((value: string, rememberOnDevice?: boolean) =>
    saveMasterKey(value, rememberOnDevice ?? readMasterKey().remembered), []);
  return { key, remembered, save, clear: clearMasterKey, forgetOnDevice: forgetMasterKeyOnDevice };
}
