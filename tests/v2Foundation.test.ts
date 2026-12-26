import { describe, expect, it } from 'vitest';
import { migrateStateV1ToV2, CURRENT_SCHEMA_VERSION } from '../src/engine/migrations';
import {
  computeExpenseDiff,
  getTrashItems,
  purgeExpiredTrash,
  restoreDeletedExpense,
  softDeleteExpense,
} from '../src/engine/auditTrail';
import { isValidUpiId, buildUpiPayUri, encodeQrMatrix } from '../src/engine/upi';
import {
  buildFriendSnapshotPayload,
  createShareSnapshotUrl,
  decodeShareSnapshotHash,
} from '../src/engine/shareSnapshot';
import { getFriendLedgers } from '../src/engine/ledger';
import { assertLedgerInvariants } from '../src/engine/mathInvariants';
import type { TabAppState } from '../src/types/ledger';

const baseV1State: TabAppState = {
  friends: [
    { id: 'f1', name: 'Rahul', colorToken: 'sage', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'f2', name: 'Aman', colorToken: 'cobalt', createdAt: '2026-12-01T10:01:00Z' },
  ],
  expenses: [
    {
      id: 'e1',
      type: 'i_paid',
      title: 'Dinner',
      category: 'food',
      dateISO: '2026-12-10',
      totalAmount: 900,
      myShare: 300,
      splits: [
        { friendId: 'f1', amount: 300 },
        { friendId: 'f2', amount: 300 },
      ],
      createdAt: '2026-12-10T20:00:00Z',
    },
  ],
  settlements: [],
  settings: {
    themeId: 'monochrome-ink',
    mode: 'dark',
    currency: '₹',
    monthlyBudget: 15000,
  },
  isSampleData: false,
  sampleBannerDismissed: true,
};

describe('v2.0 Migration, Audit Trail, UPI & Share Snapshot', () => {
  it('migrates v1 state losslessly to schemaVersion 2 with baseCurrencyCode & groups', () => {
    const migrated = migrateStateV1ToV2(baseV1State);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.settings.baseCurrencyCode).toBe('INR');
    expect(Array.isArray(migrated.groups)).toBe(true);
    expect(migrated.expenses[0].revision).toBe(1);
    expect(migrated.expenses[0].deletedAt).toBeNull();
    assertLedgerInvariants(migrated, ['2026-12']);
  });

  it('isolates soft-deleted expenses completely, restores cleanly, and purges after 30 days', () => {
    const migrated = migrateStateV1ToV2(baseV1State);
    const deleted = softDeleteExpense(migrated, 'e1', '2026-12-15T10:00:00Z');
    expect(getTrashItems(deleted).total).toBe(1);
    expect(getFriendLedgers(deleted).totalToCollect).toBe(0);
    assertLedgerInvariants(deleted, ['2026-12']);

    const restored = restoreDeletedExpense(deleted, 'e1', '2026-12-16T10:00:00Z');
    expect(getTrashItems(restored).total).toBe(0);
    expect(getFriendLedgers(restored).totalToCollect).toBe(600);
    assertLedgerInvariants(restored, ['2026-12']);

    const futureMs = Date.parse('2027-02-01T00:00:00Z');
    const purged = purgeExpiredTrash(deleted, futureMs, 30);
    expect(purged.expenses).toHaveLength(0);
  });

  it('generates human-readable edit diffs for revision history', () => {
    const before = baseV1State.expenses[0];
    const diff = computeExpenseDiff(
      before,
      { ...before, title: 'Goa Dinner', totalAmount: 1200, myShare: 400 },
      new Map([
        ['f1', 'Rahul'],
        ['f2', 'Aman'],
      ]),
    );
    expect(diff.action).toBe('edited');
    expect(diff.summary).toContain('Renamed');
    expect(diff.summary).toContain('900 → 1200');
  });

  it('validates NPCI UPI handles, encodes URIs with %20 spaces, and generates valid QR matrices', () => {
    expect(isValidUpiId('manas@okaxis')).toBe(true);
    expect(isValidUpiId('9876543210@ybl')).toBe(true);
    expect(isValidUpiId('invalid')).toBe(false);
    expect(isValidUpiId('bad space@upi')).toBe(false);

    const uri = buildUpiPayUri({
      pa: 'Manas@OKAxis',
      pn: 'Manas Soni',
      am: 1450.5,
      tn: 'Goa split',
    });
    expect(uri).toContain('upi://pay?');
    expect(uri).toContain('pa=manas%40okaxis');
    expect(uri).toContain('am=1450.50');
    expect(uri).toContain('Manas%20Soni');
    expect(uri).not.toContain('+');

    const mat = encodeQrMatrix(uri);
    const n = mat.length;
    expect(n).toBeGreaterThanOrEqual(21);
    expect(mat.every((row) => row.length === n)).toBe(true);
    // Top-left finder corners must be dark
    expect(mat[0][0]).toBe(true);
    expect(mat[0][6]).toBe(true);
    expect(mat[6][0]).toBe(true);
    expect(mat[3][3]).toBe(true);
    // Top-right & bottom-left finder centers must be dark
    expect(mat[3][n - 4]).toBe(true);
    expect(mat[n - 4][3]).toBe(true);
  });

  it('roundtrips zero-server share snapshot URLs and rejects tampered hashes', async () => {
    const ledger = getFriendLedgers(baseV1State).ledgers.find((l) => l.friend.id === 'f1')!;
    const payload = buildFriendSnapshotPayload(ledger, '₹', {
      myUpiId: 'manas@okaxis',
      myDisplayName: 'Manas',
    });
    const url = await createShareSnapshotUrl(payload);
    expect(url).toContain('https://expend-ef2a8.web.app/r.html#v1.');
    const hash = url.slice(url.indexOf('#'));
    const decoded = await decodeShareSnapshotHash(hash);
    expect(decoded?.n).toBe('Rahul');
    expect(decoded?.net).toBe(300);
    expect(decoded?.u).toBe('manas@okaxis');

    // Tampering checksum must fail safely
    const badHash = hash.slice(0, -1) + (hash.endsWith('0') ? '1' : '0');
    expect(await decodeShareSnapshotHash(badHash)).toBeNull();
  });
});
