import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Database, LockKeyhole } from "lucide-react";
import { Button, Card, Field, Input } from "./ui";
import { loadDatabaseConnectionVault } from "../lib/databaseConnectionsApi";
import { decryptDatabaseConnectionProfiles, type DatabaseConnectionProfile } from "../lib/databaseConnectionProfiles";
import { clearMasterKey, readMasterKey, saveMasterKey } from "../lib/masterKey";
import { loadFamilyDatabaseData, saveFamilyDatabaseData, type FamilyDatabaseData } from "../lib/familyDatabaseApi";

const FAMILY_PROFILE_NAME = "kiran-families-manager";
function isFamilyProfile(profile: DatabaseConnectionProfile): boolean {
  const modules = profile.modules.map((module) => module.trim().toLocaleLowerCase());
  return profile.name.trim().toLocaleLowerCase() === FAMILY_PROFILE_NAME &&
    modules.length === 1 && modules[0] === "family";
}

export function FamilyDatabaseGate({
  children,
}: {
  children: (controls: {
    data: FamilyDatabaseData;
    save: (data: FamilyDatabaseData) => Promise<boolean>;
  }) => ReactNode;
}) {
  const [vaultLoading, setVaultLoading] = useState(true);
  const [vault, setVault] = useState<Awaited<ReturnType<typeof loadDatabaseConnectionVault>>>(null);
  const [profileId, setProfileId] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [data, setData] = useState<FamilyDatabaseData | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingSaves, setPendingSaves] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rememberDevice, setRememberDevice] = useState(true);
  const resumeAttempted = useRef(false);
  const persistedFamilyDataRef = useRef<FamilyDatabaseData | null>(null);
  const familySaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const familyConnectionVersionRef = useRef(0);
  const familySaveRevisionRef = useRef(0);

  async function connect(key: string, savedProfiles: DatabaseConnectionProfile[], remember: boolean, rememberOnDevice = false) {
    const assigned = savedProfiles.filter(isFamilyProfile);
    if (assigned.length !== 1) {
      throw new Error(assigned.length === 0
        ? `No saved "${FAMILY_PROFILE_NAME}" profile is assigned exclusively to Family.`
        : `Assign Family to exactly one "${FAMILY_PROFILE_NAME}" profile.`);
    }
    const profile = assigned[0];
    const loaded = await loadFamilyDatabaseData(profile.id, key);
    familyConnectionVersionRef.current += 1;
    familySaveRevisionRef.current += 1;
    persistedFamilyDataRef.current = loaded;
    setPendingSaves(0);
    if (remember && !saveMasterKey(key, rememberOnDevice)) {
      setNotice("Connected, but this browser could not remember the master key.");
    }
    setProfileId(profile.id);
    setPassphrase(key);
    setData(loaded);
  }

  useEffect(() => {
    let active = true;
    void loadDatabaseConnectionVault()
      .then((savedVault) => { if (active) setVault(savedVault); })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load the saved Family database profile.");
      })
      .finally(() => { if (active) setVaultLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (vaultLoading || !vault || resumeAttempted.current) return;
    resumeAttempted.current = true;
    const saved = readMasterKey();
    const savedPassphrase = saved.value;
    if (!savedPassphrase) return;
    setRememberDevice(saved.remembered);
    setLoading(true);
    setPassphrase(savedPassphrase);
    void decryptDatabaseConnectionProfiles(vault, savedPassphrase)
      .then(
        (savedProfiles) => connect(savedPassphrase, savedProfiles, false).catch((caught: unknown) => {
          // The master key is fine (the vault opened); only this module could not connect, so keep the key for the others.
          setPassphrase("");
          setError(caught instanceof Error ? caught.message : "Could not reconnect to the Family database.");
        }),
        (caught: unknown) => {
          // The vault would not open with the saved key, so it is wrong or outdated everywhere.
          clearMasterKey();
          setPassphrase("");
          setError(caught instanceof Error ? caught.message : "Could not reconnect to the Family database.");
        },
      )
      .finally(() => setLoading(false));
  }, [vault, vaultLoading]);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      if (!vault) throw new Error("No saved database connection vault was found.");
      const savedProfiles = await decryptDatabaseConnectionProfiles(vault, passphrase);
      await connect(passphrase, savedProfiles, true, rememberDevice);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not connect to the Family database.");
    } finally {
      setLoading(false);
    }
  }

  async function save(nextData: FamilyDatabaseData): Promise<boolean> {
    if (!profileId || !passphrase) {
      setError("Unlock the Family database profile before saving.");
      return false;
    }
    setError("");
    setNotice("");
    const connectionVersion = familyConnectionVersionRef.current;
    const saveRevision = ++familySaveRevisionRef.current;
    setData(nextData);
    setPendingSaves((current) => current + 1);
    const operation = familySaveQueueRef.current.then(async () => {
      try {
        await saveFamilyDatabaseData(profileId, passphrase, nextData);
        if (connectionVersion === familyConnectionVersionRef.current) {
          persistedFamilyDataRef.current = nextData;
        }
        return true;
      } catch (caught) {
        if (connectionVersion === familyConnectionVersionRef.current &&
          saveRevision === familySaveRevisionRef.current) {
          const persistedData = persistedFamilyDataRef.current;
          setData(persistedData);
          setError(caught instanceof Error ? caught.message : "The Family database update failed.");
        }
        return false;
      } finally {
        if (connectionVersion === familyConnectionVersionRef.current) {
          setPendingSaves((current) => Math.max(0, current - 1));
        }
      }
    });
    familySaveQueueRef.current = operation.then(() => undefined, () => undefined);
    try {
      return await operation;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The Family database update failed.");
      return false;
    }
  }

  function lock() {
    const cleared = clearMasterKey();
    familyConnectionVersionRef.current += 1;
    familySaveRevisionRef.current += 1;
    persistedFamilyDataRef.current = null;
    setPendingSaves(0);
    setProfileId("");
    setPassphrase("");
    setData(null);
    setError(cleared ? "" : "The remembered master key could not be cleared. Close this browser tab to remove it.");
    setNotice("");
  }

  if (data) {
    return <div className="document-modules-profile">
      <div className="document-modules-profile-bar">
        <span className="family-connection-pill"><i aria-hidden="true" /><Database size={13} /> Connected to {FAMILY_PROFILE_NAME}</span>
        {pendingSaves > 0 && <span role="status">Saving Family changes...</span>}
        <Button type="button" size="sm" variant="ghost" onClick={lock}><LockKeyhole size={13} /> Lock all</Button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {children({ data, save })}
    </div>;
  }

  return <Card className="document-modules-connect">
    <div className="card-head">
      <div>
        <h2 className="section-title">Connect Family database</h2>
        <p className="section-description">Unlock the saved kiran-families-manager profile. Family members and relationship links will be read and saved there; other tracker modules remain on their current database.</p>
      </div>
      <Database size={16} />
    </div>
    {vaultLoading || loading
      ? <p className="section-description">{vaultLoading ? "Loading saved Family database profile..." : "Connecting to kiran-families-manager..."}</p>
      : <form className="connector-form" onSubmit={(event) => void unlock(event)}>
        <Field className="full" label="Master key (database connection vault passphrase)">
          <Input type="password" autoComplete="current-password" maxLength={256} required value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)} />
        </Field>
        <label className="full family-remember-option">
          <input type="checkbox" checked={rememberDevice} onChange={(event) => setRememberDevice(event.target.checked)} />
          <span>Keep me connected on this device<small>One master key for Data Manager, Documents, Family, Vehicles and Bank analytics. Use “Lock all” or Sign out to forget it.</small></span>
        </label>
        <div className="full connector-actions">
          <Button type="submit" disabled={!vault || loading}>{loading ? "Connecting..." : "Unlock Family database"}</Button>
        </div>
      </form>}
    {error && <div className="alert alert-error" style={{ marginTop: 12 }} role="alert">{error}</div>}
    {notice && <div className="alert alert-success" style={{ marginTop: 12 }} role="status">{notice}</div>}
    {!vaultLoading && !vault && !error &&
      <p className="section-description">Save a database connection profile assigned exclusively to Family before opening this module.</p>}
  </Card>;
}
