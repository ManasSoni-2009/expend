import { describe, expect, it } from 'vitest';
import {
  buildBlankIssueUrl,
  buildGitHubFeedbackUrl,
  buildMailtoFeedbackUrl,
  buildPlainFeedbackText,
  FEEDBACK_MIN_DAYS,
  FEEDBACK_MIN_EXPENSES,
  getFeedbackTagsForRating,
  shouldShowMilestoneFeedbackNote,
} from '../src/engine/feedback';

const META = {
  versionName: '1.1.8',
  versionCode: 10,
  isNativeAndroid: true,
  sdkInt: 35,
};

describe('Rating & Feedback Helpers', () => {
  it('switches topic chips based on sentiment polarity', () => {
    expect(getFeedbackTagsForRating(5)).toContain('Feature idea');
    expect(getFeedbackTagsForRating(2)).toContain('Bug');
    expect(getFeedbackTagsForRating(2)).toContain('Split math');
  });

  it('gates milestone feedback note strictly after 10+ expenses and 3+ days', () => {
    const firstSeen = Date.parse('2026-12-01T00:00:00.000Z');
    const twoDaysLater = firstSeen + 2 * 86_400_000;
    const fourDaysLater = firstSeen + (FEEDBACK_MIN_DAYS + 1) * 86_400_000;

    expect(
      shouldShowMilestoneFeedbackNote({
        expenseCount: FEEDBACK_MIN_EXPENSES,
        firstSeenMs: firstSeen,
        nowMs: twoDaysLater,
        dismissed: false,
        alreadyRated: false,
      }),
    ).toBe(false);

    expect(
      shouldShowMilestoneFeedbackNote({
        expenseCount: FEEDBACK_MIN_EXPENSES - 1,
        firstSeenMs: firstSeen,
        nowMs: fourDaysLater,
        dismissed: false,
        alreadyRated: false,
      }),
    ).toBe(false);

    expect(
      shouldShowMilestoneFeedbackNote({
        expenseCount: FEEDBACK_MIN_EXPENSES,
        firstSeenMs: firstSeen,
        nowMs: fourDaysLater,
        dismissed: false,
        alreadyRated: false,
      }),
    ).toBe(true);

    expect(
      shouldShowMilestoneFeedbackNote({
        expenseCount: FEEDBACK_MIN_EXPENSES,
        firstSeenMs: firstSeen,
        nowMs: fourDaysLater,
        dismissed: true,
        alreadyRated: false,
      }),
    ).toBe(false);

    expect(
      shouldShowMilestoneFeedbackNote({
        expenseCount: FEEDBACK_MIN_EXPENSES,
        firstSeenMs: firstSeen,
        nowMs: fourDaysLater,
        dismissed: false,
        alreadyRated: true,
      }),
    ).toBe(false);
  });

  it('omits device metadata when includeMeta is false and encodes GitHub/mailto links cleanly', () => {
    const privateDraft = {
      rating: 4,
      tags: ['Design'],
      note: 'Clean UI!',
      includeMeta: false,
    };
    const plain = buildPlainFeedbackText(privateDraft, META);
    expect(plain).toContain('Clean UI!');
    expect(plain).not.toContain('API 35');

    const ghUrl = buildGitHubFeedbackUrl('ManasSoni-2009/expend', {
      ...privateDraft,
      rating: 2,
      tags: ['Bug'],
      includeMeta: true,
    }, META);
    expect(ghUrl).toContain('https://github.com/ManasSoni-2009/expend/issues/new?');
    expect(ghUrl).toContain('labels=bug');
    expect(ghUrl).toContain('API+35');

    const blankUrl = buildBlankIssueUrl('ManasSoni-2009/expend', META);
    expect(blankUrl).toContain('/issues/new?');

    const mailUrl = buildMailtoFeedbackUrl('manassoni009@gmail.com', privateDraft, META);
    expect(mailUrl).toMatch(/^mailto:manassoni009@gmail\.com\?subject=/);
    expect(mailUrl).not.toContain('API%2035');
  });
});
