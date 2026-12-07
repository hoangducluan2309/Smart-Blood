import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface PdfFontPair {
  regular: string;
  bold: string;
  isCustom: boolean;
}

let cachedFontPair: PdfFontPair | null = null;

function resolveAssetCandidates(relativeAssetPath: string): string[] {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  return [
    path.resolve(currentDir, '../../assets', relativeAssetPath),
    path.resolve(currentDir, '../../../assets', relativeAssetPath),
    path.resolve(process.cwd(), 'assets', relativeAssetPath),
    path.resolve(process.cwd(), 'backend/assets', relativeAssetPath),
  ];
}

export function resolveBackendAssetPath(relativeAssetPath: string): string | null {
  for (const candidate of resolveAssetCandidates(relativeAssetPath)) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function resolveVietnamesePdfFonts(): PdfFontPair {
  if (cachedFontPair) {
    return cachedFontPair;
  }

  const bundledRegular = resolveBackendAssetPath('fonts/BeVietnamPro-Regular.ttf');
  const bundledBold = resolveBackendAssetPath('fonts/BeVietnamPro-Bold.ttf');
  if (bundledRegular && bundledBold) {
    cachedFontPair = {
      regular: bundledRegular,
      bold: bundledBold,
      isCustom: true,
    };
    return cachedFontPair;
  }

  const systemCandidates = [
    {
      regular: 'C:\\Windows\\Fonts\\arial.ttf',
      bold: 'C:\\Windows\\Fonts\\arialbd.ttf',
    },
    {
      regular: 'C:\\Windows\\Fonts\\segoeui.ttf',
      bold: 'C:\\Windows\\Fonts\\segoeuib.ttf',
    },
    {
      regular: '/System/Library/Fonts/Supplemental/Arial.ttf',
      bold: '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
    },
    {
      regular: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
      bold: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    },
    {
      regular: '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',
      bold: '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
    },
  ];

  for (const pair of systemCandidates) {
    if (fs.existsSync(pair.regular) && fs.existsSync(pair.bold)) {
      cachedFontPair = { ...pair, isCustom: true };
      return cachedFontPair;
    }
  }

  cachedFontPair = {
    regular: 'Helvetica',
    bold: 'Helvetica-Bold',
    isCustom: false,
  };
  return cachedFontPair;
}

export function registerVietnameseFonts(doc: PDFKit.PDFDocument): {
  regularFont: string;
  boldFont: string;
} {
  const fonts = resolveVietnamesePdfFonts();
  if (fonts.isCustom) {
    doc.registerFont('ViSansRegular', fonts.regular);
    doc.registerFont('ViSansBold', fonts.bold);
    return { regularFont: 'ViSansRegular', boldFont: 'ViSansBold' };
  }
  return { regularFont: 'Helvetica', boldFont: 'Helvetica-Bold' };
}

export function normalizePdfText(value: string): string {
  return value.normalize('NFC');
}
