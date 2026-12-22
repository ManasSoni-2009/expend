# expend Math Engine Lock Contract

> **DO NOT** modify `src/engine/currency.ts`, `src/engine/ledger.ts`, `src/engine/mathInvariants.ts`, `src/hooks/useTabStore.ts` settlement actions, or `src/engine/receiptImage.ts` reconciliation logic without running and passing **`tests/mathLock.test.ts`** and **`tests/ledger.test.ts`**.

## Locked Files
- [currency.ts](file:///storage/emulated/0/CatchUP/src/engine/currency.ts) — Symmetric `roundCurrency`, exact integer minor-unit conversions (`toPaise` / `fromPaise`), and paise-exact `splitEqually`.
- [ledger.ts](file:///storage/emulated/0/CatchUP/src/engine/ledger.ts) — Epoch-aware deterministic ordering (`compareEventsChronological` / `compareEventsNewestFirst`), strict post-settlement cycle boundaries, exact paise `getMonthlySummary` (Largest-Remainder Method), `getFriendLedgers`, `computeSmartOffsets`, `computeCircleSimplification`, `buildCircleRewriteSettlements`, and atomic `buildSimplifiedTransferSettlements`.
- [mathInvariants.ts](file:///storage/emulated/0/CatchUP/src/engine/mathInvariants.ts) — Pure runtime verifier asserting all **12 locked accounting invariants**.
- [mathLock.test.ts](file:///storage/emulated/0/CatchUP/tests/mathLock.test.ts) — Repros for `Shreyansh` / `Ayush`, atomic simplified relay settlement, malformed JSON import sanitization, and **600-step deterministic multi-party fuzz verification**.

## The 12 Locked Invariants (Checked in Exact Integer Paise)
1. **Zero-Sum Conservation:** `sum(circle.netPositions) === 0`.
2. **Simplify Preservation:** Simplified transfers preserve every node's exact net standing (`netPosition === sum(simplifiedTransfers)`).
3. **Monotonic Reduction:** `transfersAfter <= transfersBefore`.
4. **1-on-1 ↔ Circle Parity:** For every friend `f`, `getFriendLedgers(f).netBalance === circleEdge('me', f)` (same inclusion rules via `toPaise`).
5. **Post-Settlement Cycle Equation:** `carriedFromPrevSettlement + grossOwedToMe - grossIOwe + netSettledInCycle === netBalance`.
6. **Mutual Offset Exactness:** `mutualOffset === min(grossOwedToMe + max(0, carried), grossIOwe + max(0, -carried))`.
7. **Open Cycle Purity:** `getOpenCycleItems(f)` never contains settlement items or events at/before `Math.max(lastZeroIndex, lastSettlementIndex)`.
8. **Timeline Continuity:** Chronological cumulative sum of deltas matches every `runningBalanceAfter` and terminates at `netBalance`.
9. **No `-0` or `NaN`:** All monetary outputs are finite and normalized (`Object.is(x, -0) === false`).
10. **Prior-Balance Audit Exactness:** When `carried !== 0` after a settlement boundary, `priorBeforeLastSettlement + lastSettlementDelta === carriedFromPrevSettlement`.
11. **Aggregate Parity:** `totalToPay` and `totalToCollect` equal the exact sum of pending friend ledgers.
12. **Monthly Conservation:** `myMonthlySpend === soloSpend + iPaidMyShare + friendPaidMyShare === sum(categoryBreakdown.amount) === sum(dailySeries.amount)`, and non-empty `categoryBreakdown` percentages sum strictly to `100%`.

## Non-Negotiable Rules
- **Settlements never alter monthly spend.**
- **Simplified relay transfers are always settled atomically** via `buildSimplifiedTransferSettlements` under one shared `offsetGroupId` — never write an unlinked single settlement for a relay transfer.
- **UI transparency:** Whenever `carriedFromPrevSettlement !== 0`, `FriendDrawer`, WhatsApp notes, and Receipt PNGs MUST display the exact carryover cause (`Left after partial settlement`, `After group simplify`, or `Prior balance carried` with `prior before settlement` math), the total equation (`Total +X vs −Y`), and `Earlier (₹X carried)` instead of claiming `Earlier (settled)`.
