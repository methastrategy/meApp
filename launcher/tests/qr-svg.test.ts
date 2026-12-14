import { describe, expect, it } from 'vitest';
import { encodeQrMatrix, renderQrSvg } from '../src/qr-svg';

function assertFinderPattern(matrix: boolean[][], top: number, left: number) {
  for (let dr = 0; dr < 7; dr++) {
    for (let dc = 0; dc < 7; dc++) {
      const expected =
        dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
      expect(matrix[top + dr][left + dc]).toBe(expected);
    }
  }
}

// Independent ISO/IEC 18004 Byte-mode EC-M decoder for end-to-end verification (V1–V10)
const DEC_SPECS: Record<number, { ec: number; g1b: number; g1d: number; g2b: number; g2d: number; align: number[] }> = {
  1: { ec: 10, g1b: 1, g1d: 16, g2b: 0, g2d: 0, align: [] },
  2: { ec: 16, g1b: 1, g1d: 28, g2b: 0, g2d: 0, align: [6, 18] },
  3: { ec: 26, g1b: 1, g1d: 44, g2b: 0, g2d: 0, align: [6, 22] },
  4: { ec: 18, g1b: 2, g1d: 32, g2b: 0, g2d: 0, align: [6, 26] },
  5: { ec: 24, g1b: 2, g1d: 43, g2b: 0, g2d: 0, align: [6, 30] },
  6: { ec: 16, g1b: 4, g1d: 27, g2b: 0, g2d: 0, align: [6, 34] },
  7: { ec: 18, g1b: 4, g1d: 31, g2b: 0, g2d: 0, align: [6, 22, 38] },
  8: { ec: 22, g1b: 2, g1d: 38, g2b: 2, g2d: 39, align: [6, 24, 42] },
  9: { ec: 22, g1b: 3, g1d: 36, g2b: 2, g2d: 37, align: [6, 26, 46] },
  10: { ec: 26, g1b: 4, g1d: 43, g2b: 1, g2d: 44, align: [6, 28, 50] },
};

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function evalPolyAtAlphaPow(codeword: Uint8Array, pow: number): number {
  let acc = 0;
  for (let i = 0; i < codeword.length; i++) {
    acc = (acc === 0 ? 0 : GF_EXP[GF_LOG[acc] + pow]) ^ codeword[i];
  }
  return acc;
}

function parseSvgToMatrix(svg: string, margin = 4): boolean[][] {
  const vbMatch = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  if (!vbMatch) throw new Error('Missing viewBox');
  const viewSize = Number(vbMatch[1]);
  const n = viewSize - margin * 2;
  const matrix = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const pathMatch = svg.match(/<path d="([^"]*)"/);
  if (!pathMatch) throw new Error('Missing path');
  for (const m of pathMatch[1].matchAll(/M(\d+),(\d+)h(\d+)v1h-\d+z/g)) {
    const startC = Number(m[1]) - margin;
    const r = Number(m[2]) - margin;
    const len = Number(m[3]);
    for (let k = 0; k < len; k++) matrix[r][startC + k] = true;
  }
  return matrix;
}

function decodeQrMatrix(matrix: boolean[][]): { version: number; mask: number; text: string } {
  const n = matrix.length;
  const version = (n - 17) / 4;
  const spec = DEC_SPECS[version];
  if (!spec) throw new Error(`Unsupported version ${version}`);

  // 1. Read both copies of 15-bit format info & verify BCH(15,5) syndrome === 0
  const readBit = (r: number, c: number) => (matrix[r][c] ? 1 : 0);
  let fmt1 = 0;
  for (let i = 0; i <= 5; i++) fmt1 = (fmt1 << 1) | readBit(8, i);
  fmt1 = (fmt1 << 1) | readBit(8, 7);
  fmt1 = (fmt1 << 1) | readBit(8, 8);
  fmt1 = (fmt1 << 1) | readBit(7, 8);
  for (let i = 5; i >= 0; i--) fmt1 = (fmt1 << 1) | readBit(i, 8);

  let fmt2 = 0;
  for (let i = 0; i <= 6; i++) fmt2 = (fmt2 << 1) | readBit(n - 1 - i, 8);
  for (let i = 0; i <= 7; i++) fmt2 = (fmt2 << 1) | readBit(8, n - 8 + i);

  expect(fmt1).toBe(fmt2);
  const unmaskedFmt = fmt1 ^ 0x5412;
  let fmtRem = unmaskedFmt;
  for (let i = 14; i >= 10; i--) {
    if ((fmtRem >>> i) & 1) fmtRem ^= 0x537 << (i - 10);
  }
  expect(fmtRem).toBe(0);
  const ecLevel = (unmaskedFmt >>> 13) & 0b11;
  expect(ecLevel).toBe(0b00); // EC Level M
  const mask = (unmaskedFmt >>> 10) & 0b111;

  // 2. For V7+, verify both 18-bit version info copies & BCH(18,6) syndrome === 0
  if (version >= 7) {
    let v1 = 0;
    let v2 = 0;
    for (let i = 0; i < 18; i++) {
      const a = Math.floor(i / 3);
      const b = n - 11 + (i % 3);
      v1 |= readBit(a, b) << i;
      v2 |= readBit(b, a) << i;
    }
    expect(v1).toBe(v2);
    expect(v1 >>> 12).toBe(version);
    let vRem = v1;
    for (let i = 17; i >= 12; i--) {
      if ((vRem >>> i) & 1) vRem ^= 0x1f25 << (i - 12);
    }
    expect(vRem).toBe(0);
  }

  // 3. Reconstruct function module mask
  const isFn = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const markRect = (r0: number, c0: number, r1: number, c1: number) => {
    for (let r = Math.max(0, r0); r <= Math.min(n - 1, r1); r++) {
      for (let c = Math.max(0, c0); c <= Math.min(n - 1, c1); c++) isFn[r][c] = true;
    }
  };
  markRect(0, 0, 8, 8);
  markRect(0, n - 8, 8, n - 1);
  markRect(n - 8, 0, n - 1, 8);
  for (let i = 0; i < n; i++) {
    isFn[6][i] = true;
    isFn[i][6] = true;
  }
  for (const rc of spec.align) {
    for (const cc of spec.align) {
      if ((rc === 6 && cc === 6) || (rc === 6 && cc === n - 7) || (rc === n - 7 && cc === 6)) continue;
      markRect(rc - 2, cc - 2, rc + 2, cc + 2);
    }
  }
  if (version >= 7) {
    markRect(0, n - 11, 5, n - 9);
    markRect(n - 11, 0, n - 9, 5);
  }

  // 4. Unmask and read codewords in zigzag order
  const maskFn = (r: number, c: number) => {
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
  };

  const bits: number[] = [];
  let up = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) {
      const r = up ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (!isFn[r][c]) {
          const v = matrix[r][c] !== maskFn(r, c);
          bits.push(v ? 1 : 0);
        }
      }
    }
    up = !up;
  }

  const totalBlocks = spec.g1b + spec.g2b;
  const totalData = spec.g1b * spec.g1d + spec.g2b * spec.g2d;
  const totalCodewords = totalData + totalBlocks * spec.ec;
  const codewords = new Uint8Array(totalCodewords);
  for (let i = 0; i < totalCodewords; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    codewords[i] = b;
  }

  // 5. De-interleave blocks & verify Reed-Solomon syndromes === 0 for every block
  const blocks: Uint8Array[] = [];
  for (let i = 0; i < spec.g1b; i++) blocks.push(new Uint8Array(spec.g1d + spec.ec));
  for (let i = 0; i < spec.g2b; i++) blocks.push(new Uint8Array(spec.g2d + spec.ec));
  const dataLens = [
    ...Array(spec.g1b).fill(spec.g1d),
    ...Array(spec.g2b).fill(spec.g2d),
  ];
  const maxData = Math.max(spec.g1d, spec.g2d);
  let pos = 0;
  for (let i = 0; i < maxData; i++) {
    for (let b = 0; b < totalBlocks; b++) {
      if (i < dataLens[b]) blocks[b][i] = codewords[pos++];
    }
  }
  for (let i = 0; i < spec.ec; i++) {
    for (let b = 0; b < totalBlocks; b++) {
      blocks[b][dataLens[b] + i] = codewords[pos++];
    }
  }
  for (const block of blocks) {
    for (let s = 0; s < spec.ec; s++) {
      expect(evalPolyAtAlphaPow(block, s)).toBe(0);
    }
  }

  // 6. Reassemble data bitstream and decode Byte-mode UTF-8 payload
  const dataBits: number[] = [];
  for (let b = 0; b < totalBlocks; b++) {
    for (let i = 0; i < dataLens[b]; i++) {
      for (let k = 7; k >= 0; k--) dataBits.push((blocks[b][i] >>> k) & 1);
    }
  }
  let bp = 0;
  const take = (len: number) => {
    let v = 0;
    for (let i = 0; i < len; i++) v = (v << 1) | dataBits[bp++];
    return v;
  };
  expect(take(4)).toBe(0b0100); // Byte mode
  const byteLen = take(version <= 9 ? 8 : 16);
  const outBytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) outBytes[i] = take(8);
  return { version, mask, text: new TextDecoder().decode(outBytes) };
}

describe('Pure-SVG Client-Side QR Code Generator (qr-svg.ts)', () => {
  it('generates a valid Version 1 (21x21) matrix with finder, timing, and dark modules', () => {
    const matrix = encodeQrMatrix('https://a.co');
    expect(matrix).toHaveLength(21);
    expect(matrix.every(row => row.length === 21)).toBe(true);

    // Three 7x7 finder patterns
    assertFinderPattern(matrix, 0, 0);
    assertFinderPattern(matrix, 0, 14);
    assertFinderPattern(matrix, 14, 0);

    // Fixed dark module at (4*V + 9, 8) = (13, 8)
    expect(matrix[13][8]).toBe(true);

    // Timing patterns along row 6 and column 6
    for (let i = 8; i < 13; i++) {
      expect(matrix[6][i]).toBe(i % 2 === 0);
      expect(matrix[i][6]).toBe(i % 2 === 0);
    }
  });

  it('round-trips SVG output through an independent ISO/IEC 18004 decoder across Versions 1–10 and UTF-8', () => {
    const cases: Array<{ label: string; payload: string; expectedVersion: number }> = [
      { label: 'V1 short URL', payload: 'https://a.co', expectedVersion: 1 },
      { label: 'V2 root URL', payload: 'https://meapps.vercel.app/', expectedVersion: 2 },
      { label: 'V3 product URL', payload: 'https://meapps.vercel.app/apps/ipogo/', expectedVersion: 3 },
      { label: 'V4 UTF-8 Thai', payload: 'https://meapps.vercel.app/apps/medocs/?lang=th&title=ทดสอบ', expectedVersion: 5 },
      { label: 'V7 version-info', payload: 'https://meapps.vercel.app/apps/gta-v/?ref=' + 'a'.repeat(70), expectedVersion: 7 },
      { label: 'V8 two-group RS', payload: 'https://meapps.vercel.app/apps/terraria/?' + 'b'.repeat(95), expectedVersion: 8 },
      { label: 'V9 two-group RS', payload: 'https://meapps.vercel.app/apps/ipogo/?' + 'c'.repeat(130), expectedVersion: 9 },
      { label: 'V10 16-bit char count (max 213B)', payload: 'https://meapps.vercel.app/' + 'z'.repeat(187), expectedVersion: 10 },
    ];

    for (const tc of cases) {
      const svg = renderQrSvg(tc.payload, { size: 148, margin: 4 });
      const reconstructed = parseSvgToMatrix(svg, 4);
      const decoded = decodeQrMatrix(reconstructed);
      expect(decoded.version, tc.label).toBe(tc.expectedVersion);
      expect(decoded.text, tc.label).toBe(tc.payload);
    }
  });

  it('rejects empty strings and payloads exceeding Version 10-M capacity', () => {
    expect(() => encodeQrMatrix('')).toThrow(/non-empty/i);
    expect(() => encodeQrMatrix('a'.repeat(214))).toThrow(/too long/i);
  });

  it('renders a self-contained pure SVG with zero external image/network references', () => {
    const svg = renderQrSvg('https://meapps.vercel.app/apps/terraria/', {
      size: 140,
      ariaLabel: 'QR <Terraria> & "iOS"',
    });
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg).toContain('width="140" height="140"');
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg).toContain('<rect ');
    expect(svg).toContain('<path d="M');
    expect(svg).toContain('aria-label="QR &lt;Terraria&gt; &amp; &quot;iOS&quot;"');
    expect(svg).not.toContain('<image');
    expect(svg).not.toContain('api.qrserver.com');
  });
});
