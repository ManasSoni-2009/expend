import { describe, expect, it } from 'vitest';
import {
  extractChangelogHighlightCount,
  parseChangelogMarkdown,
  parseInlineSegments,
} from '../src/engine/changelog';

describe('Structured Changelog Markdown Parser', () => {
  it('parses headings, bold lead-in bullets, inline code, and skips duplicate release titles', () => {
    const md = [
      '## expend v1.1.8 (versionCode 10)',
      '---',
      '### Highlights',
      '- **Liquid Pill:** Eased `SPRING_LIQUID_LEAD` motion.',
      '- **Receipts:** Redesigned **minimal** cards.',
      'Plain summary line.',
    ].join('\n');

    const blocks = parseChangelogMarkdown(md);
    expect(blocks).toHaveLength(4);
    expect(blocks[0]).toEqual({ kind: 'heading', text: 'Highlights' });
    expect(blocks[1]).toMatchObject({
      kind: 'bullet',
      lead: 'Liquid Pill',
    });
    if (blocks[1].kind === 'bullet') {
      expect(blocks[1].segments).toEqual([
        { text: 'Eased ' },
        { text: 'SPRING_LIQUID_LEAD', code: true },
        { text: ' motion.' },
      ]);
    }
    expect(extractChangelogHighlightCount(blocks)).toBe(2);
    expect(blocks[3].kind).toBe('paragraph');
  });

  it('handles inline bold and code segments safely without HTML injection', () => {
    const segments = parseInlineSegments('Keep **local** data inside `appDataFolder`.');
    expect(segments).toEqual([
      { text: 'Keep ' },
      { text: 'local', strong: true },
      { text: ' data inside ' },
      { text: 'appDataFolder', code: true },
      { text: '.' },
    ]);
  });

  it('returns empty array for blank input', () => {
    expect(parseChangelogMarkdown('   \n  ')).toEqual([]);
  });

  it('strips APK verification and SHA-256 sections from in-app changelog UI', () => {
    const md = [
      '## expend v1.1.8 (versionCode 10)',
      '### Highlights',
      '- **About:** Crisp changelog viewer.',
      '### Android APK Verification',
      '- Package: `com.expend.app`',
      '- APK SHA-256: `abc123`',
    ].join('\n');

    const blocks = parseChangelogMarkdown(md);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({ kind: 'heading', text: 'Highlights' });
    expect(blocks[1]).toMatchObject({ kind: 'bullet', lead: 'About' });
  });
});
