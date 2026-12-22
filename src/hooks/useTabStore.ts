import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Expense,
  Friend,
  Settings,
  TabAppState,
} from '../types/ledger';
import {
  buildCircleRewriteSettlements,
  buildSettlementRecord,
  buildSimplifiedTransferSettlements,
  buildSmartOffsetSettlements,
  buildTransferSettlementRecord,
  computeCircleSimplification,
  computeSmartOffsets,
  getFriendLedgers,
  getMonthKey,
  getMonthlySummary,
  getTodayISO,
} from '../engine/ledger';
import { createEmptyState } from '../engine/defaults';
import { hydrateFromIndexedDB, loadInitialStateSync, schedulePersistState } from '../engine/storage';
import { applyThemeToDocument, pickNextFriendColorToken } from '../design/tokens';
import { triggerHaptic } from '../design/haptics';
import { formatCurrency, fromPaise, toPaise } from '../engine/currency';

export interface UndoToastState {
  id: string;
  message: string;
  snapshot: TabAppState;
}

export interface InfoToastState {
  id: string;
  message: string;
}

export function useTabStore() {
  const [state, setState] = useState<TabAppState>(() => loadInitialStateSync());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getMonthKey(getTodayISO()));
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [infoToast, setInfoToast] = useState<InfoToastState | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');

  const undoTimerRef = useRef<number | null>(null);
  const infoTimerRef = useRef<number | null>(null);

  // Hydrate from IndexedDB on startup if localStorage was cleared by OS cache pruning
  useEffect(() => {
    let active = true;
    const hasLocal = Boolean(
      window.localStorage.getItem('expend_ledger_state_v1') ||
        window.localStorage.getItem('tab_ledger_state_v1'),
    );
    if (!hasLocal) {
      void hydrateFromIndexedDB().then((idbState) => {
        if (active && idbState) {
          setState(idbState);
        }
      });
    }
    return () => {
      active = false;
    };
  }, []);

  // Apply Material You dynamic CSS tokens + native Android system bar sync
  useEffect(() => {
    applyThemeToDocument(state.settings.themeId, state.settings.mode);
  }, [state.settings.themeId, state.settings.mode]);

  // Coalesce storage writes so animations stay 120Hz-smooth
  useEffect(() => {
    schedulePersistState(state);
  }, [state]);

  const showUndoToast = useCallback((message: string, snapshot: TabAppState) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    const id = `undo_${Date.now()}`;
    setUndoToast({ id, message, snapshot });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, 4200);
  }, []);

  const showInfoToast = useCallback((message: string) => {
    if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
    const id = `info_${Date.now()}`;
    setInfoToast({ id, message });
    infoTimerRef.current = window.setTimeout(() => {
      setInfoToast(null);
      infoTimerRef.current = null;
    }, 2600);
  }, []);

  const undoLastAction = useCallback(() => {
    if (!undoToast) return;
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setState(undoToast.snapshot);
    setUndoToast(null);
    triggerHaptic('tick');
    setLiveAnnouncement('Action undone');
  }, [undoToast]);

  const dismissUndoToast = useCallback(() => {
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoToast(null);
  }, []);

  const addFriend = useCallback((rawName: string): Friend | null => {
    const clean = rawName.trim();
    if (!clean) return null;

    let createdOrExisting: Friend | null = null;
    setState((prev) => {
      const existing = prev.friends.find(
        (f) => f.name.toLowerCase() === clean.toLowerCase(),
      );
      if (existing) {
        createdOrExisting = existing;
        return prev;
      }
      const nextFriend: Friend = {
        id: `fr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: clean,
        colorToken: pickNextFriendColorToken(prev.friends.length),
        createdAt: new Date().toISOString(),
      };
      createdOrExisting = nextFriend;
      return {
        ...prev,
        friends: [...prev.friends, nextFriend],
      };
    });
    triggerHaptic('tick');
    return createdOrExisting;
  }, []);

  const ensureFriendsByNames = useCallback((names: string[]): Friend[] => {
    const cleanNames = names.map((n) => n.trim()).filter(Boolean);
    if (cleanNames.length === 0) return [];
    const resolved: Friend[] = [];

    setState((prev) => {
      const nextFriends = [...prev.friends];
      let mutated = false;
      for (const name of cleanNames) {
        const found = nextFriends.find((f) => f.name.toLowerCase() === name.toLowerCase());
        if (found) {
          resolved.push(found);
        } else {
          const created: Friend = {
            id: `fr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${nextFriends.length}`,
            name,
            colorToken: pickNextFriendColorToken(nextFriends.length),
            createdAt: new Date().toISOString(),
          };
          nextFriends.push(created);
          resolved.push(created);
          mutated = true;
        }
      }
      return mutated ? { ...prev, friends: nextFriends } : prev;
    });

    return resolved;
  }, []);

  const saveExpense = useCallback(
    (
      draft: Omit<Expense, 'id' | 'createdAt'>,
      editingExpenseId?: string,
      newFriendsToCreate: Friend[] = [],
    ) => {
      setState((prev) => {
        const mergedFriends = [...prev.friends];
        for (const nf of newFriendsToCreate) {
          if (!mergedFriends.some((f) => f.id === nf.id)) {
            mergedFriends.push(nf);
          }
        }

        if (editingExpenseId) {
          const updatedExpenses = prev.expenses.map((e) =>
            e.id === editingExpenseId ? { ...e, ...draft } : e,
          );
          return {
            ...prev,
            friends: mergedFriends,
            expenses: updatedExpenses,
          };
        }

        const nextExpense: Expense = {
          ...draft,
          id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          friends: mergedFriends,
          expenses: [nextExpense, ...prev.expenses],
        };
      });

      const expMonth = getMonthKey(draft.dateISO);
      setSelectedMonth(expMonth);
      triggerHaptic('confirm');
      setLiveAnnouncement(editingExpenseId ? `Updated ${draft.title}` : `Added ${draft.title}`);
    },
    [],
  );

  const deleteExpense = useCallback(
    (expenseId: string) => {
      setState((prev) => {
        const target = prev.expenses.find((e) => e.id === expenseId);
        if (!target) return prev;
        showUndoToast(`Deleted "${target.title}"`, prev);
        setLiveAnnouncement(`Deleted ${target.title}`);
        return {
          ...prev,
          expenses: prev.expenses.filter((e) => e.id !== expenseId),
        };
      });
      triggerHaptic('click');
    },
    [showUndoToast],
  );

  const settleFriend = useCallback(
    (friendId: string, _staleNetBalance: number, partialAmount?: number, note?: string) => {
      setState((prev) => {
        const liveLedger = getFriendLedgers(prev).ledgers.find((l) => l.friend.id === friendId);
        if (!liveLedger || toPaise(liveLedger.netBalance) === 0) {
          return prev;
        }
        const record = buildSettlementRecord(
          friendId,
          liveLedger.netBalance,
          partialAmount,
          getTodayISO(),
          note,
        );
        if (!record) return prev;

        const formatted = formatCurrency(record.amount, prev.settings.currency);
        const isPartial = toPaise(record.amount) < Math.abs(toPaise(liveLedger.netBalance));
        const msg = isPartial
          ? `Logged ${formatted} with ${liveLedger.friend.name}`
          : `Settled with ${liveLedger.friend.name}`;
        showUndoToast(msg, prev);
        setLiveAnnouncement(`${msg}, ${formatted}`);
        triggerHaptic('confirm');
        return {
          ...prev,
          settlements: [record, ...prev.settlements],
        };
      });
    },
    [showUndoToast],
  );

  const applySmartOffset = useCallback(
    (collectFriendId: string, payFriendId: string, amount: number) => {
      setState((prev) => {
        const collectFriend = prev.friends.find((f) => f.id === collectFriendId);
        const payFriend = prev.friends.find((f) => f.id === payFriendId);
        if (!collectFriend || !payFriend) return prev;

        const liveLedgers = getFriendLedgers(prev).ledgers;
        const collectLedger = liveLedgers.find((l) => l.friend.id === collectFriendId);
        const payLedger = liveLedgers.find((l) => l.friend.id === payFriendId);
        const collectPaise = collectLedger ? toPaise(collectLedger.netBalance) : 0;
        const payPaise = payLedger ? toPaise(payLedger.netBalance) : 0;
        if (collectPaise <= 0 || payPaise >= 0) return prev;

        const safeOffsetPaise = Math.min(toPaise(amount), collectPaise, Math.abs(payPaise));
        if (safeOffsetPaise <= 0) return prev;

        const pair = buildSmartOffsetSettlements(
          collectFriendId,
          collectFriend.name,
          payFriendId,
          payFriend.name,
          fromPaise(safeOffsetPaise),
          getTodayISO(),
        );
        if (!pair) return prev;
        const formatted = formatCurrency(pair[0].amount, prev.settings.currency);
        showUndoToast(
          `Offset ${formatted} (${collectFriend.name} → ${payFriend.name})`,
          prev,
        );
        setLiveAnnouncement(
          `Applied ${formatted} smart offset between ${collectFriend.name} and ${payFriend.name}`,
        );
        triggerHaptic('confirm');
        return {
          ...prev,
          settlements: [...pair, ...prev.settlements],
        };
      });
    },
    [showUndoToast],
  );

  const deleteSettlement = useCallback(
    (settlementId: string) => {
      setState((prev) => {
        const target = prev.settlements.find((s) => s.id === settlementId);
        if (!target) return prev;
        const removedPaired = Boolean(target.offsetGroupId);
        showUndoToast(
          removedPaired ? 'Removed linked smart offset' : 'Removed settlement entry',
          prev,
        );
        return {
          ...prev,
          settlements: prev.settlements.filter(
            (s) =>
              s.id !== settlementId &&
              (!target.offsetGroupId || s.offsetGroupId !== target.offsetGroupId),
          ),
        };
      });
      triggerHaptic('click');
    },
    [showUndoToast],
  );

  const circleSimplification = useMemo(
    () => computeCircleSimplification(state),
    [state],
  );

  const settleTransfer = useCallback(
    (
      fromId: string,
      toId: string,
      amount: number,
      note?: string,
      mode: 'direct' | 'simplified' = 'direct',
    ) => {
      setState((prev) => {
        const livePlan = computeCircleSimplification(prev);
        let newRecords = [];
        let settledAmount = 0;

        if (mode === 'simplified') {
          newRecords = buildSimplifiedTransferSettlements(
            prev,
            fromId,
            toId,
            amount,
            getTodayISO(),
          );
          if (newRecords.length === 0) return prev;
          const payRec = newRecords[newRecords.length - 1];
          settledAmount = payRec.amount;
        } else {
          const liveEdge = livePlan.rawEdges.find(
            (e) => e.fromId === fromId && e.toId === toId,
          );
          if (!liveEdge) return prev;
          const safePaise = Math.min(toPaise(amount), toPaise(liveEdge.amount));
          if (safePaise <= 0) return prev;
          const record = buildTransferSettlementRecord(
            fromId,
            toId,
            fromPaise(safePaise),
            getTodayISO(),
            note,
          );
          if (!record) return prev;
          newRecords = [record];
          settledAmount = record.amount;
        }

        const nameFor = (id: string) =>
          id === 'me' ? 'You' : prev.friends.find((f) => f.id === id)?.name ?? 'Friend';
        const formatted = formatCurrency(settledAmount, prev.settings.currency);
        const msg =
          fromId === 'me' || toId === 'me'
            ? `Settled ${formatted} with ${fromId === 'me' ? nameFor(toId) : nameFor(fromId)}`
            : `Settled ${nameFor(fromId)} → ${nameFor(toId)} (${formatted})`;
        showUndoToast(msg, prev);
        setLiveAnnouncement(msg);
        triggerHaptic('confirm');
        return {
          ...prev,
          settlements: [...newRecords, ...prev.settlements],
        };
      });
    },
    [showUndoToast],
  );

  const applyCircleRewrite = useCallback(() => {
    setState((prev) => {
      const currentPlan = computeCircleSimplification(prev);
      const rewrites = buildCircleRewriteSettlements(
        currentPlan.rawEdges,
        currentPlan.simplifiedTransfers,
        getTodayISO(),
      );
      if (rewrites.length === 0) return prev;
      const msg = `Simplified ${currentPlan.transfersBefore} tabs into ${currentPlan.transfersAfter}`;
      showUndoToast(msg, prev);
      setLiveAnnouncement(msg);
      return {
        ...prev,
        settlements: [...rewrites, ...prev.settlements],
      };
    });
    triggerHaptic('confirm');
  }, [showUndoToast]);

  const updateSettings = useCallback((partial: Partial<Settings>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...partial,
      },
    }));
    triggerHaptic('tick');
  }, []);

  const dismissSampleBanner = useCallback(() => {
    setState((prev) => ({
      ...prev,
      sampleBannerDismissed: true,
    }));
    triggerHaptic('tick');
  }, []);

  const clearAndStartFresh = useCallback(() => {
    setState((prev) => {
      showUndoToast('Cleared local ledger data', prev);
      return createEmptyState(prev.settings);
    });
    triggerHaptic('click');
  }, [showUndoToast]);

  const importAppState = useCallback(
    (imported: TabAppState) => {
      setState(imported);
      triggerHaptic('confirm');
      showInfoToast('Backup imported cleanly');
    },
    [showInfoToast],
  );

  const monthlySummary = useMemo(
    () => getMonthlySummary(state, selectedMonth),
    [state, selectedMonth],
  );

  const friendLedgersData = useMemo(
    () => getFriendLedgers(state),
    [state],
  );

  const smartOffsetPlan = useMemo(
    () => computeSmartOffsets(friendLedgersData.toPayList, friendLedgersData.toCollectList),
    [friendLedgersData],
  );

  return {
    state,
    selectedMonth,
    setSelectedMonth,
    monthlySummary,
    friendLedgersData,
    smartOffsetPlan,
    circleSimplification,
    undoToast,
    infoToast,
    liveAnnouncement,
    showInfoToast,
    undoLastAction,
    dismissUndoToast,
    addFriend,
    ensureFriendsByNames,
    saveExpense,
    deleteExpense,
    settleFriend,
    settleTransfer,
    applySmartOffset,
    applyCircleRewrite,
    deleteSettlement,
    updateSettings,
    dismissSampleBanner,
    clearAndStartFresh,
    importAppState,
  };
}
