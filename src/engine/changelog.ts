/**
 * Structured, XSS-safe Markdown-lite changelog parser shared by
 * Preferences -> About ("What's changed") and UpdateSheet.
 */
export interface ChangelogSegment {
  text: string;
  strong?: boolean;
  code?: boolean;
}

export type ChangelogBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'bullet'; lead?: string; body: string; segments: ChangelogSegment[] }
  | { kind: 'paragraph'; text: string; segments: ChangelogSegment[] };

export function parseInlineSegments(raw: string): ChangelogSegment[] {
  const segments: ChangelogSegment[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ text: raw.slice(lastIdx, match.index) });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ text: token.slice(2, -2), strong: true });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      segments.push({ text: token.slice(1, -1), code: true });
    }
    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < raw.length) {
    segments.push({ text: raw.slice(lastIdx) });
  }
  return segments.length > 0 ? segments : [{ text: raw }];
}

function cleanHeadingText(line: string): string {
  return line
    .replace(/^#{1,6}\s*/, '')
    .replace(/\*\*/g, '')
    .trim();
}

export function parseChangelogMarkdown(markdown: string): ChangelogBlock[] {
  if (!markdown || !markdown.trim()) return [];

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ChangelogBlock[] = [];

  let skippingVerificationSection = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Skip horizontal rules
    if (/^-{3,}$/.test(trimmed) || /^\*{3,}$/.test(trimmed)) continue;

    // Skip top-level release banner lines that duplicate card header (e.g. "## expend v1.1.8 (versionCode 10)")
    if (/^##\s+expend\s+v?\d/i.test(trimmed)) {
      skippingVerificationSection = false;
      continue;
    }

    // Headings (`### Highlights`, `## [v1.1.8]`)
    if (/^#{1,4}\s+/.test(trimmed)) {
      const text = cleanHeadingText(trimmed);
      if (/^(android\s+apk\s+verification|verification|checksums?)$/i.test(text)) {
        skippingVerificationSection = true;
        continue;
      }
      skippingVerificationSection = false;
      if (text) {
        blocks.push({ kind: 'heading', text });
      }
      continue;
    }

    if (skippingVerificationSection) continue;

    // Bullet lines (`- ...`, `* ...`, `• ...`)
    if (/^[-*•]\s+/.test(trimmed)) {
      const content = trimmed.replace(/^[-*•]\s+/, '').trim();
      if (!content) continue;

      // Detect crisp bold lead-in labels: both "**Label:** Rest" and "**Label**: Rest"
      const leadMatch = content.match(
        /^\*\*([^*]+?)(?:[:—-]\s*\*\*|\*\*\s*[:—-])\s*(.+)$/,
      );
      if (leadMatch) {
        const lead = leadMatch[1].replace(/[:—-]+$/, '').trim();
        const body = leadMatch[2].trim();
        blocks.push({
          kind: 'bullet',
          lead,
          body,
          segments: parseInlineSegments(body),
        });
      } else {
        blocks.push({
          kind: 'bullet',
          body: content,
          segments: parseInlineSegments(content),
        });
      }
      continue;
    }

    // Plain paragraph line
    blocks.push({
      kind: 'paragraph',
      text: trimmed,
      segments: parseInlineSegments(trimmed),
    });
  }

  return blocks;
}

export function extractChangelogHighlightCount(blocks: ChangelogBlock[]): number {
  return blocks.filter((b) => b.kind === 'bullet').length;
}
