import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Expense, ExpenseGroup, Settlement, TabAppState } from '../src/types/ledger';
import {
  buildCircleInviteUrl,
  enqueueCircleMutation,
  flushCircleOutbox,
  fromCanonicalExpenseDoc,
  fromCanonicalSettlementDoc,
  fromFirestoreFields,
  getPendingOutboxCount,
  joinLiveCircleWithInvite,
  loadPendingInvite,
  parseCircleInviteUrl,
  promoteGroupToLiveCircle,
  readCircleOutbox,
  resolvePerspectiveContext,
  sanitizeRuleUpi,
  savePendingInvite,
  toCanonicalExpenseArrays,
  toCanonicalSettlementActors,
} from '../src/engine/circleSync';
import { exportExpensesAsCSV } from '../src/engine/storage';
import { migrateStateV1ToV2 } from '../src/engine/migrations';
import { computeExpenseDiff } from '../src/engine/auditTrail';
import { createDemoState } from './fixtures/sampleState';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Expend v2.0 Security, Canonical Multiplayer Perspective & Offline Outbox', () => {
  const g = globalThis as unknown as {
    window?: { localStorage: Storage; location?: { origin: string } };
    fetch?: typeof fetch;
  };
  let prevWindow: typeof g.window;
  let prevFetch: typeof fetch | undefined;

  beforeEach(() => {
    prevWindow = g.window;
    prevFetch = g.fetch;
    g.window = {
      localStorage: createMemoryStorage(),
      location: { origin: 'https://expend-ef2a8.web.app' },
    };
  });

  afterEach(() => {
    g.window = prevWindow;
    if (prevFetch) g.fetch = prevFetch;
    vi.restoreAllMocks();
  });

  it('swaps expense perspective accurately between Owner (i_paid) and Member (friend_paid) with zero drift', () => {
    const ownerCtx = { myActorId: 'me' };
    const rahulCtx = resolvePerspectiveContext(
      {
        id: 'cir_goa_1',
        name: 'Goa',
        kind: 'trip',
        colorToken: 'sage',
        simplifyDebts: true,
        ownerUid: 'uid_owner',
        memberUids: ['uid_owner', 'uid_rahul'],
        participantMap: {
          me: { name: 'Manas', colorToken: 'sage', role: 'owner', claimedByUid: 'uid_owner' },
          fr_rahul: { name: 'Rahul', colorToken: 'sky', role: 'member', claimedByUid: 'uid_rahul' },
          fr_dev: { name: 'Dev', colorToken: 'coral', role: 'member', claimedByUid: null },
        },
      },
      'uid_rahul',
    );
    expect(rahulCtx).toEqual({
      myActorId: 'fr_rahul',
      ownerLocalFriendId: 'cir_owner_cir_goa_1',
    });
    const ownerLocalId = rahulCtx.ownerLocalFriendId!;

    const exp: Expense = {
      id: 'exp_dinner',
      title: 'Beach Shack Dinner',
      category: 'food',
      dateISO: '2026-12-18',
      createdAt: '2026-12-18T19:00:00Z',
      type: 'i_paid',
      totalAmount: 1800,
      myShare: 500,
      splits: [
        { friendId: 'fr_rahul', amount: 700 },
        { friendId: 'fr_dev', amount: 600 },
      ],
      groupId: 'grp_goa',
    };

    const validIds = new Set(['fr_rahul', 'fr_dev']);
    const canonical = toCanonicalExpenseArrays(exp, validIds, ownerCtx);
    expect(canonical.canonicalPayers).toEqual([{ actorId: 'me', amount: 1800 }]);
    expect(canonical.canonicalShares).toEqual(
      expect.arrayContaining([
        { actorId: 'me', amount: 500 },
        { actorId: 'fr_rahul', amount: 700 },
        { actorId: 'fr_dev', amount: 600 },
      ]),
    );

    const onOwnerPhone = fromCanonicalExpenseDoc({ ...exp, ...canonical }, ownerCtx);
    expect(onOwnerPhone.type).toBe('i_paid');
    expect(onOwnerPhone.myShare).toBe(500);
    expect(onOwnerPhone.splits).toEqual([
      { friendId: 'fr_rahul', amount: 700 },
      { friendId: 'fr_dev', amount: 600 },
    ]);

    const onRahulPhone = fromCanonicalExpenseDoc({ ...exp, ...canonical }, rahulCtx);
    expect(onRahulPhone.type).toBe('friend_paid');
    expect(onRahulPhone.paidByFriendId).toBe(ownerLocalId);
    expect(onRahulPhone.myShare).toBe(700);
    expect(onRahulPhone.splits).toEqual([{ friendId: 'fr_dev', amount: 600 }]);
  });

  it('preserves multi-payer symmetry and reverses settlement directions cleanly across devices', () => {
    const ownerCtx = { myActorId: 'me' };
    const rahulCtx = { myActorId: 'fr_rahul', ownerLocalFriendId: 'fr_manas' };

    const multiExp: Expense = {
      id: 'exp_villa',
      title: 'Cliff Villa',
      category: 'travel',
      dateISO: '2026-12-19',
      createdAt: '2026-12-19T12:00:00Z',
      type: 'i_paid',
      totalAmount: 4000,
      myShare: 1500,
      splits: [{ friendId: 'fr_rahul', amount: 2500 }],
      payers: [
        { participantId: 'me', amount: 1000 },
        { participantId: 'fr_rahul', amount: 3000 },
      ],
    };

    const c = toCanonicalExpenseArrays(multiExp, new Set(['fr_rahul']), ownerCtx);
    const rahulView = fromCanonicalExpenseDoc({ ...multiExp, ...c }, rahulCtx);
    expect(rahulView.myShare).toBe(2500);
    expect(rahulView.payers).toEqual(
      expect.arrayContaining([
        { participantId: 'fr_manas', amount: 1000 },
        { participantId: 'me', amount: 3000 },
      ]),
    );
    expect(rahulView.splits).toEqual([{ friendId: 'fr_manas', amount: 1500 }]);

    const stl: Settlement = {
      id: 'stl_1',
      friendId: 'fr_rahul',
      direction: 'friend_paid_me',
      amount: 700,
      dateISO: '2026-12-20',
      createdAt: '2026-12-20T10:00:00Z',
    };
    const actors = toCanonicalSettlementActors(stl, ownerCtx);
    expect(actors).toEqual({ fromActorId: 'fr_rahul', toActorId: 'me' });

    const rahulStl = fromCanonicalSettlementDoc({ ...stl, ...actors }, rahulCtx);
    expect(rahulStl.direction).toBe('i_paid_friend');
    expect(rahulStl.friendId).toBe('fr_manas');
  });

  it('queues and flushes settlement, dispute_resolve, and friend_paid expenses without duplicating on failure', async () => {
    g.window!.localStorage.setItem(
      'expend_firebase_google_session_v1',
      JSON.stringify({
        account: { firebaseUid: 'uid_owner', email: 'manas@example.com', displayName: 'Manas' },
        firebaseIdToken: 'tok_valid',
        googleTokenExpiresAtMs: Date.now() + 60_000,
      }),
    );

    const friendPaidExp: Expense = {
      id: 'exp_cab',
      title: 'Airport Cab',
      category: 'travel',
      dateISO: '2026-12-21',
      createdAt: '2026-12-21T08:00:00Z',
      type: 'friend_paid',
      paidByFriendId: 'fr_rahul',
      totalAmount: 900,
      myShare: 450,
      splits: [],
    };
    enqueueCircleMutation({
      circleId: 'cir_test1',
      kind: 'expense',
      docId: friendPaidExp.id,
      payload: {
        exp: friendPaidExp,
        rev: {
          id: 'rev_1',
          at: '2026-12-21T08:00:00Z',
          actorId: 'me',
          actorName: 'Manas',
          action: 'created',
          summary: 'Added Airport Cab',
        },
        summaryText: 'added Airport Cab',
      },
    });
    enqueueCircleMutation({
      circleId: 'cir_test1',
      kind: 'settlement',
      docId: 'stl_off',
      payload: {
        settlements: [
          {
            id: 'stl_off',
            friendId: 'fr_rahul',
            direction: 'i_paid_friend',
            amount: 450,
            dateISO: '2026-12-21',
            createdAt: '2026-12-21T09:00:00Z',
          },
        ],
        actorName: 'Manas',
        summaryText: 'settled ₹450',
      },
    });
    enqueueCircleMutation({
      circleId: 'cir_test2',
      kind: 'dispute_resolve',
      docId: 'exp_disputed',
      payload: { openCommentIds: ['cmt_1'] },
    });

    expect(getPendingOutboxCount()).toBe(3);
    expect(getPendingOutboxCount('cir_test1')).toBe(2);
    expect(getPendingOutboxCount('cir_test2')).toBe(1);

    // Offline failure should NOT duplicate queued items
    g.fetch = vi.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
    const flushedFail = await flushCircleOutbox();
    expect(flushedFail).toBe(0);
    expect(readCircleOutbox()).toHaveLength(3);

    // Online recovery flushes all 3 and preserves paidByFriendId in canonicalPayers!
    const sentBodies: string[] = [];
    g.fetch = vi.fn().mockImplementation(async (_url, init) => {
      sentBodies.push(String((init as RequestInit)?.body ?? ''));
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const flushedOk = await flushCircleOutbox();
    expect(flushedOk).toBe(3);
    expect(readCircleOutbox()).toHaveLength(0);
    expect(sentBodies[0]).toContain('fr_rahul');
    expect(sentBodies[0]).toContain('canonicalPayers');
    expect(sentBodies[1]).toContain('fromActorId');
    expect(sentBodies[2]).toContain('hasOpenDispute');
  });

  it('keeps circles.invite free of codeHash and writes private/invite + members/{uid} atomically', async () => {
    g.window!.localStorage.setItem(
      'expend_firebase_google_session_v1',
      JSON.stringify({
        account: { firebaseUid: 'uid_owner', email: 'manas@example.com', displayName: 'Manas' },
        firebaseIdToken: 'tok_owner',
        googleTokenExpiresAtMs: Date.now() + 60_000,
      }),
    );

    const state = createDemoState('2026-12-21');
    state.settings.myDisplayName = 'Manas';
    state.settings.myUpiId = 'manas@okaxis';
    const grp: ExpenseGroup = {
      id: 'grp_goa',
      name: 'Goa 50% Split',
      kind: 'trip',
      colorToken: 'sage',
      memberIds: ['fr_dev'],
      simplifyDebts: true,
      createdAt: '2026-12-10T00:00:00Z',
    };

    let commitPayload: { writes: Array<{ update: { name: string; fields: Record<string, unknown> } }> } | null = null;
    g.fetch = vi.fn().mockImplementation(async (_url, init) => {
      commitPayload = JSON.parse(String((init as RequestInit).body));
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const res = await promoteGroupToLiveCircle(state, grp, { myDisplayName: 'Manas' });
    expect(res.circleId).toMatch(/^cir_/);
    const parsed = parseCircleInviteUrl(res.inviteUrl);
    expect(parsed).not.toBeNull();
    expect(parsed?.groupName).toBe('Goa 50% Split');

    const circleWrite = commitPayload!.writes.find((w) => w.update.name.endsWith(`/circles/${res.circleId}`));
    const inviteWrite = commitPayload!.writes.find((w) => w.update.name.endsWith(`/circles/${res.circleId}/private/invite`));
    const memberWrite = commitPayload!.writes.find((w) => w.update.name.endsWith(`/circles/${res.circleId}/members/uid_owner`));
    expect(circleWrite).toBeDefined();
    expect(inviteWrite).toBeDefined();
    expect(memberWrite).toBeDefined();

    const circleInviteMap = (circleWrite!.update.fields.invite as { mapValue: { fields: Record<string, unknown> } }).mapValue.fields;
    expect(circleInviteMap.codeHash).toBeUndefined();
    expect(circleInviteMap.enabled).toEqual({ booleanValue: true });
    expect(inviteWrite!.update.fields.codeHash).toBeDefined();
  });

  it('validates invite URLs strictly, sanitizes rule UPI handles, and blocks prototype pollution', () => {
    const valid = buildCircleInviteUrl('cir_abc123', 'a'.repeat(32), {
      groupName: 'Roadtrip 100%',
      slots: [{ id: 'fr_1', name: 'Aarav' }],
    });
    expect(parseCircleInviteUrl(valid)?.groupName).toBe('Roadtrip 100%');

    // Reject spoofed host, HTTP scheme, path traversal circleId, non-hex inviteCode
    expect(parseCircleInviteUrl(`https://evil.example/j.html?c=cir_abc123#k=${'a'.repeat(32)}`)).toBeNull();
    expect(parseCircleInviteUrl(`http://expend-ef2a8.web.app/j.html?c=cir_abc123#k=${'a'.repeat(32)}`)).toBeNull();
    expect(parseCircleInviteUrl(`https://expend-ef2a8.web.app/j.html?c=../admin#k=${'a'.repeat(32)}`)).toBeNull();
    expect(parseCircleInviteUrl('https://expend-ef2a8.web.app/j.html?c=cir_abc123#k=not-hex!')).toBeNull();

    // sanitizeRuleUpi matches firestore.rules ^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$
    expect(sanitizeRuleUpi('Manas.Soni@okAxis')).toBe('manas.soni@okaxis');
    expect(sanitizeRuleUpi('bad@handle123')).toBeUndefined();
    expect(sanitizeRuleUpi('no-at-sign')).toBeUndefined();
    expect(sanitizeRuleUpi('a@b')).toBeUndefined();

    // Prototype pollution blocked in Firestore codec & v1->v2 fxRates migration
    const decoded = fromFirestoreFields({
      safe: { stringValue: 'ok' },
      ['__proto__']: { mapValue: { fields: { polluted: { booleanValue: true } } } },
      constructor: { stringValue: 'bad' },
      prototype: { stringValue: 'bad' },
    });
    expect(Object.prototype.hasOwnProperty.call(decoded, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(decoded, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(decoded, 'prototype')).toBe(false);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();

    const base = createDemoState('2026-12-21') as TabAppState;
    const hostileFx = JSON.parse(
      '{"__proto__":{"fromCurrency":"BAD","toCurrency":"INR","rateMicro":9999999,"capturedAt":"2026-01-01","source":"manual"},"USD":{"fromCurrency":"USD","toCurrency":"INR","rateMicro":84000000,"capturedAt":"2026-01-01","source":"live"}}',
    );
    const migrated = migrateStateV1ToV2({ ...base, schemaVersion: 1, fxRates: hostileFx });
    expect(Object.prototype.hasOwnProperty.call(migrated.fxRates ?? {}, '__proto__')).toBe(false);
    expect(migrated.fxRates?.USD).toBeDefined();
  });

  it('neutralizes CSV formula injection and tracks expanded audit trail diffs', () => {
    const state = createDemoState('2026-12-21');
    state.expenses.push(
      {
        id: 'exp_csv1',
        title: '=SUM(A1:A2)',
        category: 'other',
        dateISO: '2026-12-21',
        createdAt: '2026-12-21T10:00:00Z',
        type: 'solo',
        totalAmount: 100,
        myShare: 100,
        splits: [],
      },
      {
        id: 'exp_csv_plus',
        title: "+cmd|'/C calc'!A0",
        category: 'other',
        dateISO: '2026-12-21',
        createdAt: '2026-12-21T10:30:00Z',
        type: 'solo',
        totalAmount: 75,
        myShare: 75,
        splits: [],
      },
      {
        id: 'exp_csv2',
        title: '@evil_macro',
        category: 'other',
        dateISO: '2026-12-21',
        createdAt: '2026-12-21T11:00:00Z',
        type: 'solo',
        totalAmount: 50,
        myShare: 50,
        splits: [],
      },
    );
    const csv = exportExpensesAsCSV(state);
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain("'+cmd|'/C calc'!A0");
    expect(csv).toContain("'@evil_macro");

    const before: Expense = {
      id: 'exp_diff',
      title: 'Hotel',
      category: 'travel',
      dateISO: '2026-12-20',
      createdAt: '2026-12-20T10:00:00Z',
      type: 'i_paid',
      totalAmount: 2000,
      myShare: 1000,
      splits: [{ friendId: 'fr_dev', amount: 1000 }],
      originalCurrency: 'INR',
      splitSpec: { mode: 'equal', inputs: [] },
    };
    const after: Expense = {
      ...before,
      notes: 'Sea view',
      originalCurrency: 'EUR',
      paidByFriendId: 'fr_dev',
      payers: [{ participantId: 'fr_dev', amount: 2000 }],
      splitSpec: { mode: 'percent', inputs: [] },
    };
    const rev = computeExpenseDiff(before, after, new Map([['fr_dev', 'Dev']]));
    expect(Object.keys(rev.diff ?? {})).toEqual(
      expect.arrayContaining(['paidByFriendId', 'payers', 'notes', 'originalCurrency', 'splitMode']),
    );
  });

  it('persists pending invites across sign-in redirects and handles join auth/error states cleanly', async () => {
    const invite = parseCircleInviteUrl(
      buildCircleInviteUrl('cir_join99', 'b'.repeat(32), {
        groupName: 'Manali 100%',
        slots: [{ id: 'fr_1', name: 'Aarav' }],
      }),
    )!;
    savePendingInvite(invite);
    expect(loadPendingInvite()).toEqual(invite);
    savePendingInvite(null);
    expect(loadPendingInvite()).toBeNull();

    // Signed out -> requiresAuth: true
    const unauth = await joinLiveCircleWithInvite({
      circleId: invite.circleId,
      inviteCode: invite.inviteCode,
      displayName: 'Aarav',
      slotId: 'fr_1',
    });
    expect(unauth.ok).toBe(false);
    if (!unauth.ok) expect(unauth.requiresAuth).toBe(true);

    // Signed in -> 200 commit returns { ok: true, uid }
    g.window!.localStorage.setItem(
      'expend_firebase_google_session_v1',
      JSON.stringify({
        account: { firebaseUid: 'uid_aarav', email: 'aarav@example.com', displayName: 'Aarav' },
        firebaseIdToken: 'tok_aarav',
        googleTokenExpiresAtMs: Date.now() + 60_000,
      }),
    );
    let callIdx = 0;
    g.fetch = vi.fn().mockImplementation(async () => {
      callIdx += 1;
      // First call is fetchCircleDoc (403 for non-member before join), second is :commit (200)
      if (callIdx === 1) return new Response('{}', { status: 403 });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const okRes = await joinLiveCircleWithInvite({
      circleId: invite.circleId,
      inviteCode: invite.inviteCode,
      displayName: 'Aarav',
      slotId: 'fr_1',
    });
    expect(okRes).toEqual({ ok: true, uid: 'uid_aarav' });

    // Expired/rejected commit -> actionable error (not silent success)
    callIdx = 0;
    g.fetch = vi.fn().mockImplementation(async () => new Response('{"error":{"message":"PERMISSION_DENIED"}}', { status: 403 })) as unknown as typeof fetch;
    const denied = await joinLiveCircleWithInvite({
      circleId: invite.circleId,
      inviteCode: invite.inviteCode,
      displayName: 'Aarav',
      slotId: 'fr_1',
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error).toContain('Someone new');
  });
});
