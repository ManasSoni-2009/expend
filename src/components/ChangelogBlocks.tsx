import React, { memo, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  parseChangelogMarkdown,
  type ChangelogBlock,
  type ChangelogSegment,
} from '../engine/changelog';
import { triggerHaptic } from '../design/haptics';

interface ChangelogBlocksProps {
  markdown: string;
  maxInitialBlocks?: number;
  className?: string;
  compact?: boolean;
}

const InlineSegments: React.FC<{ segments: ChangelogSegment[] }> = ({ segments }) => (
  <>
    {segments.map((seg, idx) => {
      if (seg.strong) {
        return (
          <strong key={idx} className="font-semibold text-[var(--md-on-surface)]">
            {seg.text}
          </strong>
        );
      }
      if (seg.code) {
        return (
          <code
            key={idx}
            className="px-1 py-0 rounded-[5px] text-[0.84em] font-mono"
            style={{
              backgroundColor: 'var(--md-surface-container)',
              color: 'var(--md-on-surface)',
            }}
          >
            {seg.text}
          </code>
        );
      }
      return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    })}
  </>
);

function renderBlock(block: ChangelogBlock, index: number, compact: boolean) {
  if (block.kind === 'heading') {
    return (
      <div
        key={`h_${index}`}
        className={`font-display font-semibold tracking-[-0.01em] text-[var(--md-on-surface)] ${
          index === 0 ? 'pt-0' : compact ? 'pt-2.5' : 'pt-3'
        } ${compact ? 'text-[12px] opacity-80' : 'text-[12.5px] opacity-85'}`}
      >
        {block.text}
      </div>
    );
  }

  if (block.kind === 'bullet') {
    return (
      <div
        key={`b_${index}`}
        className={`flex items-start gap-2.5 ${
          compact ? 'text-[12.5px] leading-[1.45]' : 'text-[13px] leading-[1.5]'
        } text-[var(--md-on-surface-variant)]`}
      >
        <span
          className="w-1.5 h-1.5 rounded-full mt-[7px] shrink-0"
          style={{ backgroundColor: 'var(--md-primary)' }}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          {block.lead ? (
            <>
              <strong className="font-semibold text-[var(--md-on-surface)]">
                {block.lead}:
              </strong>{' '}
              <InlineSegments segments={block.segments} />
            </>
          ) : (
            <InlineSegments segments={block.segments} />
          )}
        </span>
      </div>
    );
  }

  return (
    <p
      key={`p_${index}`}
      className={`m-0 ${
        compact ? 'text-[12.5px] leading-[1.45]' : 'text-[13px] leading-[1.5]'
      } text-[var(--md-on-surface-variant)]`}
    >
      <InlineSegments segments={block.segments} />
    </p>
  );
}

/**
 * Shared XSS-safe structured changelog renderer for Settings -> About and UpdateSheet.
 */
export const ChangelogBlocks: React.FC<ChangelogBlocksProps> = memo(({
  markdown,
  maxInitialBlocks = 10,
  className = '',
  compact = false,
}) => {
  const [expanded, setExpanded] = useState(false);
  const blocks = useMemo(() => parseChangelogMarkdown(markdown), [markdown]);

  if (blocks.length === 0) return null;

  const hasMore = blocks.length > maxInitialBlocks;
  const visibleBlocks = hasMore && !expanded ? blocks.slice(0, maxInitialBlocks) : blocks;

  return (
    <div className={`space-y-2 ${className}`}>
      {visibleBlocks.map((block, idx) => renderBlock(block, idx, compact))}

      {hasMore && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic('tick');
            setExpanded((prev) => !prev);
          }}
          className="min-h-[36px] px-2 -ml-2 rounded-full inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--md-primary)] cursor-pointer hover:opacity-85 transition-opacity"
        >
          <span>{expanded ? 'Show less' : `Show ${blocks.length - maxInitialBlocks} more`}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}
    </div>
  );
});

ChangelogBlocks.displayName = 'ChangelogBlocks';
