import { useEffect, useRef } from "react";
import { loadSavedProfileVehicleData, type VehicleProfileData } from "../lib/databaseApi";
import { loadDatabaseConnectionVault } from "../lib/databaseConnectionsApi";
import { readMasterKey } from "../lib/masterKey";
import { decryptDatabaseConnectionProfiles } from "../lib/databaseConnectionProfiles";

/** Quietly loads the Vehicles profile (fuel, services, expenses) for the Dashboard when a master key is remembered. Nothing is copied. */
export function VehicleDataBackgroundLoader({ loaded, onData }: { loaded: boolean; onData: (data: VehicleProfileData) => void }) {
  const attempted = useRef(false);
  useEffect(() => {
    if (loaded || attempted.current) return;
    const key = readMasterKey().value;
    if (!key) return;
    attempted.current = true;
    void (async () => {
      try {
        const vault = await loadDatabaseConnectionVault();
        if (!vault) return;
        const assigned = (await decryptDatabaseConnectionProfiles(vault, key)).filter((profile) => profile.modules.some((module) => module.trim().toLocaleLowerCase() === "vehicles"));
        if (!assigned.length) return;
        onData(await loadSavedProfileVehicleData(assigned[0].id, key));
      } catch {
        // The Vehicles screen keeps its own unlock flow.
      }
    })();
  }, [loaded, onData]);
  return null;
}
