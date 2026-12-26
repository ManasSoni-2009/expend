import type { Expense, ExpenseGroup, Friend, RevisionEntry, Settlement, TabAppState } from '../types/ledger';
import { toPaise } from './currency';

export const TRASH_RETENTION_DAYS = 30;
const MS_PER_DAY = 86_400_000;

export function isActiveRecord<T extends { deletedAt?: string | null }>(item: T): boolean {
  return !item.deletedAt;
}

export function getActiveFriends(state: TabAppState): Friend[] {
  return state.friends.filter(isActiveRecord);
}

export function getActiveExpenses(state: TabAppState): Expense[] {
  return state.expenses.filter(isActiveRecord);
}

export function getActiveSettlements(state: TabAppState): Settlement[] {
  return state.settlements.filter(isActiveRecord);
}

export function getActiveGroups(state: TabAppState): ExpenseGroup[] {
  return (state.groups ?? []).filter(isActiveRecord);
}

export function makeRevisionEntry(params: {
  actorId?: string;
  actorName?: string;
  action: RevisionEntry['action'];
  summary: string;
  diff?: RevisionEntry['diff'];
  at?: string;
}): RevisionEntry {
  const at = params.at ?? new Date().toISOString();
  const rand = Math.random().toString(36).slice(2, 6);
  return {
    id: `rev_${Date.now()}_${rand}`,
    at,
    actorId: params.actorId ?? 'me',
    actorName: params.actorName ?? 'You',
    action: params.action,
    summary: params.summary,
    ...(params.diff ? { diff: params.diff } : {}),
  };
}

function summarizeSplitSet(exp: Expense): string {
  if (exp.payers && exp.payers.length > 0) {
    return `${exp.payers.length} payers`;
  }
  if (exp.type === 'solo') return 'Solo';
  if (exp.type === 'friend_paid') return `Friend paid`;
  return `Split ${exp.splits.length + (exp.myShare > 0 ? 1 : 0)}`;
}

export function computeExpenseDiff(
  before: Expense,
  after: Omit<Expense, 'id' | 'createdAt'>,
  friendNameById: Map<string, string>,
  actorName = 'You',
  actorId = 'me',
): RevisionEntry {
  const changes: string[] = [];
  const diff: Record<string, { before: unknown; after: unknown }> = {};

  if (before.title !== after.title) {
    changes.push(`Renamed "${before.title}" → "${after.title}"`);
    diff.title = { before: before.title, after: after.title };
  }
  if (toPaise(before.totalAmount) !== toPaise(after.totalAmount)) {
    changes.push(`Amount ${before.totalAmount} → ${after.totalAmount}`);
    diff.totalAmount = { before: before.totalAmount, after: after.totalAmount };
  }
  if (toPaise(before.myShare) !== toPaise(after.myShare)) {
    changes.push(`Your share ${before.myShare} → ${after.myShare}`);
    diff.myShare = { before: before.myShare, after: after.myShare };
  }
  if (before.dateISO !== after.dateISO) {
    changes.push(`Date ${before.dateISO} → ${after.dateISO}`);
    diff.dateISO = { before: before.dateISO, after: after.dateISO };
  }
  if (before.category !== after.category) {
    changes.push(`Category ${before.category} → ${after.category}`);
    diff.category = { before: before.category, after: after.category };
  }
  if ((before.groupId ?? null) !== (after.groupId ?? null)) {
    diff.groupId = { before: before.groupId ?? null, after: after.groupId ?? null };
    changes.push(after.groupId ? 'Moved group' : 'Removed from group');
  }

  const prevSplits = new Map(before.splits.map((s) => [s.friendId, toPaise(s.amount)]));
  const nextSplits = new Map(after.splits.map((s) => [s.friendId, toPaise(s.amount)]));
  const splitKeys = new Set([...prevSplits.keys(), ...nextSplits.keys()]);
  let splitChanged = false;
  for (const k of splitKeys) {
    if ((prevSplits.get(k) ?? 0) !== (nextSplits.get(k) ?? 0)) {
      splitChanged = true;
      const name = friendNameById.get(k) ?? 'Friend';
      if (!prevSplits.has(k)) changes.push(`Added ${name}`);
      else if (!nextSplits.has(k)) changes.push(`Removed ${name}`);
    }
  }
  if (splitChanged && !changes.some((c) => c.startsWith('Added ') || c.startsWith('Removed '))) {
    changes.push(`Updated split (${summarizeSplitSet(after as Expense)})`);
  }
  if (before.type !== after.type) {
    diff.type = { before: before.type, after: after.type };
    if (!splitChanged) changes.push('Changed expense mode');
  }
  if ((before.paidByFriendId ?? null) !== (after.paidByFriendId ?? null)) {
    const prevName = before.paidByFriendId ? friendNameById.get(before.paidByFriendId) ?? 'Friend' : 'You';
    const nextName = after.paidByFriendId ? friendNameById.get(after.paidByFriendId) ?? 'Friend' : 'You';
    diff.paidByFriendId = { before: before.paidByFriendId ?? null, after: after.paidByFriendId ?? null };
    changes.push(`Payer ${prevName} → ${nextName}`);
  }
  const prevPayersSig = JSON.stringify(before.payers ?? []);
  const nextPayersSig = JSON.stringify(after.payers ?? []);
  if (prevPayersSig !== nextPayersSig) {
    diff.payers = { before: before.payers ?? null, after: after.payers ?? null };
    changes.push('Updated payers');
  }
  if ((before.notes ?? '').trim() !== (after.notes ?? '').trim()) {
    diff.notes = { before: before.notes ?? '', after: after.notes ?? '' };
    changes.push('Updated note');
  }
  if ((before.originalCurrency ?? null) !== (after.originalCurrency ?? null)) {
    diff.originalCurrency = { before: before.originalCurrency ?? null, after: after.originalCurrency ?? null };
    changes.push(`Currency ${before.originalCurrency ?? 'base'} → ${after.originalCurrency ?? 'base'}`);
  }
  if ((before.splitSpec?.mode ?? null) !== (after.splitSpec?.mode ?? null)) {
    diff.splitMode = { before: before.splitSpec?.mode ?? 'equal', after: after.splitSpec?.mode ?? 'equal' };
    if (!splitChanged) changes.push(`Split mode → ${after.splitSpec?.mode ?? 'equal'}`);
  }

  return makeRevisionEntry({
    actorId,
    actorName,
    action: 'edited',
    summary: changes.length > 0 ? changes.join(' · ') : 'Edited details',
    diff: Object.keys(diff).length > 0 ? diff : undefined,
  });
}

export function softDeleteExpense(
  state: TabAppState,
  expenseId: string,
  nowISO = new Date().toISOString(),
): TabAppState {
  return {
    ...state,
    expenses: state.expenses.map((e) => {
      if (e.id !== expenseId || e.deletedAt) return e;
      const rev = makeRevisionEntry({
        action: 'deleted',
        summary: 'Moved to Trash',
        at: nowISO,
      });
      return {
        ...e,
        deletedAt: nowISO,
        updatedAt: nowISO,
        revision: (e.revision ?? 1) + 1,
        history: [...(e.history ?? []), rev].slice(-30),
      };
    }),
  };
}

export function restoreDeletedExpense(
  state: TabAppState,
  expenseId: string,
  nowISO = new Date().toISOString(),
): TabAppState {
  return {
    ...state,
    expenses: state.expenses.map((e) => {
      if (e.id !== expenseId || !e.deletedAt) return e;
      const rev = makeRevisionEntry({
        action: 'restored',
        summary: 'Restored from Trash',
        at: nowISO,
      });
      return {
        ...e,
        deletedAt: null,
        updatedAt: nowISO,
        revision: (e.revision ?? 1) + 1,
        history: [...(e.history ?? []), rev].slice(-30),
      };
    }),
  };
}

export function softDeleteSettlement(
  state: TabAppState,
  settlementId: string,
  nowISO = new Date().toISOString(),
): TabAppState {
  const target = state.settlements.find((s) => s.id === settlementId);
  if (!target) return state;
  const groupOffsetId = target.offsetGroupId;
  return {
    ...state,
    settlements: state.settlements.map((s) => {
      const shouldDelete =
        s.id === settlementId || (Boolean(groupOffsetId) && s.offsetGroupId === groupOffsetId);
      if (!shouldDelete || s.deletedAt) return s;
      return {
        ...s,
        deletedAt: nowISO,
        updatedAt: nowISO,
      };
    }),
  };
}

export function restoreDeletedSettlement(
  state: TabAppState,
  settlementId: string,
  nowISO = new Date().toISOString(),
): TabAppState {
  const target = state.settlements.find((s) => s.id === settlementId);
  if (!target) return state;
  const groupOffsetId = target.offsetGroupId;
  return {
    ...state,
    settlements: state.settlements.map((s) => {
      const shouldRestore =
        s.id === settlementId || (Boolean(groupOffsetId) && s.offsetGroupId === groupOffsetId);
      if (!shouldRestore || !s.deletedAt) return s;
      return {
        ...s,
        deletedAt: null,
        updatedAt: nowISO,
      };
    }),
  };
}

export function softDeleteGroup(
  state: TabAppState,
  groupId: string,
  nowISO = new Date().toISOString(),
): TabAppState {
  return {
    ...state,
    groups: (state.groups ?? []).map((g) =>
      g.id === groupId && !g.deletedAt ? { ...g, deletedAt: nowISO, updatedAt: nowISO } : g,
    ),
  };
}

export function restoreDeletedGroup(
  state: TabAppState,
  groupId: string,
  nowISO = new Date().toISOString(),
): TabAppState {
  return {
    ...state,
    groups: (state.groups ?? []).map((g) =>
      g.id === groupId && g.deletedAt ? { ...g, deletedAt: null, updatedAt: nowISO } : g,
    ),
  };
}

export function purgeExpiredTrash(
  state: TabAppState,
  nowMs = Date.now(),
  retentionDays = TRASH_RETENTION_DAYS,
): TabAppState {
  const cutoff = nowMs - retentionDays * MS_PER_DAY;
  const keep = (item: { deletedAt?: string | null }) => {
    if (!item.deletedAt) return true;
    const ts = Date.parse(item.deletedAt);
    if (!Number.isFinite(ts)) return false;
    return ts > cutoff;
  };
  return {
    ...state,
    expenses: state.expenses.filter(keep),
    settlements: state.settlements.filter(keep),
    groups: (state.groups ?? []).filter(keep),
  };
}

export function getDaysRemainingInTrash(
  deletedAt: string | null | undefined,
  nowMs = Date.now(),
  retentionDays = TRASH_RETENTION_DAYS,
): number {
  if (!deletedAt) return retentionDays;
  const ts = Date.parse(deletedAt);
  if (!Number.isFinite(ts)) return 0;
  const elapsedDays = Math.floor((nowMs - ts) / MS_PER_DAY);
  return Math.max(0, retentionDays - elapsedDays);
}

export interface TrashCounts {
  expenses: Expense[];
  settlements: Settlement[];
  groups: ExpenseGroup[];
  total: number;
}

export function getTrashItems(state: TabAppState): TrashCounts {
  const expenses = state.expenses
    .filter((e) => Boolean(e.deletedAt))
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
  const seenOffsets = new Set<string>();
  const settlements: Settlement[] = [];
  for (const s of [...state.settlements]
    .filter((it) => Boolean(it.deletedAt))
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))) {
    if (s.offsetGroupId) {
      if (seenOffsets.has(s.offsetGroupId)) continue;
      seenOffsets.add(s.offsetGroupId);
    }
    settlements.push(s);
  }
  const groups = (state.groups ?? [])
    .filter((g) => Boolean(g.deletedAt))
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
  return {
    expenses,
    settlements,
    groups,
    total: expenses.length + settlements.length + groups.length,
  };
}
