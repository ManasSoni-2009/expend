import type {
  Expense,
  ExpenseComment,
  ExpenseGroup,
  ExpensePayer,
  ExpenseSplit,
  Friend,
  RevisionEntry,
  Settlement,
  TabAppState,
} from '../types/ledger';
import { resolveFirebaseConfig } from '../config/release';
import { readWebSession, refreshWebFirebaseToken } from './firebaseGoogleSync';
import { getActiveExpenses, getActiveFriends, getActiveSettlements } from './auditTrail';
import { fromPaise, toPaise } from './currency';
import { getExpensePaidPaiseMap, getExpenseSharePaiseMap } from './multiPayer';

export interface CircleActivityEvent {
  id: string;
  circleId: string;
  circleName?: string;
  at: string;
  actorUid: string;
  actorName: string;
  type: 'created' | 'edited' | 'commented' | 'settled' | 'disputed' | 'joined';
  targetId: string;
  summary: string;
}

export interface OutboxMutation {
  id: string;
  circleId: string;
  kind: 'expense' | 'settlement' | 'comment' | 'dispute_resolve';
  docId: string;
  payload: Record<string, unknown>;
  parentExpenseId?: string;
  createdAt: string;
}

export interface CanonicalActorAmount {
  actorId: string;
  amount: number;
}

export interface PerspectiveContext {
  myActorId: string;
  ownerLocalFriendId?: string;
}

const OUTBOX_KEY = 'expend_circle_outbox_v1';
const PENDING_INVITE_KEY = 'expend_pending_invite_v1';
const INVITE_HOST = 'https://expend-ef2a8.web.app/j.html';
const SAFE_CIRCLE_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const SAFE_SLOT_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const RULE_UPI_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export function savePendingInvite(invite: ParsedInviteLink | null): void {
  try {
    if (invite) window.localStorage.setItem(PENDING_INVITE_KEY, JSON.stringify(invite));
    else window.localStorage.removeItem(PENDING_INVITE_KEY);
  } catch {
    // Ignore storage denial
  }
}

export function loadPendingInvite(): ParsedInviteLink | null {
  try {
    const raw = window.localStorage.getItem(PENDING_INVITE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ParsedInviteLink>;
    if (
      !parsed ||
      typeof parsed.circleId !== 'string' ||
      !SAFE_CIRCLE_ID_RE.test(parsed.circleId) ||
      typeof parsed.inviteCode !== 'string' ||
      !/^[a-f0-9]{16,128}$/i.test(parsed.inviteCode)
    ) {
      window.localStorage.removeItem(PENDING_INVITE_KEY);
      return null;
    }
    return {
      circleId: parsed.circleId,
      inviteCode: parsed.inviteCode.toLowerCase(),
      groupName: typeof parsed.groupName === 'string' && parsed.groupName.trim() ? parsed.groupName.trim().slice(0, 48) : 'Shared Group',
      slots: Array.isArray(parsed.slots)
        ? parsed.slots
            .filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string' && SAFE_SLOT_ID_RE.test(s.id))
            .slice(0, 12)
            .map((s) => ({ id: s.id, name: s.name.trim().slice(0, 24) || 'Member' }))
        : [],
    };
  } catch {
    return null;
  }
}

export function sanitizeRuleUpi(upi?: string | null): string | undefined {
  if (!upi) return undefined;
  const clean = upi.trim().toLowerCase();
  if (clean.length < 5 || clean.length > 100) return undefined;
  return RULE_UPI_RE.test(clean) ? clean : undefined;
}

export function readCircleOutbox(): OutboxMutation[] {
  try {
    const raw = window.localStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getPendingOutboxCount(circleId?: string): number {
  const items = readCircleOutbox();
  return circleId ? items.filter((i) => i.circleId === circleId).length : items.length;
}

function writeCircleOutbox(items: OutboxMutation[]): void {
  try {
    window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(items.slice(-200)));
  } catch {
    // Ignore quota failure
  }
}

export function enqueueCircleMutation(
  item: Omit<OutboxMutation, 'id' | 'createdAt'>,
): OutboxMutation[] {
  const next: OutboxMutation = {
    ...item,
    id: `obx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  const updated = [...readCircleOutbox(), next];
  writeCircleOutbox(updated);
  return updated;
}

/** Generate a 128-bit revocable random invite code (hex URL-safe). */
export function generateInviteCode(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure random generator unavailable in this browser');
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  throw new Error('SHA-256 WebCrypto requires HTTPS or localhost');
}

export function buildCircleInviteUrl(
  circleId: string,
  inviteCode: string,
  opts?: { groupName?: string; slots?: Array<{ id: string; name: string }> },
): string {
  const hashParts = [`k=${encodeURIComponent(inviteCode)}`];
  if (opts?.groupName?.trim()) {
    hashParts.push(`n=${encodeURIComponent(opts.groupName.trim().slice(0, 48))}`);
  }
  if (opts?.slots && opts.slots.length > 0) {
    const compact = opts.slots
      .slice(0, 12)
      .map((s) => ({ id: s.id, name: s.name.slice(0, 24) }));
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(compact))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    hashParts.push(`p=${b64}`);
  }
  return `${INVITE_HOST}?c=${encodeURIComponent(circleId)}#${hashParts.join('&')}`;
}

export interface ParsedInviteLink {
  circleId: string;
  inviteCode: string;
  groupName: string;
  slots: Array<{ id: string; name: string }>;
}

export function parseCircleInviteUrl(rawUrl: string): ParsedInviteLink | null {
  try {
    const url = new URL(rawUrl, INVITE_HOST);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      return null;
    }
    if (
      url.hostname !== 'expend-ef2a8.web.app' &&
      url.hostname !== 'localhost' &&
      url.hostname !== '127.0.0.1'
    ) {
      return null;
    }
    const circleId = url.searchParams.get('c') || url.searchParams.get('join') || '';
    if (!SAFE_CIRCLE_ID_RE.test(circleId)) return null;
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
    const inviteCode = hashParams.get('k') || '';
    if (!/^[a-f0-9]{16,128}$/i.test(inviteCode)) return null;
    const rawName = hashParams.get('n');
    const groupName = rawName ? rawName.trim().slice(0, 48) || 'Shared Group' : 'Shared Group';
    let slots: Array<{ id: string; name: string }> = [];
    const pRaw = hashParams.get('p');
    if (pRaw && pRaw.length <= 4096) {
      const padded = pRaw.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((pRaw.length + 3) % 4);
      const parsed = JSON.parse(decodeURIComponent(escape(atob(padded))));
      if (Array.isArray(parsed)) {
        slots = parsed
          .filter((x) => x && typeof x.id === 'string' && typeof x.name === 'string' && SAFE_CIRCLE_ID_RE.test(x.id))
          .slice(0, 12)
          .map((x) => ({ id: x.id, name: x.name.trim().slice(0, 24) || 'Member' }));
      }
    }
    return { circleId, inviteCode: inviteCode.toLowerCase(), groupName, slots };
  } catch {
    return null;
  }
}

// =====================================================================
// Canonical Multiplayer Perspective Translators (Zero Inversion Bug!)
// =====================================================================

function localToActor(localId: string, ctx: PerspectiveContext): string {
  if (localId === 'me') return ctx.myActorId;
  if (ctx.ownerLocalFriendId && localId === ctx.ownerLocalFriendId) return 'me';
  return localId;
}

function actorToLocal(actorId: string, ctx: PerspectiveContext): string {
  if (actorId === ctx.myActorId) return 'me';
  if (actorId === 'me') return ctx.ownerLocalFriendId || 'me';
  return actorId;
}

export function toCanonicalExpenseArrays(
  exp: Expense,
  validFriendIds: Set<string>,
  ctx: PerspectiveContext,
): { canonicalPayers: CanonicalActorAmount[]; canonicalShares: CanonicalActorAmount[] } {
  const paidMap = getExpensePaidPaiseMap(exp, validFriendIds);
  const shareMap = getExpenseSharePaiseMap(exp, validFriendIds);
  const canonicalPayers: CanonicalActorAmount[] = [];
  for (const [id, p] of paidMap.entries()) {
    if (p > 0) canonicalPayers.push({ actorId: localToActor(id, ctx), amount: fromPaise(p) });
  }
  const canonicalShares: CanonicalActorAmount[] = [];
  for (const [id, p] of shareMap.entries()) {
    if (p > 0) canonicalShares.push({ actorId: localToActor(id, ctx), amount: fromPaise(p) });
  }
  return { canonicalPayers, canonicalShares };
}

export function fromCanonicalExpenseDoc(
  remote: Expense & {
    canonicalPayers?: CanonicalActorAmount[] | null;
    canonicalShares?: CanonicalActorAmount[] | null;
  },
  ctx: PerspectiveContext,
): Expense {
  const cPayers = remote.canonicalPayers;
  const cShares = remote.canonicalShares;
  if (!Array.isArray(cPayers) || !Array.isArray(cShares) || cPayers.length === 0) {
    return remote;
  }

  const payers: ExpensePayer[] = cPayers
    .filter((p) => p && typeof p.actorId === 'string' && toPaise(p.amount) > 0)
    .map((p) => ({
      participantId: actorToLocal(p.actorId, ctx),
      amount: fromPaise(toPaise(p.amount)),
    }));

  const sharesLocal = cShares
    .filter((s) => s && typeof s.actorId === 'string' && toPaise(s.amount) > 0)
    .map((s) => ({
      id: actorToLocal(s.actorId, ctx),
      paise: toPaise(s.amount),
    }));

  const mySharePaise = sharesLocal.find((s) => s.id === 'me')?.paise ?? 0;

  let type: Expense['type'] = 'i_paid';
  let paidByFriendId: string | undefined;
  let splits: ExpenseSplit[];

  if (payers.length === 1 && payers[0].participantId !== 'me') {
    type = 'friend_paid';
    paidByFriendId = payers[0].participantId;
    splits = sharesLocal
      .filter((s) => s.id !== 'me' && s.id !== paidByFriendId)
      .map((s) => ({ friendId: s.id, amount: fromPaise(s.paise) }));
  } else if (payers.length === 1 && payers[0].participantId === 'me' && sharesLocal.every((s) => s.id === 'me')) {
    type = 'solo';
    splits = [];
  } else {
    type = 'i_paid';
    splits = sharesLocal
      .filter((s) => s.id !== 'me')
      .map((s) => ({ friendId: s.id, amount: fromPaise(s.paise) }));
  }

  const { canonicalPayers: _cp, canonicalShares: _cs, ...clean } = remote;
  return {
    ...clean,
    type,
    paidByFriendId,
    myShare: fromPaise(mySharePaise),
    splits,
    payers: payers.length > 1 ? payers : undefined,
  };
}

export function toCanonicalSettlementActors(
  stl: Settlement,
  ctx: PerspectiveContext,
): { fromActorId: string; toActorId: string } {
  if (stl.direction === 'i_paid_friend') {
    return {
      fromActorId: localToActor('me', ctx),
      toActorId: localToActor(stl.friendId, ctx),
    };
  }
  if (stl.direction === 'friend_paid_me') {
    return {
      fromActorId: localToActor(stl.friendId, ctx),
      toActorId: localToActor('me', ctx),
    };
  }
  return {
    fromActorId: localToActor(stl.friendId, ctx),
    toActorId: localToActor(stl.toFriendId || stl.friendId, ctx),
  };
}

export function fromCanonicalSettlementDoc(
  remote: Settlement & { fromActorId?: string | null; toActorId?: string | null },
  ctx: PerspectiveContext,
): Settlement {
  if (!remote.fromActorId || !remote.toActorId) {
    return remote;
  }
  const fromLocal = actorToLocal(remote.fromActorId, ctx);
  const toLocal = actorToLocal(remote.toActorId, ctx);
  const { fromActorId: _fa, toActorId: _ta, ...clean } = remote;

  if (fromLocal === 'me') {
    return { ...clean, direction: 'i_paid_friend', friendId: toLocal, toFriendId: undefined };
  }
  if (toLocal === 'me') {
    return { ...clean, direction: 'friend_paid_me', friendId: fromLocal, toFriendId: undefined };
  }
  return { ...clean, direction: 'peer_to_peer', friendId: fromLocal, toFriendId: toLocal };
}

// =====================================================================
// Minimal Zero-Dependency Firestore REST Value Codec (Spark Free Tier)
// =====================================================================

type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

export function toFirestoreValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { doubleValue: 0 };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFirestoreValue) } };
  if (typeof val === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFirestoreValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) return (val.arrayValue.values ?? []).map(fromFirestoreValue);
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function toFirestoreFields(obj: Record<string, unknown>): Record<string, FsValue> {
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return fields;
}

export function fromFirestoreFields(fields?: Record<string, FsValue>): Record<string, unknown> {
  if (!fields) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function getFirestoreBaseUrl(): string {
  const cfg = resolveFirebaseConfig();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents`;
}

function getCurrentIdToken(): { token: string; uid: string } | null {
  try {
    const web = readWebSession();
    if (web?.firebaseIdToken && web.account.firebaseUid) {
      return { token: web.firebaseIdToken, uid: web.account.firebaseUid };
    }
    const bridge = window.ExpendNativeBridge ?? window.TabNativeBridge;
    const rawInfo = bridge?.getCloudAuthState?.();
    if (rawInfo) {
      const parsed = JSON.parse(rawInfo) as {
        firebaseIdToken?: string;
        account?: { firebaseUid?: string } | null;
      };
      if (parsed.firebaseIdToken && parsed.account?.firebaseUid) {
        return { token: parsed.firebaseIdToken, uid: parsed.account.firebaseUid };
      }
    }
  } catch {
    // Signed out
  }
  return null;
}

async function refreshCurrentIdToken(): Promise<{ token: string; uid: string } | null> {
  const web = readWebSession();
  if (web?.firebaseRefreshToken) {
    const refreshed = await refreshWebFirebaseToken();
    if (refreshed) return refreshed;
  }
  try {
    const bridge = window.ExpendNativeBridge ?? window.TabNativeBridge;
    const raw = (bridge as { refreshFirebaseIdToken?: () => string } | undefined)?.refreshFirebaseIdToken?.();
    if (raw) {
      const parsed = JSON.parse(raw) as { firebaseIdToken?: string; firebaseUid?: string };
      if (parsed.firebaseIdToken && parsed.firebaseUid) {
        return { token: parsed.firebaseIdToken, uid: parsed.firebaseUid };
      }
    }
  } catch {
    // Unable to refresh natively
  }
  return null;
}

async function fetchWithFreshAuth(url: string, init: RequestInit = {}): Promise<Response> {
  const auth = getCurrentIdToken();
  if (!auth) throw new Error('Sign in with Google first');
  const makeHeaders = (token: string): HeadersInit => ({
    ...(init.headers ?? {}),
    Authorization: `Bearer ${token}`,
  });
  let res = await fetch(url, { ...init, headers: makeHeaders(auth.token) });
  if (res.status === 401) {
    const refreshed = await refreshCurrentIdToken();
    if (refreshed) {
      res = await fetch(url, { ...init, headers: makeHeaders(refreshed.token) });
    }
  }
  return res;
}

function buildDocName(relativePath: string): string {
  const cfg = resolveFirebaseConfig();
  return `projects/${cfg.projectId}/databases/(default)/documents/${relativePath}`;
}

function sanitizeExpenseForFirestore(
  exp: Expense,
  groupId: string,
  authUid: string,
  nowISO: string,
  canonical?: { canonicalPayers: CanonicalActorAmount[]; canonicalShares: CanonicalActorAmount[] },
  isCreate = false,
): Record<string, unknown> {
  const { history: _h, comments: _c, receipt: _r, ...clean } = exp;
  return {
    ...clean,
    title: (exp.title || 'Expense').trim().slice(0, 120) || 'Expense',
    ...(exp.notes ? { notes: exp.notes.slice(0, 500) } : {}),
    ...(exp.originalCurrency
      ? { originalCurrency: exp.originalCurrency.toUpperCase().slice(0, 3) }
      : {}),
    ...(canonical ? { canonicalPayers: canonical.canonicalPayers, canonicalShares: canonical.canonicalShares } : {}),
    ...(isCreate ? { createdByUid: authUid } : {}),
    groupId: (groupId || 'default').slice(0, 120),
    revision: Math.max(1, Math.trunc(exp.revision ?? 1)),
    commentCount: Math.max(0, Math.trunc(exp.commentCount ?? exp.comments?.length ?? 0)),
    hasOpenDispute: Boolean(exp.hasOpenDispute),
    updatedAt: nowISO,
    updatedByUid: authUid,
    deletedAt: exp.deletedAt ?? null,
  };
}

function sanitizeSettlementForFirestore(
  stl: Settlement,
  groupId: string,
  authUid: string,
  nowISO: string,
  canonicalActors?: { fromActorId: string; toActorId: string },
  isCreate = false,
): Record<string, unknown> {
  const { history: _h, upiRef: _u, ...clean } = stl;
  return {
    ...clean,
    ...(stl.note ? { note: stl.note.slice(0, 200) } : {}),
    ...(canonicalActors && canonicalActors.fromActorId !== canonicalActors.toActorId
      ? { fromActorId: canonicalActors.fromActorId, toActorId: canonicalActors.toActorId }
      : {}),
    ...(isCreate ? { createdByUid: authUid } : {}),
    groupId: (groupId || 'default').slice(0, 120),
    updatedAt: nowISO,
    deletedAt: stl.deletedAt ?? null,
  };
}

export interface RemoteCircleDoc {
  id: string;
  name: string;
  kind: ExpenseGroup['kind'];
  colorToken: string;
  simplifyDebts: boolean;
  defaultCurrency?: string;
  ownerUid: string;
  memberUids: string[];
  participantMap: Record<
    string,
    { name: string; colorToken: string; role: string; claimedByUid?: string | null; upiId?: string }
  >;
}

/** Resolves the current user's canonical actor slot ID inside a live circle. */
export function resolvePerspectiveContext(
  circleDoc: RemoteCircleDoc | null,
  myUid?: string | null,
): PerspectiveContext {
  if (!circleDoc || !myUid) return { myActorId: 'me' };
  if (circleDoc.ownerUid === myUid) return { myActorId: 'me' };
  const ownerFriendId = `cir_owner_${circleDoc.id}`;
  for (const [slotId, info] of Object.entries(circleDoc.participantMap)) {
    if (info.claimedByUid === myUid) {
      return { myActorId: slotId, ownerLocalFriendId: ownerFriendId };
    }
  }
  return { myActorId: myUid, ownerLocalFriendId: ownerFriendId };
}

/** Fetches the circle metadata document (succeeds strictly for current members). */
export async function fetchCircleDoc(circleId: string): Promise<RemoteCircleDoc | null> {
  if (!getCurrentIdToken() || !SAFE_CIRCLE_ID_RE.test(circleId)) return null;
  try {
    const res = await fetchWithFreshAuth(
      `${getFirestoreBaseUrl()}/circles/${encodeURIComponent(circleId)}`,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, FsValue> };
    const data = fromFirestoreFields(json.fields);
    if (!data.name || !data.participantMap) return null;
    return {
      id: circleId,
      name: String(data.name),
      kind: (['trip', 'home', 'couple', 'event', 'other'].includes(String(data.kind))
        ? data.kind
        : 'trip') as ExpenseGroup['kind'],
      colorToken: String(data.colorToken || 'sage'),
      simplifyDebts: data.simplifyDebts !== false,
      defaultCurrency: data.defaultCurrency ? String(data.defaultCurrency) : undefined,
      ownerUid: String(data.ownerUid || ''),
      memberUids: Array.isArray(data.memberUids) ? (data.memberUids as string[]) : [],
      participantMap: (data.participantMap ?? {}) as RemoteCircleDoc['participantMap'],
    };
  } catch {
    return null;
  }
}

/**
 * Promotes a local ExpenseGroup into a hardened Spark Firestore circle in one atomic commit:
 * - `/circles/{circleId}` (NON-SECRET invite metadata only!)
 * - `/circles/{circleId}/private/invite` (owner-only SHA-256 hash)
 * - `/circles/{circleId}/members/{ownerUid}` (immutable owner slot lock)
 */
export async function promoteGroupToLiveCircle(
  state: TabAppState,
  group: ExpenseGroup,
  opts?: { myDisplayName?: string },
): Promise<{ circleId: string; inviteUrl: string }> {
  const auth = getCurrentIdToken();
  if (!auth) {
    throw new Error('Sign in with Google under Preferences → Cloud backup first');
  }

  const circleId = group.sharedCircleId || `cir_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const inviteCode = generateInviteCode();
  const codeHash = await sha256Hex(inviteCode);
  const nowISO = new Date().toISOString();
  const myName = (opts?.myDisplayName?.trim() || state.settings.myDisplayName?.trim() || 'You').slice(0, 60);
  const myUpi = sanitizeRuleUpi(state.settings.myUpiId);

  const activeFriends = getActiveFriends(state);
  const validFriendIds = new Set(activeFriends.map((f) => f.id));
  const participantMap: Record<string, Record<string, unknown>> = {
    me: {
      name: myName,
      colorToken: 'sage',
      role: 'owner',
      claimedByUid: auth.uid,
      ...(myUpi ? { upiId: myUpi } : {}),
    },
  };
  for (const f of activeFriends) {
    if (!group.memberIds.includes(f.id)) continue;
    const fUpi = sanitizeRuleUpi(f.upiId);
    participantMap[f.id] = {
      name: (f.name || 'Friend').slice(0, 60),
      colorToken: f.colorToken,
      role: 'member',
      claimedByUid: null,
      ...(fUpi ? { upiId: fUpi } : {}),
    };
  }

  const groupExpenses = getActiveExpenses(state).filter((e) => e.groupId === group.id);
  const groupSettlements = getActiveSettlements(state).filter((s) => s.groupId === group.id);
  const totalGroupSpendBase = groupExpenses.reduce((acc, e) => acc + toPaise(e.totalAmount), 0) / 100;
  const ownerCtx: PerspectiveContext = { myActorId: 'me' };

  const writes: Array<Record<string, unknown>> = [
    {
      update: {
        name: buildDocName(`circles/${circleId}`),
        fields: toFirestoreFields({
          name: group.name.slice(0, 60),
          kind: group.kind,
          colorToken: group.colorToken,
          simplifyDebts: group.simplifyDebts,
          defaultCurrency: group.defaultCurrency ?? state.settings.baseCurrencyCode ?? 'INR',
          ownerUid: auth.uid,
          memberUids: [auth.uid],
          participantMap,
          summary: {
            totalGroupSpendBase,
            baseCurrencyCode: state.settings.baseCurrencyCode ?? 'INR',
            activeExpenseCount: groupExpenses.length,
            netByParticipant: {},
            lastActivityAt: nowISO,
            lastActivityText: 'Made live',
          },
          invite: {
            enabled: true,
            rotatedAt: nowISO,
          },
          archivedAt: group.archivedAt ?? null,
          createdAt: group.createdAt,
          updatedAt: nowISO,
          schemaVersion: 2,
        }),
      },
    },
    {
      update: {
        name: buildDocName(`circles/${circleId}/private/invite`),
        fields: toFirestoreFields({
          codeHash,
          rotatedAt: nowISO,
        }),
      },
    },
    {
      update: {
        name: buildDocName(`circles/${circleId}/members/${auth.uid}`),
        fields: toFirestoreFields({
          uid: auth.uid,
          role: 'owner',
          slotId: 'me',
          displayName: myName,
          joinedAt: nowISO,
          ...(myUpi ? { upiId: myUpi } : {}),
        }),
      },
    },
  ];

  for (const exp of groupExpenses.slice(0, 200)) {
    const canonical = toCanonicalExpenseArrays(exp, validFriendIds, ownerCtx);
    writes.push({
      update: {
        name: buildDocName(`circles/${circleId}/expenses/${exp.id}`),
        fields: toFirestoreFields(
          sanitizeExpenseForFirestore(exp, group.id, auth.uid, nowISO, canonical, true),
        ),
      },
    });
  }

  for (const stl of groupSettlements.slice(0, 200)) {
    const actors = toCanonicalSettlementActors(stl, ownerCtx);
    writes.push({
      update: {
        name: buildDocName(`circles/${circleId}/settlements/${stl.id}`),
        fields: toFirestoreFields(
          sanitizeSettlementForFirestore(stl, group.id, auth.uid, nowISO, actors, true),
        ),
      },
    });
  }

  writes.push({
    update: {
      name: buildDocName(`circles/${circleId}/activity/act_init`),
      fields: toFirestoreFields({
        id: 'act_init',
        at: nowISO,
        actorUid: auth.uid,
        actorName: myName,
        type: 'created',
        targetId: circleId,
        summary: `started live group "${group.name.slice(0, 60)}"`,
      }),
    },
  });

  const res = await fetchWithFreshAuth(`${getFirestoreBaseUrl()}:commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes }),
  });

  if (!res.ok) {
    throw new Error(`Could not start live group (${res.status}). Verify Firestore rules are deployed.`);
  }

  const slots = activeFriends
    .filter((f) => group.memberIds.includes(f.id))
    .map((f) => ({ id: f.id, name: f.name }));

  return {
    circleId,
    inviteUrl: buildCircleInviteUrl(circleId, inviteCode, { groupName: group.name, slots }),
  };
}

/**
 * Joins an existing live circle using server-side `/private/invite` verification,
 * explicit `inviteJoinSlot` claiming, and an immutable `/members/{uid}` lock doc.
 */
export async function joinLiveCircleWithInvite(params: {
  circleId: string;
  inviteCode: string;
  displayName: string;
  colorToken?: string;
  slotId?: string;
}): Promise<{ ok: true; uid: string } | { ok: false; error: string; requiresAuth?: boolean }> {
  const auth = getCurrentIdToken();
  if (!auth) {
    return { ok: false, requiresAuth: true, error: 'Sign in with Google first to join this group.' };
  }
  if (!SAFE_CIRCLE_ID_RE.test(params.circleId)) {
    return { ok: false, error: 'Invalid invite link.' };
  }

  const existingDoc = await fetchCircleDoc(params.circleId);
  if (existingDoc && existingDoc.memberUids.includes(auth.uid)) {
    return { ok: true, uid: auth.uid };
  }

  const codeHash = await sha256Hex(params.inviteCode);
  const nowISO = new Date().toISOString();
  const requestedSlot = params.slotId?.trim();
  const isClaimingExisting = Boolean(
    requestedSlot && requestedSlot !== 'me' && requestedSlot !== 'new' && SAFE_SLOT_ID_RE.test(requestedSlot),
  );
  const slotKey = isClaimingExisting ? requestedSlot! : auth.uid;
  const displayName = params.displayName.trim().slice(0, 60) || 'Member';
  const proof = `${codeHash}:${auth.uid}`;

  const updateFields: Record<string, unknown> = {
    updatedAt: nowISO,
    inviteJoinProof: proof,
    inviteJoinSlot: slotKey,
    participantMap: {
      [slotKey]: {
        name: displayName,
        colorToken: params.colorToken ?? 'cobalt',
        role: 'member',
        claimedByUid: auth.uid,
      },
    },
  };

  let res: Response;
  try {
    res = await fetchWithFreshAuth(`${getFirestoreBaseUrl()}:commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: buildDocName(`circles/${params.circleId}`),
              fields: toFirestoreFields(updateFields),
            },
            updateMask: {
              fieldPaths: ['updatedAt', 'inviteJoinProof', 'inviteJoinSlot', `participantMap.${slotKey}`],
            },
            updateTransforms: [
              {
                fieldPath: 'memberUids',
                appendMissingElements: { values: [{ stringValue: auth.uid }] },
              },
            ],
          },
          {
            update: {
              name: buildDocName(`circles/${params.circleId}/members/${auth.uid}`),
              fields: toFirestoreFields({
                uid: auth.uid,
                role: 'member',
                slotId: slotKey,
                displayName,
                joinedAt: nowISO,
              }),
            },
          },
          {
            update: {
              name: buildDocName(`circles/${params.circleId}/activity/act_join_${auth.uid.slice(0, 12)}`),
              fields: toFirestoreFields({
                id: `act_join_${auth.uid.slice(0, 12)}`,
                at: nowISO,
                actorUid: auth.uid,
                actorName: displayName,
                type: 'joined',
                targetId: params.circleId,
                summary: 'joined the live group',
              }),
            },
          },
        ],
      }),
    });
  } catch {
    return { ok: false, error: 'Network error while joining. Check your connection and try again.' };
  }

  if (!res.ok) {
    let reason = '';
    try {
      const errText = await res.text();
      if (/ALREADY_EXISTS/i.test(errText)) {
        return { ok: true, uid: auth.uid };
      }
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed.error?.message) reason = parsed.error.message;
    } catch {
      // Ignore parse errors
    }
    if (res.status === 401) {
      return {
        ok: false,
        requiresAuth: true,
        error: 'Your sign-in expired. Please sign in with Google again to join.',
      };
    }
    if (res.status === 403) {
      return {
        ok: false,
        error: isClaimingExisting
          ? 'Could not claim that spot — try "Someone new", or ask the owner for a fresh invite link.'
          : 'Invite link expired, paused, or invalid. Ask the owner to tap New invite link.',
      };
    }
    return {
      ok: false,
      error: reason ? `Could not join: ${reason.slice(0, 120)}` : `Could not join (${res.status})`,
    };
  }
  return { ok: true, uid: auth.uid };
}

/**
 * Atomically pushes one or more settlements with canonical actors + queues offline on failure.
 */
export async function pushCircleSettlements(
  circleId: string,
  settlements: Settlement[],
  actorName: string,
  summaryText: string,
  ctx: PerspectiveContext = { myActorId: 'me' },
  skipEnqueue = false,
): Promise<'synced' | 'queued'> {
  const auth = getCurrentIdToken();
  if (!auth || settlements.length === 0) {
    if (settlements.length > 0 && !skipEnqueue) {
      enqueueCircleMutation({
        circleId,
        kind: 'settlement',
        docId: settlements[0].id,
        payload: { settlements, actorName, summaryText, ctx },
      });
    }
    return 'queued';
  }
  const nowISO = new Date().toISOString();
  const actId = `act_stl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const writes: Array<Record<string, unknown>> = settlements.map((stl) => ({
    update: {
      name: buildDocName(`circles/${circleId}/settlements/${stl.id}`),
      fields: toFirestoreFields(
        sanitizeSettlementForFirestore(
          stl,
          stl.groupId ?? circleId,
          auth.uid,
          nowISO,
          toCanonicalSettlementActors(stl, ctx),
          true,
        ),
      ),
    },
  }));
  writes.push({
    update: {
      name: buildDocName(`circles/${circleId}/activity/${actId}`),
      fields: toFirestoreFields({
        id: actId,
        at: nowISO,
        actorUid: auth.uid,
        actorName: actorName.slice(0, 60) || 'You',
        type: 'settled',
        targetId: settlements[0].id,
        summary: summaryText.slice(0, 180),
      }),
    },
  });
  try {
    const res = await fetchWithFreshAuth(`${getFirestoreBaseUrl()}:commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes }),
    });
    if (!res.ok) throw new Error('Settlement commit failed');
    return 'synced';
  } catch {
    if (!skipEnqueue) {
      enqueueCircleMutation({
        circleId,
        kind: 'settlement',
        docId: settlements[0].id,
        payload: { settlements, actorName, summaryText, ctx },
      });
    }
    return 'queued';
  }
}

/** Rotates or pauses the owner-only `/private/invite` hash and scrubs prior join proof. */
export async function rotateCircleInviteLink(
  circleId: string,
  groupName: string,
  slots: Array<{ id: string; name: string }>,
  enabled = true,
): Promise<string | null> {
  const auth = getCurrentIdToken();
  if (!auth) return null;
  const inviteCode = generateInviteCode();
  const codeHash = await sha256Hex(inviteCode);
  const nowISO = new Date().toISOString();
  const res = await fetchWithFreshAuth(`${getFirestoreBaseUrl()}:commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: buildDocName(`circles/${circleId}`),
            fields: toFirestoreFields({
              invite: { enabled, rotatedAt: nowISO },
              inviteJoinProof: null,
              inviteJoinSlot: null,
              updatedAt: nowISO,
            }),
          },
          updateMask: {
            fieldPaths: ['invite', 'inviteJoinProof', 'inviteJoinSlot', 'updatedAt'],
          },
        },
        {
          update: {
            name: buildDocName(`circles/${circleId}/private/invite`),
            fields: toFirestoreFields({ codeHash, rotatedAt: nowISO }),
          },
        },
      ],
    }),
  });
  if (!res.ok) return null;
  return enabled ? buildCircleInviteUrl(circleId, inviteCode, { groupName, slots }) : '';
}

export async function pullLiveCircleSnapshot(circleId: string): Promise<{
  expenses: Expense[];
  settlements: Settlement[];
  activity: CircleActivityEvent[];
} | null> {
  if (!getCurrentIdToken()) return null;
  const base = getFirestoreBaseUrl();

  const [expRes, stlRes, actRes] = await Promise.all([
    fetchWithFreshAuth(`${base}/circles/${encodeURIComponent(circleId)}/expenses?pageSize=100`),
    fetchWithFreshAuth(`${base}/circles/${encodeURIComponent(circleId)}/settlements?pageSize=100`),
    fetchWithFreshAuth(`${base}/circles/${encodeURIComponent(circleId)}/activity?pageSize=60`),
  ]);
  if (!expRes.ok || !stlRes.ok) return null;

  const expJson = (await expRes.json()) as { documents?: Array<{ fields?: Record<string, FsValue> }> };
  const stlJson = (await stlRes.json()) as { documents?: Array<{ fields?: Record<string, FsValue> }> };
  const actJson = actRes.ok
    ? ((await actRes.json()) as { documents?: Array<{ fields?: Record<string, FsValue> }> })
    : { documents: [] };

  const expenses = (expJson.documents ?? []).map((d) => fromFirestoreFields(d.fields) as unknown as Expense);
  const settlements = (stlJson.documents ?? []).map((d) => fromFirestoreFields(d.fields) as unknown as Settlement);
  const activity = (actJson.documents ?? [])
    .map((d) => ({
      ...(fromFirestoreFields(d.fields) as unknown as CircleActivityEvent),
      circleId,
    }))
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));

  return { expenses, settlements, activity };
}

export async function pushCircleExpenseWithHistory(
  circleId: string,
  exp: Expense,
  rev: RevisionEntry,
  summaryText: string,
  validFriendIds: Set<string> = new Set(),
  ctx: PerspectiveContext = { myActorId: 'me' },
  skipEnqueue = false,
): Promise<'synced' | 'queued'> {
  const auth = getCurrentIdToken();
  if (!auth) {
    if (!skipEnqueue) {
      enqueueCircleMutation({
        circleId,
        kind: 'expense',
        docId: exp.id,
        payload: { exp, rev, summaryText, ctx },
      });
    }
    return 'queued';
  }

  const nowISO = new Date().toISOString();
  const actId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const canonical = toCanonicalExpenseArrays(exp, validFriendIds, ctx);
  const writes = [
    {
      update: {
        name: buildDocName(`circles/${circleId}/expenses/${exp.id}`),
        fields: toFirestoreFields(
          sanitizeExpenseForFirestore(
            exp,
            exp.groupId ?? '',
            auth.uid,
            nowISO,
            canonical,
            (exp.revision ?? 1) === 1,
          ),
        ),
      },
    },
    {
      update: {
        name: buildDocName(`circles/${circleId}/expenses/${exp.id}/history/${rev.id}`),
        fields: toFirestoreFields({
          ...rev,
          actorId: auth.uid,
          actorName: (rev.actorName || 'You').slice(0, 60),
          summary: (rev.summary || 'Updated').slice(0, 300),
        } as unknown as Record<string, unknown>),
      },
    },
    {
      update: {
        name: buildDocName(`circles/${circleId}/activity/${actId}`),
        fields: toFirestoreFields({
          id: actId,
          at: nowISO,
          actorUid: auth.uid,
          actorName: (rev.actorName || 'You').slice(0, 60),
          type: rev.action === 'created' ? 'created' : 'edited',
          targetId: exp.id,
          summary: summaryText.slice(0, 180),
        }),
      },
    },
  ];

  try {
    const res = await fetchWithFreshAuth(`${getFirestoreBaseUrl()}:commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes }),
    });
    if (!res.ok) throw new Error('Commit rejected');
    return 'synced';
  } catch {
    if (!skipEnqueue) {
      enqueueCircleMutation({
        circleId,
        kind: 'expense',
        docId: exp.id,
        payload: { exp, rev, summaryText, ctx },
      });
    }
    return 'queued';
  }
}

export async function pushCircleComment(
  circleId: string,
  expenseId: string,
  comment: ExpenseComment,
  expenseTitle: string,
  skipEnqueue = false,
): Promise<'synced' | 'queued'> {
  const auth = getCurrentIdToken();
  if (!auth) {
    if (!skipEnqueue) {
      enqueueCircleMutation({
        circleId,
        kind: 'comment',
        docId: comment.id,
        parentExpenseId: expenseId,
        payload: { comment, expenseTitle },
      });
    }
    return 'queued';
  }
  const actId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const { authorId: _legacyAuthorId, ...cleanComment } = comment;
  const writes = [
    {
      update: {
        name: buildDocName(`circles/${circleId}/expenses/${expenseId}/comments/${comment.id}`),
        fields: toFirestoreFields({
          ...cleanComment,
          authorUid: auth.uid,
          authorName: (comment.authorName || 'You').slice(0, 60),
          body: (comment.body || '').slice(0, 500),
          disputeFlag: Boolean(comment.disputeFlag),
          resolvedAt: comment.resolvedAt ?? null,
        } as unknown as Record<string, unknown>),
      },
    },
    {
      update: {
        name: buildDocName(`circles/${circleId}/activity/${actId}`),
        fields: toFirestoreFields({
          id: actId,
          at: comment.createdAt,
          actorUid: auth.uid,
          actorName: (comment.authorName || 'You').slice(0, 60),
          type: comment.disputeFlag ? 'disputed' : 'commented',
          targetId: expenseId,
          summary: (
            comment.disputeFlag
              ? `flagged a mismatch on "${expenseTitle}"`
              : `commented on "${expenseTitle}"`
          ).slice(0, 180),
        }),
      },
    },
  ];
  try {
    const res = await fetchWithFreshAuth(`${getFirestoreBaseUrl()}:commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes }),
    });
    if (!res.ok) throw new Error('Comment commit failed');
    return 'synced';
  } catch {
    if (!skipEnqueue) {
      enqueueCircleMutation({
        circleId,
        kind: 'comment',
        docId: comment.id,
        parentExpenseId: expenseId,
        payload: { comment, expenseTitle },
      });
    }
    return 'queued';
  }
}

export async function pushCircleDisputeResolve(
  circleId: string,
  expenseId: string,
  openCommentIds: string[],
  skipEnqueue = false,
): Promise<'synced' | 'queued'> {
  const auth = getCurrentIdToken();
  if (!auth) {
    if (!skipEnqueue) {
      enqueueCircleMutation({
        circleId,
        kind: 'dispute_resolve',
        docId: expenseId,
        payload: { openCommentIds },
      });
    }
    return 'queued';
  }
  const nowISO = new Date().toISOString();
  const writes: Array<Record<string, unknown>> = [
    {
      update: {
        name: buildDocName(`circles/${circleId}/expenses/${expenseId}`),
        fields: toFirestoreFields({
          hasOpenDispute: false,
          updatedAt: nowISO,
          updatedByUid: auth.uid,
        }),
      },
      updateMask: { fieldPaths: ['hasOpenDispute', 'updatedAt', 'updatedByUid'] },
    },
    ...openCommentIds.map((cid) => ({
      update: {
        name: buildDocName(`circles/${circleId}/expenses/${expenseId}/comments/${cid}`),
        fields: toFirestoreFields({ resolvedAt: nowISO }),
      },
      updateMask: { fieldPaths: ['resolvedAt'] },
    })),
  ];
  try {
    const res = await fetchWithFreshAuth(`${getFirestoreBaseUrl()}:commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes }),
    });
    if (!res.ok) throw new Error('Resolve commit failed');
    return 'synced';
  } catch {
    if (!skipEnqueue) {
      enqueueCircleMutation({
        circleId,
        kind: 'dispute_resolve',
        docId: expenseId,
        payload: { openCommentIds },
      });
    }
    return 'queued';
  }
}

export async function flushCircleOutbox(): Promise<number> {
  const queue = readCircleOutbox();
  if (queue.length === 0 || !getCurrentIdToken()) return 0;
  const flushedIds = new Set<string>();

  for (const item of queue) {
    if (item.kind === 'expense') {
      const p = item.payload as {
        exp: Expense;
        rev: RevisionEntry;
        summaryText: string;
        ctx?: PerspectiveContext;
      };
      const validIds = new Set<string>();
      if (p.exp.paidByFriendId) validIds.add(p.exp.paidByFriendId);
      for (const s of p.exp.splits) validIds.add(s.friendId);
      for (const py of p.exp.payers ?? []) {
        if (py.participantId !== 'me') validIds.add(py.participantId);
      }
      const res = await pushCircleExpenseWithHistory(
        item.circleId,
        p.exp,
        p.rev,
        p.summaryText,
        validIds,
        p.ctx,
        true,
      );
      if (res === 'synced') flushedIds.add(item.id);
    } else if (item.kind === 'settlement') {
      const p = item.payload as {
        settlements: Settlement[];
        actorName: string;
        summaryText: string;
        ctx?: PerspectiveContext;
      };
      const res = await pushCircleSettlements(
        item.circleId,
        p.settlements,
        p.actorName,
        p.summaryText,
        p.ctx,
        true,
      );
      if (res === 'synced') flushedIds.add(item.id);
    } else if (item.kind === 'comment' && item.parentExpenseId) {
      const p = item.payload as { comment: ExpenseComment; expenseTitle: string };
      const res = await pushCircleComment(
        item.circleId,
        item.parentExpenseId,
        p.comment,
        p.expenseTitle,
        true,
      );
      if (res === 'synced') flushedIds.add(item.id);
    } else if (item.kind === 'dispute_resolve') {
      const p = item.payload as { openCommentIds: string[] };
      const res = await pushCircleDisputeResolve(
        item.circleId,
        item.docId,
        p.openCommentIds ?? [],
        true,
      );
      if (res === 'synced') flushedIds.add(item.id);
    }
  }
  if (flushedIds.size > 0) {
    const latest = readCircleOutbox();
    writeCircleOutbox(latest.filter((m) => !flushedIds.has(m.id)));
  }
  return flushedIds.size;
}

export function mergeRemoteCircleRecords(
  local: TabAppState,
  groupId: string,
  remoteExpenses: Expense[],
  remoteSettlements: Settlement[],
  _friends: Friend[],
  ctx?: PerspectiveContext,
): TabAppState {
  const expById = new Map(local.expenses.map((e) => [e.id, e]));
  for (const remRaw of remoteExpenses) {
    const rem = ctx
      ? fromCanonicalExpenseDoc(remRaw as Expense & { canonicalPayers?: CanonicalActorAmount[]; canonicalShares?: CanonicalActorAmount[] }, ctx)
      : remRaw;
    const cur = expById.get(rem.id);
    if (!cur || (rem.revision ?? 1) > (cur.revision ?? 1) || (rem.updatedAt ?? '') > (cur.updatedAt ?? '')) {
      expById.set(rem.id, { ...cur, ...rem, groupId });
    }
  }
  const stlById = new Map(local.settlements.map((s) => [s.id, s]));
  for (const remRaw of remoteSettlements) {
    const rem = ctx
      ? fromCanonicalSettlementDoc(remRaw as Settlement & { fromActorId?: string; toActorId?: string }, ctx)
      : remRaw;
    const cur = stlById.get(rem.id);
    if (!cur || (rem.updatedAt ?? '') > (cur.updatedAt ?? '')) {
      stlById.set(rem.id, { ...cur, ...rem, groupId });
    }
  }
  return {
    ...local,
    expenses: Array.from(expById.values()).sort((a, b) =>
      b.dateISO.localeCompare(a.dateISO) || b.createdAt.localeCompare(a.createdAt),
    ),
    settlements: Array.from(stlById.values()).sort((a, b) =>
      b.dateISO.localeCompare(a.dateISO) || b.createdAt.localeCompare(a.createdAt),
    ),
  };
}
