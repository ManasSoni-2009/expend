import type {
  CircleSimplificationPlan,
  CurrencySymbol,
  FriendLedger,
  ThemeId,
  ThemeMode,
} from '../types/ledger';
import {
  getFriendAvatarStyle,
  getThemeTokens,
  type PaletteTokens,
} from '../design/tokens';
import { formatCurrency, toPaise } from './currency';
import { formatRelativeDateLabel, getOpenCycleItems } from './ledger';
import { buildUpiPayUri, encodeQrMatrix, isValidUpiId, normalizeUpiId } from './upi';

export interface ReceiptThemeOptions {
  themeId?: ThemeId;
  mode?: ThemeMode;
  myUpiId?: string;
  myDisplayName?: string;
}

/**
 * Ensures web fonts finish loading before Canvas text measurement,
 * capped with a short timeout so offline shares never stall.
 */
export async function ensureReceiptFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => window.setTimeout(resolve, 350)),
    ]);
  } catch {
    // Proceed with fallback system fonts safely
  }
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
  drawRoundedRect(ctx, x, y, size, size, size * 0.31);
  ctx.fillStyle = mode === 'dark' ? tokens.surfaceContainerHigh : '#0B0F0C';
  ctx.fill();

  const scale = size / 512;
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.beginPath();
  ctx.arc(256, 256, 206, 0, Math.PI * 2);
  ctx.fillStyle = mode === 'dark' ? tokens.primaryContainer : '#142118';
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
  ctx.strokeStyle = mode === 'dark' ? tokens.primary : '#B8F296';
  ctx.stroke();

  // Lower accent crescent
  ctx.beginPath();
  ctx.moveTo(144, 294);
  ctx.bezierCurveTo(156, 354, 202, 392, 264, 392);
  ctx.bezierCurveTo(306, 392, 338, 376, 358, 352);
  ctx.lineCap = 'round';
  ctx.lineWidth = 62;
  ctx.strokeStyle = mode === 'dark' ? tokens.collectFg : '#6CE4AF';
  ctx.stroke();

  ctx.restore();
}

function drawMonogramCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  initial: string,
  bg: string,
  fg: string,
  fontPx: number,
  ringColor?: string,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (ringColor) {
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fg;
  ctx.font = `700 ${fontPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(initial, cx, cy + 1);
  ctx.restore();
}

function drawHairline(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string,
  dashed = false,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  if (dashed) {
    ctx.setLineDash([4, 5]);
  }
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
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
 * Draws currency right-aligned with a smaller, optically muted currency glyph
 * (and optional leading sign `+` or `−`).
 */
function drawCoupledAmountRight(
  ctx: CanvasRenderingContext2D,
  sign: '' | '+' | '−',
  currency: CurrencySymbol,
  numericStr: string,
  rightX: number,
  baselineY: number,
  color: string,
  fontSize: number,
  weight = 800,
): void {
  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = color;
  ctx.font = `${weight} ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(numericStr, rightX, baselineY);
  const digitsW = ctx.measureText(numericStr).width;

  const symSize = Math.round(fontSize * 0.54);
  const symY = baselineY - Math.round(fontSize * 0.16);
  ctx.globalAlpha = 0.54;
  ctx.font = `600 ${symSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(currency, rightX - digitsW - 3, symY);
  const symW = ctx.measureText(currency).width;

  if (sign) {
    ctx.globalAlpha = 0.85;
    ctx.font = `700 ${Math.round(fontSize * 0.72)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(sign, rightX - digitsW - symW - 4, baselineY - Math.round(fontSize * 0.08));
  }
  ctx.restore();
}

function splitFormattedCurrency(
  amount: number,
  currency: CurrencySymbol,
): string {
  const formatted = formatCurrency(Math.abs(amount), currency);
  return formatted.startsWith(currency) ? formatted.slice(currency.length) : formatted;
}

function formatReceiptDate(): string {
  return new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getReceiptChrome(tokens: PaletteTokens, mode: ThemeMode) {
  return {
    hairline:
      mode === 'dark' ? 'rgba(255, 255, 255, 0.075)' : 'rgba(17, 17, 20, 0.075)',
    perfLine:
      mode === 'dark' ? 'rgba(255, 255, 255, 0.13)' : 'rgba(17, 17, 20, 0.12)',
    cardRim:
      mode === 'dark' ? 'rgba(255, 255, 255, 0.085)' : 'rgba(17, 17, 20, 0.065)',
    footerColor:
      mode === 'dark' ? 'rgba(245, 245, 248, 0.42)' : 'rgba(17, 17, 20, 0.44)',
    subtleText:
      mode === 'dark' ? 'rgba(245, 245, 248, 0.56)' : 'rgba(17, 17, 20, 0.55)',
    cardBg: mode === 'dark' ? tokens.surfaceContainer : '#FFFFFF',
  };
}

/**
 * Editorial Minimal v2 PNG receipt card for a 1-on-1 friend tab.
 * Single clean matte ticket surface, dashed perforation rule, monogram avatar,
 * optically coupled numerals, and full reconciliation math (including partial settlements).
 */
export function renderFriendReceiptPngBase64(
  ledger: FriendLedger,
  currency: CurrencySymbol,
  theme?: ReceiptThemeOptions,
): string | null {
  if (typeof document === 'undefined') return null;

  try {
    const { mode, tokens } = resolveReceiptTheme(theme);
    const chrome = getReceiptChrome(tokens, mode);
    const allItems = getOpenCycleItems(ledger);
    const items = allItems.slice(-10);
    const extraCount = Math.max(0, allItems.length - items.length);
    const { friend, netBalance, simplification } = ledger;
    const carried = simplification.carriedFromPrevSettlement ?? 0;
    const hasCarried = toPaise(carried) !== 0;
    const hasSettled = toPaise(simplification.netSettledInCycle) !== 0;
    const hasReconciliation =
      simplification.mutualOffset > 0 || hasCarried || hasSettled;

    const reconLines: Array<{ label: string; sign: '' | '+' | '−'; amount: number; color: string }> = [];
    if (hasReconciliation) {
      if (hasCarried) {
        const noteLower = (simplification.lastSettlementNote ?? '').toLowerCase();
        const isPartialNote =
          noteLower.includes('partial') || /\bpart\b/.test(noteLower);
        const carriedLabel = isPartialNote
          ? 'After partial settlement'
          : noteLower.includes('offset') || noteLower.includes('simplified')
            ? 'After group simplify'
            : 'Prior balance carried';
        reconLines.push({
          label: carriedLabel,
          sign: carried > 0 ? '+' : '−',
          amount: Math.abs(carried),
          color: carried > 0 ? tokens.collectFg : tokens.oweFg,
        });
      }
      if (simplification.grossOwedToMe > 0) {
        reconLines.push({
          label: hasCarried ? 'New owed to you' : 'Owed to you',
          sign: '+',
          amount: simplification.grossOwedToMe,
          color: tokens.collectFg,
        });
      }
      if (simplification.grossIOwe > 0) {
        reconLines.push({
          label: hasCarried ? 'New you owe' : `You owe ${friend.name}`,
          sign: '−',
          amount: simplification.grossIOwe,
          color: tokens.oweFg,
        });
      }
      if (hasCarried && (simplification.grossOwedToMe > 0 || simplification.grossIOwe > 0)) {
        const effOwed = simplification.grossOwedToMe + (carried > 0 ? carried : 0);
        const effIOwe = simplification.grossIOwe + (carried < 0 ? -carried : 0);
        if (effOwed > 0 && effIOwe > 0) {
          reconLines.push({
            label: `Total +${formatCurrency(effOwed, currency)} vs −${formatCurrency(effIOwe, currency)}`,
            sign: netBalance >= 0 ? '+' : '−',
            amount: Math.abs(netBalance),
            color: tokens.onSurface,
          });
        }
      }
      if (hasSettled) {
        const sPos = simplification.netSettledInCycle > 0;
        reconLines.push({
          label: 'Recorded settlements',
          sign: sPos ? '+' : '−',
          amount: Math.abs(simplification.netSettledInCycle),
          color: tokens.onSurface,
        });
      }
    }

    const upiEnabled =
      currency === '₹' &&
      toPaise(netBalance) > 0 &&
      Boolean(theme?.myUpiId && isValidUpiId(theme.myUpiId));
    let qrMatrix: boolean[][] | null = null;
    if (upiEnabled && theme?.myUpiId) {
      try {
        const uri = buildUpiPayUri({
          pa: theme.myUpiId,
          pn: theme.myDisplayName || 'expend',
          am: netBalance,
          tn: `expend ${friend.name}`,
        });
        qrMatrix = encodeQrMatrix(uri);
      } catch {
        qrMatrix = null;
      }
    }

    const width = 640;
    const scale = 2;
    const outerPad = 18;
    const padX = 48;
    const topBarH = 74;
    const heroH = 112;
    const perfGap = 36;
    const rowH = 58;
    const rowsBlockH =
      (items.length > 0 ? items.length * rowH : 62) + (extraCount > 0 ? 32 : 0);
    const reconBlockH =
      reconLines.length > 0 ? 28 + reconLines.length * 28 + 42 : 0;
    const upiBlockH = qrMatrix ? 118 : 0;
    const footerH = 62;
    const height =
      outerPad + topBarH + heroH + perfGap + rowsBlockH + reconBlockH + upiBlockH + footerH + outerPad;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);

    // Quiet tonal outer backdrop
    ctx.fillStyle = tokens.surfaceDim;
    ctx.fillRect(0, 0, width, height);

    // Single elevated matte editorial card
    drawRoundedRect(
      ctx,
      outerPad,
      outerPad,
      width - outerPad * 2,
      height - outerPad * 2,
      30,
    );
    ctx.fillStyle = chrome.cardBg;
    ctx.fill();
    ctx.strokeStyle = chrome.cardRim;
    ctx.lineWidth = 1;
    ctx.stroke();

    // 1. Brand Bar
    const topY = outerPad + 24;
    drawExpendEmblem(ctx, padX, topY, 26, tokens, mode);
    ctx.textAlign = 'left';
    ctx.fillStyle = tokens.onSurface;
    ctx.font = '800 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('expend', padX + 36, topY + 18.5);

    ctx.textAlign = 'right';
    ctx.fillStyle = chrome.subtleText;
    ctx.font = '500 12px "Inter", system-ui, sans-serif';
    ctx.fillText(formatReceiptDate(), width - padX, topY + 17.5);

    // 2. Open Editorial Hero Summary (no heavy nested inner card)
    const heroY = outerPad + topBarH;
    const avatarStyle = getFriendAvatarStyle(friend.colorToken, mode);
    const isSettled = Math.abs(netBalance) < 0.005;
    const isCollect = netBalance > 0;
    const accentFg = isSettled
      ? tokens.onSurface
      : isCollect
        ? tokens.collectFg
        : tokens.oweFg;

    drawMonogramCircle(
      ctx,
      padX + 20,
      heroY + 46,
      20,
      (friend.name.charAt(0) || 'F').toUpperCase(),
      avatarStyle.background,
      avatarStyle.color,
      17,
    );

    const statusEyebrow =
      allItems.length === 0 && hasCarried
        ? 'Remaining after settlement'
        : `${allItems.length} ${allItems.length === 1 ? 'entry' : 'entries'} in cycle`;
    const statusHeadline = isSettled
      ? `All square`
      : isCollect
        ? `${friend.name} owes you`
        : `You owe ${friend.name}`;

    ctx.textAlign = 'left';
    ctx.fillStyle = chrome.subtleText;
    ctx.font = '500 12.5px "Inter", system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, statusEyebrow, width - padX * 2 - 230),
      padX + 54,
      heroY + 34,
    );

    ctx.fillStyle = tokens.onSurface;
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, statusHeadline, width - padX * 2 - 230),
      padX + 54,
      heroY + 62,
    );

    drawCoupledAmountRight(
      ctx,
      '',
      currency,
      splitFormattedCurrency(netBalance, currency),
      width - padX,
      heroY + 62,
      accentFg,
      42,
      800,
    );

    // Subtle receipt notch + dashed perforation divider
    const perfY = heroY + heroH;
    drawHairline(ctx, padX, width - padX, perfY, chrome.perfLine, true);

    // 3. Generous Itemized Ledger Lines
    let y = perfY + perfGap;

    if (items.length === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = chrome.subtleText;
      ctx.font = '500 14px "Inter", system-ui, sans-serif';
      ctx.fillText(
        isSettled
          ? 'All settled — no open entries.'
          : hasCarried
            ? 'No new entries after previous settlement.'
            : 'All settled — no open entries.',
        width / 2,
        y + 26,
      );
      y += 62;
    } else {
      items.forEach((item, idx) => {
        if (idx > 0) {
          drawHairline(ctx, padX, width - padX, y, chrome.hairline, false);
        }

        const signedPositive = item.delta >= 0;
        const when = formatRelativeDateLabel(item.dateISO);
        const who =
          item.kind === 'settlement'
            ? 'Settlement'
            : item.expenseType === 'friend_paid'
              ? `${friend.name} paid`
              : 'You paid';

        ctx.textAlign = 'left';
        ctx.fillStyle = tokens.onSurface;
        ctx.font = '600 15px "Inter", system-ui, sans-serif';
        ctx.fillText(truncateText(ctx, item.title, width - padX * 2 - 140), padX, y + 24);

        ctx.fillStyle = chrome.subtleText;
        ctx.font = '500 12px "Inter", system-ui, sans-serif';
        ctx.fillText(`${when} · ${who}`, padX, y + 43);

        drawCoupledAmountRight(
          ctx,
          signedPositive ? '+' : '−',
          currency,
          splitFormattedCurrency(item.delta, currency),
          width - padX,
          y + 34,
          signedPositive ? tokens.collectFg : tokens.oweFg,
          16.5,
          700,
        );

        y += rowH;
      });

      if (extraCount > 0) {
        ctx.textAlign = 'left';
        ctx.fillStyle = chrome.subtleText;
        ctx.font = '500 12px "Inter", system-ui, sans-serif';
        ctx.fillText(`+${extraCount} earlier ${extraCount === 1 ? 'entry' : 'entries'} included in net balance`, padX, y + 18);
        y += 32;
      }
    }

    // 4. Complete Reconciliation Breakdown (mutual offsets + partial settlements)
    if (reconLines.length > 0) {
      y += 10;
      drawHairline(ctx, padX, width - padX, y, chrome.hairline, false);
      y += 22;

      for (const line of reconLines) {
        ctx.textAlign = 'left';
        ctx.fillStyle = chrome.subtleText;
        ctx.font = '500 12.5px "Inter", system-ui, sans-serif';
        ctx.fillText(line.label, padX, y + 6);

        drawCoupledAmountRight(
          ctx,
          line.sign,
          currency,
          splitFormattedCurrency(line.amount, currency),
          width - padX,
          y + 6,
          line.color,
          13.5,
          600,
        );
        y += 28;
      }

      drawHairline(ctx, padX, width - padX, y - 4, chrome.hairline, false);
      y += 22;
      ctx.textAlign = 'left';
      ctx.fillStyle = tokens.onSurface;
      ctx.font = '700 13.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Net balance', padX, y);
      drawCoupledAmountRight(
        ctx,
        '',
        currency,
        splitFormattedCurrency(netBalance, currency),
        width - padX,
        y + 1,
        accentFg,
        16,
        800,
      );
      y += 14;
    }

    // 4b. Scannable UPI QR Block (only when INR & friend owes you & myUpiId is set)
    if (qrMatrix && theme?.myUpiId) {
      const boxY = height - outerPad - footerH - 102;
      drawRoundedRect(ctx, padX, boxY, width - padX * 2, 90, 20);
      ctx.fillStyle = mode === 'dark' ? tokens.surfaceContainerHigh : tokens.surfaceContainerLow;
      ctx.fill();

      const qrBoxSize = 72;
      const qrX = width - padX - qrBoxSize - 10;
      const qrY = boxY + 9;
      drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 10);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      const n = qrMatrix.length;
      const quiet = 6;
      const cell = (qrBoxSize - quiet * 2) / n;
      ctx.fillStyle = '#0B0B0D';
      for (let r = 0; r < n; r += 1) {
        for (let c = 0; c < n; c += 1) {
          if (qrMatrix[r][c]) {
            ctx.fillRect(qrX + quiet + c * cell, qrY + quiet + r * cell, cell + 0.15, cell + 0.15);
          }
        }
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = tokens.onSurface;
      ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`Scan to pay ${formatCurrency(netBalance, currency)}`, padX + 18, boxY + 38);
      ctx.fillStyle = chrome.subtleText;
      ctx.font = '500 12px "Inter", system-ui, sans-serif';
      ctx.fillText(
        truncateText(ctx, `UPI · ${normalizeUpiId(theme.myUpiId)}`, width - padX * 2 - qrBoxSize - 42),
        padX + 18,
        boxY + 59,
      );
    }

    // 5. Quiet Editorial Sign-off Footer
    const footerLineY = height - outerPad - 42;
    drawHairline(ctx, padX, width - padX, footerLineY, chrome.hairline, false);

    ctx.textAlign = 'center';
    ctx.fillStyle = chrome.footerColor;
    ctx.font = '500 11.5px "Inter", system-ui, sans-serif';
    ctx.fillText('expend · Personal spend & friend tabs', width / 2, footerLineY + 25);

    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl && dataUrl.startsWith('data:image/png;base64,') ? dataUrl : null;
  } catch {
    return null;
  }
}

/**
 * Editorial Minimal v2 PNG receipt card for Group Settle-Up simplification transfers.
 */
export function renderCircleReceiptPngBase64(
  plan: CircleSimplificationPlan,
  currency: CurrencySymbol,
  theme?: ReceiptThemeOptions,
): string | null {
  if (typeof document === 'undefined') return null;

  try {
    const { mode, tokens } = resolveReceiptTheme(theme);
    const chrome = getReceiptChrome(tokens, mode);
    const transfers = plan.simplifiedTransfers.slice(0, 10);
    const extraTransfers = Math.max(0, plan.simplifiedTransfers.length - transfers.length);
    const colorMap = new Map<string, string>();
    for (const pos of plan.netPositions) {
      if (pos.colorToken) colorMap.set(pos.id, pos.colorToken);
    }

    const width = 640;
    const scale = 2;
    const outerPad = 18;
    const padX = 48;
    const topBarH = 74;
    const heroH = 98;
    const perfGap = 32;
    const rowH = 62;
    const rowsBlockH = Math.max(1, transfers.length) * rowH + (extraTransfers > 0 ? 30 : 0);
    const footerH = 62;
    const height =
      outerPad + topBarH + heroH + perfGap + rowsBlockH + footerH + outerPad;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);

    ctx.fillStyle = tokens.surfaceDim;
    ctx.fillRect(0, 0, width, height);

    // Single elevated matte editorial card
    drawRoundedRect(
      ctx,
      outerPad,
      outerPad,
      width - outerPad * 2,
      height - outerPad * 2,
      30,
    );
    ctx.fillStyle = chrome.cardBg;
    ctx.fill();
    ctx.strokeStyle = chrome.cardRim;
    ctx.lineWidth = 1;
    ctx.stroke();

    // 1. Brand Bar
    const topY = outerPad + 24;
    drawExpendEmblem(ctx, padX, topY, 26, tokens, mode);
    ctx.textAlign = 'left';
    ctx.fillStyle = tokens.onSurface;
    ctx.font = '800 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('expend', padX + 36, topY + 18.5);

    ctx.textAlign = 'right';
    ctx.fillStyle = chrome.subtleText;
    ctx.font = '500 12px "Inter", system-ui, sans-serif';
    ctx.fillText(formatReceiptDate(), width - padX, topY + 17.5);

    // 2. Open Group Hero Summary
    const heroY = outerPad + topBarH;
    ctx.textAlign = 'left';
    ctx.fillStyle = chrome.subtleText;
    ctx.font = '500 12.5px "Inter", system-ui, sans-serif';
    ctx.fillText('Group settle-up', padX, heroY + 26);

    ctx.fillStyle = tokens.onSurface;
    ctx.font = '800 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      plan.paymentsSaved > 0
        ? `${plan.transfersBefore} tabs → ${plan.transfersAfter} ${plan.transfersAfter === 1 ? 'payment' : 'payments'}`
        : `${plan.transfersAfter} direct ${plan.transfersAfter === 1 ? 'payment' : 'payments'}`,
      padX,
      heroY + 60,
    );

    if (plan.paymentsSaved > 0) {
      const badgeLabel = `Saves ${plan.paymentsSaved}`;
      ctx.font = '700 12px "Inter", system-ui, sans-serif';
      const badgeW = ctx.measureText(badgeLabel).width + 24;
      drawRoundedRect(ctx, width - padX - badgeW, heroY + 34, badgeW, 30, 15);
      ctx.fillStyle = tokens.primaryContainer;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = tokens.onPrimaryContainer;
      ctx.fillText(badgeLabel, width - padX - badgeW / 2, heroY + 53);
    }

    // Dashed perforation rule
    const perfY = heroY + heroH;
    drawHairline(ctx, padX, width - padX, perfY, chrome.perfLine, true);

    // 3. Transfers List with Paired Monograms & Semantic Involvement Color
    let y = perfY + perfGap;
    if (transfers.length === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = chrome.subtleText;
      ctx.font = '500 14px "Inter", system-ui, sans-serif';
      ctx.fillText('Everyone is square.', width / 2, y + 28);
    } else {
      transfers.forEach((tr, idx) => {
        if (idx > 0) {
          drawHairline(ctx, padX, width - padX, y, chrome.hairline, false);
        }

        const fromBg =
          tr.fromId === 'me'
            ? tokens.primaryContainer
            : getFriendAvatarStyle(colorMap.get(tr.fromId) ?? 'slate', mode).background;
        const fromFg =
          tr.fromId === 'me'
            ? tokens.onPrimaryContainer
            : getFriendAvatarStyle(colorMap.get(tr.fromId) ?? 'slate', mode).color;
        const toBg =
          tr.toId === 'me'
            ? tokens.primaryContainer
            : getFriendAvatarStyle(colorMap.get(tr.toId) ?? 'slate', mode).background;
        const toFg =
          tr.toId === 'me'
            ? tokens.onPrimaryContainer
            : getFriendAvatarStyle(colorMap.get(tr.toId) ?? 'slate', mode).color;

        const fromInit = tr.fromId === 'me' ? 'Y' : (tr.fromName.charAt(0) || '?').toUpperCase();
        const toInit = tr.toId === 'me' ? 'Y' : (tr.toName.charAt(0) || '?').toUpperCase();

        drawMonogramCircle(ctx, padX + 14, y + 31, 14, fromInit, fromBg, fromFg, 12);
        drawMonogramCircle(ctx, padX + 34, y + 31, 14, toInit, toBg, toFg, 12, chrome.cardBg);

        ctx.textAlign = 'left';
        ctx.fillStyle = tokens.onSurface;
        ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(
          truncateText(ctx, `${tr.fromName}  →  ${tr.toName}`, width - padX * 2 - 190),
          padX + 60,
          y + 25,
        );

        ctx.fillStyle = chrome.subtleText;
        ctx.font = '500 12px "Inter", system-ui, sans-serif';
        ctx.fillText(
          truncateText(ctx, tr.explanation, width - padX * 2 - 190),
          padX + 60,
          y + 44,
        );

        const amtColor = tr.involvesMe
          ? tr.toId === 'me'
            ? tokens.collectFg
            : tokens.oweFg
          : tokens.onSurface;

        drawCoupledAmountRight(
          ctx,
          '',
          currency,
          splitFormattedCurrency(tr.amount, currency),
          width - padX,
          y + 36,
          amtColor,
          18,
          800,
        );

        y += rowH;
      });

      if (extraTransfers > 0) {
        ctx.textAlign = 'left';
        ctx.fillStyle = chrome.subtleText;
        ctx.font = '500 12px "Inter", system-ui, sans-serif';
        ctx.fillText(`+${extraTransfers} additional transfers in full plan`, padX, y + 18);
      }
    }

    // 4. Footer
    const footerLineY = height - outerPad - 42;
    drawHairline(ctx, padX, width - padX, footerLineY, chrome.hairline, false);
    ctx.textAlign = 'center';
    ctx.fillStyle = chrome.footerColor;
    ctx.font = '500 11.5px "Inter", system-ui, sans-serif';
    ctx.fillText('expend · Exact balances preserved', width / 2, footerLineY + 25);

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
