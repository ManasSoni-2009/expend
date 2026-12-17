import { describe, expect, it } from 'vitest';
import { createEmptyState } from '../src/engine/defaults';
import {
  buildWhatsAppSummaryNote,
  getFriendLedgers,
  getOpenCycleItems,
} from '../src/engine/ledger';
import {
  FIREBASE_CONFIG,
  isFirebaseSyncConfigured,
} from '../src/config/release';
import {
  buildCloudBackupEnvelope,
  hasUserLedgerEntries,
  parseCloudBackupEnvelope,
} from '../src/engine/firebaseGoogleSync';
import { shareReceiptWithImage } from '../src/engine/receiptImage';
import { createDemoState } from './fixtures/sampleState';

describe('Production Clean Slate, Breakdown Notes & Cloud Sync Envelope', () => {
  it('creates an empty production state with zero demo transactions', () => {
    const empty = createEmptyState();
    expect(empty.friends).toHaveLength(0);
    expect(empty.expenses).toHaveLength(0);
    expect(empty.settlements).toHaveLength(0);
    expect(empty.isSampleData).toBe(false);
    expect(empty.settings.themeId).toBe('monochrome-ink');
    expect(empty.settings.mode).toBe('dark');
    expect(hasUserLedgerEntries(empty)).toBe(false);
  });

  it('formats structured multi-line share summaries covering all cycle entries', () => {
    const sample = createDemoState('2026-12-14');
    const ledgers = getFriendLedgers(sample, '2026-12-14');
    const dev = ledgers.ledgers.find((l) => l.friend.id === 'fr_dev')!;

    const cycle = getOpenCycleItems(dev);
    expect(cycle).toHaveLength(2);

    const formatted = buildWhatsAppSummaryNote(dev, '₹');
    expect(formatted.split('\n').length).toBeGreaterThanOrEqual(5);
    expect(formatted).toContain('*expend · Tab with Dev*');
    expect(formatted).toContain('Turf booking');
    expect(formatted).toContain('Pizza night');
    expect(formatted).toContain('Owed to you: +₹300');
    expect(formatted).toContain('You owe: −₹140');
    expect(formatted).toContain('*Net: Dev owes you ₹160*');
  });

  it('round-trips Firebase/Drive cloud backup envelopes cleanly', () => {
    const sample = createDemoState('2026-12-14');
    expect(hasUserLedgerEntries(sample)).toBe(true);

    const envelope = buildCloudBackupEnvelope(sample, 'uid_test_123', '2026-12-15T14:00:00.000Z');
    const decoded = parseCloudBackupEnvelope(envelope);
    expect(decoded).not.toBeNull();
    expect(decoded?.syncedAt).toBe('2026-12-15T14:00:00.000Z');
    expect(decoded?.state.expenses).toHaveLength(sample.expenses.length);
    expect(decoded?.state.friends).toHaveLength(sample.friends.length);
  });

  it('has connected Expend Firebase project config wired for cloud sync', () => {
    expect(FIREBASE_CONFIG.projectId).toBe('expend-ef2a8');
    expect(FIREBASE_CONFIG.authDomain).toBe('expend-ef2a8.firebaseapp.com');
    expect(isFirebaseSyncConfigured(FIREBASE_CONFIG)).toBe(true);
  });

  it('invokes native shareImageWithText with bound ExpendNativeBridge receiver (no Illegal invocation)', async () => {
    const g = globalThis as unknown as { window?: { ExpendNativeBridge?: unknown } };
    const prevWindow = g.window;
    const called: Array<{ title: string; text: string; png: string }> = [];

    const strictBridge = {
      shareImageWithText(this: unknown, title: string, text: string, pngBase64: string) {
        if (this !== strictBridge) {
          throw new TypeError('Illegal invocation');
        }
        called.push({ title, text, png: pngBase64 });
      },
    };

    g.window = { ExpendNativeBridge: strictBridge };
    try {
      const outcome = await shareReceiptWithImage({
        title: 'expend · Rahul',
        text: 'Summary',
        pngBase64: 'data:image/png;base64,iVBORw0KGgo=',
        filename: 'expend-rahul-breakdown.png',
      });
      expect(outcome).toBe('shared');
      expect(called).toHaveLength(1);
      expect(called[0]?.title).toBe('expend · Rahul');
    } finally {
      if (prevWindow === undefined) {
        delete g.window;
      } else {
        g.window = prevWindow;
      }
    }
  });
});
