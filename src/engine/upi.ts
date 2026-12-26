import { roundCurrency } from './currency';

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

export function isValidUpiId(raw: string): boolean {
  const clean = raw.trim();
  if (!clean) return false;
  return UPI_VPA_REGEX.test(clean);
}

export function normalizeUpiId(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Builds an NPCI-compliant upi://pay deep link for GPay, PhonePe, Paytm, BHIM, etc.
 */
export function buildUpiPayUri(params: {
  pa: string;
  pn: string;
  am?: number;
  tn?: string;
  cu?: 'INR';
  tr?: string;
}): string {
  const pa = normalizeUpiId(params.pa);
  if (!isValidUpiId(pa)) {
    throw new Error('Invalid UPI ID format');
  }
  const q = new URLSearchParams();
  q.set('pa', pa);
  q.set('pn', (params.pn.trim() || 'expend').slice(0, 60));
  if (typeof params.am === 'number' && Number.isFinite(params.am) && params.am > 0) {
    q.set('am', roundCurrency(params.am).toFixed(2));
  }
  q.set('cu', params.cu ?? 'INR');
  if (params.tn?.trim()) {
    q.set('tn', params.tn.trim().slice(0, 80));
  }
  if (params.tr?.trim()) {
    q.set('tr', params.tr.trim().slice(0, 35));
  }
  // URLSearchParams uses '+' for spaces; NPCI UPI scanners prefer '%20'
  return `upi://pay?${q.toString().replace(/\+/g, '%20')}`;
}

export function openUpiPaymentUri(upiUri: string): boolean {
  if (!upiUri.startsWith('upi://pay?')) return false;
  try {
    const bridge =
      typeof window !== 'undefined'
        ? (window.ExpendNativeBridge ?? window.TabNativeBridge)
        : undefined;
    if (bridge?.openUpiPayment) {
      bridge.openUpiPayment(upiUri);
      return true;
    }
    if (typeof window !== 'undefined') {
      window.location.href = upiUri;
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

// =====================================================================
// Pure-TS Zero-Dependency ISO-18004 QR Code Generator (Byte mode, ECC-M)
// Supports Versions 1..10 (up to 213 UTF-8 bytes — fits all UPI URIs).
// =====================================================================

// [version]: [totalDataCodewords, eccPerBlock, group1Blocks, group1Data, group2Blocks, group2Data]
const QR_V_INFO_M: Record<number, [number, number, number, number, number, number]> = {
  1: [16, 10, 1, 16, 0, 0],
  2: [28, 16, 1, 28, 0, 0],
  3: [44, 26, 1, 44, 0, 0],
  4: [64, 18, 2, 32, 0, 0],
  5: [86, 24, 2, 43, 0, 0],
  6: [108, 16, 4, 27, 0, 0],
  7: [124, 18, 4, 31, 0, 0],
  8: [154, 22, 2, 38, 2, 39],
  9: [182, 22, 3, 36, 2, 37],
  10: [216, 26, 4, 43, 1, 44],
};

const ALIGNMENT_COORDS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function polyMul(p: Uint8Array, q: Uint8Array): Uint8Array {
  const out = new Uint8Array(p.length + q.length - 1);
  for (let i = 0; i < p.length; i += 1) {
    for (let j = 0; j < q.length; j += 1) {
      out[i + j] ^= gfMul(p[i], q[j]);
    }
  }
  return out;
}

function computeGeneratorPoly(degree: number): Uint8Array {
  let g = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    g = new Uint8Array(polyMul(g, new Uint8Array([1, GF_EXP[i]])));
  }
  return g;
}

function computeReedSolomon(data: Uint8Array, eccLen: number): Uint8Array {
  const gen = computeGeneratorPoly(eccLen);
  const rem = new Uint8Array(eccLen);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[eccLen - 1] = 0;
    for (let j = 0; j < eccLen; j += 1) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function getFormatBits(maskPattern: number): number {
  // ECC Level M = 00
  const data = (0b00 << 3) | maskPattern;
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function getVersionBits(version: number): number {
  let rem = version << 12;
  const poly = 0b1111100100101;
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function pickVersion(byteLen: number): number {
  for (let v = 1; v <= 10; v += 1) {
    const countBits = v <= 9 ? 8 : 16;
    const capacityBits = QR_V_INFO_M[v][0] * 8;
    const neededBits = 4 + countBits + byteLen * 8;
    if (neededBits <= capacityBits) return v;
  }
  throw new Error('QR payload exceeds supported version 10 capacity');
}

function buildCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const [totalData, eccPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] = QR_V_INFO_M[version];
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };

  // Byte mode indicator 0100
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const capacityBits = totalData * 8;
  const termLen = Math.min(4, capacityBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalData);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i += 1) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) val = (val << 1) | bits[i * 8 + b];
    dataBytes[i] = val;
  }
  const padBytes = [0xec, 0x11];
  for (let i = byteCount; i < totalData; i += 1) {
    dataBytes[i] = padBytes[(i - byteCount) % 2];
  }

  // Split into RS blocks
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < g1Blocks; i += 1) {
    const blk = dataBytes.slice(offset, offset + g1Data);
    offset += g1Data;
    dataBlocks.push(blk);
    eccBlocks.push(computeReedSolomon(blk, eccPerBlock));
  }
  for (let i = 0; i < g2Blocks; i += 1) {
    const blk = dataBytes.slice(offset, offset + g2Data);
    offset += g2Data;
    dataBlocks.push(blk);
    eccBlocks.push(computeReedSolomon(blk, eccPerBlock));
  }

  const maxDataLen = Math.max(g1Data, g2Data);
  const out: number[] = [];
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of dataBlocks) {
      if (i < blk.length) out.push(blk[i]);
    }
  }
  for (let i = 0; i < eccPerBlock; i += 1) {
    for (const blk of eccBlocks) out.push(blk[i]);
  }
  return new Uint8Array(out);
}

function maskMatches(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function evaluatePenalty(mat: boolean[][]): number {
  const n = mat.length;
  let penalty = 0;

  // Rule 1: Runs of >=5 same color
  for (let r = 0; r < n; r += 1) {
    let run = 1;
    for (let c = 1; c < n; c += 1) {
      if (mat[r][c] === mat[r][c - 1]) run += 1;
      else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  for (let c = 0; c < n; c += 1) {
    let run = 1;
    for (let r = 1; r < n; r += 1) {
      if (mat[r][c] === mat[r - 1][c]) run += 1;
      else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }

  // Rule 2: 2x2 solid blocks
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = mat[r][c];
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule 4: Dark ratio balance
  let dark = 0;
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) if (mat[r][c]) dark += 1;
  }
  const pct = (dark * 100) / (n * n);
  penalty += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return penalty;
}

/**
 * Encodes UTF-8 text into a scannable ISO-18004 QR boolean matrix (true = dark module).
 */
export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const version = pickVersion(bytes.length);
  const size = 17 + version * 4;
  const codewords = buildCodewords(bytes, version);

  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFixed = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = dark;
    reserved[r][c] = true;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const isDark =
          dr >= 0 &&
          dr <= 6 &&
          dc >= 0 &&
          dc <= 6 &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFixed(top + dr, left + dc, isDark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  const coords = ALIGNMENT_COORDS[version] ?? [];
  for (const ar of coords) {
    for (const ac of coords) {
      if (reserved[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const isDark =
            Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setFixed(ar + dr, ac + dc, isDark);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  // Dark module
  setFixed(size - 8, 8, true);

  // Reserve format info slots
  for (let i = 0; i < 9; i += 1) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }

  // Version info for v7+
  if (version >= 7) {
    const vBits = getVersionBits(version);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFixed(r, c, dark);
      setFixed(c, r, dark);
    }
  }

  // Place data bits in zig-zag columns
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (reserved[row][c]) continue;
        let bit = false;
        if (bitIdx < totalBits) {
          bit = ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx += 1;
        }
        modules[row][c] = bit;
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and apply the lowest-penalty mask
  const applyFormat = (mat: boolean[][], mask: number) => {
    const fBits = getFormatBits(mask);
    for (let i = 0; i < 15; i += 1) {
      const dark = ((fBits >> i) & 1) === 1;
      // Vertical top-left / bottom-left
      if (i < 6) mat[i][8] = dark;
      else if (i < 8) mat[i + 1][8] = dark;
      else mat[size - 15 + i][8] = dark;
      // Horizontal top-right / top-left
      if (i < 8) mat[8][size - 1 - i] = dark;
      else if (i < 9) mat[8][15 - i] = dark;
      else mat[8][14 - i] = dark;
    }
  };

  let bestMat = modules;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (!reserved[r][c] && maskMatches(mask, r, c) ? !val : val)),
    );
    applyFormat(candidate, mask);
    const score = evaluatePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMat = candidate;
    }
  }

  return bestMat;
}
