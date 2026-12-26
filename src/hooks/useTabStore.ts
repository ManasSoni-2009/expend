import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Expense,
  ExpenseComment,
  ExpenseGroup,
  Friend,
  FxRateSnapshot,
  GroupKind,
  Settings,
  Settlement,
  TabAppState,
  ThemeMode,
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
import {
  computeExpenseDiff,
  getTrashItems,
  makeRevisionEntry,
  purgeExpiredTrash,
  restoreDeletedExpense,
  restoreDeletedGroup,
  restoreDeletedSettlement,
  softDeleteExpense,
  softDeleteGroup,
  softDeleteSettlement,
} from '../engine/auditTrail';
import { getGroupSummaries } from '../engine/groups';
import { createEmptyState } from '../engine/defaults';
import {
  hydrateFromIndexedDB,
  loadInitialStateSync,
  schedulePersistState,
} from '../engine/storage';
import {
  applyThemeToDocument,
  pickNextFriendColorToken,
  resolveThemeMode,
} from '../design/tokens';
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

export interface PendingUpiConfirmation {
  friendId: string;
  friendName: string;
  amount: number;
  upiId: string;
  groupId?: string | null;
}

export function useTabStore() {
  const [state, setState] = useState<TabAppState>(() => purgeExpiredTrash(loadInitialStateSync()));
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getMonthKey(getTodayISO()));
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [infoToast, setInfoToast] = useState<InfoToastState | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const [pendingUpiConfirm, setPendingUpiConfirm] = useState<PendingUpiConfirmation | null>(null);
  const [systemModeTick, setSystemModeTick] = useState(0);

  const undoTimerRef = useRef<number | null>(null);
  const infoTimerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Hydrate from IndexedDB on startup if localStorage was cleared by OS cache pruning
  useEffect(() => {
    let active = true;
    const hasLocal = Boolean(
      window.localStorage.getItem('expend_ledger_state_v2') ||
        window.localStorage.getItem('expend_ledger_state_v1') ||
        window.localStorage.getItem('tab_ledger_state_v1'),
    );
    if (!hasLocal) {
      void hydrateFromIndexedDB().then((idbState) => {
        if (active && idbState) {
          setState(purgeExpiredTrash(idbState));
        }
      });
    }
    return () => {
      active = false;
    };
  }, []);

  // Listen to OS color-scheme changes when theme mode is 'system'
  useEffect(() => {
    if (state.settings.mode !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setSystemModeTick((t) => t + 1);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [state.settings.mode]);

  const resolvedMode: ThemeMode = useMemo(() => {
    void systemModeTick;
    return resolveThemeMode(state.settings.mode);
  }, [state.settings.mode, systemModeTick]);

  // Apply Material You dynamic CSS tokens + native Android system bar sync
  useEffect(() => {
    applyThemeToDocument(state.settings.themeId, state.settings.mode);
  }, [state.settings.themeId, state.settings.mode, resolvedMode]);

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
    }, 4400);
  }, []);

  const showInfoToast = useCallback((message: string) => {
    if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
    const id = `info_${Date.now()}`;
    setInfoToast({ id, message });
    infoTimerRef.current = window.setTimeout(() => {
      setInfoToast(null);
      infoTimerRef.current = null;
    }, 2800);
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

  const addFriend = useCallback((rawName: string, upiId?: string): Friend | null => {
    const clean = rawName.trim();
    if (!clean) return null;

    let createdOrExisting: Friend | null = null;
    setState((prev) => {
      const existing = prev.friends.find(
        (f) => !f.deletedAt && f.name.toLowerCase() === clean.toLowerCase(),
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
        ...(upiId?.trim() ? { upiId: upiId.trim().toLowerCase() } : {}),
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

  const updateFriend = useCallback((friendId: string, partial: Partial<Pick<Friend, 'name' | 'upiId' | 'defaultSplitRatioWithMe'>>) => {
    setState((prev) => ({
      ...prev,
      friends: prev.friends.map((f) => {
        if (f.id !== friendId) return f;
        return {
          ...f,
          ...(partial.name !== undefined ? { name: partial.name.trim() || f.name } : {}),
          ...(partial.upiId !== undefined ? { upiId: partial.upiId.trim().toLowerCase() || undefined } : {}),
          ...(partial.defaultSplitRatioWithMe !== undefined
            ? { defaultSplitRatioWithMe: partial.defaultSplitRatioWithMe }
            : {}),
        };
      }),
    }));
    triggerHaptic('tick');
  }, []);

  const ensureFriendsByNames = useCallback((names: string[]): Friend[] => {
    const cleanNames = names.map((n) => n.trim()).filter(Boolean);
    if (cleanNames.length === 0) return [];
    const resolved: Friend[] = [];

    setState((prev) => {
      const nextFriends = [...prev.friends];
      let mutated = false;
      for (const name of cleanNames) {
        const found = nextFriends.find(
          (f) => !f.deletedAt && f.name.toLowerCase() === name.toLowerCase(),
        );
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
    ): { expense: Expense; revision: NonNullable<Expense['history']>[number] } | null => {
      const nowISO = new Date().toISOString();
      const prev = stateRef.current;
      const mergedFriends = [...prev.friends];
      for (const nf of newFriendsToCreate) {
        if (!mergedFriends.some((f) => f.id === nf.id)) {
          mergedFriends.push(nf);
        }
      }
      const friendNameById = new Map(mergedFriends.map((f) => [f.id, f.name]));
      const actorName = prev.settings.myDisplayName?.trim() || 'You';

      let committedExpense: Expense | null = null;
      let committedRev: NonNullable<Expense['history']>[number] | null = null;

      if (editingExpenseId) {
        const existing = prev.expenses.find((e) => e.id === editingExpenseId);
        if (existing) {
          const rev = computeExpenseDiff(existing, draft, friendNameById, actorName);
          committedRev = rev;
          committedExpense = {
            ...existing,
            ...draft,
            updatedAt: nowISO,
            revision: (existing.revision ?? 1) + 1,
            history: [...(existing.history ?? []), rev].slice(-30),
          };
        }
      } else {
        const createRev = makeRevisionEntry({
          actorName,
          action: 'created',
          summary: `Logged ${formatCurrency(draft.totalAmount, prev.settings.currency)}`,
          at: nowISO,
        });
        committedRev = createRev;
        committedExpense = {
          ...draft,
          id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          createdAt: nowISO,
          updatedAt: nowISO,
          revision: 1,
          history: [createRev],
          comments: draft.comments ?? [],
          deletedAt: null,
        };
      }

      if (!committedExpense || !committedRev) return null;
      const finalExp = committedExpense;

      setState((cur) => {
        const nextFriends = [...cur.friends];
        for (const nf of newFriendsToCreate) {
          if (!nextFriends.some((f) => f.id === nf.id)) nextFriends.push(nf);
        }
        return {
          ...cur,
          friends: nextFriends,
          expenses: editingExpenseId
            ? cur.expenses.map((e) => (e.id === editingExpenseId ? finalExp : e))
            : [finalExp, ...cur.expenses],
        };
      });

      const expMonth = getMonthKey(draft.dateISO);
      setSelectedMonth(expMonth);
      triggerHaptic('confirm');
      setLiveAnnouncement(editingExpenseId ? `Updated ${draft.title}` : `Added ${draft.title}`);
      return { expense: finalExp, revision: committedRev };
    },
    [],
  );

  const addExpenseComment = useCallback(
    (
      expenseId: string,
      body: string,
      disputeFlag = false,
      authorName?: string,
      authorId = 'me',
    ): { comment: ExpenseComment; expense: Expense } | null => {
      const clean = body.trim();
      if (!clean) return null;
      const nowISO = new Date().toISOString();
      const prev = stateRef.current;
      const target = prev.expenses.find((e) => e.id === expenseId);
      if (!target) return null;

      const nextComment: ExpenseComment = {
        id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        authorId,
        authorName: authorName ?? prev.settings.myDisplayName?.trim() ?? 'You',
        body: clean.slice(0, 500),
        createdAt: nowISO,
        disputeFlag,
        resolvedAt: null,
      };
      const comments = [...(target.comments ?? []), nextComment];
      const nextExpense: Expense = {
        ...target,
        comments,
        commentCount: comments.length,
        hasOpenDispute: Boolean(target.hasOpenDispute || disputeFlag),
        updatedAt: nowISO,
      };

      setState((cur) => ({
        ...cur,
        expenses: cur.expenses.map((e) => (e.id === expenseId ? nextExpense : e)),
      }));
      triggerHaptic('tick');
      return { comment: nextComment, expense: nextExpense };
    },
    [],
  );

  const resolveExpenseDispute = useCallback((expenseId: string) => {
    const nowISO = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) => {
        if (e.id !== expenseId) return e;
        return {
          ...e,
          hasOpenDispute: false,
          comments: (e.comments ?? []).map((c) =>
            c.disputeFlag && !c.resolvedAt ? { ...c, resolvedAt: nowISO } : c,
          ),
          updatedAt: nowISO,
        };
      }),
    }));
    triggerHaptic('confirm');
  }, []);

  const deleteExpense = useCallback(
    (expenseId: string) => {
      setState((prev) => {
        const target = prev.expenses.find((e) => e.id === expenseId && !e.deletedAt);
        if (!target) return prev;
        showUndoToast(`Moved "${target.title}" to Trash`, prev);
        setLiveAnnouncement(`Deleted ${target.title}`);
        return softDeleteExpense(prev, expenseId);
      });
      triggerHaptic('click');
    },
    [showUndoToast],
  );

  const settleFriend = useCallback(
    (
      friendId: string,
      _staleNetBalance: number,
      partialAmount?: number,
      note?: string,
      extra?: { groupId?: string | null; paymentMethod?: Settlement['paymentMethod']; upiRef?: string },
    ) => {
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
          extra,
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
        const collectFriend = prev.friends.find((f) => f.id === collectFriendId && !f.deletedAt);
        const payFriend = prev.friends.find((f) => f.id === payFriendId && !f.deletedAt);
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
        showUndoToast(`Offset ${formatted} (${collectFriend.name} → ${payFriend.name})`, prev);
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
        const target = prev.settlements.find((s) => s.id === settlementId && !s.deletedAt);
        if (!target) return prev;
        const removedPaired = Boolean(target.offsetGroupId);
        showUndoToast(
          removedPaired ? 'Moved linked offset to Trash' : 'Moved settlement to Trash',
          prev,
        );
        return softDeleteSettlement(prev, settlementId);
      });
      triggerHaptic('click');
    },
    [showUndoToast],
  );

  const createGroup = useCallback(
    (draft: {
      name: string;
      kind: GroupKind;
      memberIds: string[];
      simplifyDebts?: boolean;
      defaultCurrency?: string;
      colorToken?: string;
    }): ExpenseGroup | null => {
      const clean = draft.name.trim();
      if (!clean) return null;
      const nowISO = new Date().toISOString();
      let created: ExpenseGroup | null = null;
      setState((prev) => {
        const next: ExpenseGroup = {
          id: `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: clean,
          kind: draft.kind,
          colorToken: draft.colorToken ?? pickNextFriendColorToken((prev.groups ?? []).length),
          memberIds: draft.memberIds,
          simplifyDebts: draft.simplifyDebts !== false,
          ...(draft.defaultCurrency ? { defaultCurrency: draft.defaultCurrency } : {}),
          archivedAt: null,
          createdAt: nowISO,
          updatedAt: nowISO,
          deletedAt: null,
        };
        created = next;
        return {
          ...prev,
          groups: [next, ...(prev.groups ?? [])],
        };
      });
      triggerHaptic('confirm');
      return created;
    },
    [],
  );

  const updateGroup = useCallback((groupId: string, partial: Partial<ExpenseGroup>) => {
    const nowISO = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).map((g) =>
        g.id === groupId ? { ...g, ...partial, updatedAt: nowISO } : g,
      ),
    }));
    triggerHaptic('tick');
  }, []);

  const toggleArchiveGroup = useCallback(
    (groupId: string) => {
      const nowISO = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        groups: (prev.groups ?? []).map((g) =>
          g.id === groupId
            ? { ...g, archivedAt: g.archivedAt ? null : nowISO, updatedAt: nowISO }
            : g,
        ),
      }));
      triggerHaptic('tick');
    },
    [],
  );

  const deleteGroup = useCallback(
    (groupId: string) => {
      setState((prev) => {
        const target = (prev.groups ?? []).find((g) => g.id === groupId && !g.deletedAt);
        if (!target) return prev;
        showUndoToast(`Moved "${target.name}" to Trash`, prev);
        return softDeleteGroup(prev, groupId);
      });
      triggerHaptic('click');
    },
    [showUndoToast],
  );

  const restoreExpense = useCallback((id: string) => {
    setState((prev) => restoreDeletedExpense(prev, id));
    triggerHaptic('confirm');
    showInfoToast('Expense restored');
  }, [showInfoToast]);

  const restoreSettlement = useCallback((id: string) => {
    setState((prev) => restoreDeletedSettlement(prev, id));
    triggerHaptic('confirm');
    showInfoToast('Settlement restored');
  }, [showInfoToast]);

  const restoreGroup = useCallback((id: string) => {
    setState((prev) => restoreDeletedGroup(prev, id));
    triggerHaptic('confirm');
    showInfoToast('Group restored');
  }, [showInfoToast]);

  const permanentlyDeleteTrashItem = useCallback(
    (kind: 'expense' | 'settlement' | 'group', id: string) => {
      setState((prev) => {
        if (kind === 'expense') {
          return { ...prev, expenses: prev.expenses.filter((e) => e.id !== id) };
        }
        if (kind === 'group') {
          return { ...prev, groups: (prev.groups ?? []).filter((g) => g.id !== id) };
        }
        const target = prev.settlements.find((s) => s.id === id);
        return {
          ...prev,
          settlements: prev.settlements.filter(
            (s) => s.id !== id && (!target?.offsetGroupId || s.offsetGroupId !== target.offsetGroupId),
          ),
        };
      });
      triggerHaptic('click');
    },
    [],
  );

  const emptyTrash = useCallback(() => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => !e.deletedAt),
      settlements: prev.settlements.filter((s) => !s.deletedAt),
      groups: (prev.groups ?? []).filter((g) => !g.deletedAt),
    }));
    triggerHaptic('confirm');
    showInfoToast('Trash emptied');
  }, [showInfoToast]);

  const saveFxRate = useCallback((fx: FxRateSnapshot) => {
    const key = `${fx.fromCurrency.toUpperCase()}_${fx.toCurrency.toUpperCase()}`;
    setState((prev) => ({
      ...prev,
      fxRates: { ...(prev.fxRates ?? {}), [key]: fx },
      settings: { ...prev.settings, lastFxUpdatedAt: fx.capturedAt },
    }));
  }, []);

  const circleSimplification = useMemo(() => computeCircleSimplification(state), [state]);

  const settleTransfer = useCallback(
    (
      fromId: string,
      toId: string,
      amount: number,
      note?: string,
      mode: 'direct' | 'simplified' = 'direct',
      groupId?: string | null,
    ): Settlement[] => {
      const prev = stateRef.current;
      const scopedState =
        groupId !== undefined
          ? {
              ...prev,
              expenses: prev.expenses.filter((e) => !e.deletedAt && (e.groupId ?? null) === groupId),
              settlements: prev.settlements.filter(
                (s) => !s.deletedAt && (s.groupId ?? null) === groupId,
              ),
            }
          : prev;
      const livePlan = computeCircleSimplification(scopedState);
      let newRecords: Settlement[] = [];
      let settledAmount = 0;

      if (mode === 'simplified') {
        newRecords = buildSimplifiedTransferSettlements(
          prev,
          fromId,
          toId,
          amount,
          getTodayISO(),
          groupId,
        );
        if (newRecords.length === 0) return [];
        settledAmount = newRecords[newRecords.length - 1].amount;
      } else {
        const liveEdge = livePlan.rawEdges.find(
          (e) => e.fromId === fromId && e.toId === toId,
        );
        if (!liveEdge) return [];
        const safePaise = Math.min(toPaise(amount), toPaise(liveEdge.amount));
        if (safePaise <= 0) return [];
        const record = buildTransferSettlementRecord(
          fromId,
          toId,
          fromPaise(safePaise),
          getTodayISO(),
          note,
          groupId,
        );
        if (!record) return [];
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

      setState((cur) => {
        showUndoToast(msg, cur);
        return {
          ...cur,
          settlements: [...newRecords, ...cur.settlements],
        };
      });
      setLiveAnnouncement(msg);
      triggerHaptic('confirm');
      return newRecords;
    },
    [showUndoToast],
  );

  const applyCircleRewrite = useCallback(
    (groupId?: string | null) => {
      setState((prev) => {
        const scopedState =
          groupId !== undefined
            ? {
                ...prev,
                expenses: prev.expenses.filter((e) => !e.deletedAt && (e.groupId ?? null) === groupId),
                settlements: prev.settlements.filter(
                  (s) => !s.deletedAt && (s.groupId ?? null) === groupId,
                ),
              }
            : prev;
        const currentPlan = computeCircleSimplification(scopedState);
        const rewrites = buildCircleRewriteSettlements(
          currentPlan.rawEdges,
          currentPlan.simplifiedTransfers,
          getTodayISO(),
          groupId,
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
    },
    [showUndoToast],
  );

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
      setState(purgeExpiredTrash(imported));
      triggerHaptic('confirm');
      showInfoToast('Backup imported cleanly');
    },
    [showInfoToast],
  );

  const replaceStateSilently = useCallback((next: TabAppState) => {
    setState(purgeExpiredTrash(next));
  }, []);

  const monthlySummary = useMemo(
    () => getMonthlySummary(state, selectedMonth),
    [state, selectedMonth],
  );

  const friendLedgersData = useMemo(() => getFriendLedgers(state), [state]);

  const smartOffsetPlan = useMemo(
    () => computeSmartOffsets(friendLedgersData.toPayList, friendLedgersData.toCollectList),
    [friendLedgersData],
  );

  const groupSummaries = useMemo(() => getGroupSummaries(state), [state]);

  const trashItems = useMemo(() => getTrashItems(state), [state]);

  const beginUpiConfirmation = useCallback((info: PendingUpiConfirmation) => {
    setPendingUpiConfirm(info);
  }, []);

  const confirmPendingUpiSettled = useCallback(() => {
    if (!pendingUpiConfirm) return;
    settleFriend(pendingUpiConfirm.friendId, 0, pendingUpiConfirm.amount, 'Paid via UPI', {
      groupId: pendingUpiConfirm.groupId,
      paymentMethod: 'upi',
    });
    setPendingUpiConfirm(null);
  }, [pendingUpiConfirm, settleFriend]);

  const dismissPendingUpiConfirm = useCallback(() => {
    setPendingUpiConfirm(null);
  }, []);

  return {
    state,
    resolvedMode,
    selectedMonth,
    setSelectedMonth,
    monthlySummary,
    friendLedgersData,
    smartOffsetPlan,
    circleSimplification,
    groupSummaries,
    trashItems,
    undoToast,
    infoToast,
    liveAnnouncement,
    pendingUpiConfirm,
    showInfoToast,
    undoLastAction,
    dismissUndoToast,
    addFriend,
    updateFriend,
    ensureFriendsByNames,
    saveExpense,
    addExpenseComment,
    resolveExpenseDispute,
    deleteExpense,
    settleFriend,
    settleTransfer,
    applySmartOffset,
    applyCircleRewrite,
    deleteSettlement,
    createGroup,
    updateGroup,
    toggleArchiveGroup,
    deleteGroup,
    restoreExpense,
    restoreSettlement,
    restoreGroup,
    permanentlyDeleteTrashItem,
    emptyTrash,
    saveFxRate,
    updateSettings,
    dismissSampleBanner,
    clearAndStartFresh,
    importAppState,
    replaceStateSilently,
    beginUpiConfirmation,
    confirmPendingUpiSettled,
    dismissPendingUpiConfirm,
  };
}
