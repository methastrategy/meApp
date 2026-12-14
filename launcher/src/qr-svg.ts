/**
 * Zero-dependency, 100% client-side ISO/IEC 18004 QR Code Pure-SVG generator.
 * Supports Byte mode (UTF-8) with Error Correction Level M across Versions 1–10
 * (up to 213 UTF-8 bytes — plenty for meApps product & install URLs).
 */

interface QrVersionSpec {
  version: number;
  size: number;
  ecPerBlock: number;
  group1Blocks: number;
  group1Data: number;
  group2Blocks: number;
  group2Data: number;
  alignment: number[];
}

// ISO/IEC 18004 Table 9 — Error Correction Level M (indicator 0b00)
const VERSION_SPECS: QrVersionSpec[] = [
  { version: 1, size: 21, ecPerBlock: 10, group1Blocks: 1, group1Data: 16, group2Blocks: 0, group2Data: 0, alignment: [] },
  { version: 2, size: 25, ecPerBlock: 16, group1Blocks: 1, group1Data: 28, group2Blocks: 0, group2Data: 0, alignment: [6, 18] },
  { version: 3, size: 29, ecPerBlock: 26, group1Blocks: 1, group1Data: 44, group2Blocks: 0, group2Data: 0, alignment: [6, 22] },
  { version: 4, size: 33, ecPerBlock: 18, group1Blocks: 2, group1Data: 32, group2Blocks: 0, group2Data: 0, alignment: [6, 26] },
  { version: 5, size: 37, ecPerBlock: 24, group1Blocks: 2, group1Data: 43, group2Blocks: 0, group2Data: 0, alignment: [6, 30] },
  { version: 6, size: 41, ecPerBlock: 16, group1Blocks: 4, group1Data: 27, group2Blocks: 0, group2Data: 0, alignment: [6, 34] },
  { version: 7, size: 45, ecPerBlock: 18, group1Blocks: 4, group1Data: 31, group2Blocks: 0, group2Data: 0, alignment: [6, 22, 38] },
  { version: 8, size: 49, ecPerBlock: 22, group1Blocks: 2, group1Data: 38, group2Blocks: 2, group2Data: 39, alignment: [6, 24, 42] },
  { version: 9, size: 53, ecPerBlock: 22, group1Blocks: 3, group1Data: 36, group2Blocks: 2, group2Data: 37, alignment: [6, 26, 46] },
  { version: 10, size: 57, ecPerBlock: 26, group1Blocks: 4, group1Data: 43, group2Blocks: 1, group2Data: 44, alignment: [6, 28, 50] },
];

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function totalDataCodewords(spec: QrVersionSpec): number {
  return spec.group1Blocks * spec.group1Data + spec.group2Blocks * spec.group2Data;
}

function selectVersion(byteLength: number): QrVersionSpec {
  for (const spec of VERSION_SPECS) {
    const countBits = spec.version <= 9 ? 8 : 16;
    const capacityBits = totalDataCodewords(spec) * 8;
    const requiredBits = 4 + countBits + byteLength * 8;
    if (requiredBits <= capacityBits) return spec;
  }
  throw new Error(`QR payload too long (${byteLength} bytes; max 213 bytes for v10-M)`);
}

function encodeDataCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const dataCapacity = totalDataCodewords(spec);
  const bits: number[] = [];
  const pushBits = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };

  // Byte mode indicator = 0100
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = dataCapacity * 8;
  // Terminator (up to 4 zero bits)
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(dataCapacity);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    codewords[idx++] = byte;
  }
  // Alternating pad bytes 0xEC, 0x11
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (idx < dataCapacity) {
    codewords[idx++] = padBytes[padIdx++ & 1];
  }
  return codewords;
}

function interleaveCodewords(data: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < spec.group1Blocks; i++) {
    const block = data.slice(offset, offset + spec.group1Data);
    offset += spec.group1Data;
    dataBlocks.push(block);
    ecBlocks.push(rsComputeEcc(block, spec.ecPerBlock));
  }
  for (let i = 0; i < spec.group2Blocks; i++) {
    const block = data.slice(offset, offset + spec.group2Data);
    offset += spec.group2Data;
    dataBlocks.push(block);
    ecBlocks.push(rsComputeEcc(block, spec.ecPerBlock));
  }

  const maxDataLen = Math.max(spec.group1Data, spec.group2Data);
  const totalBlocks = spec.group1Blocks + spec.group2Blocks;
  const out = new Uint8Array(data.length + totalBlocks * spec.ecPerBlock);
  let pos = 0;

  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) out[pos++] = block[i];
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      out[pos++] = ec[i];
    }
  }
  return out;
}

function computeFormatBits(mask: number): number {
  // EC Level M = 0b00
  const data = (0b00 << 3) | (mask & 0b111);
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

function maskCondition(mask: number, r: number, c: number): boolean {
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

function evaluatePenalty(matrix: boolean[][]): number {
  const n = matrix.length;
  let penalty = 0;

  // Rule 1: 5+ consecutive same-color modules in row/col
  for (let r = 0; r < n; r++) {
    let runColor = matrix[r][0];
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (matrix[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = matrix[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c++) {
    let runColor = matrix[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (matrix[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = matrix[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const color = matrix[r][c];
      if (color === matrix[r][c + 1] && color === matrix[r + 1][c] && color === matrix[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule 3: 1:1:3:1:1 finder-like patterns preceded or followed by 4 light modules
  const isFinderLike = (get: (i: number) => boolean, start: number): boolean => {
    const p1 =
      get(start) && !get(start + 1) && get(start + 2) && get(start + 3) && get(start + 4) && !get(start + 5) && get(start + 6) &&
      !get(start + 7) && !get(start + 8) && !get(start + 9) && !get(start + 10);
    const p2 =
      !get(start) && !get(start + 1) && !get(start + 2) && !get(start + 3) &&
      get(start + 4) && !get(start + 5) && get(start + 6) && get(start + 7) && get(start + 8) && !get(start + 9) && get(start + 10);
    return p1 || p2;
  };
  for (let r = 0; r < n; r++) {
    for (let c = 0; c <= n - 11; c++) {
      if (isFinderLike(i => matrix[r][i], c)) penalty += 40;
    }
  }
  for (let c = 0; c < n; c++) {
    for (let r = 0; r <= n - 11; r++) {
      if (isFinderLike(i => matrix[i][c], r)) penalty += 40;
    }
  }

  // Rule 4: balance of dark vs light modules
  let dark = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) dark++;
    }
  }
  const percent = (dark * 100) / (n * n);
  const deviation = Math.floor(Math.abs(percent - 50) / 5);
  penalty += deviation * 10;

  return penalty;
}

function drawFormatBits(matrix: boolean[][], mask: number): void {
  const n = matrix.length;
  const bits = computeFormatBits(mask);
  const bitAt = (i: number) => ((bits >>> i) & 1) === 1;

  // Top-left
  for (let i = 0; i <= 5; i++) matrix[8][i] = bitAt(14 - i);
  matrix[8][7] = bitAt(8);
  matrix[8][8] = bitAt(7);
  matrix[7][8] = bitAt(6);
  for (let i = 0; i <= 5; i++) matrix[5 - i][8] = bitAt(5 - i);

  // Bottom-left & Top-right
  for (let i = 0; i <= 6; i++) matrix[n - 1 - i][8] = bitAt(14 - i);
  matrix[n - 8][8] = true; // Dark module
  for (let i = 0; i <= 7; i++) matrix[8][n - 8 + i] = bitAt(7 - i);
}

/**
 * Encodes a UTF-8 string into an NxN QR Code boolean matrix (true = dark module).
 */
export function encodeQrMatrix(text: string): boolean[][] {
  if (typeof text !== 'string' || text.length === 0) {
    throw new Error('QR code input text must be a non-empty string');
  }
  const bytes = new TextEncoder().encode(text);
  const spec = selectVersion(bytes.length);
  const n = spec.size;

  const dataCodewords = encodeDataCodewords(bytes, spec);
  const allCodewords = interleaveCodewords(dataCodewords, spec);

  const modules: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const isFunction: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      modules[r][c] = dark;
      isFunction[r][c] = true;
    }
  };

  // Finder patterns + separators
  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        const inSeparator = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        setFn(r, c, !inSeparator && (inBorder || inCenter));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Alignment patterns
  const align = spec.alignment;
  for (const rCenter of align) {
    for (const cCenter of align) {
      // Skip corners occupied by finder patterns
      if (
        (rCenter === 6 && cCenter === 6) ||
        (rCenter === 6 && cCenter === n - 7) ||
        (rCenter === n - 7 && cCenter === 6)
      ) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFn(rCenter + dr, cCenter + dc, dist !== 1);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    if (!isFunction[6][i]) setFn(6, i, i % 2 === 0);
    if (!isFunction[i][6]) setFn(i, 6, i % 2 === 0);
  }

  // Reserve format info areas
  for (let i = 0; i <= 8; i++) {
    if (!isFunction[8][i]) setFn(8, i, false);
    if (!isFunction[i][8]) setFn(i, 8, false);
  }
  for (let i = 0; i <= 7; i++) {
    setFn(8, n - 1 - i, false);
    setFn(n - 1 - i, 8, false);
  }
  setFn(n - 8, 8, true); // Dark module

  // Version info for V7+
  if (spec.version >= 7) {
    const vBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = n - 11 + (i % 3);
      setFn(a, b, dark);
      setFn(b, a, dark);
    }
  }

  // Place data + EC bits in zigzag columns right-to-left
  let bitIdx = 0;
  const totalBits = allCodewords.length * 8;
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // Skip vertical timing column
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (!isFunction[r][c]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((allCodewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          }
          modules[r][c] = dark;
          bitIdx++;
        }
      }
    }
    upward = !upward;
  }

  // Try all 8 mask patterns and select the lowest-penalty mask
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestMatrix: boolean[][] = modules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (isFunction[r][c] ? val : maskCondition(mask, r, c) ? !val : val)),
    );
    drawFormatBits(candidate, mask);
    const penalty = evaluatePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  drawFormatBits(bestMatrix, bestMask);
  return bestMatrix;
}

export interface QrSvgOptions {
  size?: number;
  margin?: number;
  fg?: string;
  bg?: string;
  ariaLabel?: string;
}

function escapeAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Renders a self-contained Pure-SVG QR Code string with zero external requests.
 */
export function renderQrSvg(text: string, opts: QrSvgOptions = {}): string {
  const matrix = encodeQrMatrix(text);
  const margin = Math.max(0, Math.floor(opts.margin ?? 4));
  const size = Math.max(64, Math.floor(opts.size ?? 148));
  const fg = opts.fg ?? '#090a0f';
  const bg = opts.bg ?? '#ffffff';
  const ariaLabel = opts.ariaLabel ?? `QR Code for ${text}`;

  const n = matrix.length;
  const viewSize = n + margin * 2;
  const segments: string[] = [];

  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!matrix[r][c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && matrix[r][c]) c++;
      const runLen = c - start;
      segments.push(`M${start + margin},${r + margin}h${runLen}v1h-${runLen}z`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="${size}" height="${size}" role="img" aria-label="${escapeAttr(ariaLabel)}" shape-rendering="crispEdges"><rect width="${viewSize}" height="${viewSize}" fill="${escapeAttr(bg)}"/><path d="${segments.join('')}" fill="${escapeAttr(fg)}"/></svg>`;
}
