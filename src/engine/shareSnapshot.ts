import type {
  CircleSimplificationPlan,
  CurrencySymbol,
  FriendLedger,
} from '../types/ledger';
import { toPaise } from './currency';
import { getOpenCycleItems } from './ledger';
import { isValidUpiId, normalizeUpiId } from './upi';

export const SNAPSHOT_HOST_URL = 'https://expend-ef2a8.web.app/r.html';

export interface SnapshotLineItem {
  t: string; // title
  d: string; // dateISO
  a: number; // signed delta (friend) or amount (group)
}

export interface SnapshotTransferItem {
  f: string; // fromName
  to: string; // toName
  a: number; // amount
  ex: string; // explanation
}

export interface ShareSnapshotPayload {
  v: 1;
  k: 'friend' | 'group';
  n: string; // friend or group name
  c: CurrencySymbol;
  g: string; // generatedAt ISO date/time
  net: number; // >0 friend owes sender; <0 sender owes friend
  // Optional carryover transparency
  car?: number;
  pr?: number;
  ld?: number;
  ln?: string | null;
  go?: number; // grossOwedToMe
  gi?: number; // grossIOwe
  mo?: number; // mutualOffset
  // Optional itemized items / transfers
  it?: SnapshotLineItem[];
  tr?: SnapshotTransferItem[];
  tb?: number; // transfersBefore
  ta?: number; // transfersAfter
  // Optional UPI handle strictly when friend owes sender in INR
  u?: string;
  pn?: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/** Deterministic 32-bit FNV-1a checksum encoded as 8 hex chars (sync, zero deps, offline-safe). */
export function computeSnapshotChecksum(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    await writer.write(input as BufferSource);
    await writer.close();
    const out = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

async function inflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    await writer.write(input as BufferSource);
    await writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

export function buildFriendSnapshotPayload(
  ledger: FriendLedger,
  currency: CurrencySymbol,
  opts?: { myUpiId?: string; myDisplayName?: string },
): ShareSnapshotPayload {
  const s = ledger.simplification;
  const openItems = getOpenCycleItems(ledger).slice(-25);
  const includeUpi =
    currency === '₹' &&
    toPaise(ledger.netBalance) > 0 &&
    Boolean(opts?.myUpiId && isValidUpiId(opts.myUpiId));

  return {
    v: 1,
    k: 'friend',
    n: ledger.friend.name.slice(0, 48),
    c: currency,
    g: new Date().toISOString().slice(0, 16),
    net: ledger.netBalance,
    ...(toPaise(s.carriedFromPrevSettlement) !== 0
      ? {
          car: s.carriedFromPrevSettlement,
          pr: s.priorBeforeLastSettlement,
          ld: s.lastSettlementDelta,
          ln: s.lastSettlementNote,
        }
      : {}),
    go: s.grossOwedToMe,
    gi: s.grossIOwe,
    mo: s.mutualOffset,
    it: openItems.map((it) => ({
      t: it.title.slice(0, 48),
      d: it.dateISO,
      a: it.delta,
    })),
    ...(includeUpi && opts?.myUpiId
      ? {
          u: normalizeUpiId(opts.myUpiId),
          pn: (opts.myDisplayName?.trim() || 'expend').slice(0, 40),
        }
      : {}),
  };
}

export function buildGroupSnapshotPayload(
  plan: CircleSimplificationPlan,
  currency: CurrencySymbol,
  groupName = 'Group settle-up',
): ShareSnapshotPayload {
  return {
    v: 1,
    k: 'group',
    n: groupName.slice(0, 48),
    c: currency,
    g: new Date().toISOString().slice(0, 16),
    net: 0,
    tb: plan.transfersBefore,
    ta: plan.transfersAfter,
    tr: plan.simplifiedTransfers.slice(0, 30).map((t) => ({
      f: t.fromName.slice(0, 28),
      to: t.toName.slice(0, 28),
      a: t.amount,
      ex: t.explanation.slice(0, 44),
    })),
  };
}

/**
 * Generates a zero-server, privacy-preserving share URL carrying only the compressed
 * itemized summary inside the URL hash fragment (never sent to any backend server).
 */
export async function createShareSnapshotUrl(
  payload: ShareSnapshotPayload,
  baseUrl = SNAPSHOT_HOST_URL,
): Promise<string> {
  const json = JSON.stringify(payload);
  const rawBytes = new TextEncoder().encode(json);
  const deflated = await deflateBytes(rawBytes);
  const mode = deflated && deflated.length < rawBytes.length ? 'd' : 'j';
  const body = bytesToBase64Url(mode === 'd' && deflated ? deflated : rawBytes);
  const checksum = computeSnapshotChecksum(json);
  return `${baseUrl}#v1.${mode}.${body}.${checksum}`;
}

export async function decodeShareSnapshotHash(hash: string): Promise<ShareSnapshotPayload | null> {
  const clean = hash.replace(/^#/, '').trim();
  const parts = clean.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  const [, mode, body, expectedChk] = parts;
  if (mode !== 'd' && mode !== 'j') return null;

  try {
    const bytes = base64UrlToBytes(body);
    const decodedBytes = mode === 'd' ? await inflateBytes(bytes) : bytes;
    if (!decodedBytes) return null;
    const json = new TextDecoder().decode(decodedBytes);
    if (computeSnapshotChecksum(json) !== expectedChk) return null;
    const parsed = JSON.parse(json) as ShareSnapshotPayload;
    if (!parsed || parsed.v !== 1 || (parsed.k !== 'friend' && parsed.k !== 'group')) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
