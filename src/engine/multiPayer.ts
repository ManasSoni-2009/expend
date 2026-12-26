import type { Expense } from '../types/ledger';
import { toPaise } from './currency';

export interface PairwiseCredit {
  creditorId: string; // 'me' or Friend.id
  debtorId: string;   // 'me' or Friend.id
  amountPaise: number;
}

/**
 * Returns how much each participant paid out-of-pocket (in exact integer paise) on an expense.
 * Falls back seamlessly to legacy single-payer fields when `exp.payers` is absent.
 */
export function getExpensePaidPaiseMap(
  exp: Expense,
  validFriendIds: Set<string>,
): Map<string, number> {
  const paid = new Map<string, number>();
  const addPaid = (id: string, paise: number) => {
    if (paise <= 0) return;
    if (id !== 'me' && !validFriendIds.has(id)) return;
    paid.set(id, (paid.get(id) ?? 0) + paise);
  };

  if (exp.payers && exp.payers.length > 0) {
    for (const p of exp.payers) {
      addPaid(p.participantId, Math.max(0, toPaise(p.amount)));
    }
    return paid;
  }

  const totalPaise = Math.max(0, toPaise(exp.totalAmount));
  if (exp.type === 'solo' || exp.type === 'i_paid') {
    addPaid('me', totalPaise);
  } else if (exp.type === 'friend_paid' && exp.paidByFriendId) {
    addPaid(exp.paidByFriendId, totalPaise);
  }
  return paid;
}

/**
 * Returns how much cash left 'me' out-of-pocket today for this expense (in exact paise).
 */
export function getMyOutOfPocketPaise(exp: Expense, validFriendIds: Set<string>): number {
  if (exp.payers && exp.payers.length > 0) {
    return getExpensePaidPaiseMap(exp, validFriendIds).get('me') ?? 0;
  }
  if (exp.type === 'solo' || exp.type === 'i_paid') {
    return Math.max(0, toPaise(exp.totalAmount));
  }
  return 0;
}

/**
 * Returns exact consumption share per participant (in integer paise) for multi-payer expenses.
 */
export function getExpenseSharePaiseMap(
  exp: Expense,
  validFriendIds: Set<string>,
): Map<string, number> {
  const shares = new Map<string, number>();
  const addShare = (id: string, paise: number) => {
    if (paise <= 0) return;
    if (id !== 'me' && !validFriendIds.has(id)) return;
    shares.set(id, (shares.get(id) ?? 0) + paise);
  };

  const mySharePaise = Math.max(0, toPaise(exp.myShare));
  addShare('me', mySharePaise);

  let assignedPaise = mySharePaise;
  for (const sp of exp.splits) {
    const p = Math.max(0, toPaise(sp.amount));
    if (p > 0 && validFriendIds.has(sp.friendId)) {
      addShare(sp.friendId, p);
      assignedPaise += p;
    }
  }

  // On legacy/multi-payer friend_paid expenses, the payer's own share may be implicit remainder
  const totalPaise = Math.max(0, toPaise(exp.totalAmount));
  const rem = totalPaise - assignedPaise;
  if (rem > 0) {
    if (exp.type === 'friend_paid' && exp.paidByFriendId && validFriendIds.has(exp.paidByFriendId)) {
      addShare(exp.paidByFriendId, rem);
    } else if (exp.payers && exp.payers.length === 1) {
      addShare(exp.payers[0].participantId, rem);
    }
  }
  return shares;
}

/**
 * Unified expense -> pairwise credit converter shared identically by BOTH
 * getFriendLedgers() and computeCircleSimplification() so Invariant #4
 * (1-on-1 <-> Circle Parity) holds by construction even for 4-payer dinners.
 */
export function expandExpenseToPairwiseCredits(
  exp: Expense,
  validFriendIds: Set<string>,
): PairwiseCredit[] {
  // Fast exact path for legacy single-payer records (preserves v1.1.9 behavior 100%)
  if (!exp.payers || exp.payers.length <= 1) {
    const singlePayerId = exp.payers?.[0]?.participantId;
    if (exp.type === 'solo' && (!singlePayerId || singlePayerId === 'me')) {
      return [];
    }
    if (exp.type === 'i_paid' && (!singlePayerId || singlePayerId === 'me')) {
      return exp.splits
        .filter((sp) => toPaise(sp.amount) > 0 && validFriendIds.has(sp.friendId))
        .map((sp) => ({
          creditorId: 'me',
          debtorId: sp.friendId,
          amountPaise: toPaise(sp.amount),
        }));
    }
    if (exp.type === 'friend_paid' && exp.paidByFriendId && validFriendIds.has(exp.paidByFriendId)) {
      const out: PairwiseCredit[] = [];
      const mySharePaise = toPaise(exp.myShare);
      if (mySharePaise > 0) {
        out.push({
          creditorId: exp.paidByFriendId,
          debtorId: 'me',
          amountPaise: mySharePaise,
        });
      }
      for (const sp of exp.splits) {
        const spPaise = toPaise(sp.amount);
        if (spPaise > 0 && sp.friendId !== exp.paidByFriendId && validFriendIds.has(sp.friendId)) {
          out.push({
            creditorId: exp.paidByFriendId,
            debtorId: sp.friendId,
            amountPaise: spPaise,
          });
        }
      }
      return out;
    }
  }

  // Canonical multi-payer waterfall matching: delta_u = paid_u - share_u
  const paidMap = getExpensePaidPaiseMap(exp, validFriendIds);
  const shareMap = getExpenseSharePaiseMap(exp, validFriendIds);
  const allIds = Array.from(new Set([...paidMap.keys(), ...shareMap.keys()]));

  const creditors: Array<{ id: string; rem: number }> = [];
  const debtors: Array<{ id: string; rem: number }> = [];

  for (const id of allIds) {
    const delta = (paidMap.get(id) ?? 0) - (shareMap.get(id) ?? 0);
    if (delta > 0) creditors.push({ id, rem: delta });
    else if (delta < 0) debtors.push({ id, rem: -delta });
  }

  // Deterministic ordering (largest first, tie-break by id)
  const sortDesc = (a: { id: string; rem: number }, b: { id: string; rem: number }) =>
    b.rem - a.rem || a.id.localeCompare(b.id);
  creditors.sort(sortDesc);
  debtors.sort(sortDesc);

  const credits: PairwiseCredit[] = [];
  // Pass 1: exact matches
  for (const d of debtors) {
    if (d.rem <= 0) continue;
    const exact = creditors.find((c) => c.rem > 0 && c.rem === d.rem);
    if (exact) {
      credits.push({ creditorId: exact.id, debtorId: d.id, amountPaise: d.rem });
      exact.rem = 0;
      d.rem = 0;
    }
  }
  // Pass 2: largest-debtor to largest-creditor waterfall
  for (const d of debtors) {
    while (d.rem > 0) {
      const avail = creditors.filter((c) => c.rem > 0).sort(sortDesc);
      if (avail.length === 0) break;
      const c = avail[0];
      const amt = Math.min(d.rem, c.rem);
      credits.push({ creditorId: c.id, debtorId: d.id, amountPaise: amt });
      d.rem -= amt;
      c.rem -= amt;
    }
  }
  return credits;
}
