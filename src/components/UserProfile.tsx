import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Award, Briefcase, Cake, Check, ChevronDown, Compass, Copy, Cat, Eye, Flame, GraduationCap, Heart, Leaf, LogOut, Mail, MapPin, Phone, Pencil, Rocket, ShieldCheck, Smile, Sparkles, Star, UserRound } from "lucide-react";
import { Button, Card, Field, Input, Modal, Select } from "./ui";
import { EMPTY_PROFILE, loadUserProfile, profileDisplayName, saveUserProfile, type UserProfile } from "../lib/userProfileApi";
import { copyToClipboard } from "../lib/keyData";

export const AVATAR_COLORS: Record<string, [string, string]> = {
  emerald: ["#2f8f5b", "#58c08a"], ocean: ["#2b6cb0", "#5aa9e6"], sunset: ["#d9822b", "#f2b25c"], rose: ["#c4558a", "#ef8fb8"],
  violet: ["#6d4fc4", "#a58bec"], teal: ["#1f8a8f", "#53c6c9"], crimson: ["#c5503f", "#f08a78"], slate: ["#4a5a6a", "#8a9bab"],
};

const AVATAR_ICONS: Record<string, { label: string; icon: ReactNode }> = {
  initials: { label: "Initials", icon: null },
  user: { label: "Person", icon: <UserRound /> },
  smile: { label: "Smile", icon: <Smile /> },
  rocket: { label: "Rocket", icon: <Rocket /> },
  leaf: { label: "Leaf", icon: <Leaf /> },
  star: { label: "Star", icon: <Star /> },
  heart: { label: "Heart", icon: <Heart /> },
  flame: { label: "Flame", icon: <Flame /> },
  compass: { label: "Compass", icon: <Compass /> },
  award: { label: "Award", icon: <Award /> },
  briefcase: { label: "Briefcase", icon: <Briefcase /> },
  graduate: { label: "Graduate", icon: <GraduationCap /> },
  cat: { label: "Cat", icon: <Cat /> },
  sparkles: { label: "Sparkles", icon: <Sparkles /> },
};

const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
};

export function UserAvatar({ icon, color, name, size = 36 }: { icon: string; color: string; name: string; size?: number }) {
  const [from, to] = AVATAR_COLORS[color] ?? AVATAR_COLORS.emerald;
  const initials = initialsOf(name);
  const glyph = AVATAR_ICONS[icon]?.icon;
  return <span className="user-avatar" style={{ width: size, height: size, fontSize: size * 0.4, background: `linear-gradient(135deg, ${from}, ${to})` }} aria-hidden="true">
    {icon === "initials" && initials ? initials : glyph ?? <UserRound />}
  </span>;
}

export function useUserProfile(enabled: boolean) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setError("");
    loadUserProfile()
      .then((value) => { if (!cancelled) setProfile(value); })
      .catch((caught: unknown) => { if (!cancelled) setError(caught instanceof Error ? caught.message : "The profile could not be loaded."); })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [enabled]);

  const save = useCallback(async (next: UserProfile) => {
    const saved = await saveUserProfile(next);
    setProfile(saved);
    return saved;
  }, []);

  return { profile, loaded, error, save };
}

function ProfileDetailsModal({ profile, onClose }: { profile: UserProfile; onClose: () => void }) {
  const [copiedField, setCopiedField] = useState("");
  const [copyError, setCopyError] = useState("");
  const copyTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
  }, []);

  const address = [profile.addressLine, profile.city, profile.state, profile.postalCode, profile.country].filter(Boolean).join(", ");
  const details: [string, string][] = [
    ["Full name", profile.fullName],
    ["Display name", profile.displayName],
    ["Username / login ID", profile.username],
    ["Login email", profile.email],
    ["Recovery email", profile.recoveryEmail],
    ["Mobile number", profile.mobileNumber],
    ["Alternate mobile", profile.alternateMobile],
    ["Date of birth", profile.dateOfBirth],
    ["Gender", profile.gender],
    ["Job title", profile.jobTitle],
    ["Organisation", profile.organization],
    ["PAN", profile.panNumber],
    ["Aadhaar", profile.aadhaarNumber],
    ["Voter ID", profile.voterIdNumber],
    ["Driving licence", profile.drivingLicenceNumber],
    ["Time zone", profile.timezone],
    ["Preferred language", profile.language],
    ["Emergency contact name", profile.emergencyContactName],
    ["Emergency contact phone", profile.emergencyContactPhone],
    ["About me", profile.bio],
  ];

  async function copyDetail(key: string, value: string) {
    if (!value) return;
    setCopyError("");
    try {
      await copyToClipboard(value);
      setCopiedField(key);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedField(""), 1500);
    } catch {
      setCopyError("Could not copy the selected profile detail.");
    }
  }

  function detailRow(label: string, value: string) {
    const key = label.toLowerCase();
    return <div className="user-profile-detail-row" key={key}>
      <div><span>{label}</span><strong>{value || "Not added"}</strong></div>
      <Button type="button" variant="outline" size="sm" disabled={!value} aria-label={`Copy ${label}`} onClick={() => void copyDetail(key, value)}>
        {copiedField === key ? <Check size={14} /> : <Copy size={14} />}{copiedField === key ? "Copied" : "Copy"}
      </Button>
    </div>;
  }

  return <Modal title="Identity & address details" onClose={onClose} wide className="user-profile-details-modal">
    <p className="section-description">Profile details are available from the account menu on every screen.</p>
    <div className="user-profile-detail-list">
      {detailRow("Address", address)}
      {details.map(([label, value]) => detailRow(label, value))}
    </div>
    {copyError && <p className="user-profile-copy-error" role="alert">{copyError}</p>}
    <p className="user-profile-copy-status" role="status">{copiedField ? "Copied to clipboard." : ""}</p>
  </Modal>;
}

export function ProfileMenu({ profile, onOpenProfile, onSignOut }: { profile: UserProfile | null; onOpenProfile: () => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const name = profileDisplayName(profile);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const avatar = <UserAvatar icon={profile?.avatarIcon ?? "initials"} color={profile?.avatarColor ?? "emerald"} name={name} size={32} />;
  return <div className="profile-menu" ref={root}>
    <button type="button" className="profile-trigger" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen((value) => !value)}>
      {avatar}<span className="profile-trigger-name">{name || "Profile"}</span><ChevronDown size={13} />
    </button>
    {open && <div className="profile-popover" role="menu">
      <div className="profile-popover-head">
        <UserAvatar icon={profile?.avatarIcon ?? "initials"} color={profile?.avatarColor ?? "emerald"} name={name} size={52} />
        <div><strong>{name || "Set up your profile"}</strong>{profile?.username && <span>@{profile.username}</span>}{profile?.jobTitle && <span>{profile.jobTitle}{profile.organization ? ` · ${profile.organization}` : ""}</span>}</div>
      </div>
      {profile && (profile.email || profile.mobileNumber) && <ul className="profile-popover-info">
        {profile.email && <li><Mail size={13} />{profile.email}</li>}
        {profile.mobileNumber && <li><Phone size={13} />{profile.mobileNumber}</li>}
        {(profile.city || profile.country) && <li><MapPin size={13} />{[profile.city, profile.country].filter(Boolean).join(", ")}</li>}
      </ul>}
      {profile && <button type="button" role="menuitem" className="profile-popover-item" onClick={() => { setOpen(false); setDetailsOpen(true); }}><Eye size={14} />View identity & address</button>}
      <button type="button" role="menuitem" className="profile-popover-item" onClick={() => { setOpen(false); onOpenProfile(); }}><Pencil size={14} />{profile ? "View & edit profile" : "Add profile details"}</button>
      <button type="button" role="menuitem" className="profile-popover-item is-danger" onClick={() => { setOpen(false); onSignOut(); }}><LogOut size={14} />Sign out</button>
    </div>}
    {detailsOpen && profile && <ProfileDetailsModal profile={profile} onClose={() => setDetailsOpen(false)} />}
  </div>;
}

const GENDERS = ["", "Female", "Male", "Non-binary", "Prefer not to say"];
const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Paris", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];

export function UserProfileForm({ state, onSignOut }: { state: ReturnType<typeof useUserProfile>; onSignOut: () => void }) {
  const { profile, loaded, error, save } = state;
  const [draft, setDraft] = useState<UserProfile>(EMPTY_PROFILE);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");

  useEffect(() => { setDraft(profile ?? EMPTY_PROFILE); }, [profile]);

  const set = (patch: Partial<UserProfile>) => { setMessage(""); setDraft((current) => ({ ...current, ...patch })); };
  const text = (key: keyof UserProfile, label: string, extra: { type?: string; placeholder?: string; autoComplete?: string; autoCapitalize?: string; max?: number } = {}) =>
    <Field label={label}><Input type={extra.type ?? "text"} aria-label={label} autoComplete={extra.autoComplete} autoCapitalize={extra.autoCapitalize} placeholder={extra.placeholder} maxLength={extra.max} value={String(draft[key] ?? "")} onChange={(event) => set({ [key]: event.target.value } as Partial<UserProfile>)} /></Field>;
  const name = profileDisplayName(draft);
  const emailOk = draft.email === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(draft.email.trim());
  const recoveryOk = draft.recoveryEmail === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(draft.recoveryEmail.trim());
  const phoneOk = (value: string) => value === "" || /^[+0-9][0-9 ()-]{5,24}$/.test(value.trim());
  const valid = emailOk && recoveryOk && phoneOk(draft.mobileNumber) && phoneOk(draft.alternateMobile) && phoneOk(draft.emergencyContactPhone) && Boolean(draft.fullName.trim() || draft.displayName.trim() || draft.username.trim());

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setFailure("");
    try {
      await save(draft);
      setMessage("Profile saved.");
    } catch (caught) {
      setFailure(caught instanceof Error ? caught.message : "The profile could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (!loaded && !error) return <Card><p className="section-description">Loading your profile…</p></Card>;

  return <form className="user-profile-page" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
    {(error || failure) && <div className="alert alert-error" role="alert">{failure || error}</div>}
    <Card className="user-profile-hero">
      <UserAvatar icon={draft.avatarIcon} color={draft.avatarColor} name={name} size={84} />
      <div className="user-profile-hero-text">
        <h2>{name || "Your profile"}</h2>
        {draft.username && <span>@{draft.username}</span>}
        <p>{[draft.jobTitle, draft.organization].filter(Boolean).join(" · ") || "Add your details below. They appear in the account menu at the top right."}</p>
        <div className="user-profile-hero-chips">
          {draft.email && <span><Mail size={12} />{draft.email}</span>}
          {draft.mobileNumber && <span><Phone size={12} />{draft.mobileNumber}</span>}
          {draft.dateOfBirth && <span><Cake size={12} />{new Date(`${draft.dateOfBirth}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span>}
        </div>
      </div>
    </Card>

    <Card className="user-profile-section">
      <h3>Profile picture</h3>
      <p className="section-description">Pick an icon and a colour. “Initials” uses the first letters of your name.</p>
      <div className="avatar-picker" role="radiogroup" aria-label="Avatar icon">
        {Object.entries(AVATAR_ICONS).map(([key, { label }]) => <button type="button" key={key} role="radio" aria-checked={draft.avatarIcon === key} aria-label={label} title={label} className={`avatar-option${draft.avatarIcon === key ? " is-selected" : ""}`} onClick={() => set({ avatarIcon: key })}>
          <UserAvatar icon={key} color={draft.avatarColor} name={name || "You"} size={40} />
        </button>)}
      </div>
      <div className="avatar-swatches" role="radiogroup" aria-label="Avatar colour">
        {Object.entries(AVATAR_COLORS).map(([key, [from, to]]) => <button type="button" key={key} role="radio" aria-checked={draft.avatarColor === key} aria-label={key} title={key} className={`avatar-swatch${draft.avatarColor === key ? " is-selected" : ""}`} style={{ background: `linear-gradient(135deg, ${from}, ${to})` }} onClick={() => set({ avatarColor: key })}>{draft.avatarColor === key && <Check size={14} />}</button>)}
      </div>
    </Card>

    <Card className="user-profile-section">
      <h3>Personal details</h3>
      <div className="user-profile-grid">
        {text("fullName", "Full name", { autoComplete: "name", max: 120 })}
        {text("displayName", "Display name", { placeholder: "Shown in the menu", max: 60 })}
        {text("dateOfBirth", "Date of birth", { type: "date" })}
        <Field label="Gender"><Select aria-label="Gender" value={draft.gender} onChange={(event) => set({ gender: event.target.value })}>{GENDERS.map((value) => <option key={value} value={value}>{value || "Not specified"}</option>)}</Select></Field>
        {text("jobTitle", "Job title", { max: 120 })}
        {text("organization", "Organisation", { max: 160 })}
      </div>
    </Card>

    <Card className="user-profile-section">
      <h3><ShieldCheck size={15} />Login information</h3>
      <p className="section-description">How you identify yourself on this account. Your access password is never stored in your profile; change it in the server settings.</p>
      <div className="user-profile-grid">
        {text("username", "Username / login ID", { autoComplete: "username", max: 60 })}
        {text("email", "Login email", { type: "email", autoComplete: "email", max: 200 })}
        {text("recoveryEmail", "Recovery email", { type: "email", max: 200 })}
        {text("mobileNumber", "Mobile number", { type: "tel", autoComplete: "tel", placeholder: "+91 98765 43210", max: 25 })}
        {text("alternateMobile", "Alternate mobile", { type: "tel", max: 25 })}
      </div>
      {!emailOk && <p className="user-profile-hint is-error">Enter a valid login email.</p>}
      {!recoveryOk && <p className="user-profile-hint is-error">Enter a valid recovery email.</p>}
      {(!phoneOk(draft.mobileNumber) || !phoneOk(draft.alternateMobile)) && <p className="user-profile-hint is-error">Phone numbers can contain digits, spaces, + ( ) and -.</p>}
    </Card>

    <Card className="user-profile-section">
      <h3><MapPin size={15} />Address & preferences</h3>
      <div className="user-profile-grid">
        <div className="user-profile-wide">{text("addressLine", "Address", { autoComplete: "street-address", max: 300 })}</div>
        {text("city", "City", { max: 100 })}
        {text("state", "State / region", { max: 100 })}
        {text("country", "Country", { max: 100 })}
        {text("postalCode", "Postal code", { max: 20 })}
        <Field label="Time zone"><Select aria-label="Time zone" value={draft.timezone} onChange={(event) => set({ timezone: event.target.value })}>{[...new Set([draft.timezone, ...TIMEZONES])].map((zone) => <option key={zone}>{zone}</option>)}</Select></Field>
        {text("language", "Preferred language", { max: 60 })}
      </div>
    </Card>

    <Card className="user-profile-section">
      <h3><ShieldCheck size={15} />Identity documents</h3>
      <p className="section-description">These values are saved with your profile without application-level encryption. Only add details you are comfortable storing in the profile database; they are not shown in the account menu.</p>
      <div className="user-profile-grid">
        {text("panNumber", "PAN number", { autoCapitalize: "characters", autoComplete: "off", max: 10 })}
        {text("aadhaarNumber", "Aadhaar number", { autoComplete: "off", max: 20 })}
        {text("voterIdNumber", "Voter ID number", { autoCapitalize: "characters", autoComplete: "off", max: 24 })}
        {text("drivingLicenceNumber", "Driving licence number", { autoCapitalize: "characters", autoComplete: "off", max: 32 })}
      </div>
    </Card>

    <Card className="user-profile-section">
      <h3>Emergency contact & about you</h3>
      <div className="user-profile-grid">
        {text("emergencyContactName", "Emergency contact name", { max: 120 })}
        {text("emergencyContactPhone", "Emergency contact phone", { type: "tel", max: 25 })}
        <div className="user-profile-wide"><Field label="About me"><textarea className="field textarea" rows={3} maxLength={1000} aria-label="About me" value={draft.bio} onChange={(event) => set({ bio: event.target.value })} /></Field></div>
      </div>
    </Card>

    <div className="user-profile-actions">
      <span className="user-profile-saved" role="status">{message}</span>
      <Button type="button" variant="outline" onClick={onSignOut}><LogOut size={14} />Sign out</Button>
      <Button type="submit" disabled={!valid || busy}><Check size={14} />{busy ? "Saving…" : "Save profile"}</Button>
    </div>
  </form>;
}

