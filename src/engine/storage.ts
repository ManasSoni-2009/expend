import type { TabAppState } from '../types/ledger';
import { createEmptyState } from './defaults';
import { formatCurrency } from './currency';

const STORAGE_KEY = 'expend_ledger_state_v1';
const LEGACY_STORAGE_KEY = 'tab_ledger_state_v1';
const DB_NAME = 'expend_ledger_db';
const LEGACY_DB_NAME = 'tab_ledger_db';
const STORE_NAME = 'kv';
const IDB_KEY = 'state';

function isValidState(candidate: unknown): candidate is TabAppState {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Record<string, unknown>;
  return (
    Array.isArray(obj.friends) &&
    Array.isArray(obj.expenses) &&
    Array.isArray(obj.settlements) &&
    typeof obj.settings === 'object' &&
    obj.settings !== null
  );
}

export function loadInitialStateSync(): TabAppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidState(parsed)) {
        return parsed;
      }
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const parsed: unknown = JSON.parse(legacyRaw);
      if (isValidState(parsed)) {
        window.localStorage.setItem(STORAGE_KEY, legacyRaw);
        return parsed;
      }
    }
  } catch {
    // Fallback to clean empty state if storage is unavailable or corrupted
  }
  return createEmptyState();
}

function openIDB(dbName = DB_NAME): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readStateFromIDB(dbName: string): Promise<TabAppState | null> {
  const db = await openIDB(dbName);
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(IDB_KEY);
      getReq.onsuccess = () => {
        const val = getReq.result;
        db.close();
        if (isValidState(val)) resolve(val);
        else resolve(null);
      };
      getReq.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function hydrateFromIndexedDB(): Promise<TabAppState | null> {
  const current = await readStateFromIDB(DB_NAME);
  if (current) return current;
  return readStateFromIDB(LEGACY_DB_NAME);
}

let pendingPersistTimer: number | null = null;
let pendingPersistSnapshot: TabAppState | null = null;
let persistLifecycleRegistered = false;

export function persistState(state: TabAppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }

  void openIDB().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(state, IDB_KEY);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
    }
  });
}

/** Flush any deferred state snapshot immediately before page unload/hide. */
export function flushPendingPersist(): void {
  if (pendingPersistTimer !== null) {
    window.clearTimeout(pendingPersistTimer);
    pendingPersistTimer = null;
  }
  if (pendingPersistSnapshot) {
    const snapshot = pendingPersistSnapshot;
    pendingPersistSnapshot = null;
    persistState(snapshot);
  }
}

/** Coalesce and defer storage serialization off active 120Hz UI animation frames. */
export function schedulePersistState(state: TabAppState): void {
  pendingPersistSnapshot = state;
  if (!persistLifecycleRegistered && typeof window !== 'undefined') {
    persistLifecycleRegistered = true;
    window.addEventListener('pagehide', flushPendingPersist);
    window.addEventListener('beforeunload', flushPendingPersist);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPendingPersist();
      }
    });
  }
  if (pendingPersistTimer !== null) {
    window.clearTimeout(pendingPersistTimer);
  }
  pendingPersistTimer = window.setTimeout(() => {
    pendingPersistTimer = null;
    flushPendingPersist();
  }, 120);
}

export function exportStateAsJSON(state: TabAppState): string {
  return JSON.stringify(
    {
      app: 'expend',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      state,
    },
    null,
    2,
  );
}

export function parseImportedJSON(raw: string): TabAppState | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (isValidState(parsed)) return parsed;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'state' in parsed &&
      isValidState((parsed as { state: unknown }).state)
    ) {
      return (parsed as { state: TabAppState }).state;
    }
    return null;
  } catch {
    return null;
  }
}

export function exportExpensesAsCSV(state: TabAppState): string {
  const friendMap = new Map(state.friends.map((f) => [f.id, f.name]));
  const escapeCSV = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const rows: string[] = [
    ['Date', 'Kind', 'Type', 'Title', 'Category', 'Total Bill', 'My Share', 'Details'].join(','),
  ];

  for (const exp of state.expenses) {
    let details = 'Solo';
    if (exp.type === 'friend_paid') {
      const payer = exp.paidByFriendId ? friendMap.get(exp.paidByFriendId) ?? 'Friend' : 'Friend';
      if (exp.splits.length > 0) {
        const others = exp.splits
          .map(
            (s) =>
              `${friendMap.get(s.friendId) ?? 'Friend'}: ${formatCurrency(s.amount, state.settings.currency)}`,
          )
          .join(' | ');
        details = `Paid by ${payer} (${others})`;
      } else {
        details = `Paid by ${payer}`;
      }
    } else if (exp.type === 'i_paid') {
      details = exp.splits
        .map((s) => `${friendMap.get(s.friendId) ?? 'Friend'}: ${formatCurrency(s.amount, state.settings.currency)}`)
        .join(' | ');
    }
    rows.push(
      [
        exp.dateISO,
        'Expense',
        exp.type,
        escapeCSV(exp.title),
        exp.category,
        String(exp.totalAmount),
        String(exp.myShare),
        escapeCSV(details),
      ].join(','),
    );
  }

  for (const stl of state.settlements) {
    const name = friendMap.get(stl.friendId) ?? 'Friend';
    const toName = stl.toFriendId ? friendMap.get(stl.toFriendId) ?? 'Friend' : 'Friend';
    const defaultTitle =
      stl.direction === 'peer_to_peer' ? `${name} paid ${toName}` : `Settlement with ${name}`;
    const detailText =
      stl.direction === 'i_paid_friend'
        ? `You paid ${name}`
        : stl.direction === 'friend_paid_me'
          ? `${name} paid you`
          : `${name} paid ${toName}`;
    rows.push(
      [
        stl.dateISO,
        'Settlement',
        stl.direction,
        escapeCSV(stl.note || defaultTitle),
        'settlement',
        String(stl.amount),
        '0',
        escapeCSV(detailText),
      ].join(','),
    );
  }

  return rows.join('\n');
}
