import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { File } from "expo-file-system";
import { defaultDatabaseDirectory, openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import { drizzle, type ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite";
import { migrate } from "drizzle-orm/expo-sqlite/migrator";

import migrations from "../../../../drizzle/migrations";
import * as schema from "./schema";

const DATABASE_NAME = "qarzdaftar.db";
const KEY_STORAGE_KEY = "offline_database_key_v1";

export type OfflineDatabase = ExpoSQLiteDatabase<typeof schema>;

/**
 * The key the database is encrypted with (SQLCipher): random, made once per
 * install and kept in the device's secure store, never in the database's
 * folder. Hex, for SQLCipher's raw-key form.
 */
async function getDatabaseKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_STORAGE_KEY);
  if (existing && /^[0-9a-f]{64}$/.test(existing)) return existing;
  const bytes = Crypto.getRandomBytes(32);
  const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  await SecureStore.setItemAsync(KEY_STORAGE_KEY, key, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  return key;
}

async function open(key: string): Promise<{ raw: SQLiteDatabase; db: OfflineDatabase }> {
  const raw = await openDatabaseAsync(DATABASE_NAME);
  try {
    // Before anything else touches the file.
    await raw.execAsync(`PRAGMA key = "x'${key}'"`);
    // Reading the schema fails here, not later, when the key is wrong.
    await raw.execAsync("SELECT count(*) FROM sqlite_master;");
    await raw.execAsync("PRAGMA journal_mode = WAL;");
    const db = drizzle(raw, { schema });
    await migrate(db, migrations);
    return { raw, db };
  } catch (error) {
    await raw.closeAsync().catch(() => undefined);
    throw error;
  }
}

/**
 * Moves a database that cannot be opened out of the way, never deleting it:
 * besides the server's copy it holds the queue of writes not yet sent, which
 * exist nowhere else. True when the name is free for a new one.
 */
function setAsideUnreadable(): boolean {
  try {
    const directory = String(defaultDatabaseDirectory);
    const base = directory.startsWith("file://") ? directory : `file://${directory}`;
    const stamp = Date.now();
    for (const suffix of ["", "-wal", "-shm"]) {
      const file = new File(base, `${DATABASE_NAME}${suffix}`);
      if (file.exists) file.move(new File(base, `qarzdaftar.unreadable-${stamp}.db${suffix}`));
    }
    return true;
  } catch (error) {
    if (__DEV__) console.warn("Offline database could not be set aside", error);
    return false;
  }
}

async function openOrRecreate(): Promise<OfflineDatabase | null> {
  try {
    const key = await getDatabaseKey();
    try {
      return (await open(key)).db;
    } catch (firstError) {
      // Often only busy for a moment (the app was just restarted): once more.
      await new Promise((resolve) => setTimeout(resolve, 300));
      try {
        return (await open(key)).db;
      } catch (error) {
        // Damaged, or written with a key this install no longer has. Kept
        // aside (with any unsent writes in it) and a new one started; if it
        // cannot even be moved, nothing is deleted and the app goes on
        // without its offline copy (writes then say they were not saved).
        if (__DEV__) console.warn("Offline database could not be opened", firstError, error);
        if (!setAsideUnreadable()) return null;
        return (await open(key)).db;
      }
    }
  } catch (error) {
    // Without it the app still works, just without its offline copy.
    if (__DEV__) console.warn("Offline database is unavailable", error);
    return null;
  }
}

let opening: Promise<OfflineDatabase | null> | null = null;

/** The database, opened once; null when the device cannot open it. */
export function getOfflineDatabase(): Promise<OfflineDatabase | null> {
  opening ??= openOrRecreate().then((db) => {
    // A failure is retried on the next call rather than remembered.
    if (!db) opening = null;
    return db;
  });
  return opening;
}
