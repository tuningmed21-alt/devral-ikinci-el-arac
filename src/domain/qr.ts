/**
 * 12 — Saf TypeScript ISO/IEC 18004 QR Code Model 2 üreticisi (Sürüm 1–6, ECC-M, Byte modu).
 * Harici kütüphane veya dış servis kullanmadan gerçek taranabilir QR matrisi üretir.
 */

type VersionSpec = {
  version: number;
  size: number;
  dataCodewords: number;
  eccPerBlock: number;
  blocks: number;
  align: number[];
};

// Error Correction Level M (15% recovery), Versions 1..6 (byte mode max ~106 UTF-8 bytes)
const VERSIONS: VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 16, eccPerBlock: 10, blocks: 1, align: [] },
  { version: 2, size: 25, dataCodewords: 28, eccPerBlock: 16, blocks: 1, align: [6, 18] },
  { version: 3, size: 29, dataCodewords: 44, eccPerBlock: 26, blocks: 1, align: [6, 22] },
  { version: 4, size: 33, dataCodewords: 64, eccPerBlock: 18, blocks: 2, align: [6, 26] },
  { version: 5, size: 37, dataCodewords: 86, eccPerBlock: 24, blocks: 2, align: [6, 30] },
  { version: 6, size: 41, dataCodewords: 108, eccPerBlock: 16, blocks: 4, align: [6, 34] },
];

// GF(256) with primitive polynomial 0x11D
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a]! + LOG[b]!]!;
}

function rsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j] = (next[j] ?? 0) ^ poly[j]!;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j]!, root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, eccLen: number): Uint8Array {
  const gen = rsGenerator(eccLen);
  const rem = new Uint8Array(eccLen);
  for (const byte of data) {
    const factor = byte ^ rem[0]!;
    rem.copyWithin(0, 1);
    rem[eccLen - 1] = 0;
    for (let i = 0; i < eccLen; i++) {
      rem[i] = (rem[i] ?? 0) ^ gfMul(gen[i + 1]!, factor);
    }
  }
  return rem;
}

function encodeBits(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const push = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  // Mode indicator 0100 (Byte), 8-bit length (for V1..V9)
  push(0b0100, 4);
  push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const capBits = spec.dataCodewords * 8;
  const term = Math.min(4, capBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const pad = [0xec, 0x11];
  let pi = 0;
  while (bits.length < capBits) {
    push(pad[pi % 2]!, 8);
    pi++;
  }
  const out = new Uint8Array(spec.dataCodewords);
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j]!;
    out[i] = v;
  }
  return out;
}

function interleaveBlocks(data: Uint8Array, spec: VersionSpec): Uint8Array {
  const blockSize = Math.floor(spec.dataCodewords / spec.blocks);
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = data.subarray(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    eccBlocks.push(rsRemainder(slice, spec.eccPerBlock));
  }
  const out: number[] = [];
  for (let i = 0; i < blockSize; i++) for (const blk of dataBlocks) out.push(blk[i]!);
  for (let i = 0; i < spec.eccPerBlock; i++) for (const blk of eccBlocks) out.push(blk[i]!);
  return new Uint8Array(out);
}

// Precomputed 15-bit format strings for ECC Level M (00) + mask 0..7 (already XORed with 0x5412)
const FORMAT_M = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0];

export type QrMatrix = { size: number; modules: boolean[][] };

/** Verilen URL/metin için taranabilir QR matrisi üretir. */
export function generateQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSIONS.find((v) => bytes.length + 2 <= v.dataCodewords);
  if (!spec) throw new Error('QR içeriği çok uzun.');

  const size = spec.size;
  const grid: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFn = (r: number, c: number, v: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r]![c] = v;
    reserved[r]![c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFn(r, c, inOuter && (border || center));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  for (const r0 of spec.align) {
    for (const c0 of spec.align) {
      if (reserved[r0]![c0]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFn(r0 + dr, c0 + dc, dist !== 1);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Dark module + reserve format info areas
  setFn(size - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8]![i]) reserved[8]![i] = true;
    if (!reserved[i]![8]) reserved[i]![8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8]![size - 1 - i] = true;
    reserved[size - 1 - i]![8] = true;
  }

  // Place interleaved codewords
  const codewords = interleaveBlocks(encodeBits(bytes, spec), spec);
  let bitIdx = 0;
  let up = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = up ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (reserved[r]![c]) continue;
        const byteIndex = bitIdx >>> 3;
        const bitOffset = 7 - (bitIdx & 7);
        const val = byteIndex < codewords.length ? Boolean((codewords[byteIndex]! >>> bitOffset) & 1) : false;
        grid[r]![c] = val;
        bitIdx++;
      }
    }
    up = !up;
  }

  // Apply Mask 0 ((r + c) % 2 === 0) — simple, deterministic, high contrast
  const maskId = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r]![c] && (r + c) % 2 === 0) {
        grid[r]![c] = !grid[r]![c];
      }
    }
  }

  // Write format bits
  const fmt = FORMAT_M[maskId]!;
  const fBit = (i: number) => Boolean((fmt >>> i) & 1);
  for (let i = 0; i <= 5; i++) grid[8]![i] = fBit(14 - i);
  grid[8]![7] = fBit(8);
  grid[8]![8] = fBit(7);
  grid[7]![8] = fBit(6);
  for (let i = 9; i <= 14; i++) grid[14 - i]![8] = fBit(14 - i);

  for (let i = 0; i <= 7; i++) grid[size - 1 - i]![8] = fBit(14 - i);
  for (let i = 8; i <= 14; i++) grid[8]![size - 15 + i] = fBit(14 - i);

  return { size, modules: grid };
}
