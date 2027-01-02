import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  Download,
  Home,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { useTabStore } from './hooks/useTabStore';
import { useAppUpdater } from './hooks/useAppUpdater';
import { useCloudSync } from './hooks/useCloudSync';
import { useBackHandler } from './hooks/useBackHandler';
import { useSheetStackState } from './components/SheetStackProvider';
import { hasUserLedgerEntries } from './engine/firebaseGoogleSync';
import {
  dismissFeedbackPrompt,
  ensureFirstSeenTimestamp,
  isFeedbackPromptDismissed,
  readSavedFeedback,
  shouldShowMilestoneFeedbackNote,
  type SavedFeedback,
} from './engine/feedback';
import { getCrossGroupBreakdownForFriend } from './engine/groups';
import { buildUpiPayUri, isValidUpiId, openUpiPaymentUri } from './engine/upi';
import { exportFriendAsCSV, flushPendingPersist } from './engine/storage';
import { shiftMonthKey, buildWhatsAppSummaryNote } from './engine/ledger';
import {
  fetchCircleDoc,
  flushCircleOutbox,
  joinLiveCircleWithInvite,
  loadPendingInvite,
  mergeRemoteCircleRecords,
  parseCircleInviteUrl,
  pullLiveCircleSnapshot,
  pushCircleComment,
  pushCircleDisputeResolve,
  pushCircleExpenseWithHistory,
  pushCircleSettlements,
  resolvePerspectiveContext,
  savePendingInvite,
  type CircleActivityEvent,
  type ParsedInviteLink,
  type RemoteCircleDoc,
} from './engine/circleSync';
import {
  ensureReceiptFonts,
  renderFriendReceiptPngBase64,
  shareReceiptWithImage,
} from './engine/receiptImage';
import { formatCurrency } from './engine/currency';
import { TopBar } from './components/TopBar';
import { FloatingDock, type ActiveTab } from './components/FloatingDock';
import { HomeView } from './components/HomeView';
import { PeopleView } from './components/PeopleView';
import { InsightsView } from './components/InsightsView';
import { QuickAddSheet } from './components/QuickAddSheet';
import { FriendDrawer } from './components/FriendDrawer';
import { GroupDrawer } from './components/GroupDrawer';
import { ExpenseDetailSheet } from './components/ExpenseDetailSheet';
import { TrashSheet } from './components/TrashSheet';
import { ActivitySheet } from './components/ActivitySheet';
import { InviteJoinSheet } from './components/InviteJoinSheet';
import { SettingsSheet } from './components/SettingsSheet';
import { CircleSimplifySheet } from './components/CircleSimplifySheet';
import { UpdateSheet } from './components/UpdateSheet';
import { FeedbackSheet } from './components/FeedbackSheet';
import {
  V2UpdateTourOverlay,
  markV2TourSeen,
  shouldShowV2Tour,
} from './components/V2UpdateTourOverlay';
import { OnboardingOverlay } from './components/OnboardingOverlay';
import { GlassRevealSplash, shouldPlayLaunchReveal } from './components/GlassRevealSplash';
import type { Expense, ExpenseGroup, ExpenseType, Friend } from './types/ledger';
import { openSafeExternalUrl } from './config/release';
import { pickNextFriendColorToken } from './design/tokens';
import { SPRING_EXPRESSIVE, SPRING_SHEET, SPRING_SNAPPY, TAB_GLIDE_TRANSITION } from './design/motion';
import { triggerHaptic } from './design/haptics';

const ONBOARDING_DONE_KEY = 'expend_onboarding_done';

const TAB_ORDER: Record<ActiveTab, number> = {
  home: 0,
  people: 1,
  insights: 2,
};

const TAB_GLIDE_VARIANTS = {
  enter: (dir: number) => ({ x: dir * 24, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir * -16, opacity: 0 }),
};

export function App() {
  const {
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
    clearAndStartFresh,
    importAppState,
    replaceStateSilently,
    beginUpiConfirmation,
    confirmPendingUpiSettled,
    dismissPendingUpiConfirm,
  } = useTabStore();

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [peopleSubTab, setPeopleSubTab] = useState<'friends' | 'groups'>('friends');
  const prevTabRef = useRef<ActiveTab>('home');
  const [tabDirection, setTabDirection] = useState<number>(1);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddInitialType, setQuickAddInitialType] = useState<ExpenseType>('solo');
  const [quickAddGroupId, setQuickAddGroupId] = useState<string | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [detailExpenseId, setDetailExpenseId] = useState<string | null>(null);
  const [activeFriendId, setActiveFriendId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [simplifyOpen, setSimplifyOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityEvents, setActivityEvents] = useState<CircleActivityEvent[]>([]);
  const [hasUnreadActivity, setHasUnreadActivity] = useState(false);
  const [pendingInvite, setPendingInviteState] = useState<ParsedInviteLink | null>(() =>
    loadPendingInvite(),
  );
  const setPendingInvite = useCallback((next: ParsedInviteLink | null) => {
    savePendingInvite(next);
    setPendingInviteState(next);
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<SavedFeedback | null>(() =>
    readSavedFeedback(),
  );
  const [feedbackNoteDismissed, setFeedbackNoteDismissed] = useState<boolean>(() =>
    isFeedbackPromptDismissed(),
  );
  const [firstSeenMs] = useState<number>(() => ensureFirstSeenTimestamp());
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    try {
      const done = window.localStorage.getItem(ONBOARDING_DONE_KEY) === '1';
      if (done) return false;
      return !hasUserLedgerEntries(state);
    } catch {
      return false;
    }
  });
  const [v2TourOpen, setV2TourOpen] = useState<boolean>(() =>
    shouldShowV2Tour(state.expenses.length > 0 || state.settlements.length > 0),
  );
  const [launchRevealOpen, setLaunchRevealOpen] = useState<boolean>(() => {
    const hasUrlDeepLink =
      typeof window !== 'undefined' &&
      (window.location.search.includes('join=') ||
        window.location.search.includes('c=') ||
        Boolean((window as unknown as { __expendPendingDeepLink?: string }).__expendPendingDeepLink));
    return shouldPlayLaunchReveal(hasUrlDeepLink || Boolean(pendingInvite));
  });
  const circleDocsCacheRef = useRef<Map<string, RemoteCircleDoc>>(new Map());

  // Flush queued live-circle mutations automatically when back online
  useEffect(() => {
    const onOnline = () => {
      void flushCircleOutbox().then((n) => {
        if (n > 0) showInfoToast(`Synced ${n} queued update${n === 1 ? '' : 's'}`);
      });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [showInfoToast]);

  const stateRef = useRef(state);
  stateRef.current = state;
  const firebaseUidRef = useRef<string | undefined>(undefined);

  const liveGroups = useMemo(
    () => (state.groups ?? []).filter((g) => !g.deletedAt && Boolean(g.sharedCircleId)),
    [state.groups],
  );
  const hasLiveGroups = liveGroups.length > 0;

  const handleSyncLiveGroup = useCallback(
    async (groupId: string, circleId: string) => {
      await flushCircleOutbox();
      const [circleDoc, snap] = await Promise.all([
        fetchCircleDoc(circleId),
        pullLiveCircleSnapshot(circleId),
      ]);
      if (circleDoc) circleDocsCacheRef.current.set(circleId, circleDoc);
      if (!snap) return;
      const latest = stateRef.current;
      const gName = (latest.groups ?? []).find((g) => g.id === groupId)?.name;
      const ctx = resolvePerspectiveContext(circleDoc, firebaseUidRef.current);
      const nextFriends = [...latest.friends];
      if (circleDoc && ctx.ownerLocalFriendId && circleDoc.participantMap.me) {
        if (!nextFriends.some((f) => f.id === ctx.ownerLocalFriendId)) {
          nextFriends.push({
            id: ctx.ownerLocalFriendId,
            name: circleDoc.participantMap.me.name || 'Owner',
            colorToken: circleDoc.participantMap.me.colorToken || 'sage',
            createdAt: new Date().toISOString(),
            ...(circleDoc.participantMap.me.upiId ? { upiId: circleDoc.participantMap.me.upiId } : {}),
          });
        }
      }
      replaceStateSilently(
        mergeRemoteCircleRecords(
          { ...latest, friends: nextFriends },
          groupId,
          snap.expenses,
          snap.settlements,
          nextFriends,
          ctx,
        ),
      );
      if (snap.activity.length > 0) {
        setActivityEvents((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          const added = snap.activity
            .filter((a) => !seen.has(a.id))
            .map((a) => ({ ...a, circleName: gName }));
          if (added.length > 0) setHasUnreadActivity(true);
          return [...added, ...prev]
            .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
            .slice(0, 60);
        });
      }
    },
    [replaceStateSilently],
  );

  // App Link & Web PWA deep-link listener for /j.html live invites and /r.html receipts
  useEffect(() => {
    const handleDeepLink = (rawUrl: string) => {
      if (!rawUrl) return;
      const parsedInvite = parseCircleInviteUrl(rawUrl);
      if (parsedInvite) {
        setPendingInvite(parsedInvite);
        return;
      }
      if (rawUrl.includes('/r.html')) {
        openSafeExternalUrl(rawUrl);
      }
    };
    const w = window as unknown as {
      __expendOnDeepLink?: (url: string) => void;
      __expendPendingDeepLink?: string;
    };
    w.__expendOnDeepLink = handleDeepLink;

    // Drain any cold-start deep link buffered by MainActivity before React mounted
    if (w.__expendPendingDeepLink) {
      const buffered = w.__expendPendingDeepLink;
      delete w.__expendPendingDeepLink;
      handleDeepLink(buffered);
    }
    try {
      const bridge = window.ExpendNativeBridge ?? window.TabNativeBridge;
      const nativeUrl = (bridge as { consumePendingDeepLink?: () => string } | undefined)?.consumePendingDeepLink?.();
      if (nativeUrl) handleDeepLink(nativeUrl);
    } catch {
      // Ignore missing native bridge on web
    }

    // Cold-start web PWA ?join=<circleId>#k=... check
    if (window.location.search.includes('join=') || window.location.search.includes('c=')) {
      const parsed = parseCircleInviteUrl(window.location.href);
      if (parsed) {
        setPendingInvite(parsed);
        try {
          window.history.replaceState({}, '', window.location.pathname);
        } catch {
          // Ignore restricted history
        }
      }
    }
    return () => {
      delete w.__expendOnDeepLink;
    };
  }, [setPendingInvite]);

  // Foreground 18-second poll strictly while a live GroupDrawer is open & visible (Spark-friendly)
  useEffect(() => {
    if (!activeGroupId) return;
    const grp = (state.groups ?? []).find((g) => g.id === activeGroupId && !g.deletedAt);
    if (!grp?.sharedCircleId) return;
    const circleId = grp.sharedCircleId;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void handleSyncLiveGroup(grp.id, circleId);
      }
    }, 18000);
    return () => window.clearInterval(timer);
  }, [activeGroupId, state.groups, handleSyncLiveGroup]);

  // Desktop keyboard shortcuts (ignored while typing inside inputs/textareas)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setEditingExpense(null);
        setQuickAddInitialType('solo');
        setQuickAddGroupId(null);
        setQuickAddOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        setActiveTab('insights');
        window.setTimeout(() => {
          document.getElementById('ledger-search-input')?.focus();
        }, 120);
      } else if (e.key === '[') {
        setSelectedMonth(shiftMonthKey(selectedMonth, -1));
      } else if (e.key === ']') {
        setSelectedMonth(shiftMonthKey(selectedMonth, 1));
      } else if (e.key === '1') {
        setActiveTab('home');
      } else if (e.key === '2') {
        setActiveTab('people');
      } else if (e.key === '3') {
        setActiveTab('insights');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedMonth, setSelectedMonth]);

  const handleOpenUpdates = useCallback(() => setUpdatesOpen(true), []);
  const handleCloseUpdates = useCallback(() => setUpdatesOpen(false), []);
  const handleOpenFeedback = useCallback(() => setFeedbackOpen(true), []);
  const handleCloseFeedback = useCallback(() => setFeedbackOpen(false), []);
  const handleFeedbackSaved = useCallback((saved: SavedFeedback) => {
    setSavedFeedback(saved);
    dismissFeedbackPrompt();
    setFeedbackNoteDismissed(true);
  }, []);
  const handleDismissFeedbackNote = useCallback(() => {
    dismissFeedbackPrompt();
    setFeedbackNoteDismissed(true);
  }, []);
  const handleDismissV2Tour = useCallback(() => {
    markV2TourSeen();
    setV2TourOpen(false);
  }, []);
  const handleReplayV2Tour = useCallback(() => {
    setSettingsOpen(false);
    setV2TourOpen(true);
  }, []);
  const handleCompleteOnboarding = useCallback(() => {
    setOnboardingOpen(false);
    try {
      window.localStorage.setItem(ONBOARDING_DONE_KEY, '1');
    } catch {
      // Ignore storage denial
    }
  }, []);
  const handleReplayOnboarding = useCallback(() => {
    setSettingsOpen(false);
    setOnboardingOpen(true);
  }, []);

  const updater = useAppUpdater({
    autoCheckEnabled: state.settings.autoCheckUpdates !== false,
    notificationsEnabled: state.settings.releaseNotifications !== false,
    onOpenUpdatesSheet: handleOpenUpdates,
    onShowInfo: showInfoToast,
  });

  const cloudSync = useCloudSync({
    state,
    onImportRemoteState: importAppState,
    onShowInfo: showInfoToast,
  });
  firebaseUidRef.current = cloudSync.account?.firebaseUid;

  const handleJoinInvite = useCallback(
    async (params: {
      invite: ParsedInviteLink;
      displayName: string;
      slotId?: string;
    }): Promise<{ ok: boolean; error?: string; requiresAuth?: boolean }> => {
      const res = await joinLiveCircleWithInvite({
        circleId: params.invite.circleId,
        inviteCode: params.invite.inviteCode,
        displayName: params.displayName,
        slotId: params.slotId,
      });
      if (!res.ok) {
        triggerHaptic('reject');
        showInfoToast(res.error);
        return { ok: false, error: res.error, requiresAuth: res.requiresAuth };
      }
      const myUid = res.uid || firebaseUidRef.current;
      const [circleDoc, snap] = await Promise.all([
        fetchCircleDoc(params.invite.circleId),
        pullLiveCircleSnapshot(params.invite.circleId),
      ]);
      if (circleDoc) circleDocsCacheRef.current.set(params.invite.circleId, circleDoc);
      const ctx = resolvePerspectiveContext(circleDoc, myUid);
      const latest = stateRef.current;
      const existingGroup = (latest.groups ?? []).find(
        (g) => g.sharedCircleId === params.invite.circleId || g.id === `grp_live_${params.invite.circleId}`,
      );
      const localGroupId = existingGroup?.id ?? `grp_live_${params.invite.circleId}`;
      const nextFriends: Friend[] = [...latest.friends];
      const memberIds: string[] = existingGroup ? [...existingGroup.memberIds] : [];

      if (circleDoc?.participantMap) {
        for (const [pid, pInfo] of Object.entries(circleDoc.participantMap)) {
          if (myUid && pInfo.claimedByUid === myUid) continue;
          const localPid = pid === 'me' && ctx.ownerLocalFriendId ? ctx.ownerLocalFriendId : pid;
          if (!nextFriends.some((f) => f.id === localPid)) {
            nextFriends.push({
              id: localPid,
              name: pInfo.name,
              colorToken: pInfo.colorToken || pickNextFriendColorToken(nextFriends.length),
              createdAt: new Date().toISOString(),
              ...(pInfo.upiId ? { upiId: pInfo.upiId } : {}),
            });
          } else {
            const idx = nextFriends.findIndex((f) => f.id === localPid);
            if (idx >= 0 && nextFriends[idx].deletedAt) {
              nextFriends[idx] = { ...nextFriends[idx], deletedAt: null };
            }
          }
          if (!memberIds.includes(localPid)) memberIds.push(localPid);
        }
      }

      const nowISO = new Date().toISOString();
      const nextGroup: ExpenseGroup = existingGroup
        ? {
            ...existingGroup,
            name: circleDoc?.name || existingGroup.name || params.invite.groupName || 'Shared Group',
            kind: circleDoc?.kind || existingGroup.kind,
            colorToken: circleDoc?.colorToken || existingGroup.colorToken,
            memberIds,
            simplifyDebts: circleDoc?.simplifyDebts !== false,
            defaultCurrency: circleDoc?.defaultCurrency ?? existingGroup.defaultCurrency,
            sharedCircleId: params.invite.circleId,
            archivedAt: null,
            deletedAt: null,
            updatedAt: nowISO,
          }
        : {
            id: localGroupId,
            name: circleDoc?.name || params.invite.groupName || 'Shared Group',
            kind: circleDoc?.kind || 'trip',
            colorToken: circleDoc?.colorToken || 'sage',
            memberIds,
            simplifyDebts: circleDoc?.simplifyDebts !== false,
            defaultCurrency: circleDoc?.defaultCurrency,
            sharedCircleId: params.invite.circleId,
            createdAt: nowISO,
            updatedAt: nowISO,
            deletedAt: null,
          };
      const baseWithGroup = {
        ...latest,
        friends: nextFriends,
        groups: existingGroup
          ? (latest.groups ?? []).map((g) => (g.id === existingGroup.id ? nextGroup : g))
          : [nextGroup, ...(latest.groups ?? [])],
      };
      replaceStateSilently(
        snap
          ? mergeRemoteCircleRecords(baseWithGroup, localGroupId, snap.expenses, snap.settlements, nextFriends, ctx)
          : baseWithGroup,
      );
      window.setTimeout(() => flushPendingPersist(), 0);
      setPeopleSubTab('groups');
      prevTabRef.current = 'people';
      setActiveTab('people');
      setActiveGroupId(localGroupId);
      setPendingInvite(null);
      triggerHaptic('confirm');
      showInfoToast(`Joined ${nextGroup.name}`);
      return { ok: true };
    },
    [replaceStateSilently, showInfoToast, setPendingInvite],
  );

  const getLiveCtxForCircle = useCallback(
    (circleId: string) =>
      resolvePerspectiveContext(
        circleDocsCacheRef.current.get(circleId) ?? null,
        cloudSync.account?.firebaseUid,
      ),
    [cloudSync.account?.firebaseUid],
  );

  const handleSaveExpense = useCallback(
    (draft: Omit<Expense, 'id' | 'createdAt'>, editingExpenseId?: string, newFriends: Friend[] = []) => {
      const committed = saveExpense(draft, editingExpenseId, newFriends);
      if (!committed?.expense.groupId) return;
      const grp = (stateRef.current.groups ?? []).find((g) => g.id === committed.expense.groupId && !g.deletedAt);
      if (!grp?.sharedCircleId) return;
      const validIds = new Set(
        [...stateRef.current.friends, ...newFriends].filter((f) => !f.deletedAt).map((f) => f.id),
      );
      void pushCircleExpenseWithHistory(
        grp.sharedCircleId,
        committed.expense,
        committed.revision,
        `${editingExpenseId ? 'updated' : 'logged'} "${committed.expense.title}"`,
        validIds,
        getLiveCtxForCircle(grp.sharedCircleId),
      );
    },
    [saveExpense, getLiveCtxForCircle],
  );

  const handleDeleteExpense = useCallback(
    (expenseId: string) => {
      const target = stateRef.current.expenses.find((e) => e.id === expenseId && !e.deletedAt);
      deleteExpense(expenseId);
      if (!target?.groupId) return;
      const grp = (stateRef.current.groups ?? []).find((g) => g.id === target.groupId && !g.deletedAt);
      if (!grp?.sharedCircleId) return;
      const deletedExp: Expense = {
        ...target,
        deletedAt: new Date().toISOString(),
        revision: (target.revision ?? 1) + 1,
      };
      void pushCircleExpenseWithHistory(
        grp.sharedCircleId,
        deletedExp,
        {
          id: `rev_del_${Date.now()}`,
          at: deletedExp.deletedAt!,
          actorId: 'me',
          actorName: stateRef.current.settings.myDisplayName?.trim() || 'You',
          action: 'deleted',
          summary: 'Moved to Trash',
        },
        `removed "${target.title}"`,
        new Set(stateRef.current.friends.filter((f) => !f.deletedAt).map((f) => f.id)),
        getLiveCtxForCircle(grp.sharedCircleId),
      );
    },
    [deleteExpense, getLiveCtxForCircle],
  );

  const handleResolveDispute = useCallback(
    (expenseId: string) => {
      const target = stateRef.current.expenses.find((e) => e.id === expenseId);
      const openIds = (target?.comments ?? [])
        .filter((c) => c.disputeFlag && !c.resolvedAt)
        .map((c) => c.id);
      resolveExpenseDispute(expenseId);
      if (!target?.groupId) return;
      const grp = (stateRef.current.groups ?? []).find((g) => g.id === target.groupId && !g.deletedAt);
      if (!grp?.sharedCircleId) return;
      void pushCircleDisputeResolve(grp.sharedCircleId, expenseId, openIds);
    },
    [resolveExpenseDispute],
  );

  const handleAddComment = useCallback(
    (expenseId: string, body: string, disputeFlag = false) => {
      const committed = addExpenseComment(expenseId, body, disputeFlag);
      if (!committed?.expense.groupId) return;
      const grp = (stateRef.current.groups ?? []).find((g) => g.id === committed.expense.groupId && !g.deletedAt);
      if (!grp?.sharedCircleId) return;
      void pushCircleComment(
        grp.sharedCircleId,
        expenseId,
        committed.comment,
        committed.expense.title,
      );
    },
    [addExpenseComment],
  );

  const handleSettleTransfer = useCallback(
    (
      fromId: string,
      toId: string,
      amount: number,
      note?: string,
      mode: 'direct' | 'simplified' = 'direct',
      groupId?: string | null,
    ) => {
      const records = settleTransfer(fromId, toId, amount, note, mode, groupId);
      if (!groupId || records.length === 0) return;
      const grp = (stateRef.current.groups ?? []).find((g) => g.id === groupId && !g.deletedAt);
      if (!grp?.sharedCircleId) return;
      const actor = stateRef.current.settings.myDisplayName?.trim() || 'You';
      void pushCircleSettlements(
        grp.sharedCircleId,
        records,
        actor,
        note || `settled ${formatCurrency(amount, stateRef.current.settings.currency)}`,
        getLiveCtxForCircle(grp.sharedCircleId),
      );
    },
    [settleTransfer, getLiveCtxForCircle],
  );

  const sheetStackState = useSheetStackState();
  const anySheetOpen =
    sheetStackState.modalStackCount > 0 ||
    quickAddOpen ||
    Boolean(activeFriendId) ||
    Boolean(activeGroupId) ||
    Boolean(detailExpenseId) ||
    Boolean(pendingInvite) ||
    simplifyOpen ||
    trashOpen ||
    activityOpen ||
    settingsOpen ||
    updatesOpen ||
    feedbackOpen;

  const showMilestoneFeedbackNote = useMemo(
    () =>
      !onboardingOpen &&
      shouldShowMilestoneFeedbackNote({
        expenseCount: state.expenses.filter((e) => !e.deletedAt).length,
        firstSeenMs,
        dismissed: feedbackNoteDismissed,
        alreadyRated: Boolean(savedFeedback),
      }),
    [onboardingOpen, state.expenses, firstSeenMs, feedbackNoteDismissed, savedFeedback],
  );

  const activeFriendLedger = useMemo(
    () => friendLedgersData.ledgers.find((l) => l.friend.id === activeFriendId) ?? null,
    [friendLedgersData.ledgers, activeFriendId],
  );

  const activeFriendCrossGroups = useMemo(
    () => (activeFriendId ? getCrossGroupBreakdownForFriend(state, activeFriendId) : []),
    [state, activeFriendId],
  );

  const activeGroupSummary = useMemo(
    () => groupSummaries.find((s) => s.group.id === activeGroupId) ?? null,
    [groupSummaries, activeGroupId],
  );

  const detailExpense = useMemo(
    () => state.expenses.find((e) => e.id === detailExpenseId && !e.deletedAt) ?? null,
    [state.expenses, detailExpenseId],
  );

  const lastSettlementByFriendId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const l of friendLedgersData.ledgers) {
      if (l.simplification.lastSettlementDateISO) {
        map[l.friend.id] = l.simplification.lastSettlementDateISO;
      }
    }
    return map;
  }, [friendLedgersData.ledgers]);

  const activeFriends = useMemo(
    () => state.friends.filter((f) => !f.deletedAt),
    [state.friends],
  );

  const v2TourVisible = v2TourOpen && !onboardingOpen && !anySheetOpen;

  useBackHandler(
    useMemo(
      () => [
        { active: updatesOpen, close: () => setUpdatesOpen(false) },
        { active: feedbackOpen, close: () => setFeedbackOpen(false) },
        { active: trashOpen, close: () => setTrashOpen(false) },
        { active: activityOpen, close: () => setActivityOpen(false) },
        { active: settingsOpen, close: () => setSettingsOpen(false) },
        { active: simplifyOpen, close: () => setSimplifyOpen(false) },
        {
          active: quickAddOpen,
          close: () => {
            setQuickAddOpen(false);
            setEditingExpense(null);
            setQuickAddGroupId(null);
          },
        },
        { active: Boolean(detailExpenseId), close: () => setDetailExpenseId(null) },
        { active: Boolean(pendingInvite), close: () => setPendingInvite(null) },
        { active: Boolean(activeGroupId), close: () => setActiveGroupId(null) },
        { active: Boolean(activeFriendId), close: () => setActiveFriendId(null) },
        { active: v2TourVisible, close: handleDismissV2Tour },
      ],
      [
        v2TourVisible,
        handleDismissV2Tour,
        updatesOpen,
        feedbackOpen,
        trashOpen,
        activityOpen,
        settingsOpen,
        simplifyOpen,
        activeFriendId,
        activeGroupId,
        detailExpenseId,
        pendingInvite,
        quickAddOpen,
      ],
    ),
  );

  const openNewQuickAdd = useCallback((initial: ExpenseType = 'solo', groupId: string | null = null) => {
    setEditingExpense(null);
    setQuickAddInitialType(initial);
    setQuickAddGroupId(groupId);
    setQuickAddOpen(true);
  }, []);

  const openQuickHangout = useCallback(() => openNewQuickAdd('i_paid'), [openNewQuickAdd]);
  const handleDockQuickAdd = useCallback(() => openNewQuickAdd('solo'), [openNewQuickAdd]);

  const openEditQuickAdd = useCallback((expense: Expense) => {
    // Shared/commented/multi-payer expenses open calmly in ExpenseDetailSheet first
    if (
      expense.hasOpenDispute ||
      (expense.comments && expense.comments.length > 0) ||
      (expense.payers && expense.payers.length > 1)
    ) {
      setDetailExpenseId(expense.id);
      return;
    }
    setEditingExpense(expense);
    setQuickAddGroupId(expense.groupId ?? null);
    setQuickAddOpen(true);
  }, []);

  const openEditExpenseById = useCallback(
    (expenseId: string) => {
      const target = state.expenses.find((e) => e.id === expenseId && !e.deletedAt);
      if (target) openEditQuickAdd(target);
    },
    [state.expenses, openEditQuickAdd],
  );

  const handleSelectTab = useCallback((nextTab: ActiveTab) => {
    const prevOrder = TAB_ORDER[prevTabRef.current];
    const nextOrder = TAB_ORDER[nextTab];
    setTabDirection(nextOrder >= prevOrder ? 1 : -1);
    prevTabRef.current = nextTab;
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handlePayFriendUpi = useCallback(
    (friendId: string) => {
      const ledger = friendLedgersData.ledgers.find((l) => l.friend.id === friendId);
      if (!ledger || ledger.status !== 'to_pay' || !ledger.friend.upiId || !isValidUpiId(ledger.friend.upiId)) {
        setActiveFriendId(friendId);
        return;
      }
      const amt = Math.abs(ledger.netBalance);
      const uri = buildUpiPayUri({
        pa: ledger.friend.upiId,
        pn: ledger.friend.name,
        am: amt,
        tn: 'expend settlement',
      });
      if (openUpiPaymentUri(uri)) {
        beginUpiConfirmation({
          friendId,
          friendName: ledger.friend.name,
          amount: amt,
          upiId: ledger.friend.upiId,
        });
      }
    },
    [friendLedgersData.ledgers, beginUpiConfirmation],
  );

  const handleShareFriendQuick = useCallback(
    (friendId: string) => {
      const ledger = friendLedgersData.ledgers.find((l) => l.friend.id === friendId);
      if (!ledger) return;
      void (async () => {
        try {
          await ensureReceiptFonts();
          const text = buildWhatsAppSummaryNote(ledger, state.settings.currency);
          const pngBase64 = renderFriendReceiptPngBase64(ledger, state.settings.currency, {
            themeId: state.settings.themeId,
            mode: resolvedMode,
            myUpiId: state.settings.myUpiId,
            myDisplayName: state.settings.myDisplayName,
          });
          if (!pngBase64) return;
          await shareReceiptWithImage({
            title: `expend · ${ledger.friend.name}`,
            text,
            pngBase64,
            filename: `expend-${ledger.friend.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
          });
          triggerHaptic('confirm');
        } catch {
          showInfoToast('Unable to share receipt');
        }
      })();
    },
    [friendLedgersData.ledgers, state.settings, resolvedMode, showInfoToast],
  );

  const handleExportFriendCsv = useCallback(
    (friendId: string) => {
      const friend = state.friends.find((f) => f.id === friendId);
      const csv = exportFriendAsCSV(state, friendId);
      const filename = `expend-${(friend?.name ?? 'friend').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
      const bridge = window.ExpendNativeBridge ?? window.TabNativeBridge;
      if (bridge?.exportFile) {
        bridge.exportFile(filename, 'text/csv', csv);
      } else {
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
      triggerHaptic('confirm');
      showInfoToast('Friend CSV exported');
    },
    [state, showInfoToast],
  );

  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);
  const handleOpenSimplify = useCallback(() => setSimplifyOpen(true), []);
  const handleCloseSimplify = useCallback(() => setSimplifyOpen(false), []);
  const handleCloseFriend = useCallback(() => setActiveFriendId(null), []);
  const handleOpenFriend = useCallback((fid: string) => setActiveFriendId(fid), []);
  const handleOpenGroup = useCallback((gid: string) => {
    setPeopleSubTab('groups');
    setActiveGroupId(gid);
  }, []);
  const handleCloseGroup = useCallback(() => setActiveGroupId(null), []);
  const handleOpenActivity = useCallback(() => {
    setHasUnreadActivity(false);
    setActivityOpen(true);
  }, []);
  const handleViewAllLedger = useCallback(() => handleSelectTab('insights'), [handleSelectTab]);
  const handleSettleFriend = useCallback(
    (fid: string, net: number, partial?: number, note?: string) =>
      settleFriend(fid, net, partial, note),
    [settleFriend],
  );
  const handleCloseQuickAdd = useCallback(() => {
    setQuickAddOpen(false);
    setEditingExpense(null);
    setQuickAddGroupId(null);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="relative min-h-[100dvh] w-full flex justify-center selection:bg-[var(--md-primary-container)] bg-[var(--md-surface-dim)] overflow-x-clip"
        style={{ color: 'var(--md-on-surface)' }}
      >
        {/* Responsive Desktop / Tablet Left Rail (>= 900px only; hidden on mobile) */}
        <aside
          aria-label="Desktop navigation"
          className="desktop-rail sticky top-0 h-[100dvh] w-[228px] shrink-0 flex-col justify-between p-5 border-r border-[color-mix(in_srgb,var(--md-on-surface)_7%,transparent)] bg-[var(--md-surface)]"
        >
          <div className="space-y-6">
            <div className="flex items-center gap-2.5 px-2">
              <img src="./icons/expend-icon.svg" alt="expend" className="w-8 h-8 rounded-[10px]" />
              <span className="font-display font-extrabold text-[19px] tracking-[-0.03em] text-[var(--md-on-surface)]">
                expend
              </span>
            </div>

            <nav className="space-y-1">
              {(
                [
                  { id: 'home' as const, label: 'Pulse', Icon: Home },
                  { id: 'people' as const, label: 'People & Groups', Icon: Users },
                  { id: 'insights' as const, label: 'Ledger', Icon: BarChart3 },
                ]
              ).map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectTab(id)}
                    className="w-full min-h-[44px] px-3.5 rounded-[14px] flex items-center gap-3 text-[13.5px] font-semibold cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--md-primary-container)' : 'transparent',
                      color: active ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
                    }}
                  >
                    <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.8} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              onClick={handleDockQuickAdd}
              className="primary-solid-btn w-full h-[46px] rounded-full font-display font-bold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" strokeWidth={2.6} />
              <span>Log expense</span>
            </motion.button>
          </div>

          <div className="space-y-1">
            {hasLiveGroups && (
              <button
                type="button"
                onClick={handleOpenActivity}
                className="w-full min-h-[42px] px-3.5 rounded-[14px] flex items-center gap-3 text-[13px] font-medium text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)] cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                <span>Live activity</span>
                {hasUnreadActivity && (
                  <span className="ml-auto w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--md-owe-fg)' }} />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenSettings}
              className="w-full min-h-[42px] px-3.5 rounded-[14px] flex items-center gap-3 text-[13px] font-medium text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)] cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Preferences</span>
            </button>
          </div>
        </aside>

        {/* Native iOS / Android 16 Scale-Back Presentation Wrapper (stays still during cold launch) */}
        <motion.div
          animate={{
            scale: anySheetOpen ? 0.955 : 1,
            borderRadius: anySheetOpen ? 28 : 0,
          }}
          transition={SPRING_SHEET}
          style={{ transformOrigin: 'center 18%', willChange: 'transform' }}
          className="relative z-10 w-full max-w-[430px] min-[900px]:max-w-[740px] min-h-[100dvh] flex flex-col bg-[var(--md-surface)] overflow-x-clip"
        >
          <TopBar
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
            onOpenSettings={handleOpenSettings}
            themeId={state.settings.themeId}
            expenses={state.expenses}
            hasUpdateAvailable={updater.hasUpdate}
            hasLiveGroups={hasLiveGroups}
            hasUnreadActivity={hasUnreadActivity}
            onOpenActivity={handleOpenActivity}
          />

          <main className="relative z-10 flex-1 overflow-x-clip app-scroll">
            <AnimatePresence mode="popLayout" custom={tabDirection} initial={false}>
              {activeTab === 'home' && (
                <motion.div
                  key="tab-home"
                  custom={tabDirection}
                  variants={TAB_GLIDE_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={TAB_GLIDE_TRANSITION}
                  style={{ willChange: 'transform, opacity' }}
                >
                  <HomeView
                    selectedMonth={selectedMonth}
                    monthlySummary={monthlySummary}
                    monthlyBudget={state.settings.monthlyBudget}
                    currency={state.settings.currency}
                    friends={state.friends}
                    toPayList={friendLedgersData.toPayList}
                    toCollectList={friendLedgersData.toCollectList}
                    pendingList={friendLedgersData.pendingList}
                    totalToPay={friendLedgersData.totalToPay}
                    totalToCollect={friendLedgersData.totalToCollect}
                    onSettleFriend={handleSettleFriend}
                    onOpenFriend={handleOpenFriend}
                    onPayUpi={handlePayFriendUpi}
                    onShareFriend={handleShareFriendQuick}
                    onEditExpense={openEditQuickAdd}
                    onOpenQuickHangout={openQuickHangout}
                    onViewAllLedger={handleViewAllLedger}
                    showMilestoneFeedbackNote={showMilestoneFeedbackNote}
                    onOpenFeedback={handleOpenFeedback}
                    onDismissFeedbackNote={handleDismissFeedbackNote}
                  />
                </motion.div>
              )}

              {activeTab === 'people' && (
                <motion.div
                  key="tab-people"
                  custom={tabDirection}
                  variants={TAB_GLIDE_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={TAB_GLIDE_TRANSITION}
                  style={{ willChange: 'transform, opacity' }}
                >
                  <PeopleView
                    ledgers={friendLedgersData.ledgers}
                    friends={state.friends}
                    groupSummaries={groupSummaries}
                    totalToPay={friendLedgersData.totalToPay}
                    totalToCollect={friendLedgersData.totalToCollect}
                    smartOffsetPlan={smartOffsetPlan}
                    circlePlan={circleSimplification}
                    currency={state.settings.currency}
                    mode={resolvedMode}
                    activeSubTab={peopleSubTab}
                    onSubTabChange={setPeopleSubTab}
                    onOpenFriend={handleOpenFriend}
                    onOpenGroup={handleOpenGroup}
                    onCreateGroup={(draft) => {
                      const created = createGroup(draft);
                      if (created) {
                        setPeopleSubTab('groups');
                        setActiveGroupId(created.id);
                      }
                    }}
                    onSettleFriend={handleSettleFriend}
                    onAddFriend={addFriend}
                    onOpenSimplify={handleOpenSimplify}
                    onPayUpi={handlePayFriendUpi}
                    onShareFriend={handleShareFriendQuick}
                  />
                </motion.div>
              )}

              {activeTab === 'insights' && (
                <motion.div
                  key="tab-insights"
                  custom={tabDirection}
                  variants={TAB_GLIDE_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={TAB_GLIDE_TRANSITION}
                  style={{ willChange: 'transform, opacity' }}
                >
                  <InsightsView
                    selectedMonth={selectedMonth}
                    monthlySummary={monthlySummary}
                    allExpenses={state.expenses}
                    allSettlements={state.settlements}
                    groups={state.groups ?? []}
                    currency={state.settings.currency}
                    friends={state.friends}
                    onEditExpense={openEditQuickAdd}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </motion.div>

        {/* Quiet Right Desktop Inspector Rail (>= 1180px only; hidden on mobile & compact tablets) */}
        <aside
          aria-label="Standing and shortcuts"
          className="hidden min-[1180px]:flex sticky top-0 h-[100dvh] w-[264px] shrink-0 flex-col justify-between p-5 border-l border-[color-mix(in_srgb,var(--md-on-surface)_7%,transparent)] bg-[var(--md-surface)]"
        >
          <div className="space-y-4">
            <div className="matte-well rounded-[22px] p-4 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--md-on-surface-variant)]">
                Net standing
              </div>
              <div className="flex items-center justify-between text-[13.5px]">
                <span className="text-[var(--md-on-surface-variant)]">To collect</span>
                <span
                  className="font-display font-bold tabular-nums"
                  style={{
                    color:
                      friendLedgersData.totalToCollect > 0
                        ? 'var(--md-collect-fg)'
                        : 'var(--md-on-surface-variant)',
                  }}
                >
                  {friendLedgersData.totalToCollect > 0 ? '+' : ''}
                  {formatCurrency(friendLedgersData.totalToCollect, state.settings.currency)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[13.5px]">
                <span className="text-[var(--md-on-surface-variant)]">To pay</span>
                <span
                  className="font-display font-bold tabular-nums"
                  style={{
                    color:
                      friendLedgersData.totalToPay > 0
                        ? 'var(--md-owe-fg)'
                        : 'var(--md-on-surface-variant)',
                  }}
                >
                  {friendLedgersData.totalToPay > 0 ? '−' : ''}
                  {formatCurrency(friendLedgersData.totalToPay, state.settings.currency)}
                </span>
              </div>
            </div>

            {groupSummaries.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--md-on-surface-variant)] px-1">
                  Groups
                </div>
                {groupSummaries.slice(0, 5).map((gs) => (
                  <button
                    key={gs.group.id}
                    type="button"
                    onClick={() => handleOpenGroup(gs.group.id)}
                    className="w-full min-h-[38px] px-3 rounded-[12px] flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)] cursor-pointer"
                  >
                    <span className="truncate">{gs.group.name}</span>
                    {gs.group.sharedCircleId && (
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: 'var(--md-collect-fg)' }} />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="matte-well rounded-[18px] p-3.5 space-y-1.5 text-[11.5px] text-[var(--md-on-surface-variant)]">
            <div className="font-semibold text-[var(--md-on-surface)]">Shortcuts</div>
            <div className="flex justify-between"><span>Quick log</span><kbd className="font-mono">N</kbd></div>
            <div className="flex justify-between"><span>Search ledger</span><kbd className="font-mono">/</kbd></div>
            <div className="flex justify-between"><span>Switch month</span><kbd className="font-mono">[ ]</kbd></div>
            <div className="flex justify-between"><span>Jump tab</span><kbd className="font-mono">1 2 3</kbd></div>
          </div>
        </aside>

        <div className="mobile-dock-shell">
          <FloatingDock
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onOpenQuickAdd={handleDockQuickAdd}
            pendingCount={friendLedgersData.pendingList.length}
          />
        </div>

        {/* Isolated Startup / Available Update Popup Above Dock */}
        <div
          className="fixed inset-x-0 z-[45] flex justify-center pointer-events-none px-4"
          style={{ bottom: 'calc(6.25rem + var(--safe-bottom))' }}
        >
          <AnimatePresence>
            {updater.showBanner && !onboardingOpen && !anySheetOpen && updater.release && (
              <motion.div
                key={`update_${updater.release.tagName}`}
                initial={{ opacity: 0, y: 18, scale: 0.94 }}
                animate={{
                  opacity: 1,
                  y: undoToast || infoToast || pendingUpiConfirm ? -56 : 0,
                  scale: 1,
                }}
                exit={{ opacity: 0, y: 14, scale: 0.94 }}
                transition={SPRING_EXPRESSIVE}
                className="glass-popover pointer-events-auto w-full max-w-[388px] rounded-full pl-4 pr-2 py-1.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Download className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                  <span className="text-xs font-medium text-[var(--md-on-surface)] truncate">
                    expend {updater.release.tagName} available
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleOpenUpdates}
                    className="min-h-[36px] px-3 rounded-full text-xs font-bold cursor-pointer"
                    style={{
                      background: 'var(--md-primary-container)',
                      color: 'var(--md-on-primary-container)',
                    }}
                  >
                    Update
                  </button>
                  <button
                    type="button"
                    onClick={updater.dismissBanner}
                    aria-label="Dismiss update notification"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Floating Frosted Safe UPI Return Prompt, Undo & Info Toasts */}
        <div
          className="fixed inset-x-0 z-[400] flex flex-col items-center gap-2 pointer-events-none px-4"
          style={{ bottom: 'calc(6.25rem + var(--safe-bottom))' }}
        >
          <AnimatePresence>
            {pendingUpiConfirm && (
              <motion.div
                key="upi-confirm"
                initial={{ opacity: 0, y: 18, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.94 }}
                transition={SPRING_EXPRESSIVE}
                className="glass-popover pointer-events-auto w-full max-w-[388px] rounded-full pl-4 pr-2 py-1.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                  <span className="text-xs font-medium text-[var(--md-on-surface)] truncate">
                    Paid {pendingUpiConfirm.friendName}{' '}
                    {formatCurrency(pendingUpiConfirm.amount, state.settings.currency)}?
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={confirmPendingUpiSettled}
                    className="min-h-[34px] px-3 rounded-full text-xs font-bold primary-solid-btn cursor-pointer"
                  >
                    Mark settled
                  </button>
                  <button
                    type="button"
                    onClick={dismissPendingUpiConfirm}
                    aria-label="Not paid yet"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            )}

            {undoToast && (
              <motion.div
                key={undoToast.id}
                initial={{ opacity: 0, y: 18, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.94 }}
                transition={SPRING_EXPRESSIVE}
                className="glass-popover pointer-events-auto w-full max-w-[388px] rounded-full pl-4 pr-2 py-1.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                  <span className="text-xs font-medium text-[var(--md-on-surface)] truncate">
                    {undoToast.message}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={undoLastAction}
                    className="min-h-[36px] px-3 rounded-full inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
                    style={{
                      background: 'var(--md-primary-container)',
                      color: 'var(--md-on-primary-container)',
                    }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    onClick={dismissUndoToast}
                    aria-label="Dismiss notification"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            )}

            {infoToast && (
              <motion.div
                key={infoToast.id}
                initial={{ opacity: 0, y: 14, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.94 }}
                transition={SPRING_EXPRESSIVE}
                className="glass-popover pointer-events-auto rounded-full px-4 py-2 text-xs font-semibold text-[var(--md-on-surface)]"
              >
                {infoToast.message}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <p role="status" className="sr-only">
          {liveAnnouncement}
        </p>

        {/* Isolated Draggable Bottom Sheets */}
        <QuickAddSheet
          open={quickAddOpen}
          initialType={quickAddInitialType}
          initialGroupId={quickAddGroupId}
          editingExpense={editingExpense}
          friends={activeFriends}
          groups={state.groups ?? []}
          lastSettlementByFriendId={lastSettlementByFriendId}
          currency={state.settings.currency}
          baseCurrencyCode={state.settings.baseCurrencyCode}
          savedFxRates={state.fxRates}
          mode={resolvedMode}
          onClose={handleCloseQuickAdd}
          onSave={handleSaveExpense}
          onSaveFxRate={saveFxRate}
          onDelete={handleDeleteExpense}
        />

        <ExpenseDetailSheet
          expense={detailExpense}
          friends={state.friends}
          currency={state.settings.currency}
          groupName={
            detailExpense?.groupId
              ? (state.groups ?? []).find((g) => g.id === detailExpense.groupId)?.name ?? null
              : null
          }
          onClose={() => setDetailExpenseId(null)}
          onEdit={(exp) => {
            setEditingExpense(exp);
            setQuickAddGroupId(exp.groupId ?? null);
            setQuickAddOpen(true);
          }}
          onAddComment={handleAddComment}
          onResolveDispute={handleResolveDispute}
        />

        <FriendDrawer
          ledger={activeFriendLedger}
          peerBalances={
            activeFriendId
              ? circleSimplification.peerBalancesByFriendId[activeFriendId] ?? []
              : []
          }
          crossGroupEntries={activeFriendCrossGroups}
          currency={state.settings.currency}
          themeId={state.settings.themeId}
          mode={resolvedMode}
          myUpiId={state.settings.myUpiId}
          myDisplayName={state.settings.myDisplayName}
          onClose={handleCloseFriend}
          onSettle={handleSettleFriend}
          onSettlePeer={handleSettleTransfer}
          onDeleteSettlement={deleteSettlement}
          onEditExpense={openEditExpenseById}
          onUpdateFriendUpi={(fid, upiId) => updateFriend(fid, { upiId })}
          onUpdateFriendSplitRatio={(fid, defaultSplitRatioWithMe) =>
            updateFriend(fid, { defaultSplitRatioWithMe })
          }
          onBeginUpiConfirm={beginUpiConfirmation}
          onExportFriendCsv={handleExportFriendCsv}
          onShowInfo={showInfoToast}
        />

        <GroupDrawer
          summary={activeGroupSummary}
          state={state}
          expenses={state.expenses}
          friends={state.friends}
          currency={state.settings.currency}
          baseCurrencyCode={state.settings.baseCurrencyCode ?? 'INR'}
          themeId={state.settings.themeId}
          mode={resolvedMode}
          onClose={handleCloseGroup}
          onUpdateGroup={updateGroup}
          onToggleArchive={toggleArchiveGroup}
          onDeleteGroup={deleteGroup}
          onAddGroupExpense={(gid) => {
            openNewQuickAdd('i_paid', gid);
          }}
          onOpenExpense={(exp) => setDetailExpenseId(exp.id)}
          onSettleTransfer={handleSettleTransfer}
          onSyncLiveGroup={handleSyncLiveGroup}
          onShowInfo={showInfoToast}
        />

        <CircleSimplifySheet
          open={simplifyOpen}
          circlePlan={circleSimplification}
          smartOffsetPlan={smartOffsetPlan}
          currency={state.settings.currency}
          themeId={state.settings.themeId}
          mode={resolvedMode}
          onClose={handleCloseSimplify}
          onApplyCircleRewrite={() => applyCircleRewrite()}
          onSettleTransfer={handleSettleTransfer}
          onApplyUserOffset={applySmartOffset}
          onShowInfo={showInfoToast}
        />

        <TrashSheet
          open={trashOpen}
          trash={trashItems}
          currency={state.settings.currency}
          onClose={() => setTrashOpen(false)}
          onRestoreExpense={restoreExpense}
          onRestoreSettlement={restoreSettlement}
          onRestoreGroup={restoreGroup}
          onDeleteForever={permanentlyDeleteTrashItem}
          onEmptyTrash={emptyTrash}
        />

        <ActivitySheet
          open={activityOpen}
          events={activityEvents}
          onClose={() => setActivityOpen(false)}
        />

        <InviteJoinSheet
          invite={pendingInvite}
          mode={resolvedMode}
          signedIn={Boolean(cloudSync.account)}
          signingIn={cloudSync.status === 'signing_in'}
          accountLabel={cloudSync.account?.email || cloudSync.account?.displayName}
          defaultDisplayName={state.settings.myDisplayName || cloudSync.account?.displayName}
          onSignIn={() => void cloudSync.signInWithGoogle()}
          onJoin={handleJoinInvite}
          onClose={() => setPendingInvite(null)}
        />

        <SettingsSheet
          open={settingsOpen}
          state={state}
          onClose={handleCloseSettings}
          onUpdateSettings={updateSettings}
          onClearAllData={clearAndStartFresh}
          onImportState={importAppState}
          onOpenTrash={() => setTrashOpen(true)}
          trashCount={trashItems.total}
          onShowInfo={showInfoToast}
          appVersion={updater.appDetails.versionName}
          appVersionCode={updater.appDetails.versionCode}
          githubRepo={updater.appDetails.githubRepo}
          isNativeAndroid={updater.appDetails.isNativeAndroid}
          sdkInt={updater.appDetails.sdkInt}
          hasUpdateAvailable={updater.hasUpdate}
          latestRelease={updater.release}
          latestReleaseTag={updater.release?.tagName ?? null}
          savedFeedback={savedFeedback}
          onOpenUpdates={handleOpenUpdates}
          onOpenFeedback={handleOpenFeedback}
          onReplayOnboarding={handleReplayOnboarding}
          onReplayV2Tour={handleReplayV2Tour}
          cloudAccount={cloudSync.account}
          cloudDriveConnected={cloudSync.driveConnected}
          cloudStatus={cloudSync.status}
          cloudLastSyncedAt={cloudSync.lastSyncedAt}
          cloudConfigured={cloudSync.isConfigured}
          cloudPendingRestore={cloudSync.pendingRestorePrompt}
          onSignInGoogle={() => void cloudSync.signInWithGoogle()}
          onSyncNow={() => void cloudSync.syncNow(true)}
          onRestoreCloud={() => void cloudSync.restoreFromCloud()}
          onSignOutCloud={cloudSync.signOut}
          onConfirmRestorePending={cloudSync.confirmRestorePending}
          onDismissPendingRestore={cloudSync.dismissPendingRestoreKeepLocal}
        />

        <AnimatePresence>
          {onboardingOpen && !pendingInvite && (
            <OnboardingOverlay
              open={onboardingOpen && !pendingInvite}
              currency={state.settings.currency}
              onComplete={handleCompleteOnboarding}
            />
          )}
        </AnimatePresence>

        <UpdateSheet
          open={updatesOpen}
          onClose={handleCloseUpdates}
          appDetails={updater.appDetails}
          phase={updater.phase}
          progress={updater.progress}
          error={updater.error}
          release={updater.release}
          lastCheckedAt={updater.lastCheckedAt}
          justVerifiedUpToDate={updater.justVerifiedUpToDate}
          autoCheckEnabled={state.settings.autoCheckUpdates !== false}
          notificationsEnabled={state.settings.releaseNotifications !== false}
          onToggleAutoCheck={(next) => updateSettings({ autoCheckUpdates: next })}
          onToggleNotifications={(next) => updateSettings({ releaseNotifications: next })}
          onCheckNow={() => void updater.checkForUpdates(true)}
          onInstallUpdate={updater.installUpdate}
          onOpenReleasesPage={updater.openGitHubReleases}
          onRequestNotifyPermission={() => void updater.requestNotifyPermission()}
        />

        <FeedbackSheet
          open={feedbackOpen}
          onClose={handleCloseFeedback}
          appMeta={{
            versionName: updater.appDetails.versionName,
            versionCode: updater.appDetails.versionCode,
            isNativeAndroid: updater.appDetails.isNativeAndroid,
            sdkInt: updater.appDetails.sdkInt,
            githubRepo: updater.appDetails.githubRepo,
          }}
          onFeedbackSaved={handleFeedbackSaved}
          onShowInfo={showInfoToast}
        />

        <AnimatePresence>
          {v2TourVisible && (
            <V2UpdateTourOverlay
              open={v2TourVisible}
              currency={state.settings.currency}
              onComplete={handleDismissV2Tour}
            />
          )}
        </AnimatePresence>

        {launchRevealOpen && !pendingInvite && (
          <GlassRevealSplash
            themeId={state.settings.themeId}
            mode={resolvedMode}
            onDone={() => setLaunchRevealOpen(false)}
          />
        )}
      </div>
    </MotionConfig>
  );
}

export default App;
