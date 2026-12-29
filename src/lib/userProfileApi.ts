export interface UserProfile {
  fullName: string;
  displayName: string;
  username: string;
  email: string;
  recoveryEmail: string;
  mobileNumber: string;
  alternateMobile: string;
  dateOfBirth: string;
  gender: string;
  jobTitle: string;
  organization: string;
  addressLine: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  panNumber: string;
  aadhaarNumber: string;
  voterIdNumber: string;
  drivingLicenceNumber: string;
  timezone: string;
  language: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  bio: string;
  avatarIcon: string;
  avatarColor: string;
  updatedAt?: string;
}

export const EMPTY_PROFILE: UserProfile = {
  fullName: "", displayName: "", username: "", email: "", recoveryEmail: "", mobileNumber: "", alternateMobile: "", dateOfBirth: "",
  gender: "", jobTitle: "", organization: "", addressLine: "", city: "", state: "", country: "", postalCode: "",
  panNumber: "", aadhaarNumber: "", voterIdNumber: "", drivingLicenceNumber: "",
  timezone: "Asia/Kolkata", language: "", emergencyContactName: "", emergencyContactPhone: "", bio: "", avatarIcon: "initials", avatarColor: "emerald",
};

async function request(init?: RequestInit): Promise<UserProfile | null> {
  const response = await fetch("/api/user-profile", {
    ...init,
    headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    credentials: "same-origin",
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON error bodies fall back to the status message below.
  }
  if (!response.ok) {
    throw new Error(typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
      ? body.error : `The profile request failed (${response.status}).`);
  }
  if (typeof body !== "object" || body === null || !("profile" in body)) throw new Error("The server returned an invalid profile.");
  const profile = (body as { profile: unknown }).profile;
  return profile && typeof profile === "object" ? { ...EMPTY_PROFILE, ...(profile as Partial<UserProfile>) } : null;
}

export const loadUserProfile = () => request();
export const saveUserProfile = (profile: UserProfile) => request({ method: "PUT", body: JSON.stringify(profile) });

export function profileDisplayName(profile: UserProfile | null): string {
  return profile?.displayName.trim() || profile?.fullName.trim() || profile?.username.trim() || "";
}
