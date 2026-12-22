import { describe, expect, it } from 'vitest';
import { parseSmartLine } from '../src/engine/smartParser';
import type { Friend } from '../src/types/ledger';

const KNOWN_FRIENDS: Friend[] = [
  { id: 'fr_rahul', name: 'Rahul', colorToken: 'sage', createdAt: '2026-12-01T00:00:00Z' },
  { id: 'fr_aman', name: 'Aman', colorToken: 'lavender', createdAt: '2026-12-01T00:00:00Z' },
  { id: 'fr_dev', name: 'Dev', colorToken: 'tangerine', createdAt: '2026-12-01T00:00:00Z' },
];

describe('Keep-Style Instant Smart Line Parser', () => {
  it('parses "250 to Rahul momos" as friend_paid', () => {
    const res = parseSmartLine('250 to Rahul momos', KNOWN_FRIENDS);
    expect(res.matched).toBe(true);
    expect(res.type).toBe('friend_paid');
    expect(res.amount).toBe(250);
    expect(res.friendNames).toEqual(['Rahul']);
    expect(res.matchedFriendIds).toEqual(['fr_rahul']);
    expect(res.category).toBe('snacks');
    expect(res.title).toBe('Momos');
  });

  it('parses "800 split Aman Dev dinner" as i_paid', () => {
    const res = parseSmartLine('800 split Aman Dev dinner', KNOWN_FRIENDS);
    expect(res.type).toBe('i_paid');
    expect(res.amount).toBe(800);
    expect(res.friendNames).toEqual(['Aman', 'Dev']);
    expect(res.matchedFriendIds).toEqual(['fr_aman', 'fr_dev']);
    expect(res.category).toBe('food');
    expect(res.title).toBe('Dinner');
  });

  it('parses "Rahul paid 600 split 3 dinner" with split count', () => {
    const res = parseSmartLine('Rahul paid 600 split 3 dinner', KNOWN_FRIENDS);
    expect(res.type).toBe('friend_paid');
    expect(res.amount).toBe(600);
    expect(res.splitCount).toBe(3);
    expect(res.friendNames).toEqual(['Rahul']);
    expect(res.category).toBe('food');
  });

  it('parses "120 auto solo" as solo travel spend', () => {
    const res = parseSmartLine('120 auto solo', KNOWN_FRIENDS);
    expect(res.type).toBe('solo');
    expect(res.amount).toBe(120);
    expect(res.friendNames).toEqual([]);
    expect(res.category).toBe('travel');
    expect(res.title).toBe('Auto');
  });

  it('evaluates inline math, trailing amounts, and yesterday hints', () => {
    const res = parseSmartLine('150+50 chai with Aman yesterday', KNOWN_FRIENDS);
    expect(res.matched).toBe(true);
    expect(res.type).toBe('i_paid');
    expect(res.amount).toBe(200);
    expect(res.friendNames).toEqual(['Aman']);
    expect(res.category).toBe('snacks');
    expect(res.dateHint).toBe('yesterday');
    expect(res.title).toBe('Chai');
  });

  it('parses k-shorthand, comma/& friend lists, exclude me, and my share override', () => {
    const kRes = parseSmartLine('Dinner split Rahul, Aman & Dev 1.5k', KNOWN_FRIENDS);
    expect(kRes.type).toBe('i_paid');
    expect(kRes.amount).toBe(1500);
    expect(kRes.friendNames).toEqual(['Rahul', 'Aman', 'Dev']);
    expect(kRes.category).toBe('food');

    const exclRes = parseSmartLine('900 split Aman Dev my share 400', KNOWN_FRIENDS);
    expect(exclRes.myShareOverride).toBe(400);
    expect(exclRes.amount).toBe(900);

    const forFriend = parseSmartLine('500 for Aman', KNOWN_FRIENDS);
    expect(forFriend.type).toBe('i_paid');
    expect(forFriend.includeMe).toBe(false);
    expect(forFriend.friendNames).toEqual(['Aman']);
  });

  it('suggests matching friend autocomplete prefixes mid-word', () => {
    const res = parseSmartLine('250 to Ra', KNOWN_FRIENDS);
    expect(res.suggestedFriend).toBe('Rahul');
  });

  it('parses multi-party friend_paid with co-friends and exclude me', () => {
    const multi = parseSmartLine('1200 Rahul paid split Aman Dev dinner', KNOWN_FRIENDS);
    expect(multi.type).toBe('friend_paid');
    expect(multi.amount).toBe(1200);
    expect(multi.paidByFriendName).toBe('Rahul');
    expect(multi.otherFriendNames).toEqual(['Aman', 'Dev']);
    expect(multi.includeMe).toBe(true);
    expect(multi.category).toBe('food');

    const excl = parseSmartLine('900 Rahul paid with Aman and Dev exclude me', KNOWN_FRIENDS);
    expect(excl.type).toBe('friend_paid');
    expect(excl.paidByFriendName).toBe('Rahul');
    expect(excl.otherFriendNames).toEqual(['Aman', 'Dev']);
    expect(excl.includeMe).toBe(false);
  });

  it('ignores ISO dates when extracting amounts and handles "Rahul owes 250"', () => {
    const dated = parseSmartLine('2026-12-20 coffee 180 solo', KNOWN_FRIENDS);
    expect(dated.amount).toBe(180);
    expect(dated.type).toBe('solo');
    expect(dated.category).toBe('snacks');

    const owes = parseSmartLine('Rahul owes 250 coffee', KNOWN_FRIENDS);
    expect(owes.type).toBe('i_paid');
    expect(owes.includeMe).toBe(false);
    expect(owes.amount).toBe(250);
    expect(owes.friendNames).toEqual(['Rahul']);
    expect(owes.category).toBe('snacks');
  });
});
