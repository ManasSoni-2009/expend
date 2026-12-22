import { useCallback, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { CheckCircle2, Download, RotateCcw, X } from 'lucide-react';
import { useTabStore } from './hooks/useTabStore';
import { useAppUpdater } from './hooks/useAppUpdater';
import { useCloudSync } from './hooks/useCloudSync';
import { useBackHandler } from './hooks/useBackHandler';
import { hasUserLedgerEntries } from './engine/firebaseGoogleSync';
import {
  dismissFeedbackPrompt,
  ensureFirstSeenTimestamp,
  isFeedbackPromptDismissed,
  readSavedFeedback,
  shouldShowMilestoneFeedbackNote,
  type SavedFeedback,
} from './engine/feedback';
import { TopBar } from './components/TopBar';
import { FloatingDock, type ActiveTab } from './components/FloatingDock';
import { HomeView } from './components/HomeView';
import { PeopleView } from './components/PeopleView';
import { InsightsView } from './components/InsightsView';
import { QuickAddSheet } from './components/QuickAddSheet';
import { FriendDrawer } from './components/FriendDrawer';
import { SettingsSheet } from './components/SettingsSheet';
import { CircleSimplifySheet } from './components/CircleSimplifySheet';
import { UpdateSheet } from './components/UpdateSheet';
import { FeedbackSheet } from './components/FeedbackSheet';
import { MathFixApologyDialog, shouldShowMathApology } from './components/MathFixApologyDialog';
import { OnboardingOverlay } from './components/OnboardingOverlay';
import type { Expense, ExpenseType } from './types/ledger';
import { SPRING_EXPRESSIVE, SPRING_SHEET, TAB_GLIDE_TRANSITION } from './design/motion';

const ONBOARDING_DONE_KEY = 'expend_onboarding_done';

const TAB_ORDER: Record<ActiveTab, number> = {
  home: 0,
  people: 1,
  insights: 2,
};

const TAB_GLIDE_VARIANTS = {
  enter: (dir: number) => ({
    x: dir * 24,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir * -16,
    opacity: 0,
  }),
};

export function App() {
  const {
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
    saveExpense,
    deleteExpense,
    settleFriend,
    settleTransfer,
    applySmartOffset,
    applyCircleRewrite,
    deleteSettlement,
    updateSettings,
    clearAndStartFresh,
    importAppState,
  } = useTabStore();

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const prevTabRef = useRef<ActiveTab>('home');
  const [tabDirection, setTabDirection] = useState<number>(1);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddInitialType, setQuickAddInitialType] = useState<ExpenseType>('solo');
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [activeFriendId, setActiveFriendId] = useState<string | null>(null);
  const [simplifyOpen, setSimplifyOpen] = useState(false);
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
  const [apologyOpen, setApologyOpen] = useState<boolean>(() =>
    shouldShowMathApology(state.expenses.length > 0 || state.settlements.length > 0),
  );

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
  const handleDismissApology = useCallback(() => {
    setApologyOpen(false);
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

  const anySheetOpen =
    quickAddOpen ||
    Boolean(activeFriendId) ||
    simplifyOpen ||
    settingsOpen ||
    updatesOpen ||
    feedbackOpen;

  const showMilestoneFeedbackNote = useMemo(
    () =>
      !onboardingOpen &&
      shouldShowMilestoneFeedbackNote({
        expenseCount: state.expenses.length,
        firstSeenMs,
        dismissed: feedbackNoteDismissed,
        alreadyRated: Boolean(savedFeedback),
      }),
    [onboardingOpen, state.expenses.length, firstSeenMs, feedbackNoteDismissed, savedFeedback],
  );

  const activeFriendLedger = useMemo(
    () => friendLedgersData.ledgers.find((l) => l.friend.id === activeFriendId) ?? null,
    [friendLedgersData.ledgers, activeFriendId],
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

  const apologyVisible = apologyOpen && !onboardingOpen && !anySheetOpen;

  // Hardware Back / Esc stack dismissal
  useBackHandler(
    useMemo(
      () => [
        { active: updatesOpen, close: () => setUpdatesOpen(false) },
        { active: feedbackOpen, close: () => setFeedbackOpen(false) },
        { active: settingsOpen, close: () => setSettingsOpen(false) },
        { active: simplifyOpen, close: () => setSimplifyOpen(false) },
        {
          active: quickAddOpen,
          close: () => {
            setQuickAddOpen(false);
            setEditingExpense(null);
          },
        },
        { active: Boolean(activeFriendId), close: () => setActiveFriendId(null) },
        { active: apologyVisible, close: handleDismissApology },
      ],
      [
        apologyVisible,
        handleDismissApology,
        updatesOpen,
        feedbackOpen,
        settingsOpen,
        simplifyOpen,
        activeFriendId,
        quickAddOpen,
      ],
    ),
  );

  const openNewQuickAdd = useCallback((initial: ExpenseType = 'solo') => {
    setEditingExpense(null);
    setQuickAddInitialType(initial);
    setQuickAddOpen(true);
  }, []);

  const openQuickHangout = useCallback(() => {
    openNewQuickAdd('i_paid');
  }, [openNewQuickAdd]);

  const handleDockQuickAdd = useCallback(() => {
    openNewQuickAdd('solo');
  }, [openNewQuickAdd]);

  const openEditQuickAdd = useCallback((expense: Expense) => {
    setEditingExpense(expense);
    setQuickAddOpen(true);
  }, []);

  const openEditExpenseById = useCallback(
    (expenseId: string) => {
      const target = state.expenses.find((e) => e.id === expenseId);
      if (target) {
        setEditingExpense(target);
        setQuickAddOpen(true);
      }
    },
    [state.expenses],
  );

  const handleSelectTab = useCallback((nextTab: ActiveTab) => {
    const prevOrder = TAB_ORDER[prevTabRef.current];
    const nextOrder = TAB_ORDER[nextTab];
    setTabDirection(nextOrder >= prevOrder ? 1 : -1);
    prevTabRef.current = nextTab;
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);
  const handleOpenSimplify = useCallback(() => setSimplifyOpen(true), []);
  const handleCloseSimplify = useCallback(() => setSimplifyOpen(false), []);
  const handleCloseFriend = useCallback(() => setActiveFriendId(null), []);
  const handleOpenFriend = useCallback((fid: string) => setActiveFriendId(fid), []);
  const handleViewAllLedger = useCallback(() => {
    handleSelectTab('insights');
  }, [handleSelectTab]);
  const handleSettleFriend = useCallback(
    (fid: string, net: number, partial?: number, note?: string) =>
      settleFriend(fid, net, partial, note),
    [settleFriend],
  );
  const handleCloseQuickAdd = useCallback(() => {
    setQuickAddOpen(false);
    setEditingExpense(null);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <div
      className="relative min-h-[100dvh] w-full flex justify-center selection:bg-[var(--md-primary-container)] bg-[var(--md-surface-dim)] overflow-x-clip"
      style={{ color: 'var(--md-on-surface)' }}
    >
      {/* Native iOS / Android 16 Scale-Back Presentation Wrapper */}
      <motion.div
        animate={{
          scale: anySheetOpen ? 0.955 : 1,
          borderRadius: anySheetOpen ? 28 : 0,
        }}
        transition={SPRING_SHEET}
        style={{ transformOrigin: 'center 18%', willChange: 'transform' }}
        className="relative z-10 w-full max-w-[430px] min-h-[100dvh] flex flex-col bg-[var(--md-surface)] sm:my-3 sm:min-h-[calc(100dvh-1.5rem)] sm:rounded-[38px] sm:overflow-x-clip sm:shadow-[0_24px_80px_rgba(0,0,0,0.45)] sm:ring-1 sm:ring-white/10"
      >
        <TopBar
          selectedMonth={selectedMonth}
          onSelectMonth={setSelectedMonth}
          onOpenSettings={handleOpenSettings}
          themeId={state.settings.themeId}
          expenses={state.expenses}
          hasUpdateAvailable={updater.hasUpdate}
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
                  totalToPay={friendLedgersData.totalToPay}
                  totalToCollect={friendLedgersData.totalToCollect}
                  smartOffsetPlan={smartOffsetPlan}
                  circlePlan={circleSimplification}
                  currency={state.settings.currency}
                  mode={state.settings.mode}
                  onOpenFriend={handleOpenFriend}
                  onSettleFriend={handleSettleFriend}
                  onAddFriend={addFriend}
                  onOpenSimplify={handleOpenSimplify}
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
                  currency={state.settings.currency}
                  friends={state.friends}
                  onEditExpense={openEditQuickAdd}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </motion.div>

      <FloatingDock
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenQuickAdd={handleDockQuickAdd}
        pendingCount={friendLedgersData.pendingList.length}
      />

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
                y: undoToast || infoToast ? -56 : 0,
                scale: 1,
              }}
              exit={{ opacity: 0, y: 14, scale: 0.94 }}
              transition={SPRING_EXPRESSIVE}
              className="glass-popover pointer-events-auto w-full max-w-[388px] rounded-full pl-4 pr-2 py-1.5 flex items-center justify-between gap-2"
              style={{
                backdropFilter: 'blur(24px) saturate(150%)',
                WebkitBackdropFilter: 'blur(24px) saturate(150%)',
              }}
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

      {/* Floating Frosted Undo / Info Toasts (Rendered above z-50 sheets) */}
      <div
        className="fixed inset-x-0 z-[70] flex flex-col items-center gap-2 pointer-events-none px-4"
        style={{ bottom: 'calc(6.25rem + var(--safe-bottom))' }}
      >
        <AnimatePresence>
          {undoToast && (
            <motion.div
              key={undoToast.id}
              initial={{ opacity: 0, y: 18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.94 }}
              transition={SPRING_EXPRESSIVE}
              className="glass-popover pointer-events-auto w-full max-w-[388px] rounded-full pl-4 pr-2 py-1.5 flex items-center justify-between gap-2"
              style={{
                backdropFilter: 'blur(24px) saturate(150%)',
                WebkitBackdropFilter: 'blur(24px) saturate(150%)',
              }}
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
              style={{
                backdropFilter: 'blur(24px) saturate(150%)',
                WebkitBackdropFilter: 'blur(24px) saturate(150%)',
              }}
            >
              {infoToast.message}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Accessible screen-reader live region */}
      <p role="status" className="sr-only">
        {liveAnnouncement}
      </p>

      {/* Isolated Draggable Bottom Sheets */}
      <QuickAddSheet
        open={quickAddOpen}
        initialType={quickAddInitialType}
        editingExpense={editingExpense}
        friends={state.friends}
        lastSettlementByFriendId={lastSettlementByFriendId}
        currency={state.settings.currency}
        mode={state.settings.mode}
        onClose={handleCloseQuickAdd}
        onSave={saveExpense}
        onDelete={deleteExpense}
      />

      <FriendDrawer
        ledger={activeFriendLedger}
        peerBalances={
          activeFriendId
            ? circleSimplification.peerBalancesByFriendId[activeFriendId] ?? []
            : []
        }
        currency={state.settings.currency}
        themeId={state.settings.themeId}
        mode={state.settings.mode}
        onClose={handleCloseFriend}
        onSettle={handleSettleFriend}
        onSettlePeer={settleTransfer}
        onDeleteSettlement={deleteSettlement}
        onEditExpense={openEditExpenseById}
        onShowInfo={showInfoToast}
      />

      <CircleSimplifySheet
        open={simplifyOpen}
        circlePlan={circleSimplification}
        smartOffsetPlan={smartOffsetPlan}
        currency={state.settings.currency}
        themeId={state.settings.themeId}
        mode={state.settings.mode}
        onClose={handleCloseSimplify}
        onApplyCircleRewrite={applyCircleRewrite}
        onSettleTransfer={settleTransfer}
        onApplyUserOffset={applySmartOffset}
        onShowInfo={showInfoToast}
      />

      <SettingsSheet
        open={settingsOpen}
        state={state}
        onClose={handleCloseSettings}
        onUpdateSettings={updateSettings}
        onClearAllData={clearAndStartFresh}
        onImportState={importAppState}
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
        cloudAccount={cloudSync.account}
        cloudStatus={cloudSync.status}
        cloudLastSyncedAt={cloudSync.lastSyncedAt}
        cloudConfigured={cloudSync.isConfigured}
        cloudHasPendingRestore={Boolean(cloudSync.pendingRestorePrompt)}
        onSignInGoogle={() => void cloudSync.signInWithGoogle()}
        onSyncNow={() => void cloudSync.syncNow(true)}
        onRestoreCloud={() => void cloudSync.restoreFromCloud()}
        onSignOutCloud={cloudSync.signOut}
        onConfirmRestorePending={cloudSync.confirmRestorePending}
        onDismissPendingRestore={cloudSync.dismissPendingRestoreKeepLocal}
      />

      <AnimatePresence>
        {onboardingOpen && (
          <OnboardingOverlay
            open={onboardingOpen}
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
        {apologyVisible && <MathFixApologyDialog onDismiss={handleDismissApology} />}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

export default App;
