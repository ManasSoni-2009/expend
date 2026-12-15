export type HapticKind = 'tick' | 'confirm' | 'click' | 'reject';

const VIBRATE_MS: Record<HapticKind, number | number[]> = {
  tick: 6,
  click: 10,
  confirm: [8, 24, 14],
  reject: [18, 28, 18],
};

export function triggerHaptic(kind: HapticKind = 'click'): void {
  try {
    const bridge = window.ExpendNativeBridge ?? window.TabNativeBridge;
    if (bridge?.haptic) {
      bridge.haptic(kind);
      return;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(VIBRATE_MS[kind]);
    }
  } catch {
    // Silently ignore if vibration is restricted
  }
}
