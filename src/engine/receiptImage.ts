import type {
  CircleSimplificationPlan,
  CurrencySymbol,
  FriendLedger,
  ThemeId,
  ThemeMode,
} from '../types/ledger';
import { getThemeTokens, type PaletteTokens } from '../design/tokens';
import { formatCurrency } from './currency';
import { formatRelativeDateLabel, getOpenCycleItems } from './ledger';

export interface ReceiptThemeOptions {
  themeId?: ThemeId;
  mode?: ThemeMode;
}

function resolveReceiptTheme(options?: ReceiptThemeOptions): {
  mode: ThemeMode;
  tokens: PaletteTokens;
} {
  let mode: ThemeMode = options?.mode ?? 'dark';
  if (!options?.mode && typeof document !== 'undefined') {
    mode = document.documentElement.classList.contains('light') ? 'light' : 'dark';
  }
  const themeId: ThemeId = options?.themeId ?? 'monochrome-ink';
  return {
    mode,
    tokens: getThemeTokens(themeId, mode),
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawExpendEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  tokens: PaletteTokens,
  mode: ThemeMode,
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, size * 0.3);
  ctx.fillStyle = mode === 'dark' ? tokens.surfaceContainerHigh : tokens.onSurface;
  ctx.fill();

  const scale = size / 512;
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.beginPath();
  ctx.arc(256, 256, 206, 0, Math.PI * 2);
  ctx.fillStyle = mode === 'dark' ? tokens.primaryContainer : tokens.surfaceContainerHigh;
  ctx.fill();

  // Upper themed arch + horizontal bridge
  ctx.beginPath();
  ctx.moveTo(142, 222);
  ctx.bezierCurveTo(152, 154, 200, 120, 258, 120);
  ctx.bezierCurveTo(326, 120, 370, 166, 370, 232);
  ctx.bezierCurveTo(370, 248, 358, 258, 342, 258);
  ctx.lineTo(226, 258);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 62;
  ctx.strokeStyle = mode === 'dark' ? tokens.primary : '#FFFFFF';
  ctx.stroke();

  // Lower accent crescent
  ctx.beginPath();
  ctx.moveTo(144, 294);
  ctx.bezierCurveTo(156, 354, 202, 392, 264, 392);
  ctx.bezierCurveTo(306, 392, 338, 376, 358, 352);
  ctx.lineCap = 'round';
  ctx.lineWidth = 62;
  ctx.strokeStyle = mode === 'dark' ? tokens.collectFg : tokens.primaryContainer;
  ctx.stroke();

  ctx.restore();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

/**
 * Draws currency right-aligned with a smaller, optically muted currency glyph.
 */
function drawCoupledAmountRight(
  ctx: CanvasRenderingContext2D,
  currency: CurrencySymbol,
  numericStr: string,
  rightX: number,
  baselineY: number,
  color: string,
  fontSize: number,
): void {
  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = color;
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(numericStr, rightX, baselineY);
  const digitsW = ctx.measureText(numericStr).width;

  ctx.globalAlpha = 0.58;
  ctx.font = `600 ${Math.round(fontSize * 0.58)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(currency, rightX - digitsW - 4, baselineY - Math.round(fontSize * 0.14));
  ctx.restore();
}

/**
 * Renders a minimal, theme-matched matte M3 Expressive PNG breakdown receipt for a friend.
 */
export function renderFriendReceiptPngBase64(
  ledger: FriendLedger,
  currency: CurrencySymbol,
  theme?: ReceiptThemeOptions,
): string | null {
  if (typeof document === 'undefined') return null;

  try {
    const { mode, tokens } = resolveReceiptTheme(theme);
    const hairline =
      mode === 'dark' ? 'rgba(255, 255, 255, 0.065)' : 'rgba(17, 17, 20, 0.07)';
    const cardRim =
      mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(17, 17, 20, 0.06)';
    const heroBg =
      mode === 'dark' ? tokens.surfaceContainerHigh : tokens.surfaceContainerLow;
    const footerColor =
      mode === 'dark' ? 'rgba(245, 245, 248, 0.36)' : 'rgba(17, 17, 20, 0.38)';

    const allItems = getOpenCycleItems(ledger);
    const items = allItems.slice(-8);
    const extraCount = Math.max(0, allItems.length - items.length);
    const { friend, netBalance, simplification } = ledger;
    const hasOffsetStrip =
      Math.abs(netBalance) >= 0.01 &&
      (simplification.mutualOffset > 0 || simplification.netSettledInCycle !== 0);

    const width = 680;
    const scale = 2;
    const cardMargin = 20;
    const padX = 48;
    const topBarH = 82;
    const heroBoxH = 104;
    const rowH = 52;
    const rowsBlockH =
      (items.length > 0 ? items.length * rowH : 54) + (extraCount > 0 ? 30 : 0);
    const offsetStripH = hasOffsetStrip ? 56 : 0;
    const footerH = 44;
    const height =
      cardMargin + topBarH + heroBoxH + 22 + rowsBlockH + offsetStripH + footerH + cardMargin;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);

    // Theme surface backdrop
    ctx.fillStyle = tokens.surfaceDim;
    ctx.fillRect(0, 0, width, height);

    // Crisp matte receipt card
    drawRoundedRect(
      ctx,
      cardMargin,
      cardMargin,
      width - cardMargin * 2,
      height - cardMargin * 2,
      28,
    );
    ctx.fillStyle = tokens.surfaceContainer;
    ctx.fill();
    ctx.strokeStyle = cardRim;
    ctx.lineWidth = 1;
    ctx.stroke();

    // 1. Minimal Top Brand Bar
    const topY = cardMargin + 26;
    drawExpendEmblem(ctx, padX, topY, 30, tokens, mode);

    ctx.textAlign = 'left';
    ctx.fillStyle = tokens.onSurface;
    ctx.font = '800 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('expend', padX + 40, topY + 21);

    const shortDate = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    ctx.textAlign = 'right';
    ctx.fillStyle = tokens.onSurfaceVariant;
    ctx.font = '500 12.5px "Inter", system-ui, sans-serif';
    ctx.fillText(shortDate, width - padX, topY + 20);

    // 2. Concise Hero Net Block
    const heroY = cardMargin + topBarH;
    drawRoundedRect(ctx, padX, heroY, width - padX * 2, heroBoxH, 22);
    ctx.fillStyle = heroBg;
    ctx.fill();

    const isSettled = Math.abs(netBalance) < 0.005;
    const isCollect = netBalance > 0;
    const accentFg = isSettled
      ? tokens.onSurfaceVariant
      : isCollect
        ? tokens.collectFg
        : tokens.oweFg;

    ctx.textAlign = 'left';
    ctx.fillStyle = tokens.onSurfaceVariant;
    ctx.font = '500 13px "Inter", system-ui, sans-serif';
    ctx.fillText(
      truncateText(
        ctx,
        `Tab with ${friend.name} · ${allItems.length} ${allItems.length === 1 ? 'entry' : 'entries'}`,
        width - padX * 2 - 190,
      ),
      padX + 22,
      heroY + 34,
    );

    const statusLine = isSettled
      ? `All square with ${friend.name}`
      : isCollect
        ? `${friend.name} owes you`
        : `You owe ${friend.name}`;

    ctx.fillStyle = isSettled ? tokens.onSurface : accentFg;
    ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, statusLine, width - padX * 2 - 200),
      padX + 22,
      heroY + 72,
    );

    const formattedHero = formatCurrency(Math.abs(netBalance), currency);
    const numericHero = formattedHero.startsWith(currency)
      ? formattedHero.slice(currency.length)
      : formattedHero;
    drawCoupledAmountRight(
      ctx,
      currency,
      numericHero,
      width - padX - 22,
      heroY + 70,
      isSettled ? tokens.onSurface : accentFg,
      38,
    );

    // 3. Concise Itemized Rows (razor hairlines only)
    let y = heroY + heroBoxH + 22;

    if (items.length === 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = tokens.onSurfaceVariant;
      ctx.font = '500 14px "Inter", system-ui, sans-serif';
      ctx.fillText('No pending items in this cycle.', padX + 4, y + 26);
      y += 54;
    } else {
      items.forEach((item, idx) => {
        if (idx > 0) {
          ctx.strokeStyle = hairline;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padX + 4, y);
          ctx.lineTo(width - padX - 4, y);
          ctx.stroke();
        }

        const signedPositive = item.delta >= 0;
        const amtText = `${signedPositive ? '+' : '−'}${formatCurrency(Math.abs(item.delta), currency)}`;
        const when = formatRelativeDateLabel(item.dateISO);
        const who =
          item.kind === 'settlement'
            ? 'Settled'
            : item.expenseType === 'friend_paid'
              ? `${friend.name} paid`
              : 'You paid';

        ctx.textAlign = 'left';
        ctx.fillStyle = tokens.onSurface;
        ctx.font = '600 15px "Inter", system-ui, sans-serif';
        ctx.fillText(truncateText(ctx, item.title, width - padX * 2 - 135), padX + 4, y + 22);

        ctx.fillStyle = tokens.onSurfaceVariant;
        ctx.font = '500 12px "Inter", system-ui, sans-serif';
        ctx.fillText(`${when} · ${who}`, padX + 4, y + 40);

        ctx.textAlign = 'right';
        ctx.fillStyle = signedPositive ? tokens.collectFg : tokens.oweFg;
        ctx.font = '700 15.5px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(amtText, width - padX - 4, y + 31);

        y += rowH;
      });

      if (extraCount > 0) {
        ctx.textAlign = 'left';
        ctx.fillStyle = tokens.onSurfaceVariant;
        ctx.font = '500 12px "Inter", system-ui, sans-serif';
        ctx.fillText(`+${extraCount} earlier entries included in net`, padX + 4, y + 18);
        y += 30;
      }
    }

    // 4. Compact One-Line Offset Formula (only if mutual / partial math exists)
    if (hasOffsetStrip) {
      y += 8;
      drawRoundedRect(ctx, padX, y, width - padX * 2, 40, 14);
      ctx.fillStyle = heroBg;
      ctx.fill();

      const mathSummary =
        simplification.netSettledInCycle !== 0
          ? `After partial · Net ${formatCurrency(Math.abs(netBalance), currency)}`
          : `+${formatCurrency(simplification.grossOwedToMe, currency)} owed  ·  −${formatCurrency(simplification.grossIOwe, currency)} you owe  =  ${formatCurrency(Math.abs(netBalance), currency)} net`;

      ctx.textAlign = 'center';
      ctx.fillStyle = tokens.onSurfaceVariant;
      ctx.font = '600 12.5px "Inter", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, mathSummary, width - padX * 2 - 24), width / 2, y + 25);

      y += 48;
    }

    // 5. Minimal Brand Sign-off
    y += 22;
    ctx.textAlign = 'center';
    ctx.fillStyle = footerColor;
    ctx.font = '500 11.5px "Inter", system-ui, sans-serif';
    ctx.fillText('expend · Personal spend & friend tabs', width / 2, y);

    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl && dataUrl.startsWith('data:image/png;base64,') ? dataUrl : null;
  } catch {
    return null;
  }
}

/**
 * Renders a minimal, theme-matched PNG receipt card for Group Simplification transfers.
 */
export function renderCircleReceiptPngBase64(
  plan: CircleSimplificationPlan,
  currency: CurrencySymbol,
  theme?: ReceiptThemeOptions,
): string | null {
  if (typeof document === 'undefined') return null;

  try {
    const { mode, tokens } = resolveReceiptTheme(theme);
    const hairline =
      mode === 'dark' ? 'rgba(255, 255, 255, 0.065)' : 'rgba(17, 17, 20, 0.07)';
    const cardRim =
      mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(17, 17, 20, 0.06)';
    const heroBg =
      mode === 'dark' ? tokens.surfaceContainerHigh : tokens.surfaceContainerLow;
    const footerColor =
      mode === 'dark' ? 'rgba(245, 245, 248, 0.36)' : 'rgba(17, 17, 20, 0.38)';

    const transfers = plan.simplifiedTransfers.slice(0, 10);
    const width = 680;
    const scale = 2;
    const cardMargin = 20;
    const padX = 48;
    const topBarH = 82;
    const heroBoxH = 92;
    const rowH = 54;
    const rowsBlockH = Math.max(1, transfers.length) * rowH;
    const footerH = 44;
    const height = cardMargin + topBarH + heroBoxH + 22 + rowsBlockH + footerH + cardMargin;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);

    ctx.fillStyle = tokens.surfaceDim;
    ctx.fillRect(0, 0, width, height);

    drawRoundedRect(
      ctx,
      cardMargin,
      cardMargin,
      width - cardMargin * 2,
      height - cardMargin * 2,
      28,
    );
    ctx.fillStyle = tokens.surfaceContainer;
    ctx.fill();
    ctx.strokeStyle = cardRim;
    ctx.lineWidth = 1;
    ctx.stroke();

    // 1. Minimal Top Brand Bar
    const topY = cardMargin + 26;
    drawExpendEmblem(ctx, padX, topY, 30, tokens, mode);

    ctx.textAlign = 'left';
    ctx.fillStyle = tokens.onSurface;
    ctx.font = '800 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('expend', padX + 40, topY + 21);

    const shortDate = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    ctx.textAlign = 'right';
    ctx.fillStyle = tokens.onSurfaceVariant;
    ctx.font = '500 12.5px "Inter", system-ui, sans-serif';
    ctx.fillText(shortDate, width - padX, topY + 20);

    // 2. Concise Group Hero Summary
    const heroY = cardMargin + topBarH;
    drawRoundedRect(ctx, padX, heroY, width - padX * 2, heroBoxH, 22);
    ctx.fillStyle = heroBg;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = tokens.onSurfaceVariant;
    ctx.font = '500 13px "Inter", system-ui, sans-serif';
    ctx.fillText('Group settle-up', padX + 22, heroY + 32);

    ctx.fillStyle = tokens.onSurface;
    ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      plan.paymentsSaved > 0
        ? `${plan.transfersBefore} tabs → ${plan.transfersAfter} payments`
        : `${plan.transfersAfter} direct ${plan.transfersAfter === 1 ? 'payment' : 'payments'}`,
      padX + 22,
      heroY + 66,
    );

    if (plan.paymentsSaved > 0) {
      const badgeLabel = `Saves ${plan.paymentsSaved}`;
      ctx.font = '700 12.5px "Inter", system-ui, sans-serif';
      const badgeW = ctx.measureText(badgeLabel).width + 24;
      drawRoundedRect(ctx, width - padX - 22 - badgeW, heroY + 32, badgeW, 30, 15);
      ctx.fillStyle = tokens.primaryContainer;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = tokens.onPrimaryContainer;
      ctx.fillText(badgeLabel, width - padX - 22 - badgeW / 2, heroY + 51);
    }

    // 3. Concise Transfers List
    let y = heroY + heroBoxH + 22;
    transfers.forEach((tr, idx) => {
      if (idx > 0) {
        ctx.strokeStyle = hairline;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX + 4, y);
        ctx.lineTo(width - padX - 4, y);
        ctx.stroke();
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = tokens.onSurface;
      ctx.font = '700 15.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        truncateText(ctx, `${tr.fromName}  →  ${tr.toName}`, width - padX * 2 - 120),
        padX + 4,
        y + 23,
      );

      ctx.fillStyle = tokens.onSurfaceVariant;
      ctx.font = '500 12px "Inter", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, tr.explanation, width - padX * 2 - 120), padX + 4, y + 41);

      ctx.textAlign = 'right';
      ctx.fillStyle = tokens.collectFg;
      ctx.font = '800 17px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(formatCurrency(tr.amount, currency), width - padX - 4, y + 32);
      y += rowH;
    });

    y += 22;
    ctx.textAlign = 'center';
    ctx.fillStyle = footerColor;
    ctx.font = '500 11.5px "Inter", system-ui, sans-serif';
    ctx.fillText('expend · Balances preserved cleanly', width / 2, y);

    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl && dataUrl.startsWith('data:image/png;base64,') ? dataUrl : null;
  } catch {
    return null;
  }
}

function dataUrlToPngFile(pngBase64: string, filename: string): File {
  const commaIdx = pngBase64.indexOf(',');
  const rawBase64 = commaIdx >= 0 ? pngBase64.slice(commaIdx + 1) : pngBase64;
  const binary = atob(rawBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename, { type: 'image/png' });
}

export async function shareReceiptWithImage(opts: {
  title: string;
  text: string;
  pngBase64: string | null;
  filename: string;
}): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const { title, text, pngBase64, filename } = opts;

  if (typeof window !== 'undefined') {
    if (window.ExpendNativeBridge?.shareImageWithText) {
      if (!pngBase64) {
        throw new Error('Could not generate receipt PNG');
      }
      window.ExpendNativeBridge.shareImageWithText(title, text, pngBase64);
      return 'shared';
    }
    if (window.TabNativeBridge?.shareImageWithText) {
      if (!pngBase64) {
        throw new Error('Could not generate receipt PNG');
      }
      window.TabNativeBridge.shareImageWithText(title, text, pngBase64);
      return 'shared';
    }
  }

  if (pngBase64 && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = dataUrlToPngFile(pngBase64, filename);
    const canShareFiles =
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] });
    if (canShareFiles) {
      try {
        await navigator.share({ title, text, files: [file] });
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
      }
    }
  }

  if (pngBase64 && typeof document !== 'undefined') {
    const a = document.createElement('a');
    a.href = pngBase64;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return 'downloaded';
  }

  throw new Error('Image sharing is unavailable');
}
