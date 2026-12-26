import React, { memo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Activity, X } from 'lucide-react';
import type { CircleActivityEvent } from '../engine/circleSync';
import { getGroupedCardRadiusClass } from '../design/tokens';
import { SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import { MotionSheet } from './MotionSheet';

interface ActivitySheetProps {
  open: boolean;
  events: CircleActivityEvent[];
  onClose: () => void;
}

export const ActivitySheet: React.FC<ActivitySheetProps> = memo(({ open, events, onClose }) => (
  <AnimatePresence>
    {open && (
      <MotionSheet onClose={onClose} ariaLabelledBy="activity-sheet-title" maxHeightClass="max-h-[84dvh]">
        {(dragControls) => (
          <>
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="px-5 pt-3 pb-3 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
            >
              <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-3.5" aria-hidden="true" />
              <div className="flex items-center justify-between gap-2 min-h-[36px]">
                <div className="w-9 shrink-0" aria-hidden="true" />
                <h2
                  id="activity-sheet-title"
                  className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0"
                >
                  Live activity
                </h2>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_SNAPPY}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    triggerHaptic('tick');
                    onClose();
                  }}
                  aria-label="Close activity feed"
                  className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>
            </div>

            <div
              className="flex-1 overflow-y-auto no-scrollbar app-scroll px-5 space-y-3"
              style={{ paddingBottom: 'max(1.5rem, var(--safe-bottom))' }}
            >
              {events.length === 0 ? (
                <div className="matte-well rounded-[24px] p-6 text-center space-y-1">
                  <Activity className="w-5 h-5 mx-auto text-[var(--md-on-surface-variant)] opacity-60" />
                  <p className="font-display font-semibold text-[15px] text-[var(--md-on-surface)] m-0">
                    All quiet
                  </p>
                  <p className="text-xs text-[var(--md-on-surface-variant)] m-0">
                    Updates from your live shared groups appear here in real time.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-[3px]">
                  {events.map((ev, idx) => (
                    <div
                      key={ev.id}
                      className={`matte-well px-4 py-3 ${getGroupedCardRadiusClass(idx, events.length)} space-y-0.5`}
                    >
                      <div className="text-[13.5px] font-medium text-[var(--md-on-surface)]">
                        <strong className="font-semibold">{ev.actorName}</strong> {ev.summary}
                      </div>
                      <div className="text-[11.5px] text-[var(--md-on-surface-variant)] tabular-nums">
                        {ev.circleName ? `${ev.circleName} · ` : ''}
                        {new Date(ev.at).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </MotionSheet>
    )}
  </AnimatePresence>
));

ActivitySheet.displayName = 'ActivitySheet';
