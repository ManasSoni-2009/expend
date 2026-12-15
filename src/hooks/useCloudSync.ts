import { useCallback, useEffect, useRef, useState } from 'react';
import type { TabAppState } from '../types/ledger';
import {
  isFirebaseSyncConfigured,
  resolveFirebaseConfig,
} from '../config/release';
import {
  beginWebFirebaseGoogleOAuth,
  buildCloudBackupEnvelope,
  clearWebSession,
  completeWebOAuthIfPresent,
  hasUserLedgerEntries,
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

export function useCloudSync({
  state,
  onImportRemoteState,
  onShowInfo,
}: UseCloudSyncOptions) {
  const firebaseCfg = resolveFirebaseConfig();
  const isConfigured = isFirebaseSyncConfigured(firebaseCfg);

  const [account, setAccount] = useState<CloudAccount | null>(() => {
    if (typeof window !== 'undefined' && window.ExpendNativeBridge?.getCloudAuthState) {
      try {
        const parsed = JSON.parse(window.ExpendNativeBridge.getCloudAuthState()) as {
          account?: CloudAccount | null;
        };
        return parsed.account ?? null;
      } catch {
        return null;
      }
    }
    return readWebSession()?.account ?? null;
  });

  const [status, setStatus] = useState<CloudSyncStatus>(() =>
    account ? 'signed_in' : 'signed_out',
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() =>
    readStoredLastSyncedAt(),
  );
  const [error, setError] = useState<string | null>(null);
  const [pendingRestorePrompt, setPendingRestorePrompt] = useState<{
    state: TabAppState;
    syncedAt: string | null;
  } | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const manualActionRef = useRef(false);
  const autoSyncTimerRef = useRef<number | null>(null);

  const applyRemoteSnapshot = useCallback(
    (rawJson: string, isInitialCheck: boolean) => {
      const parsed = parseCloudBackupEnvelope(rawJson);
      if (!parsed) return;
      if (parsed.syncedAt) {
        setLastSyncedAt(parsed.syncedAt);
        saveStoredLastSyncedAt(parsed.syncedAt);
      }

      if (isInitialCheck && hasUserLedgerEntries(stateRef.current)) {
        setPendingRestorePrompt(parsed);
        return;
      }

      onImportRemoteState(parsed.state);
      setPendingRestorePrompt(null);
    },
    [onImportRemoteState],
  );

  // Listen to native APK bridge OAuth & Drive events
  useEffect(() => {
    window.__expendOnCloudEvent = (ev: NativeCloudEvent) => {
      if (!ev) return;
      setStatus(ev.status);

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
        setAccount(ev.account);
        if (ev.account && ev.status === 'signed_in' && manualActionRef.current) {
          onShowInfo(`Signed in as ${ev.account.email || ev.account.displayName}`);
          manualActionRef.current = false;
        }
      }

      if (ev.syncedAt) {
        setLastSyncedAt(ev.syncedAt);
        saveStoredLastSyncedAt(ev.syncedAt);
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
        const parsed = JSON.parse(getState()) as { account?: CloudAccount | null };
        if (parsed.account) {
          setAccount(parsed.account);
          setStatus((prev) => (prev === 'syncing' || prev === 'restoring' ? prev : 'signed_in'));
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

  // Complete Web PKCE redirect callback if browser returned from Google OAuth
  useEffect(() => {
    if (window.ExpendNativeBridge?.getCloudAuthState) return;
    void completeWebOAuthIfPresent(firebaseCfg)
      .then((webAcc) => {
        if (!webAcc) return;
        setAccount(webAcc);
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
      if (!account) return;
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
        setLastSyncedAt(res.syncedAt);
        setStatus('signed_in');
        if (manual) {
          triggerHaptic('confirm');
          onShowInfo('Cloud backup synced');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Drive sync failed';
        setStatus('error');
        setError(msg);
        if (manual) onShowInfo(msg);
      }
    },
    [account, onShowInfo],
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
      onImportRemoteState(remote.state);
      if (remote.syncedAt) {
        setLastSyncedAt(remote.syncedAt);
        saveStoredLastSyncedAt(remote.syncedAt);
      }
      setPendingRestorePrompt(null);
      triggerHaptic('confirm');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to restore backup';
      setStatus('error');
      setError(msg);
      onShowInfo(msg);
    }
  }, [account, onImportRemoteState, onShowInfo]);

  const signOut = useCallback(() => {
    triggerHaptic('tick');
    setPendingRestorePrompt(null);
    setError(null);
    setAccount(null);
    setLastSyncedAt(null);
    setStatus('signed_out');
    if (window.ExpendNativeBridge?.signOutFirebaseGoogle) {
      window.ExpendNativeBridge.signOutFirebaseGoogle();
    } else {
      clearWebSession();
    }
    onShowInfo('Signed out cleanly');
  }, [onShowInfo]);

  // Debounced background sync after ledger changes when already signed in
  useEffect(() => {
    if (!account || status === 'signing_in' || status === 'restoring') return;
    if (!hasUserLedgerEntries(state)) return;

    if (autoSyncTimerRef.current) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      void syncNow(false);
    }, 2400);

    return () => {
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, [account, state, status, syncNow]);

  const confirmRestorePending = useCallback(() => {
    if (!pendingRestorePrompt) return;
    triggerHaptic('confirm');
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
