import React, { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  Check,
  Copy,
  Mail,
  MessageSquarePlus,
  Star,
  X,
} from 'lucide-react';
import {
  APP_BRAND,
  getRepoUrl,
  openSafeExternalUrl,
  resolveReleaseRepo,
} from '../config/release';
import { SPRING_EXPRESSIVE, SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import {
  buildGitHubFeedbackUrl,
  buildMailtoFeedbackUrl,
  buildPlainFeedbackText,
  FEEDBACK_NOTE_MAX_LEN,
  formatFeedbackEnvironmentLine,
  getFeedbackTagsForRating,
  getSentimentLabel,
  readSavedFeedback,
  saveFeedbackLocally,
  type FeedbackAppMeta,
  type SavedFeedback,
} from '../engine/feedback';
import { keepInputVisible } from '../hooks/useViewportKeyboard';
import { MotionSheet } from './MotionSheet';

interface FeedbackSheetProps {
  open: boolean;
  onClose: () => void;
  appMeta: FeedbackAppMeta & { githubRepo?: string };
  onFeedbackSaved: (saved: SavedFeedback) => void;
  onShowInfo: (msg: string) => void;
}

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

export const FeedbackSheet: React.FC<FeedbackSheetProps> = memo(({
  open,
  onClose,
  appMeta,
  onFeedbackSaved,
  onShowInfo,
}) => {
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [includeMeta, setIncludeMeta] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const prev = readSavedFeedback();
    if (prev) {
      setRating(prev.rating);
      setTags(prev.tags);
      setNote(prev.note);
      setIncludeMeta(prev.includeMeta);
    } else {
      setRating(0);
      setTags([]);
      setNote('');
      setIncludeMeta(false);
    }
    setJustSaved(false);
    setCopied(false);
  }, [open]);

  const repoSlug = resolveReleaseRepo(appMeta.githubRepo);
  const availableTags = getFeedbackTagsForRating(rating);
  const canSave = rating > 0 || note.trim().length > 0 || tags.length > 0;

  const handleSelectStar = (next: number) => {
    setRating(next);
    setJustSaved(false);
    triggerHaptic(next === 5 ? 'confirm' : 'tick');
    // Prune tags that no longer apply when crossing sentiment boundary
    const nextAllowed = new Set(getFeedbackTagsForRating(next));
    setTags((prev) => prev.filter((t) => nextAllowed.has(t)));
  };

  const handleToggleTag = (tag: string) => {
    triggerHaptic('tick');
    setJustSaved(false);
    setTags((prev) => {
      const exists = prev.includes(tag);
      const next = exists ? prev.filter((t) => t !== tag) : [...prev, tag];
      if (!exists && tag === 'Bug') {
        setIncludeMeta(true);
      }
      return next;
    });
  };

  const persistDraftIfRated = (): SavedFeedback | null => {
    if (rating <= 0) return null;
    const saved = saveFeedbackLocally({ rating, tags, note, includeMeta });
    onFeedbackSaved(saved);
    return saved;
  };

  const handleSaveLocally = () => {
    if (rating <= 0) {
      onShowInfo('Tap a star to save your rating');
      return;
    }
    persistDraftIfRated();
    setJustSaved(true);
    triggerHaptic('confirm');
    onShowInfo('Rating saved locally — thank you');
  };

  const handleSendGitHub = () => {
    persistDraftIfRated();
    const url = buildGitHubFeedbackUrl(repoSlug, { rating, tags, note, includeMeta }, appMeta);
    triggerHaptic('confirm');
    openSafeExternalUrl(url);
    onShowInfo('Opening pre-filled GitHub issue');
  };

  const handleSendEmail = () => {
    persistDraftIfRated();
    const url = buildMailtoFeedbackUrl(
      APP_BRAND.supportEmail,
      { rating, tags, note, includeMeta },
      appMeta,
    );
    triggerHaptic('click');
    openSafeExternalUrl(url);
    onShowInfo('Opening email draft');
  };

  const handleCopy = async () => {
    const text = buildPlainFeedbackText({ rating, tags, note, includeMeta }, appMeta);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      triggerHaptic('confirm');
      onShowInfo('Feedback copied');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onShowInfo('Could not copy feedback');
    }
  };

  const handleStarRepo = () => {
    triggerHaptic('confirm');
    openSafeExternalUrl(getRepoUrl(repoSlug));
    onShowInfo('Opening expend on GitHub — thanks for starring');
  };

  return (
    <AnimatePresence>
      {open && (
        <MotionSheet
          onClose={onClose}
          ariaLabelledBy="feedback-sheet-title"
          maxHeightClass="max-h-[90dvh]"
        >
          {(dragControls) => (
            <>
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="relative px-5 pt-3 pb-4 shrink-0 flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="flex flex-col items-center gap-3">
                  <div className="w-10 h-1 rounded-full matte-handle" aria-hidden="true" />
                  <h2
                    id="feedback-sheet-title"
                    className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0"
                  >
                    Rate &amp; feedback
                  </h2>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_SNAPPY}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    triggerHaptic('tick');
                    onClose();
                  }}
                  aria-label="Close feedback sheet"
                  className="w-10 h-10 rounded-full flex items-center justify-center matte-pill cursor-pointer absolute right-5 bottom-2.5"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>

              <div
                className="flex-1 overflow-y-auto no-scrollbar app-scroll px-5 space-y-4"
                style={{ paddingBottom: 'max(1.25rem, var(--safe-bottom))' }}
              >
                {/* 1. Tactile 1–5 Star Rating Hero */}
                <section className="matte-well rounded-[24px] px-4 py-4 text-center space-y-2">
                  <div
                    role="radiogroup"
                    aria-label="Rate expend from 1 to 5 stars"
                    className="flex items-center justify-center gap-1.5"
                  >
                    {STAR_VALUES.map((star) => {
                      const active = star <= rating;
                      const isPeak = star === rating;
                      return (
                        <motion.button
                          key={star}
                          type="button"
                          role="radio"
                          aria-checked={rating === star}
                          aria-label={`${star} ${star === 1 ? 'star' : 'stars'} — ${getSentimentLabel(star)}`}
                          whileTap={{ scale: 0.84 }}
                          animate={{
                            scale: isPeak ? 1.14 : active ? 1.02 : 1,
                          }}
                          transition={SPRING_EXPRESSIVE}
                          onClick={() => handleSelectStar(star)}
                          className="w-12 h-12 rounded-full flex items-center justify-center cursor-pointer"
                          style={{
                            backgroundColor: active
                              ? 'var(--md-primary-container)'
                              : 'transparent',
                          }}
                        >
                          <Star
                            className="w-7 h-7 transition-colors duration-150"
                            style={{
                              color: active
                                ? 'var(--md-primary)'
                                : 'var(--md-on-surface-variant)',
                            }}
                            fill={active ? 'currentColor' : 'none'}
                            strokeWidth={active ? 1.8 : 1.7}
                          />
                        </motion.button>
                      );
                    })}
                  </div>

                  <div className="min-h-[24px] flex items-center justify-center">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={rating}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={SPRING_SNAPPY}
                        className="font-display font-bold text-[15px] tracking-[-0.01em]"
                        style={{
                          color:
                            rating > 0
                              ? 'var(--md-on-surface)'
                              : 'var(--md-on-surface-variant)',
                        }}
                      >
                        {getSentimentLabel(rating)}
                      </motion.span>
                    </AnimatePresence>
                  </div>

                  <p className="m-0 text-[12px] text-[var(--md-on-surface-variant)]">
                    Stored locally unless you choose to send it below.
                  </p>
                </section>

                {/* 2. Optional Sentiment / Topic Chips */}
                <section className="space-y-2.5">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    What stood out? <span className="opacity-70">(optional)</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableTags.map((tag) => {
                      const selected = tags.includes(tag);
                      return (
                        <motion.button
                          key={tag}
                          type="button"
                          aria-pressed={selected}
                          whileTap={{ scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => handleToggleTag(tag)}
                          className="min-h-[38px] px-3.5 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors"
                          style={{
                            backgroundColor: selected
                              ? 'var(--md-primary)'
                              : 'var(--md-surface-container-high)',
                            color: selected
                              ? 'var(--md-on-primary)'
                              : 'var(--md-on-surface-variant)',
                          }}
                        >
                          {tag}
                        </motion.button>
                      );
                    })}
                  </div>
                </section>

                {/* 3. Optional Written Note */}
                <section className="space-y-2" data-scroll-row="true">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="feedback-note-input"
                      className="text-[13px] font-medium text-[var(--md-on-surface-variant)]"
                    >
                      Note <span className="opacity-70">(optional)</span>
                    </label>
                    {note.length > 400 && (
                      <span className="text-[11.5px] tabular-nums text-[var(--md-on-surface-variant)]">
                        {note.length}/{FEEDBACK_NOTE_MAX_LEN}
                      </span>
                    )}
                  </div>
                  <div className="focus-ring-field matte-well rounded-[18px] px-3.5 py-2.5">
                    <textarea
                      id="feedback-note-input"
                      rows={2}
                      maxLength={FEEDBACK_NOTE_MAX_LEN}
                      value={note}
                      onFocus={(e) => keepInputVisible(e.currentTarget)}
                      onChange={(e) => {
                        setJustSaved(false);
                        setNote(e.target.value);
                      }}
                      placeholder={
                        rating > 0 && rating <= 3
                          ? 'What felt clunky or broke? Be blunt.'
                          : 'Share a quick note, wish, or bug you noticed…'
                      }
                      className="w-full resize-none bg-transparent text-[14px] leading-relaxed text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)] border-0 outline-none"
                    />
                  </div>
                </section>

                {/* 4. Explicit Opt-in Environment Info Switch */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeMeta}
                  onClick={() => {
                    triggerHaptic('tick');
                    setIncludeMeta((v) => !v);
                  }}
                  className="w-full matte-well rounded-[18px] px-4 py-2.5 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-medium text-[var(--md-on-surface)]">
                      Attach app &amp; device info
                    </div>
                    <div className="text-[11.5px] text-[var(--md-on-surface-variant)] truncate mt-0.5 tabular-nums">
                      {formatFeedbackEnvironmentLine(appMeta)}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className="w-11 h-6 rounded-full p-0.5 flex items-center shrink-0 transition-colors duration-200"
                    style={{
                      backgroundColor: includeMeta
                        ? 'var(--md-primary)'
                        : 'var(--md-surface-container)',
                    }}
                  >
                    <motion.span
                      animate={{ x: includeMeta ? 20 : 0 }}
                      transition={SPRING_SNAPPY}
                      className="w-5 h-5 rounded-full"
                      style={{
                        backgroundColor: includeMeta
                          ? 'var(--md-on-primary)'
                          : 'var(--md-on-surface-variant)',
                      }}
                    />
                  </span>
                </button>

                {/* 5. Gentle Star Appreciation Card for 4–5★ */}
                <AnimatePresence>
                  {rating >= 4 && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.97 }}
                      transition={SPRING_EXPRESSIVE}
                      whileTap={{ scale: 0.98 }}
                      onClick={handleStarRepo}
                      className="w-full rounded-[20px] px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer"
                      style={{
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Star className="w-4 h-4 shrink-0" fill="currentColor" strokeWidth={1.8} />
                        <span className="text-[13px] font-semibold truncate">
                          Enjoying expend? Star it on GitHub
                        </span>
                      </div>
                      <ArrowUpRight className="w-4 h-4 shrink-0 opacity-80" />
                    </motion.button>
                  )}
                </AnimatePresence>

                {/* 6. Explicit User-Initiated Actions */}
                <div className="space-y-2 pt-0.5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.985 }}
                    transition={SPRING_SNAPPY}
                    onClick={handleSendGitHub}
                    className="primary-solid-btn w-full min-h-[48px] rounded-full font-display font-bold text-[14.5px] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageSquarePlus className="w-4 h-4" strokeWidth={2.2} />
                    <span>Send via GitHub Issue</span>
                  </motion.button>

                  <div className="grid grid-cols-2 gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      onClick={handleSendEmail}
                      className="matte-pill min-h-[44px] rounded-full text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Mail className="w-4 h-4" />
                      <span>Email</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => void handleCopy()}
                      className="matte-pill min-h-[44px] rounded-full text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="w-4 h-4" style={{ color: 'var(--md-collect-fg)' }} />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Copy</span>
                        </>
                      )}
                    </motion.button>
                  </div>

                  {rating > 0 && canSave && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={SPRING_SNAPPY}
                      onClick={handleSaveLocally}
                      className="w-full min-h-[42px] rounded-full text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      style={{
                        color: justSaved
                          ? 'var(--md-collect-fg)'
                          : 'var(--md-on-surface-variant)',
                      }}
                    >
                      {justSaved && <Check className="w-3.5 h-3.5" strokeWidth={2.6} />}
                      <span>{justSaved ? 'Rating saved locally' : 'Save rating locally only'}</span>
                    </motion.button>
                  )}
                </div>
              </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

FeedbackSheet.displayName = 'FeedbackSheet';
