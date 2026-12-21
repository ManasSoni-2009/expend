import { APP_BRAND, getIssueNewUrl } from '../config/release';

export const FEEDBACK_STORAGE_KEY = 'expend_feedback_v1';
export const FEEDBACK_DISMISSED_KEY = 'expend_feedback_prompt_dismissed_v1';
export const FIRST_SEEN_KEY = 'expend_first_seen_at_v1';

export const FEEDBACK_MIN_EXPENSES = 10;
export const FEEDBACK_MIN_DAYS = 3;
export const FEEDBACK_NOTE_MAX_LEN = 600;

export interface SavedFeedback {
  rating: number; // 1..5
  tags: string[];
  note: string;
  includeMeta: boolean;
  updatedAt: string;
}

export interface FeedbackAppMeta {
  versionName: string;
  versionCode: number;
  isNativeAndroid: boolean;
  sdkInt?: number;
}

export const SENTIMENT_LABELS: Record<number, string> = {
  1: 'Rough',
  2: 'Needs work',
  3: 'Okay',
  4: 'Really good',
  5: 'Loving it',
};

export const POSITIVE_FEEDBACK_TAGS = [
  'Design',
  'Smart entry',
  'Receipts',
  'Group simplify',
  'Privacy',
  'Feature idea',
] as const;

export const CRITICAL_FEEDBACK_TAGS = [
  'Bug',
  'Split math',
  'Receipts',
  'Sync',
  'Speed',
  'Design',
] as const;

export function getFeedbackTagsForRating(rating: number): readonly string[] {
  return rating > 0 && rating <= 3 ? CRITICAL_FEEDBACK_TAGS : POSITIVE_FEEDBACK_TAGS;
}

export function getSentimentLabel(rating: number): string {
  return SENTIMENT_LABELS[rating] ?? 'Tap a star to rate';
}

export function readSavedFeedback(): SavedFeedback | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FEEDBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedFeedback>;
    if (
      typeof parsed.rating !== 'number' ||
      !Number.isFinite(parsed.rating) ||
      parsed.rating < 1 ||
      parsed.rating > 5
    ) {
      return null;
    }
    return {
      rating: Math.round(parsed.rating),
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.filter((t): t is string => typeof t === 'string')
        : [],
      note: typeof parsed.note === 'string' ? parsed.note.slice(0, FEEDBACK_NOTE_MAX_LEN) : '',
      includeMeta: Boolean(parsed.includeMeta),
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveFeedbackLocally(feedback: Omit<SavedFeedback, 'updatedAt'>): SavedFeedback {
  const record: SavedFeedback = {
    rating: Math.max(1, Math.min(5, Math.round(feedback.rating))),
    tags: [...new Set(feedback.tags.slice(0, 6))],
    note: feedback.note.trim().slice(0, FEEDBACK_NOTE_MAX_LEN),
    includeMeta: Boolean(feedback.includeMeta),
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage quota issues
    }
  }
  return record;
}

export function ensureFirstSeenTimestamp(nowMs = Date.now()): number {
  if (typeof window === 'undefined') return nowMs;
  try {
    const existing = window.localStorage.getItem(FIRST_SEEN_KEY);
    if (existing) {
      const parsed = Date.parse(existing);
      if (Number.isFinite(parsed)) return parsed;
    }
    window.localStorage.setItem(FIRST_SEEN_KEY, new Date(nowMs).toISOString());
    return nowMs;
  } catch {
    return nowMs;
  }
}

export function isFeedbackPromptDismissed(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(FEEDBACK_DISMISSED_KEY) === '1';
  } catch {
    return true;
  }
}

export function dismissFeedbackPrompt(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FEEDBACK_DISMISSED_KEY, '1');
  } catch {
    // Ignore storage restriction
  }
}

export function shouldShowMilestoneFeedbackNote(params: {
  expenseCount: number;
  firstSeenMs: number;
  nowMs?: number;
  dismissed: boolean;
  alreadyRated: boolean;
}): boolean {
  if (params.dismissed || params.alreadyRated) return false;
  if (params.expenseCount < FEEDBACK_MIN_EXPENSES) return false;
  const elapsedMs = (params.nowMs ?? Date.now()) - params.firstSeenMs;
  const minMs = FEEDBACK_MIN_DAYS * 86_400_000;
  return elapsedMs >= minMs;
}

export function formatFeedbackEnvironmentLine(meta: FeedbackAppMeta): string {
  const platform = meta.isNativeAndroid
    ? meta.sdkInt
      ? `Android APK (API ${meta.sdkInt})`
      : 'Android APK'
    : 'Web / PWA';
  return `${APP_BRAND.name} v${meta.versionName} (${meta.versionCode}) · ${platform}`;
}

export function buildPlainFeedbackText(
  draft: { rating: number; tags: string[]; note: string; includeMeta: boolean },
  meta: FeedbackAppMeta,
): string {
  const stars = draft.rating > 0 ? `${'★'.repeat(draft.rating)}${'☆'.repeat(5 - draft.rating)} (${draft.rating}/5 · ${getSentimentLabel(draft.rating)})` : 'No star rating';
  const lines: string[] = [
    `${APP_BRAND.name} feedback`,
    `Rating: ${stars}`,
  ];
  if (draft.tags.length > 0) {
    lines.push(`Topics: ${draft.tags.join(', ')}`);
  }
  if (draft.note.trim()) {
    lines.push('', draft.note.trim());
  }
  if (draft.includeMeta) {
    lines.push('', `Environment: ${formatFeedbackEnvironmentLine(meta)}`);
  }
  return lines.join('\n');
}

export function buildGitHubFeedbackUrl(
  repoSlug: string,
  draft: { rating: number; tags: string[]; note: string; includeMeta: boolean },
  meta: FeedbackAppMeta,
): string {
  const isBug = draft.tags.includes('Bug') || draft.tags.includes('Split math');
  const isIdea = draft.tags.includes('Feature idea');
  const label = isBug ? 'bug' : isIdea ? 'enhancement' : 'feedback';

  const prefix = isBug ? '[Bug]' : isIdea ? '[Suggestion]' : '[Feedback]';
  const trimmedNote = draft.note.trim();
  const shortSummary = trimmedNote
    ? trimmedNote.split('\n')[0].slice(0, 52)
    : draft.rating > 0
      ? `${draft.rating}/5 rating (${draft.tags.join(', ') || getSentimentLabel(draft.rating)})`
      : 'App feedback';

  const bodyLines: string[] = [
    `### Rating`,
    draft.rating > 0
      ? `${draft.rating}/5 — ${getSentimentLabel(draft.rating)}`
      : '_Not selected_',
  ];
  if (draft.tags.length > 0) {
    bodyLines.push('', '### Topics', draft.tags.map((t) => `- ${t}`).join('\n'));
  }
  bodyLines.push(
    '',
    '### Details',
    trimmedNote || '_Add details, steps to reproduce, or suggestions here._',
  );
  if (draft.includeMeta) {
    bodyLines.push('', '### Environment', `- ${formatFeedbackEnvironmentLine(meta)}`);
  }

  return getIssueNewUrl(repoSlug, {
    title: `${prefix} ${shortSummary}`,
    body: bodyLines.join('\n'),
    labels: [label],
  });
}

export function buildBlankIssueUrl(repoSlug: string, meta: FeedbackAppMeta): string {
  const body = [
    '### What happened or what would you like to suggest?',
    '',
    '_Describe the bug or idea concisely._',
    '',
    '### App info (optional)',
    `- ${formatFeedbackEnvironmentLine(meta)}`,
  ].join('\n');

  return getIssueNewUrl(repoSlug, {
    title: '[Issue / Suggestion] ',
    body,
  });
}

export function buildMailtoFeedbackUrl(
  email: string,
  draft: { rating: number; tags: string[]; note: string; includeMeta: boolean },
  meta: FeedbackAppMeta,
): string {
  const subject = encodeURIComponent(
    `${APP_BRAND.name} v${meta.versionName} feedback${draft.rating > 0 ? ` (${draft.rating}/5)` : ''}`,
  );
  const body = encodeURIComponent(buildPlainFeedbackText(draft, meta));
  return `mailto:${email}?subject=${subject}&body=${body}`;
}
