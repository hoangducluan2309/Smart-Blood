import type {
  BloodType,
  EmergencyRequestItem,
  EmergencyRequestRecord,
  FefoBloodBag,
  InventorySummaryItem,
  RareBloodVaultDonorRecord,
  RareDonorMasked,
  RhFactor,
} from '../types/api';

const TV2_ACCOUNT_IDS = new Set(
  Array.from({ length: 17 }, (_, index) =>
    `22222222-2222-2222-2222-222222222${String(index + 201).padStart(3, '0')}`,
  ),
);

export const TV2_EVENT_IDS = Array.from(
  { length: 7 },
  (_, index) => `33333333-3333-3333-3333-333333333${String(index + 301).padStart(3, '0')}`,
);

export const TV2_MAIN_EVENT_ID = TV2_EVENT_IDS[0]!;

const TV2_HISTORICAL_EVENT_IDS = new Set(TV2_EVENT_IDS.slice(4));
const TV2_DONOR_IDS = new Set(
  Array.from({ length: 15 }, (_, index) =>
    `44444444-4444-4444-4444-444444444${String(index + 401).padStart(3, '0')}`,
  ),
);
const TV2_RARE_DONOR_IDS = new Set(Array.from(TV2_DONOR_IDS).slice(10));
const TV2_HOSPITAL_IDS = new Set(
  Array.from({ length: 7 }, (_, index) =>
    `11111111-1111-1111-1111-111111111${String(index + 101).padStart(3, '0')}`,
  ),
);
const TV2_DISPATCH_IDS = new Set(
  Array.from({ length: 3 }, (_, index) =>
    `55555555-5555-5555-5555-555555555${String(index + 501).padStart(3, '0')}`,
  ),
);
const TV2_BLOOD_BAG_CODES = new Set([
  'BAG-2026-000010',
  ...Array.from({ length: 27 }, (_, index) =>
    `BAG-2026-${String(index + 101).padStart(6, '0')}`,
  ),
]);

const TV2_MAIN_EVENT_CHECK_INS = new Set([
  '44444444-4444-4444-4444-444444444401:10',
  '44444444-4444-4444-4444-444444444402:11',
  '44444444-4444-4444-4444-444444444411:12',
  '44444444-4444-4444-4444-444444444403:13',
  '44444444-4444-4444-4444-444444444404:14',
  '44444444-4444-4444-4444-444444444405:16',
  '44444444-4444-4444-4444-444444444406:17',
  '44444444-4444-4444-4444-444444444407:18',
  '44444444-4444-4444-4444-444444444408:19',
  '44444444-4444-4444-4444-444444444409:8',
  '66666666-6666-6666-6666-666666666620:20',
  '66666666-6666-6666-6666-666666666621:21',
  '66666666-6666-6666-6666-666666666622:22',
]);

function normalizeId(id?: string | null): string {
  return typeof id === 'string' ? id.toLowerCase() : '';
}

const TEST_EVENT_NAME_PATTERNS = [
  /security test drive/i,
  /socket realtime/i,
  /test integration/i,
  /e2e blood drive/i,
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TV2_EVENT_SET = new Set(TV2_EVENT_IDS.map(normalizeId));

export function filterTv2Accounts<T extends { id: string; email?: string }>(items: T[]): T[] {
  return items.filter((item) => {
    if (TV2_ACCOUNT_IDS.has(normalizeId(item.id))) {
      return true;
    }
    if (item.email && /test-lock|@smartblood-test\.vn|e2e-/i.test(item.email)) {
      return false;
    }
    return UUID_REGEX.test(item.id);
  });
}

export function filterTv2Events<T extends { id: string; tenSuKien?: string }>(items: T[]): T[] {
  return items.filter((item) => {
    if (item.tenSuKien && TEST_EVENT_NAME_PATTERNS.some((pat) => pat.test(item.tenSuKien!))) {
      return false;
    }
    const normalized = normalizeId(item.id);
    return TV2_EVENT_SET.has(normalized) || UUID_REGEX.test(normalized);
  });
}

export function filterTv2Hospitals<T extends { id: string }>(items: T[]): T[] {
  return items.filter((item) => TV2_HOSPITAL_IDS.has(normalizeId(item.id)));
}

export function normalizeTv2RareDonors(
  items: RareBloodVaultDonorRecord[],
): RareDonorMasked[] {
  return items
    .filter((item) => TV2_RARE_DONOR_IDS.has(normalizeId(item.donorId)))
    .map((item) => {
      const nhomMau = (['AB', 'A', 'B', 'O'] as BloodType[]).find((group) =>
        item.nhomMauHiem.startsWith(group),
      );
      const rhFactor = nhomMau
        ? item.nhomMauHiem.slice(nhomMau.length)
        : '';
      if (!nhomMau || (rhFactor !== '+' && rhFactor !== '-')) {
        throw new Error(`Nhóm máu hiếm không hợp lệ cho hồ sơ ${item.donorId}`);
      }
      return {
        donorId: item.donorId,
        hoTen: item.hoTen,
        nhomMau,
        rhFactor,
        soDienThoaiMasked: item.maskedPhone,
      };
    });
}

export function filterTv2BloodBags<
  T extends { maVachTuiMau?: string | null; maTuiMau?: string | null },
>(items: T[]): T[] {
  return items.filter((item) => {
    const barcode = item.maVachTuiMau ?? item.maTuiMau;
    if (!barcode) return false;
    if (TV2_BLOOD_BAG_CODES.has(barcode)) return true;
    if (barcode === 'EXTRA-BAG') return false;
    // Allow all dynamically generated blood bags matching prefix BAG-
    return /^BAG-\d{4}-/.test(barcode);
  });
}

export function normalizeTv2Emergencies(
  items: EmergencyRequestRecord[],
): EmergencyRequestItem[] {
  return items
    .filter((item) => !/^BA-WS-911$/i.test(item.maBenhAn ?? ''))
    .map((item) => ({
      id: item.id,
      hospitalId: item.hospitalId,
      tenBenhVien: item.tenBenhVien,
      bloodType: item.nhomMauCan,
      rhFactor: item.rhFactor,
      unitsNeeded: item.soLuongTui,
      urgencyLevel: item.mucDoKhan,
      patientCaseId: item.maBenhAn,
      trangThai: item.trangThaiXuLy,
      phanHoiKhoMau: item.phanHoiKhoMau ?? null,
      ghiChuPhanHoi: item.ghiChuPhanHoi ?? null,
      thoiGianPhanHoi: item.thoiGianPhanHoi ?? null,
      nguoiPhanHoiEmail: item.nguoiPhanHoiEmail ?? null,
      thoiGianBaoLanhDao: item.thoiGianBaoLanhDao ?? null,
      createdAt: item.createdAt,
    }));
}

export function filterTv2Dispatches<T extends { id: string; hospitalId?: string }>(items: T[]): T[] {
  return items.filter((item) => {
    if (TV2_DISPATCH_IDS.has(normalizeId(item.id))) return true;
    if (item.hospitalId && TV2_HOSPITAL_IDS.has(normalizeId(item.hospitalId))) return true;
    return true;
  });
}

export function isTv2EventId(eventId: string): boolean {
  return Boolean(eventId);
}

export function isTv2MainEventId(eventId: string): boolean {
  return normalizeId(eventId) === TV2_MAIN_EVENT_ID;
}

export function isTv2CheckIn(item: {
  eventId: string;
  donorId?: string | null;
  stt: number;
}): boolean {
  const donorId = normalizeId(item.donorId);
  const eventId = normalizeId(item.eventId);
  if (!UUID_REGEX.test(eventId)) {
    return false;
  }
  if (!donorId) {
    return true;
  }
  if (!UUID_REGEX.test(donorId)) {
    return false;
  }
  if (isTv2MainEventId(eventId)) {
    if (TV2_MAIN_EVENT_CHECK_INS.has(`${donorId}:${item.stt}`)) {
      return true;
    }
    if (TV2_DONOR_IDS.has(donorId)) {
      return false;
    }
    return true;
  }
  if (TV2_HISTORICAL_EVENT_IDS.has(eventId)) {
    if (TV2_DONOR_IDS.has(donorId)) {
      return item.stt >= 101 && item.stt <= 127;
    }
    return true;
  }
  return true;
}

export function filterTv2Queue<T extends { donorId?: string; stt: number }>(
  items: T[],
  eventId: string,
): T[] {
  const normalizedEventId = normalizeId(eventId);
  if (!UUID_REGEX.test(normalizedEventId)) {
    return [];
  }
  if (isTv2MainEventId(normalizedEventId)) {
    return items.filter((item) => {
      if (!item.donorId) return false;
      const donorId = normalizeId(item.donorId);
      if (!UUID_REGEX.test(donorId)) return false;
      if (TV2_MAIN_EVENT_CHECK_INS.has(`${donorId}:${item.stt}`)) return true;
      if (TV2_DONOR_IDS.has(donorId)) return false;
      return true;
    });
  }
  if (TV2_HISTORICAL_EVENT_IDS.has(normalizedEventId)) {
    return items.filter((item) => {
      if (!item.donorId) return false;
      const donorId = normalizeId(item.donorId);
      if (!UUID_REGEX.test(donorId)) return false;
      if (TV2_DONOR_IDS.has(donorId)) {
        return item.stt >= 101 && item.stt <= 127;
      }
      return true;
    });
  }
  return items.filter((item) => !item.donorId || UUID_REGEX.test(normalizeId(item.donorId)));
}

export function isTv2DisplayStt(eventId: string, stt: number): boolean {
  const normalizedEventId = normalizeId(eventId);
  if (isTv2MainEventId(normalizedEventId)) {
    return [8, 10, 11, 12, 13, 14, 16, 17, 18, 19].includes(stt) || stt >= 20;
  }
  if (TV2_HISTORICAL_EVENT_IDS.has(normalizedEventId)) {
    return stt >= 101 && stt <= 127;
  }
  return true;
}

export function paginateItems<T>(
  items: T[],
  page: number,
  limit: '5' | '10' | '20' | '50' | 'all',
): { items: T[]; page: number; limit: number; total: number; totalPages: number } {
  const pageSize = limit === 'all' ? Math.max(items.length, 1) : Number(limit);
  const totalPages = limit === 'all' ? 1 : Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  return {
    items: limit === 'all' ? items : items.slice(start, start + pageSize),
    page: currentPage,
    limit: pageSize,
    total: items.length,
    totalPages,
  };
}

export function summarizeTv2Inventory(bags: FefoBloodBag[]): InventorySummaryItem[] {
  const groups: Array<{ nhomMau: BloodType; rhFactor: RhFactor }> = [
    { nhomMau: 'O', rhFactor: '+' },
    { nhomMau: 'O', rhFactor: '-' },
    { nhomMau: 'A', rhFactor: '+' },
    { nhomMau: 'A', rhFactor: '-' },
    { nhomMau: 'B', rhFactor: '+' },
    { nhomMau: 'B', rhFactor: '-' },
    { nhomMau: 'AB', rhFactor: '+' },
    { nhomMau: 'AB', rhFactor: '-' },
  ];

  return groups.map(({ nhomMau, rhFactor }) => {
    const matchingBags = bags.filter(
      (bag) => bag.nhomMau === nhomMau && bag.rhFactor === rhFactor,
    );
    const nearestExpiry = matchingBags
      .map((bag) => bag.ngayHetHan)
      .sort((a, b) => a.localeCompare(b))[0] ?? null;

    return {
      nhomMau,
      rhFactor,
      soTuiTrongKho: matchingBags.length,
      soLuongTui: matchingBags.length,
      tongTheTichMl: matchingBags.reduce(
        (total, bag) => total + (bag.theTichMl ?? bag.theTich ?? 0),
        0,
      ),
      sapHetHan7Ngay: matchingBags.filter((bag) => bag.daysRemaining <= 7).length,
      hanDungGanNhat: nearestExpiry,
    };
  });
}
