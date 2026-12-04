/**
 * ISO/IEC 15417 Code 128 (Auto Code B / Code C) barcode encoder.
 * Produces real, scanner-compliant bar/space module widths with quiet zones.
 */

// Standard Code 128 module width patterns (indices 0..106)
// Indices 0..105: 6 widths (Bar, Space, Bar, Space, Bar, Space) summing to 11
// Index 106 (STOP): 7 widths summing to 13
export const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', // 0-9
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', // 10-19
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', // 20-29
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', // 30-39
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', // 40-49
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', // 50-59
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', // 60-69
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', // 70-79
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', // 80-89
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', // 90-99
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112', // 100-106
];

const CODE_C = 99;
const CODE_B = 100;
const START_B = 104;
const START_C = 105;
const STOP_CODE = 106;

function countLeadingDigits(text: string, startIndex: number): number {
  let count = 0;
  for (let i = startIndex; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

export function encodeCode128Auto(rawText: string): {
  values: number[];
  bars: Array<{ width: number; isBlack: boolean }>;
  totalModules: number;
  normalizedText: string;
} {
  // Sanitize to printable ASCII 32..126 supported by Code 128 B/C
  const normalizedText = rawText
    .replace(/[^\x20-\x7e]/g, '')
    .trim() || 'BAG-UNKNOWN';

  const values: number[] = [];
  let i = 0;

  // Choose Start C if string starts with >= 4 digits (or entire string is >= 2 digits)
  const initialDigits = countLeadingDigits(normalizedText, 0);
  let mode: 'B' | 'C' =
    initialDigits >= 4 || (initialDigits >= 2 && initialDigits === normalizedText.length)
      ? 'C'
      : 'B';
  values.push(mode === 'C' ? START_C : START_B);

  while (i < normalizedText.length) {
    const digitsAhead = countLeadingDigits(normalizedText, i);
    if (mode === 'B') {
      // Switch to Code C if >= 4 consecutive digits (or >= 2 at end)
      const shouldSwitchToC =
        digitsAhead >= 4 || (digitsAhead >= 2 && i + digitsAhead === normalizedText.length);
      if (shouldSwitchToC) {
        if (digitsAhead % 2 === 1) {
          // Encode one digit in B so remaining digit count is even
          values.push(normalizedText.charCodeAt(i) - 32);
          i += 1;
        }
        values.push(CODE_C);
        mode = 'C';
        continue;
      }
      values.push(normalizedText.charCodeAt(i) - 32);
      i += 1;
    } else {
      if (digitsAhead >= 2) {
        const pair = Number(normalizedText.slice(i, i + 2));
        values.push(pair);
        i += 2;
      } else {
        values.push(CODE_B);
        mode = 'B';
      }
    }
  }

  // Mod 103 checksum
  let checksum = values[0]!;
  for (let idx = 1; idx < values.length; idx++) {
    checksum += values[idx]! * idx;
  }
  values.push(checksum % 103);
  values.push(STOP_CODE);

  const quietModules = 10;
  const bars: Array<{ width: number; isBlack: boolean }> = [
    { width: quietModules, isBlack: false },
  ];

  for (const val of values) {
    const pattern = CODE128_PATTERNS[val]!;
    for (let j = 0; j < pattern.length; j++) {
      bars.push({
        width: Number(pattern[j]!),
        isBlack: j % 2 === 0,
      });
    }
  }

  bars.push({ width: quietModules, isBlack: false });
  const totalModules = bars.reduce((sum, b) => sum + b.width, 0);

  return { values, bars, totalModules, normalizedText };
}
