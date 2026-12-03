import type { FamilyMember, FamilyRelationshipLink } from "../types";
import { validateData } from "./data";

export interface FamilyDatabaseData {
  members: FamilyMember[];
  relationships: FamilyRelationshipLink[];
}

async function request(
  action: "load" | "save",
  profileId: string,
  passphrase: string,
  data?: FamilyDatabaseData,
): Promise<unknown> {
  const response = await fetch("/api/database", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: action === "load" ? "profile-family-data-load" : "profile-family-data-save",
      profileId,
      passphrase,
      ...data,
    }),
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.ok) {
    let message = `Family database request failed (${response.status}).`;
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "error" in body &&
        typeof body.error === "string") {
        message = body.error;
      }
    } catch {
      // Keep the HTTP status when the server does not return JSON.
    }
    throw new Error(message);
  }
  return response.json();
}

export async function loadFamilyDatabaseData(
  profileId: string,
  passphrase: string,
): Promise<FamilyDatabaseData> {
  const payload = await request("load", profileId, passphrase);
  if (typeof payload !== "object" || payload === null ||
    !("members" in payload) || !Array.isArray(payload.members) ||
    !("relationships" in payload) || !Array.isArray(payload.relationships)) {
    throw new Error("The Family database returned an invalid response.");
  }
  const data = {
    version: 1,
    items: [],
    purchases: [],
    trips: [],
    familyMembers: payload.members,
    familyRelationships: payload.relationships,
  };
  if (!validateData(data)) {
    throw new Error("The Family database returned invalid members or relationship links.");
  }
  return {
    members: data.familyMembers ?? [],
    relationships: data.familyRelationships ?? [],
  };
}

export async function saveFamilyDatabaseData(
  profileId: string,
  passphrase: string,
  data: FamilyDatabaseData,
): Promise<void> {
  const payload = await request("save", profileId, passphrase, data);
  if (typeof payload !== "object" || payload === null ||
    !("saved" in payload) || payload.saved !== true) {
    throw new Error("The Family database did not confirm the save.");
  }
}
