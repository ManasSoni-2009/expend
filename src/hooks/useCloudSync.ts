import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TabAppState } from '../types/ledger';
import {
  isFirebaseSyncConfigured,
  resolveFirebaseConfig,
} from '../config/release';
import {
  DriveReauthRequiredError,
  beginWebFirebaseGoogleOAuth,
  buildCloudBackupEnvelope,
  clearWebSession,
  completeWebOAuthIfPresent,
  hasUserLedgerEntries,
  isWebDriveConnected,
  parseCloudBackupEnvelope,
  readStoredLastSyncedAt,
  readWebSession,
  restoreStateFromDriveWeb,
  saveStoredLastSyncedAt,
  uploadStateToDriveWeb,
  type CloudAccount,
  type CloudSyncStatus,
  type NativeCloudEvent,
} from '../engine/firebaseGoogleSync';
import { triggerHaptic } from '../design/haptics';

declare global {
  interface Window {
    __expendOnCloudEvent?: (event: NativeCloudEvent) => void;
  }
}

interface UseCloudSyncOptions {
  state: TabAppState;
  onImportRemoteState: (remote: TabAppState) => void;
  onShowInfo: (msg: string) => void;
}

export interface PendingRestorePrompt {
  state: TabAppState;
  syncedAt: string | null;
  localCount: number;
  remoteCount: number;
}

function computeStateFingerprint(state: TabAppState): string {
  const expSum = state.expenses.reduce((acc, e) => acc + e.totalAmount + (e.revision ?? 1), 0);
  const stlSum = state.settlements.reduce((acc, s) => acc + s.amount, 0);
  const lastExp = state.expenses[0]?.updatedAt ?? state.expenses[0]?.createdAt ?? '';
  const lastStl = state.settlements[0]?.updatedAt ?? state.settlements[0]?.createdAt ?? '';
  const grpCount = (state.groups ?? []).length;
  const grpRev = (state.groups ?? []).map((g) => `${g.id}:${g.updatedAt ?? ''}:${g.sharedCircleId ?? ''}`).join(',');
  return `${state.friends.length}|${state.expenses.length}:${expSum.toFixed(2)}:${lastExp}|${state.settlements.length}:${stlSum.toFixed(2)}:${lastStl}|${grpCount}:${grpRev}|${state.settings.currency}:${state.settings.monthlyBudget ?? ''}:${state.settings.myUpiId ?? ''}`;
}

export function useCloudSync({
  state,
  onImportRemoteState,
  onShowInfo,
}: UseCloudSyncOptions) {
  // Memoized once so OAuth completion effect never loops across renders
  const firebaseCfg = useMemo(() => resolveFirebaseConfig(), []);
  const isConfigured = isFirebaseSyncConfigured(firebaseCfg);

  const initialBridgeState = useMemo(() => {
    if (typeof window !== 'undefined' && window.ExpendNativeBridge?.getCloudAuthState) {
      try {
        return JSON.parse(window.ExpendNativeBridge.getCloudAuthState()) as {
          account?: CloudAccount | null;
          driveConnected?: boolean;
        };
      } catch {
        return {};
      }
    }
    const web = readWebSession();
    return {
      account: web?.account ?? null,
      driveConnected: web ? isWebDriveConnected() : false,
    };
  }, []);

  const [account, setAccount] = useState<CloudAccount | null>(initialBridgeState.account ?? null);
  const [driveConnected, setDriveConnected] = useState<boolean>(Boolean(initialBridgeState.driveConnected));
  const [status, setStatus] = useState<CloudSyncStatus>(() =>
    initialBridgeState.account
      ? initialBridgeState.driveConnected
        ? 'signed_in'
        : 'drive_reauth_required'
      : 'signed_out',
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() =>
    readStoredLastSyncedAt(),
  );
  const [error, setError] = useState<string | null>(null);
  const [pendingRestorePrompt, setPendingRestorePrompt] = useState<PendingRestorePrompt | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const manualActionRef = useRef(false);
  const autoSyncTimerRef = useRef<number | null>(null);
  const lastSyncedFingerprintRef = useRef<string>(computeStateFingerprint(state));
  const inFlightSyncRef = useRef<boolean>(false);

  const applyRemoteSnapshot = useCallback(
    (rawJson: string, isInitialCheck: boolean) => {
      const parsed = parseCloudBackupEnvelope(rawJson);
      if (!parsed) return;
      if (parsed.syncedAt) {
        setLastSyncedAt(parsed.syncedAt);
        saveStoredLastSyncedAt(parsed.syncedAt);
      }

      if (isInitialCheck && hasUserLedgerEntries(stateRef.current)) {
        const localCount =
          stateRef.current.expenses.filter((e) => !e.deletedAt).length +
          stateRef.current.settlements.filter((s) => !s.deletedAt).length;
        const remoteCount =
          parsed.state.expenses.filter((e) => !e.deletedAt).length +
          parsed.state.settlements.filter((s) => !s.deletedAt).length;
        setPendingRestorePrompt({
          ...parsed,
          localCount,
          remoteCount,
        });
        return;
      }

      lastSyncedFingerprintRef.current = computeStateFingerprint(parsed.state);
      onImportRemoteState(parsed.state);
      setPendingRestorePrompt(null);
    },
    [onImportRemoteState],
  );

  // Listen to native APK bridge OAuth & Drive events
  useEffect(() => {
    window.__expendOnCloudEvent = (ev: NativeCloudEvent) => {
      if (!ev) return;
      if (ev.status !== 'syncing' && ev.status !== 'restoring') {
        inFlightSyncRef.current = false;
      }
      setStatus(ev.status);

      if (ev.status === 'drive_reauth_required') {
        setDriveConnected(false);
      } else if (ev.status === 'signed_out') {
        setDriveConnected(false);
      } else if (ev.status === 'signed_in' && (ev.account || ev.syncedAt)) {
        setDriveConnected(true);
      }

      if (ev.error) {
        setError(ev.error);
        if (manualActionRef.current) {
          onShowInfo(ev.error);
          manualActionRef.current = false;
        }
      } else if (ev.status !== 'syncing' && ev.status !== 'restoring') {
        setError(null);
      }

      if (ev.account !== undefined) {
        setAccount((prev) => {
          if (ev.account === null) return null;
          if (
            prev &&
            ev.account &&
            prev.firebaseUid === ev.account.firebaseUid &&
            prev.email === ev.account.email &&
            prev.displayName === ev.account.displayName &&
            prev.photoUrl === ev.account.photoUrl
          ) {
            return prev;
          }
          return ev.account ?? null;
        });
        if (ev.account && ev.status === 'signed_in' && manualActionRef.current) {
          onShowInfo(`Signed in as ${ev.account.email || ev.account.displayName}`);
          manualActionRef.current = false;
        }
      }

      if (ev.syncedAt) {
        setLastSyncedAt(ev.syncedAt);
        saveStoredLastSyncedAt(ev.syncedAt);
        lastSyncedFingerprintRef.current = computeStateFingerprint(stateRef.current);
        if (manualActionRef.current) {
          onShowInfo('Cloud backup synced');
          manualActionRef.current = false;
        }
      }

      if (ev.payloadJson) {
        applyRemoteSnapshot(ev.payloadJson, !manualActionRef.current);
        manualActionRef.current = false;
      }
    };

    const syncFromBridge = () => {
      const getState = window.ExpendNativeBridge?.getCloudAuthState;
      if (!getState) return;
      try {
        const parsed = JSON.parse(getState()) as {
          account?: CloudAccount | null;
          driveConnected?: boolean;
        };
        if (parsed.account) {
          setAccount((prev) =>
            prev &&
            prev.firebaseUid === parsed.account!.firebaseUid &&
            prev.email === parsed.account!.email &&
            prev.displayName === parsed.account!.displayName
              ? prev
              : parsed.account!,
          );
          const nextDrive = Boolean(parsed.driveConnected);
          setDriveConnected((prev) => (prev === nextDrive ? prev : nextDrive));
          setStatus((prev) =>
            prev === 'syncing' || prev === 'restoring'
              ? prev
              : nextDrive
                ? 'signed_in'
                : 'drive_reauth_required',
          );
        }
      } catch {
        // Ignore bridge read errors
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncFromBridge();
    };
    window.addEventListener('focus', syncFromBridge);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      delete window.__expendOnCloudEvent;
      window.removeEventListener('focus', syncFromBridge);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [applyRemoteSnapshot, onShowInfo]);

  // Complete Web PKCE redirect callback once if browser returned from Google OAuth
  useEffect(() => {
    if (window.ExpendNativeBridge?.getCloudAuthState) return;
    void completeWebOAuthIfPresent(firebaseCfg)
      .then((webAcc) => {
        if (!webAcc) return;
        setAccount(webAcc);
        setDriveConnected(true);
        setStatus('signed_in');
        onShowInfo(`Signed in as ${webAcc.email || webAcc.displayName}`);
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Google sign-in failed';
        setStatus('error');
        setError(msg);
        onShowInfo(msg);
      });
  }, [firebaseCfg, onShowInfo]);

  const signInWithGoogle = useCallback(async () => {
    triggerHaptic('click');
    const cfg = resolveFirebaseConfig();
    if (!isFirebaseSyncConfigured(cfg)) {
      const msg = 'Add Firebase & Google OAuth client ID to enable sync';
      setError(msg);
      onShowInfo(msg);
      return;
    }

    manualActionRef.current = true;
    setError(null);
    setStatus('signing_in');

    if (window.ExpendNativeBridge?.startFirebaseGoogleSignIn) {
      window.ExpendNativeBridge.startFirebaseGoogleSignIn(
        cfg.googleClientId,
        cfg.apiKey,
        cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
      );
      return;
    }

    try {
      await beginWebFirebaseGoogleOAuth(cfg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start Google sign-in';
      setStatus('error');
      setError(msg);
      onShowInfo(msg);
      manualActionRef.current = false;
    }
  }, [onShowInfo]);

  const syncNow = useCallback(
    async (manual = true) => {
      if (!account || inFlightSyncRef.current) return;
      if (!manual && !driveConnected) return;
      inFlightSyncRef.current = true;
      manualActionRef.current = manual;
      setError(null);
      setStatus('syncing');

      if (window.ExpendNativeBridge?.syncStateToDrive) {
        const payload = buildCloudBackupEnvelope(
          stateRef.current,
          account.firebaseUid,
        );
        window.ExpendNativeBridge.syncStateToDrive(payload);
        return;
      }

      try {
        const res = await uploadStateToDriveWeb(stateRef.current);
        lastSyncedFingerprintRef.current = computeStateFingerprint(stateRef.current);
        setLastSyncedAt(res.syncedAt);
        setDriveConnected(true);
        setStatus('signed_in');
        if (manual) {
          triggerHaptic('confirm');
          onShowInfo('Cloud backup synced');
        }
      } catch (err) {
        if (err instanceof DriveReauthRequiredError) {
          setDriveConnected(false);
          setStatus('drive_reauth_required');
          setError(err.message);
          if (manual) onShowInfo(err.message);
        } else {
          const msg = err instanceof Error ? err.message : 'Drive sync failed';
          setStatus('error');
          setError(msg);
          if (manual) onShowInfo(msg);
        }
      } finally {
        inFlightSyncRef.current = false;
      }
    },
    [account, driveConnected, onShowInfo],
  );

  const restoreFromCloud = useCallback(async () => {
    if (!account) return;
    triggerHaptic('click');
    manualActionRef.current = true;
    setError(null);
    setStatus('restoring');

    if (window.ExpendNativeBridge?.restoreStateFromDrive) {
      window.ExpendNativeBridge.restoreStateFromDrive();
      return;
    }

    try {
      const remote = await restoreStateFromDriveWeb();
      setStatus('signed_in');
      if (!remote) {
        onShowInfo('No cloud backup found yet');
        return;
      }
      lastSyncedFingerprintRef.current = computeStateFingerprint(remote.state);
      onImportRemoteState(remote.state);
      if (remote.syncedAt) {
        setLastSyncedAt(remote.syncedAt);
        saveStoredLastSyncedAt(remote.syncedAt);
      }
      setPendingRestorePrompt(null);
      triggerHaptic('confirm');
    } catch (err) {
      if (err instanceof DriveReauthRequiredError) {
        setDriveConnected(false);
        setStatus('drive_reauth_required');
        setError(err.message);
        onShowInfo(err.message);
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to restore backup';
        setStatus('error');
        setError(msg);
        onShowInfo(msg);
      }
    }
  }, [account, onImportRemoteState, onShowInfo]);

  const signOut = useCallback(() => {
    triggerHaptic('tick');
    if (autoSyncTimerRef.current) {
      window.clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
    inFlightSyncRef.current = false;
    setPendingRestorePrompt(null);
    setError(null);
    setAccount(null);
    setDriveConnected(false);
    setLastSyncedAt(null);
    setStatus('signed_out');
    if (window.ExpendNativeBridge?.signOutFirebaseGoogle) {
      window.ExpendNativeBridge.signOutFirebaseGoogle();
    } else {
      clearWebSession();
    }
    onShowInfo('Signed out cleanly');
  }, [onShowInfo]);

  // Debounced auto-sync strictly on REAL ledger fingerprint changes — NEVER depends on `status`!
  const currentFingerprint = useMemo(() => computeStateFingerprint(state), [state]);
  useEffect(() => {
    if (!account || !driveConnected) return;
    if (!hasUserLedgerEntries(stateRef.current)) return;
    if (currentFingerprint === lastSyncedFingerprintRef.current) return;

    if (autoSyncTimerRef.current) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      autoSyncTimerRef.current = null;
      if (currentFingerprint !== lastSyncedFingerprintRef.current) {
        void syncNow(false);
      }
    }, 4000);

    return () => {
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = null;
      }
    };
  }, [account, driveConnected, currentFingerprint, syncNow]);

  const confirmRestorePending = useCallback(() => {
    if (!pendingRestorePrompt) return;
    triggerHaptic('confirm');
    lastSyncedFingerprintRef.current = computeStateFingerprint(pendingRestorePrompt.state);
    onImportRemoteState(pendingRestorePrompt.state);
    setPendingRestorePrompt(null);
  }, [onImportRemoteState, pendingRestorePrompt]);

  const dismissPendingRestoreKeepLocal = useCallback(() => {
    triggerHaptic('tick');
    setPendingRestorePrompt(null);
    void syncNow(true);
  }, [syncNow]);

  return {
    isConfigured,
    account,
    driveConnected,
    status,
    lastSyncedAt,
    error,
    pendingRestorePrompt,
    signInWithGoogle,
    syncNow,
    restoreFromCloud,
    signOut,
    confirmRestorePending,
    dismissPendingRestoreKeepLocal,
  };
}
