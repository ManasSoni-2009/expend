import type { Expense, Settlement, TabAppState } from '../types/ledger';
import { createEmptyState } from './defaults';
import { formatCurrency } from './currency';
import { CURRENT_SCHEMA_VERSION, migrateStateV1ToV2 } from './migrations';
import { getActiveExpenses, getActiveFriends, getActiveSettlements } from './auditTrail';

const STORAGE_KEY_V2 = 'expend_ledger_state_v2';
const STORAGE_KEY_V1 = 'expend_ledger_state_v1';
const LEGACY_STORAGE_KEY = 'tab_ledger_state_v1';
const DB_NAME = 'expend_ledger_db';
const LEGACY_DB_NAME = 'tab_ledger_db';
const STORE_NAME = 'kv';
const IDB_KEY_V2 = 'state_v2';
const IDB_KEY_V1 = 'state';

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
    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed: unknown = JSON.parse(rawV2);
      if (isValidState(parsed)) {
        return migrateStateV1ToV2(parsed);
      }
    }
    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsed: unknown = JSON.parse(rawV1);
      if (isValidState(parsed)) {
        const migrated = migrateStateV1ToV2(parsed);
        // Preserve raw v1 key untouched as an immutable rollback backup.
        window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(migrated));
        return migrated;
      }
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const parsed: unknown = JSON.parse(legacyRaw);
      if (isValidState(parsed)) {
        const migrated = migrateStateV1ToV2(parsed);
        window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(migrated));
        return migrated;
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

async function readStateFromIDB(dbName: string, key: string): Promise<TabAppState | null> {
  const db = await openIDB(dbName);
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        const val = getReq.result;
        db.close();
        // Always normalize + migrate on IDB hydration (fixes v1.1.9 raw return bug)
        if (isValidState(val)) resolve(migrateStateV1ToV2(val));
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
  const v2 = await readStateFromIDB(DB_NAME, IDB_KEY_V2);
  if (v2) return v2;
  const v1 = await readStateFromIDB(DB_NAME, IDB_KEY_V1);
  if (v1) return v1;
  return readStateFromIDB(LEGACY_DB_NAME, IDB_KEY_V1);
}

let pendingPersistTimer: number | null = null;
let pendingPersistSnapshot: TabAppState | null = null;
let persistLifecycleRegistered = false;

export function persistState(state: TabAppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }

  void openIDB().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(state, IDB_KEY_V2);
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
      schemaVersion: CURRENT_SCHEMA_VERSION,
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
    if (isValidState(parsed)) return migrateStateV1ToV2(parsed);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'state' in parsed &&
      isValidState((parsed as { state: unknown }).state)
    ) {
      return migrateStateV1ToV2((parsed as { state: TabAppState }).state);
    }
    return null;
  } catch {
    return null;
  }
}

function buildCsvFromRecords(
  state: TabAppState,
  expenses: Expense[],
  settlements: Settlement[],
): string {
  const friendMap = new Map(state.friends.map((f) => [f.id, f.name]));
  const groupMap = new Map((state.groups ?? []).map((g) => [g.id, g.name]));
  const escapeCSV = (val: string) => {
    const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const rows: string[] = [
    [
      'Date',
      'Kind',
      'Type',
      'Title',
      'Category',
      'Group',
      'Total Bill',
      'My Share',
      'Original Currency',
      'Original Amount',
      'Details',
    ].join(','),
  ];

  for (const exp of expenses) {
    let details = 'Solo';
    if (exp.payers && exp.payers.length > 1) {
      const payersText = exp.payers
        .map((p) =>
          `${p.participantId === 'me' ? 'You' : friendMap.get(p.participantId) ?? 'Friend'}: ${formatCurrency(p.amount, state.settings.currency)}`,
        )
        .join(' + ');
      details = `Multi-payer (${payersText})`;
    } else if (exp.type === 'friend_paid') {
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
        .map(
          (s) =>
            `${friendMap.get(s.friendId) ?? 'Friend'}: ${formatCurrency(s.amount, state.settings.currency)}`,
        )
        .join(' | ');
    }
    const groupName = exp.groupId ? groupMap.get(exp.groupId) ?? '' : '';
    rows.push(
      [
        exp.dateISO,
        'Expense',
        exp.type,
        escapeCSV(exp.title),
        exp.category,
        escapeCSV(groupName),
        String(exp.totalAmount),
        String(exp.myShare),
        exp.originalCurrency ?? '',
        exp.originalTotalAmount !== undefined ? String(exp.originalTotalAmount) : '',
        escapeCSV(details),
      ].join(','),
    );
  }

  for (const stl of settlements) {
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
    const groupName = stl.groupId ? groupMap.get(stl.groupId) ?? '' : '';
    rows.push(
      [
        stl.dateISO,
        'Settlement',
        stl.direction,
        escapeCSV(stl.note || defaultTitle),
        'settlement',
        escapeCSV(groupName),
        String(stl.amount),
        '0',
        '',
        '',
        escapeCSV(detailText),
      ].join(','),
    );
  }

  return rows.join('\n');
}

export function exportExpensesAsCSV(state: TabAppState): string {
  return buildCsvFromRecords(state, getActiveExpenses(state), getActiveSettlements(state));
}

export function exportGroupAsCSV(state: TabAppState, groupId: string): string {
  return buildCsvFromRecords(
    state,
    getActiveExpenses(state).filter((e) => e.groupId === groupId),
    getActiveSettlements(state).filter((s) => s.groupId === groupId),
  );
}

export function exportFriendAsCSV(state: TabAppState, friendId: string): string {
  const expenses = getActiveExpenses(state).filter(
    (e) =>
      e.paidByFriendId === friendId ||
      e.splits.some((s) => s.friendId === friendId) ||
      (e.payers?.some((p) => p.participantId === friendId) ?? false),
  );
  const settlements = getActiveSettlements(state).filter(
    (s) => s.friendId === friendId || s.toFriendId === friendId,
  );
  return buildCsvFromRecords(
    { ...state, friends: getActiveFriends(state) },
    expenses,
    settlements,
  );
}
