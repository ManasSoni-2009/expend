import { describe, expect, it } from 'vitest';
import { THEME_DEFINITIONS } from '../src/design/tokens';
import { migrateStateV1ToV2 } from '../src/engine/migrations';
import {
  BASE_SHEET_Z_INDEX,
  SHEET_Z_STEP,
  computeSheetStackMetrics,
} from '../src/components/SheetStackProvider';
import { EXPEND_EMBLEM_SVG } from '../src/components/GlassRevealSplash';
import { createEmptyState } from '../src/engine/defaults';
import type { ThemeId } from '../src/types/ledger';

describe('Expend v2.2.0 — Themes, LIFO Window Stacking & Glass Launch Reveal', () => {
  it('replaces legacy Sage & Tangerine options with Liquid Glass & Lucent (6 unique themes)', () => {
    const ids = THEME_DEFINITIONS.map((t) => t.id);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
    expect(ids).toContain('ios-liquid');
    expect(ids).toContain('nothing-lucent');
    expect(ids).not.toContain('electric-sage');
    expect(ids).not.toContain('tangerine-bloom');

    const names = THEME_DEFINITIONS.map((t) => `${t.name} ${t.shortName}`).join(' ');
    expect(names).not.toMatch(/tangerine|electric sage/i);
    expect(names).toMatch(/iOS 27 Glass/);
    expect(names).toMatch(/Lucent/);
  });

  it('migrates legacy saved theme IDs transparently and falls back on unknown IDs', () => {
    const base = createEmptyState();
    const fromSage = migrateStateV1ToV2({
      ...base,
      settings: { ...base.settings, themeId: 'electric-sage' as ThemeId },
    });
    expect(fromSage.settings.themeId).toBe('ios-liquid');

    const fromTangerine = migrateStateV1ToV2({
      ...base,
      settings: { ...base.settings, themeId: 'tangerine-bloom' as ThemeId },
    });
    expect(fromTangerine.settings.themeId).toBe('nothing-lucent');

    const fromBogus = migrateStateV1ToV2({
      ...base,
      settings: { ...base.settings, themeId: 'unknown-theme' as ThemeId },
    });
    expect(fromBogus.settings.themeId).toBe('monochrome-ink');
  });

  it('computes strict monotonic LIFO z-index & depth metrics for nested sheets', () => {
    const stack = ['grp_drawer', 'exp_detail', 'quick_add'];
    const grp = computeSheetStackMetrics(stack, 'grp_drawer');
    const detail = computeSheetStackMetrics(stack, 'exp_detail');
    const quick = computeSheetStackMetrics(stack, 'quick_add');

    expect(grp).toEqual({
      zIndex: BASE_SHEET_Z_INDEX,
      stackIndex: 0,
      stackSize: 3,
      depthFromTop: 2,
      isTop: false,
    });
    expect(detail).toEqual({
      zIndex: BASE_SHEET_Z_INDEX + SHEET_Z_STEP,
      stackIndex: 1,
      stackSize: 3,
      depthFromTop: 1,
      isTop: false,
    });
    expect(quick).toEqual({
      zIndex: BASE_SHEET_Z_INDEX + SHEET_Z_STEP * 2,
      stackIndex: 2,
      stackSize: 3,
      depthFromTop: 0,
      isTop: true,
    });
    expect(quick.zIndex).toBeGreaterThan(detail.zIndex);
    expect(detail.zIndex).toBeGreaterThan(grp.zIndex);
  });

  it('provides inline monochrome SVG emblem for zero-fetch WebGL2 GlassRevealSplash', () => {
    expect(EXPEND_EMBLEM_SVG.trim().startsWith('<svg')).toBe(true);
    expect(EXPEND_EMBLEM_SVG).toContain('viewBox="0 0 512 512"');
    expect(EXPEND_EMBLEM_SVG).toContain('<path');
  });
});
