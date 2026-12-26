import type { TabAppState } from '../types/ledger';
import { resolveFirebaseConfig, type FirebaseRuntimeConfig } from '../config/release';
import { exportStateAsJSON, parseImportedJSON } from './storage';

export interface CloudAccount {
  firebaseUid: string;
  email: string;
  displayName: string;
  photoUrl?: string;
}

export type CloudSyncStatus =
  | 'signed_out'
  | 'signing_in'
  | 'signed_in'
  | 'syncing'
  | 'restoring'
  | 'drive_reauth_required'
  | 'error';

export class DriveReauthRequiredError extends Error {
  constructor(message = 'Reconnect Google Drive to resume cloud backup') {
    super(message);
    this.name = 'DriveReauthRequiredError';
  }
}

export interface CloudBackupPayload {
  app: 'expend';
  schemaVersion: 1;
  firebaseUid: string;
  syncedAt: string;
  state: TabAppState;
}

export interface NativeCloudEvent {
  status: CloudSyncStatus;
  account?: CloudAccount | null;
  syncedAt?: string | null;
  payloadJson?: string;
  error?: string;
}

const KEY_WEB_AUTH = 'expend_firebase_google_session_v1';
const KEY_WEB_PKCE = 'expend_pkce_state_v1';
const KEY_LAST_SYNCED = 'expend_cloud_last_synced';
const DRIVE_BACKUP_FILENAME = 'expend-cloud-sync-v1.json';
const DRIVE_SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.appdata';

interface StoredWebSession {
  account: CloudAccount;
  firebaseIdToken: string;
  firebaseRefreshToken: string;
  googleAccessToken: string;
  expiresAtMs: number;
}

export function buildCloudBackupEnvelope(
  state: TabAppState,
  firebaseUid: string,
  syncedAt = new Date().toISOString(),
): string {
  return JSON.stringify(
    {
      app: 'expend',
      schemaVersion: 1,
      firebaseUid,
      syncedAt,
      state,
    } satisfies CloudBackupPayload,
    null,
    2,
  );
}

export function parseCloudBackupEnvelope(raw: string): {
  state: TabAppState;
  syncedAt: string | null;
} | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    const state = parseImportedJSON(raw);
    if (!state) return null;
    const syncedAt =
      parsed &&
      typeof parsed === 'object' &&
      'syncedAt' in parsed &&
      typeof (parsed as { syncedAt?: unknown }).syncedAt === 'string'
        ? (parsed as { syncedAt: string }).syncedAt
        : parsed &&
            typeof parsed === 'object' &&
            'exportedAt' in parsed &&
            typeof (parsed as { exportedAt?: unknown }).exportedAt === 'string'
          ? (parsed as { exportedAt: string }).exportedAt
          : null;
    return { state, syncedAt };
  } catch {
    return null;
  }
}

export function hasUserLedgerEntries(state: TabAppState): boolean {
  return (
    state.expenses.length > 0 ||
    state.settlements.length > 0 ||
    state.friends.length > 0
  );
}

export function readStoredLastSyncedAt(): string | null {
  try {
    return window.localStorage.getItem(KEY_LAST_SYNCED);
  } catch {
    return null;
  }
}

export function saveStoredLastSyncedAt(iso: string | null): void {
  try {
    if (iso) window.localStorage.setItem(KEY_LAST_SYNCED, iso);
    else window.localStorage.removeItem(KEY_LAST_SYNCED);
  } catch {
    // Ignore storage restriction
  }
}

// ---------- Web PKCE + Firebase REST + Google Drive AppData Helpers ----------

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function generatePkcePair(): Promise<{
  verifier: string;
  challenge: string;
  state: string;
}> {
  const rand = new Uint8Array(32);
  crypto.getRandomValues(rand);
  const verifier = toBase64Url(rand);
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  const challenge = toBase64Url(new Uint8Array(digest));
  const stateBytes = new Uint8Array(16);
  crypto.getRandomValues(stateBytes);
  return { verifier, challenge, state: toBase64Url(stateBytes) };
}

export function readWebSession(): StoredWebSession | null {
  try {
    const raw = window.localStorage.getItem(KEY_WEB_AUTH);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredWebSession;
    return parsed?.account?.firebaseUid ? parsed : null;
  } catch {
    return null;
  }
}

export function isWebDriveConnected(): boolean {
  const s = readWebSession();
  return Boolean(s?.googleAccessToken && Date.now() < (s.expiresAtMs || 0) - 60_000);
}

function clearWebDriveTokenOnly(): void {
  const s = readWebSession();
  if (!s) return;
  saveWebSession({
    ...s,
    googleAccessToken: '',
    expiresAtMs: 0,
  });
}

function saveWebSession(session: StoredWebSession | null): void {
  try {
    if (session) window.localStorage.setItem(KEY_WEB_AUTH, JSON.stringify(session));
    else window.localStorage.removeItem(KEY_WEB_AUTH);
  } catch {
    // Ignore storage error
  }
}

export function clearWebSession(): void {
  saveWebSession(null);
  saveStoredLastSyncedAt(null);
}

/**
 * Refreshes the web Firebase ID token (which expires after 3600s) using the
 * stored Firebase refresh token via Google's Secure Token Service.
 */
export async function refreshWebFirebaseToken(
  cfg: FirebaseRuntimeConfig = resolveFirebaseConfig(),
): Promise<{ token: string; uid: string } | null> {
  const session = readWebSession();
  if (!session?.firebaseRefreshToken || !cfg.apiKey) return null;
  try {
    const res = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: session.firebaseRefreshToken,
        }),
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      id_token?: string;
      refresh_token?: string;
      expires_in?: string;
      user_id?: string;
    };
    if (!json.id_token) return null;
    const uid = json.user_id || session.account.firebaseUid;
    saveWebSession({
      ...session,
      firebaseIdToken: json.id_token,
      firebaseRefreshToken: json.refresh_token || session.firebaseRefreshToken,
      expiresAtMs: Date.now() + Math.max(60, Number(json.expires_in) || 3600) * 1000,
    });
    return { token: json.id_token, uid };
  } catch {
    return null;
  }
}

export async function beginWebFirebaseGoogleOAuth(
  cfg: FirebaseRuntimeConfig = resolveFirebaseConfig(),
): Promise<void> {
  if (!cfg.googleClientId || !cfg.apiKey) {
    throw new Error('Firebase & Google OAuth client ID not configured yet');
  }
  const redirectUri = `${window.location.origin}${window.location.pathname}`;
  const { verifier, challenge, state } = await generatePkcePair();
  window.sessionStorage.setItem(
    KEY_WEB_PKCE,
    JSON.stringify({ verifier, state, redirectUri }),
  );
  const params = new URLSearchParams({
    client_id: cfg.googleClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: DRIVE_SCOPES,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    access_type: 'offline',
    prompt: 'select_account consent',
  });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}

export async function completeWebOAuthIfPresent(
  cfg: FirebaseRuntimeConfig = resolveFirebaseConfig(),
): Promise<CloudAccount | null> {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) return null;

  const rawPkce = window.sessionStorage.getItem(KEY_WEB_PKCE);
  window.sessionStorage.removeItem(KEY_WEB_PKCE);
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  url.searchParams.delete('scope');
  url.searchParams.delete('authuser');
  url.searchParams.delete('prompt');
  window.history.replaceState({}, '', url.toString());

  if (!rawPkce || !cfg.googleClientId || !cfg.apiKey) return null;
  const saved = JSON.parse(rawPkce) as {
    verifier: string;
    state: string;
    redirectUri: string;
  };
  if (saved.state !== state) {
    throw new Error('OAuth state mismatch');
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.googleClientId,
      code,
      code_verifier: saved.verifier,
      grant_type: 'authorization_code',
      redirect_uri: saved.redirectUri,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error('Google OAuth token exchange failed');
  }
  const tokenJson = (await tokenRes.json()) as {
    access_token: string;
    id_token: string;
    expires_in?: number;
  };

  const authDomain = cfg.authDomain || `${cfg.projectId}.firebaseapp.com`;
  const fbRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${encodeURIComponent(cfg.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestUri: `https://${authDomain}/__/auth/handler`,
        postBody: `id_token=${encodeURIComponent(tokenJson.id_token)}&providerId=google.com`,
        returnSecureToken: true,
        returnIdpCredential: true,
      }),
    },
  );
  if (!fbRes.ok) {
    throw new Error('Firebase Auth sign-in failed');
  }
  const fbJson = (await fbRes.json()) as {
    localId: string;
    email?: string;
    displayName?: string;
    photoUrl?: string;
    idToken: string;
    refreshToken: string;
  };

  const account: CloudAccount = {
    firebaseUid: fbJson.localId,
    email: fbJson.email ?? '',
    displayName: fbJson.displayName ?? 'Google User',
    photoUrl: fbJson.photoUrl,
  };

  saveWebSession({
    account,
    firebaseIdToken: fbJson.idToken,
    firebaseRefreshToken: fbJson.refreshToken,
    googleAccessToken: tokenJson.access_token,
    expiresAtMs: Date.now() + 3400 * 1000,
  });

  return account;
}

export async function uploadStateToDriveWeb(
  state: TabAppState,
): Promise<{ syncedAt: string }> {
  const session = readWebSession();
  if (!session?.googleAccessToken || Date.now() >= (session.expiresAtMs || 0) - 60_000) {
    throw new DriveReauthRequiredError('Reconnect Google Drive to resume cloud backup');
  }
  const syncedAt = new Date().toISOString();
  const payload = buildCloudBackupEnvelope(state, session.account.firebaseUid, syncedAt);

  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(
      `name='${DRIVE_BACKUP_FILENAME}'`,
    )}&fields=files(id,modifiedTime)`,
    {
      headers: { Authorization: `Bearer ${session.googleAccessToken}` },
    },
  );
  if (listRes.status === 401) {
    clearWebDriveTokenOnly();
    throw new DriveReauthRequiredError('Reconnect Google Drive to resume cloud backup');
  }
  if (!listRes.ok) {
    throw new Error(`Drive lookup failed (${listRes.status})`);
  }
  const listJson = (await listRes.json()) as { files?: Array<{ id: string }> };
  const existingId = listJson.files?.[0]?.id;

  if (existingId) {
    const patchRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${session.googleAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: payload,
      },
    );
    if (!patchRes.ok) throw new Error(`Drive update failed (${patchRes.status})`);
  } else {
    const boundary = `expend_${Date.now()}`;
    const meta = JSON.stringify({
      name: DRIVE_BACKUP_FILENAME,
      parents: ['appDataFolder'],
    });
    const multipart =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${payload}\r\n` +
      `--${boundary}--`;
    const createRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.googleAccessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipart,
      },
    );
    if (!createRes.ok) throw new Error(`Drive create failed (${createRes.status})`);
  }

  saveStoredLastSyncedAt(syncedAt);
  return { syncedAt };
}

export async function restoreStateFromDriveWeb(): Promise<{
  state: TabAppState;
  syncedAt: string | null;
} | null> {
  const session = readWebSession();
  if (!session?.googleAccessToken || Date.now() >= (session.expiresAtMs || 0) - 60_000) {
    throw new DriveReauthRequiredError('Reconnect Google Drive to restore backup');
  }
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(
      `name='${DRIVE_BACKUP_FILENAME}'`,
    )}&fields=files(id,modifiedTime)`,
    {
      headers: { Authorization: `Bearer ${session.googleAccessToken}` },
    },
  );
  if (listRes.status === 401) {
    clearWebDriveTokenOnly();
    throw new DriveReauthRequiredError('Reconnect Google Drive to restore backup');
  }
  if (!listRes.ok) throw new Error(`Drive lookup failed (${listRes.status})`);
  const listJson = (await listRes.json()) as { files?: Array<{ id: string }> };
  const fileId = listJson.files?.[0]?.id;
  if (!fileId) return null;

  const dlRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    {
      headers: { Authorization: `Bearer ${session.googleAccessToken}` },
    },
  );
  if (!dlRes.ok) throw new Error(`Drive download failed (${dlRes.status})`);
  const text = await dlRes.text();
  return parseCloudBackupEnvelope(text);
}

export { exportStateAsJSON };
