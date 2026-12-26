import type { SplitMode, SplitParticipantInput, SplitSpec } from '../types/ledger';
import { fromPaise, toPaise } from './currency';

export interface SplitSolveResult {
  valid: boolean;
  /** Exact integer paise/minor units allocated per participantId. */
  sharesPaise: Record<string, number>;
  /** Exact float amounts mapped per participantId. */
  shares: Record<string, number>;
  /** Residual mismatch in minor units (0 when valid for exact/percent). */
  mismatchPaise: number;
  error?: string;
}

/**
 * Distributes `totalPaise` proportionally across positive integer weights
 * using the Largest-Remainder Method so outputs ALWAYS sum strictly to totalPaise.
 */
function allocateLargestRemainder(
  totalPaise: number,
  entries: Array<{ id: string; weight: number }>,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (entries.length === 0) return out;
  const weightSum = entries.reduce((acc, e) => acc + Math.max(0, e.weight), 0);
  if (totalPaise <= 0 || weightSum <= 0) {
    for (const e of entries) out[e.id] = 0;
    return out;
  }

  const quotients = entries.map((e, idx) => {
    const exact = (totalPaise * Math.max(0, e.weight)) / weightSum;
    const floored = Math.floor(exact);
    return { id: e.id, idx, floored, rem: exact - floored };
  });

  let leftover = totalPaise - quotients.reduce((acc, q) => acc + q.floored, 0);
  const byRem = [...quotients].sort((a, b) => b.rem - a.rem || a.idx - b.idx);
  for (let i = 0; i < byRem.length && leftover > 0; i += 1) {
    byRem[i].floored += 1;
    leftover -= 1;
  }
  for (const q of quotients) {
    out[q.id] = q.floored;
  }
  return out;
}

function finalizeShares(
  sharesPaise: Record<string, number>,
  mismatchPaise = 0,
  error?: string,
  valid = true,
): SplitSolveResult {
  const shares: Record<string, number> = {};
  for (const [k, v] of Object.entries(sharesPaise)) {
    shares[k] = fromPaise(v);
  }
  return { valid, sharesPaise, shares, mismatchPaise, error };
}

/**
 * Pure exact integer minor-unit split solver supporting all 5 Splitwise split modes:
 * equal | exact | percent | shares | adjustment.
 */
export function solveSplit(
  totalAmount: number,
  participantIds: string[],
  mode: SplitMode,
  inputs: SplitParticipantInput[] = [],
): SplitSolveResult {
  const totalPaise = toPaise(totalAmount);
  if (participantIds.length === 0) {
    return finalizeShares({}, totalPaise, 'Select at least one person', false);
  }
  if (totalPaise <= 0) {
    const zeros: Record<string, number> = {};
    for (const id of participantIds) zeros[id] = 0;
    return finalizeShares(zeros, 0, 'Enter an amount', false);
  }

  const inputMap = new Map(inputs.map((i) => [i.participantId, i.value]));

  if (mode === 'equal') {
    const allocated = allocateLargestRemainder(
      totalPaise,
      participantIds.map((id) => ({ id, weight: 1 })),
    );
    return finalizeShares(allocated, 0, undefined, true);
  }

  if (mode === 'exact') {
    const sharesPaise: Record<string, number> = {};
    let sumPaise = 0;
    let hasNegative = false;
    for (const id of participantIds) {
      const val = inputMap.get(id) ?? 0;
      const p = toPaise(val);
      if (p < 0) hasNegative = true;
      sharesPaise[id] = Math.max(0, p);
      sumPaise += sharesPaise[id];
    }
    const mismatch = totalPaise - sumPaise;
    if (hasNegative) {
      return finalizeShares(sharesPaise, mismatch, 'Shares cannot be negative', false);
    }
    return finalizeShares(
      sharesPaise,
      mismatch,
      mismatch === 0 ? undefined : mismatch > 0 ? 'Left to assign' : 'Over total',
      mismatch === 0,
    );
  }

  if (mode === 'percent') {
    // Basis points (100.00% === 10_000 bp)
    const bpEntries = participantIds.map((id) => {
      const pct = inputMap.get(id) ?? 0;
      const bp = Number.isFinite(pct) ? Math.round(pct * 100) : 0;
      return { id, weight: bp };
    });
    if (bpEntries.some((e) => e.weight < 0)) {
      return finalizeShares({}, 0, 'Percentages cannot be negative', false);
    }
    const sumBp = bpEntries.reduce((acc, e) => acc + e.weight, 0);
    const mismatchBp = 10_000 - sumBp;
    const allocated = allocateLargestRemainder(totalPaise, bpEntries);
    const approxMismatchPaise = Math.round((totalPaise * mismatchBp) / 10_000);
    return finalizeShares(
      allocated,
      approxMismatchPaise,
      mismatchBp === 0 ? undefined : `Percentages must total 100% (currently ${(sumBp / 100).toFixed(2).replace(/\.00$/, '')}%)`,
      mismatchBp === 0,
    );
  }

  if (mode === 'shares') {
    const wEntries = participantIds.map((id) => {
      const raw = inputMap.get(id) ?? 0;
      return { id, weight: Number.isFinite(raw) ? raw : 0 };
    });
    if (wEntries.some((e) => e.weight < 0)) {
      return finalizeShares({}, 0, 'Shares cannot be negative', false);
    }
    const sumW = wEntries.reduce((acc, e) => acc + e.weight, 0);
    if (sumW <= 0) {
      const zeros: Record<string, number> = {};
      for (const id of participantIds) zeros[id] = 0;
      return finalizeShares(zeros, totalPaise, 'Give at least one person a share > 0', false);
    }
    const allocated = allocateLargestRemainder(totalPaise, wEntries);
    return finalizeShares(allocated, 0, undefined, true);
  }

  // mode === 'adjustment' (each participant gets equal base of (total - sum(adj)) + their signed adj)
  const adjEntries = participantIds.map((id) => {
    const raw = inputMap.get(id) ?? 0;
    return { id, adjPaise: toPaise(raw) };
  });
  const totalAdjPaise = adjEntries.reduce((acc, e) => acc + e.adjPaise, 0);
  const remainderPaise = totalPaise - totalAdjPaise;
  if (remainderPaise < 0) {
    const zeros: Record<string, number> = {};
    for (const id of participantIds) zeros[id] = 0;
    return finalizeShares(zeros, remainderPaise, 'Adjustments exceed total bill', false);
  }
  const baseAlloc = allocateLargestRemainder(
    remainderPaise,
    participantIds.map((id) => ({ id, weight: 1 })),
  );
  const finalPaise: Record<string, number> = {};
  let hasNegFinal = false;
  for (const e of adjEntries) {
    const v = (baseAlloc[e.id] ?? 0) + e.adjPaise;
    if (v < 0) hasNegFinal = true;
    finalPaise[e.id] = Math.max(0, v);
  }
  if (hasNegFinal) {
    return finalizeShares(
      finalPaise,
      totalPaise - Object.values(finalPaise).reduce((a, b) => a + b, 0),
      'Adjustment makes a share negative',
      false,
    );
  }
  return finalizeShares(finalPaise, 0, undefined, true);
}

/**
 * Convenience helper to apply a saved group/friend default SplitSpec onto an arbitrary amount.
 */
export function applySplitSpec(
  totalAmount: number,
  spec: SplitSpec,
  participantIds: string[],
): SplitSolveResult {
  return solveSplit(totalAmount, participantIds, spec.mode, spec.inputs);
}

export function buildAutoBalancedInputs(
  totalAmount: number,
  participantIds: string[],
  mode: SplitMode,
  currentInputs: SplitParticipantInput[],
  adjustTargetId?: string,
): SplitParticipantInput[] {
  if (participantIds.length === 0) return [];
  const totalPaise = toPaise(totalAmount);
  const inputMap = new Map(currentInputs.map((i) => [i.participantId, i.value]));
  const targetId = adjustTargetId && participantIds.includes(adjustTargetId)
    ? adjustTargetId
    : participantIds[participantIds.length - 1];

  if (mode === 'exact') {
    const curSum = participantIds.reduce((acc, id) => acc + Math.max(0, toPaise(inputMap.get(id) ?? 0)), 0);
    const diff = totalPaise - curSum;
    const nextTarget = Math.max(0, toPaise(inputMap.get(targetId) ?? 0)) + diff;
    if (nextTarget >= 0) {
      return participantIds.map((id) => ({
        participantId: id,
        value: id === targetId ? fromPaise(nextTarget) : fromPaise(Math.max(0, toPaise(inputMap.get(id) ?? 0))),
      }));
    }
    const eq = solveSplit(totalAmount, participantIds, 'equal');
    return participantIds.map((id) => ({ participantId: id, value: eq.shares[id] ?? 0 }));
  }

  if (mode === 'percent') {
    const curBp = participantIds.reduce((acc, id) => acc + Math.max(0, Math.round((inputMap.get(id) ?? 0) * 100)), 0);
    const diffBp = 10_000 - curBp;
    const nextTargetBp = Math.max(0, Math.round((inputMap.get(targetId) ?? 0) * 100)) + diffBp;
    if (nextTargetBp >= 0) {
      return participantIds.map((id) => ({
        participantId: id,
        value: id === targetId ? nextTargetBp / 100 : Math.max(0, Math.round((inputMap.get(id) ?? 0) * 100)) / 100,
      }));
    }
    const eqBp = allocateLargestRemainder(10_000, participantIds.map((id) => ({ id, weight: 1 })));
    return participantIds.map((id) => ({ participantId: id, value: (eqBp[id] ?? 0) / 100 }));
  }

  return participantIds.map((id) => ({ participantId: id, value: inputMap.get(id) ?? (mode === 'shares' ? 1 : 0) }));
}
