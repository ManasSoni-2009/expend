import type {
  CircleSimplificationPlan,
  CurrencySymbol,
  FriendLedger,
} from '../types/ledger';
import { formatCurrency } from './currency';
import { formatRelativeDateLabel, getOpenCycleItems } from './ledger';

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
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, size * 0.28);
  ctx.fillStyle = '#0B0F0C';
  ctx.fill();

  const scale = size / 512;
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.beginPath();
  ctx.arc(256, 256, 212, 0, Math.PI * 2);
  ctx.fillStyle = '#142118';
  ctx.fill();

  // Upper Electric Sage arch + horizontal bridge
  ctx.beginPath();
  ctx.moveTo(142, 222);
  ctx.bezierCurveTo(152, 154, 200, 120, 258, 120);
  ctx.bezierCurveTo(326, 120, 370, 166, 370, 232);
  ctx.bezierCurveTo(370, 248, 358, 258, 342, 258);
  ctx.lineTo(226, 258);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 60;
  ctx.strokeStyle = '#B8F296';
  ctx.stroke();

  // Lower Mint crescent sweep
  ctx.beginPath();
  ctx.moveTo(144, 294);
  ctx.bezierCurveTo(156, 354, 202, 392, 264, 392);
  ctx.bezierCurveTo(306, 392, 338, 376, 358, 352);
  ctx.lineCap = 'round';
  ctx.lineWidth = 60;
  ctx.strokeStyle = '#6CE4AF';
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
 * Renders a crisp high-DPI PNG settlement math breakdown card for a single friend.
 */
export function renderFriendReceiptPngBase64(
  ledger: FriendLedger,
  currency: CurrencySymbol,
): string | null {
  if (typeof document === 'undefined') return null;

  const items = getOpenCycleItems(ledger).slice(-14);
  const { friend, netBalance, simplification } = ledger;
  const hasMutualSummary =
    Math.abs(netBalance) >= 0.01 &&
    (simplification.mutualOffset > 0 || simplification.netSettledInCycle !== 0);

  try {
    const width = 760;
  const scale = 2;
  const padX = 44;
  const headerH = 152;
  const rowH = 62;
  const rowsBlockH = items.length > 0 ? items.length * rowH + 20 : 72;
  const mathBoxH = hasMutualSummary ? 148 : 0;
  const bannerH = 88;
  const footerH = 64;
  const height = headerH + rowsBlockH + mathBoxH + bannerH + footerH + 36;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);

  // Warm Ceramic outer backdrop
  ctx.fillStyle = '#F3F2F6';
  ctx.fillRect(0, 0, width, height);

  // Inner crisp white receipt card
  drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E6E5EC';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Header brand + date
  drawExpendEmblem(ctx, padX, 46, 46);

  ctx.fillStyle = '#111114';
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('expend', padX + 58, 66);

  ctx.fillStyle = '#6A6A76';
  ctx.font = '500 13px "Inter", system-ui, sans-serif';
  ctx.fillText('Settlement math breakdown', padX + 58, 86);

  const todayStr = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6A6A76';
  ctx.font = '500 13px "Inter", system-ui, sans-serif';
  ctx.fillText(todayStr, width - padX, 74);

  // Counterparty title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111114';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    truncateText(ctx, `You & ${friend.name}`, width - padX * 2),
    padX,
    136,
  );

  // Hairline divider
  let y = headerH;
  ctx.strokeStyle = '#ECEBF1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 18;

  if (items.length === 0) {
    ctx.fillStyle = '#6A6A76';
    ctx.font = '500 15px "Inter", system-ui, sans-serif';
    ctx.fillText('No pending entries in the current cycle.', padX, y + 32);
    y += 72;
  } else {
    for (const item of items) {
      const signedPositive = item.delta >= 0;
      const amtText = `${signedPositive ? '+' : '−'}${formatCurrency(Math.abs(item.delta), currency)}`;

      // Title
      ctx.textAlign = 'left';
      ctx.fillStyle = '#111114';
      ctx.font = '600 16px "Inter", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, item.title, width - padX * 2 - 150), padX, y + 22);

      // Date + context subtitle
      const ctxSub =
        item.kind === 'settlement'
          ? `${formatRelativeDateLabel(item.dateISO)} · Settlement`
          : item.expenseType === 'friend_paid'
            ? `${formatRelativeDateLabel(item.dateISO)} · ${friend.name} paid`
            : `${formatRelativeDateLabel(item.dateISO)} · You paid`;
      ctx.fillStyle = '#737380';
      ctx.font = '500 13px "Inter", system-ui, sans-serif';
      ctx.fillText(ctxSub, padX, y + 43);

      // Right-aligned tabular signed delta
      ctx.textAlign = 'right';
      ctx.fillStyle = signedPositive ? '#158056' : '#C83E32';
      ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(amtText, width - padX, y + 32);

      y += rowH;
    }
  }

  // Math Subtotal Box (when mutual offsets / partial settlements exist)
  if (hasMutualSummary) {
    y += 6;
    drawRoundedRect(ctx, padX, y, width - padX * 2, 122, 18);
    ctx.fillStyle = '#F5F4F8';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#4A4A55';
    ctx.font = '500 14px "Inter", system-ui, sans-serif';
    ctx.fillText(`${friend.name} owes you`, padX + 18, y + 30);
    ctx.fillText(`You owe ${friend.name}`, padX + 18, y + 58);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#158056';
    ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`+${formatCurrency(simplification.grossOwedToMe, currency)}`, width - padX - 18, y + 30);

    ctx.fillStyle = '#C83E32';
    ctx.fillText(`−${formatCurrency(simplification.grossIOwe, currency)}`, width - padX - 18, y + 58);

    ctx.strokeStyle = '#E0DFEA';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(padX + 18, y + 76);
    ctx.lineTo(width - padX - 18, y + 76);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#111114';
    ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      simplification.netSettledInCycle !== 0 ? 'Net balance (after partial)' : 'Net balance after offset',
      padX + 18,
      y + 104,
    );

    ctx.textAlign = 'right';
    ctx.fillText(formatCurrency(Math.abs(netBalance), currency), width - padX - 18, y + 104);

    y += 142;
  }

  // Bottom Final Summary Pill Banner
  y += 8;
  const isSettled = Math.abs(netBalance) < 0.005;
  const isCollect = netBalance > 0;
  drawRoundedRect(ctx, padX, y, width - padX * 2, 68, 20);
  ctx.fillStyle = isSettled ? '#EDF1EE' : isCollect ? '#E7F7F0' : '#FDECEB';
  ctx.fill();

  const summaryTitle = isSettled
    ? `All settled with ${friend.name}`
    : isCollect
      ? `${friend.name} owes you`
      : `You owe ${friend.name}`;

  ctx.textAlign = 'left';
  ctx.fillStyle = isSettled ? '#111114' : isCollect ? '#0F5F40' : '#A62D23';
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(summaryTitle, padX + 20, y + 41);

  ctx.textAlign = 'right';
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(formatCurrency(Math.abs(netBalance), currency), width - padX - 20, y + 42);

  // Subtle brand footer
  y += 96;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8C8C98';
  ctx.font = '500 12px "Inter", system-ui, sans-serif';
  ctx.fillText('Generated by expend · Personal spend & friend tabs, simplified', width / 2, y);

    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl && dataUrl.startsWith('data:image/png;base64,') ? dataUrl : null;
  } catch {
    return null;
  }
}

/**
 * Renders a crisp high-DPI PNG receipt card for Group Simplification transfers.
 */
export function renderCircleReceiptPngBase64(
  plan: CircleSimplificationPlan,
  currency: CurrencySymbol,
): string | null {
  if (typeof document === 'undefined') return null;

  try {
    const transfers = plan.simplifiedTransfers.slice(0, 12);
  const width = 760;
  const scale = 2;
  const padX = 44;
  const headerH = 152;
  const rowH = 64;
  const rowsH = Math.max(1, transfers.length) * rowH + 20;
  const footerH = 92;
  const height = headerH + rowsH + footerH + 32;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);

  ctx.fillStyle = '#F3F2F6';
  ctx.fillRect(0, 0, width, height);

  drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E6E5EC';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawExpendEmblem(ctx, padX, 46, 46);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111114';
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('expend', padX + 58, 66);

  ctx.fillStyle = '#6A6A76';
  ctx.font = '500 13px "Inter", system-ui, sans-serif';
  ctx.fillText('Group settle-up plan', padX + 58, 86);

  ctx.fillStyle = '#111114';
  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    plan.paymentsSaved > 0
      ? `${plan.transfersBefore} tabs → ${plan.transfersAfter} payments`
      : `${plan.transfersAfter} direct payments`,
    padX,
    134,
  );

  let y = headerH;
  ctx.strokeStyle = '#ECEBF1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 18;
  for (const tr of transfers) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#111114';
    ctx.font = '700 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, `${tr.fromName}  →  ${tr.toName}`, width - padX * 2 - 130),
      padX,
      y + 24,
    );

    ctx.fillStyle = '#737380';
    ctx.font = '500 13px "Inter", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, tr.explanation, width - padX * 2 - 130), padX, y + 45);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#158056';
    ctx.font = '800 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(formatCurrency(tr.amount, currency), width - padX, y + 34);
    y += rowH;
  }

  y += 28;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8C8C98';
  ctx.font = '500 12px "Inter", system-ui, sans-serif';
  ctx.fillText('Generated by expend · Group simplification preserves net balances', width / 2, y);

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
