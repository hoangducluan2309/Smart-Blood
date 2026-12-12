import QRCode from 'qrcode';

import {
  evaluateClinicalVitals,
  getMinHemoglobinByVolume,
} from '../../config/medical-thresholds.js';
import { AppError } from '../../shared/app-error.js';
import { domainEvents } from '../../shared/domain-events.js';
import { buildPaginationMeta } from '../../shared/pagination.js';
import { getEventProgressSummary, resolveClientBaseUrl } from '../event-qr/service.js';
import { sealDonorRareBloodContact } from '../inventory-vault/service.js';
import {
  callProcessBloodBagStockIn,
  callRecordClinicalExam,
  callRecordScreeningTest,
  getMedicalCheckInState,
  queryMedicalQueue,
  quickUpdateVolumeInDb,
  updateExistingScreeningTest,
  updateMedicalRecordInDb,
} from './repository.js';
import type {
  ClinicalExamInput,
  CollectBloodBagInput,
  EditMedicalRecordInput,
  QueueListQuery,
  RapidTestInput,
} from './schemas.js';

function resolveClinicalDecision(
  input: ClinicalExamInput,
  gioiTinh?: string | null,
): {
  finalConclusion: 'DAT' | 'TAM_HOAN';
  reason: string | null;
} {
  const failedReasons = evaluateClinicalVitals({
    huyetApTamThu: input.huyetApTamThu,
    huyetApTamTruong: input.huyetApTamTruong,
    nhipTim: input.nhipTim,
    canNang: input.canNang,
    gioiTinh,
    theTichDuocPhep: input.theTichDuocPhep ?? null,
  });
  const finalConclusion =
    input.ketLuan === 'TAM_HOAN' || failedReasons.length > 0 ? 'TAM_HOAN' : 'DAT';
  const reason =
    finalConclusion === 'TAM_HOAN'
      ? input.lyDo ?? (failedReasons.join('; ') || 'Không đạt khám sàng lọc lâm sàng')
      : null;

  if (finalConclusion === 'DAT' && !input.theTichDuocPhep) {
    throw new AppError({
      message: 'Bác sĩ phải xác nhận thể tích máu được phép lấy',
      statusCode: 422,
      code: 'ALLOWED_VOLUME_REQUIRED',
    });
  }
  return { finalConclusion, reason };
}

function isAllowedBloodVolume(value: number): value is 250 | 350 | 450 {
  return value === 250 || value === 350 || value === 450;
}

export async function getMedicalQueue(options: {
  eventId: string;
  query: QueueListQuery;
}) {
  const { rows, total } = await queryMedicalQueue(options);
  return {
    items: rows,
    pagination: buildPaginationMeta({
      page: options.query.page,
      limit: options.query.limit,
      total,
    }),
  };
}

export async function submitClinicalExam(options: {
  input: ClinicalExamInput;
  bacSiId: string;
  ip: string | null;
}) {
  const { input } = options;
  const currentState = await getMedicalCheckInState(input.checkInId);
  const { finalConclusion, reason } = resolveClinicalDecision(input, currentState?.gioiTinh ?? null);
  const nextStep = finalConclusion === 'DAT' ? 'CHO_XET_NGHIEM' : 'TAM_HOAN';
  let updated;
  if (currentState?.buocHienTai === 'CHO_KHAM' && currentState.hasClinicalExam) {
    if (!isAllowedBloodVolume(currentState.luongMauDangKy)) {
      throw new AppError({
        message: 'Lượng máu đăng ký không hợp lệ để tiếp tục quy trình y tế',
        statusCode: 409,
        code: 'INVALID_REGISTERED_BLOOD_VOLUME',
      });
    }
    updated = await updateMedicalRecordInDb({
      input: {
        checkInId: input.checkInId,
        huyetApTamThu: input.huyetApTamThu,
        huyetApTamTruong: input.huyetApTamTruong,
        nhipTim: input.nhipTim,
        canNang: input.canNang,
        theTichDuocPhep: finalConclusion === 'DAT' ? input.theTichDuocPhep : undefined,
        ketLuan: finalConclusion,
        lyDo: reason ?? undefined,
        buocHienTai: nextStep,
        luongMauDangKy: currentState.luongMauDangKy,
        tenBacSiKham: input.tenBacSiKham,
      },
      actorId: options.bacSiId,
      ip: options.ip,
    });
  } else {
    updated = await callRecordClinicalExam({
      checkInId: input.checkInId,
      bacSiId: options.bacSiId,
      huyetApTamThu: input.huyetApTamThu,
      huyetApTamTruong: input.huyetApTamTruong,
      nhipTim: input.nhipTim,
      canNang: input.canNang,
      theTichDuocPhep: finalConclusion === 'DAT' ? (input.theTichDuocPhep ?? null) : null,
      ketLuan: finalConclusion,
      lyDoTuChoi: reason,
      tenBacSiKham: input.tenBacSiKham ?? null,
      ip: options.ip,
    });
  }
  domainEvents.emit('medical:step_updated', {
    eventId: updated.eventId,
    checkInId: updated.checkInId,
    stt: updated.stt,
    buocHienTai: updated.buocHienTai,
    lyDoTamHoan: reason,
  });
  return updated;
}

function evaluateRapidTestFailureReason(
  input: RapidTestInput,
  allowedVolumeMl?: number | null,
): string | null {
  const reasons: string[] = [];
  const minHb = getMinHemoglobinByVolume(allowedVolumeMl);
  if (input.hemoglobin < minHb) {
    reasons.push(`Hemoglobin thấp (< ${minHb.toFixed(1)} g/dL theo Điều 4 TT 26/2013/TT-BYT)`);
  }
  if (
    input.testHbsAg === 'DUONG_TINH' ||
    input.testHCV === 'DUONG_TINH' ||
    input.testHIV === 'DUONG_TINH'
  ) {
    reasons.push('Cần tư vấn y tế riêng về kết quả sàng lọc nhanh');
  }
  return reasons.length > 0 ? reasons.join('; ') : null;
}

export async function submitRapidTest(options: {
  input: RapidTestInput;
  kyThuatVienId: string;
  ip: string | null;
}) {
  const currentState = await getMedicalCheckInState(options.input.checkInId);
  const targetVolume = currentState?.theTichDuocPhep ?? currentState?.luongMauDangKy ?? null;
  const failureReason = evaluateRapidTestFailureReason(options.input, targetVolume);
  const testOptions: Parameters<typeof callRecordScreeningTest>[0] = {
    input: options.input,
    kyThuatVienId: options.kyThuatVienId,
    ketLuan: failureReason ? 'TAM_HOAN' : 'DAT',
    lyDoTamHoan: failureReason,
    ip: options.ip,
  };
  const result =
    currentState?.buocHienTai === 'CHO_XET_NGHIEM' && currentState.hasScreeningTest
      ? await updateExistingScreeningTest(testOptions)
      : await callRecordScreeningTest(testOptions);
  if (result.isRareBloodCandidate) {
    await sealDonorRareBloodContact({
      donorId: result.donorId,
      nhomMauHiem: `${options.input.nhomMauXacNhan}${options.input.rhFactor}`,
      actorId: options.kyThuatVienId,
      ip: options.ip,
    });
  }
  domainEvents.emit('medical:step_updated', {
    eventId: result.eventId,
    checkInId: result.checkInId,
    stt: result.stt,
    buocHienTai: result.buocHienTai,
    lyDoTamHoan: failureReason,
  });
  return result;
}

export async function collectBloodBag(options: {
  input: CollectBloodBagInput;
  collectedBy: string;
  ip: string | null;
}) {
  const bag = await callProcessBloodBagStockIn(options);
  // QR dan tui mau chi chua ma tui (khong chua PII)
  const qrDataUrl = await QRCode.toDataURL(bag.qrPayload, { margin: 1, width: 320 });

  domainEvents.emit('medical:step_updated', {
    eventId: bag.eventId,
    checkInId: bag.checkInId,
    stt: bag.stt,
    buocHienTai: 'HOAN_THANH',
  });

  const progress = await getEventProgressSummary(bag.eventId);
  domainEvents.emit('event:progress_updated', {
    eventId: bag.eventId,
    soLuongThucTe: progress.soLuongThucTe,
  });

  return { ...bag, qrDataUrl };
}

export async function updateMedicalRecord(options: {
  input: EditMedicalRecordInput;
  actorId: string;
  ip: string | null;
}) {
  const updated = await updateMedicalRecordInDb(options);
  domainEvents.emit('medical:step_updated', {
    eventId: updated.eventId,
    checkInId: updated.checkInId,
    stt: updated.stt,
    buocHienTai: updated.buocHienTai,
  });
  return updated;
}

export async function quickUpdateVolume(options: {
  checkInId: string;
  theTich: number;
  actorId: string;
  ip: string | null;
}) {
  const updated = await quickUpdateVolumeInDb(options);
  domainEvents.emit('medical:step_updated', {
    eventId: updated.eventId,
    checkInId: updated.id,
    stt: updated.stt,
    buocHienTai: updated.buocHienTai,
  });
  return updated;
}

/** Generate a crisp, compact QR (SVG or high-DPI PNG) pointing to the hospital bag confirmation page. */
export async function generateBagReceiveQr(options: {
  code: string;
  baseUrl?: string;
  format?: 'svg' | 'png';
}): Promise<{ data: Buffer | string; contentType: string; receiveUrl: string }> {
  const resolvedBase = resolveClientBaseUrl(options.baseUrl);
  // Short alias /h?s=... keeps QR module density low so phones scan even small labels quickly
  const receiveUrl = `${resolvedBase}/h?s=${encodeURIComponent(options.code)}`;
  const qrOptions = {
    margin: 3,
    errorCorrectionLevel: 'M' as const,
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  };

  if (options.format === 'png') {
    const buffer = await QRCode.toBuffer(receiveUrl, {
      ...qrOptions,
      scale: 8,
    });
    return { data: buffer, contentType: 'image/png', receiveUrl };
  }

  const svg = await QRCode.toString(receiveUrl, {
    ...qrOptions,
    type: 'svg',
  });
  return { data: svg, contentType: 'image/svg+xml; charset=utf-8', receiveUrl };
}
