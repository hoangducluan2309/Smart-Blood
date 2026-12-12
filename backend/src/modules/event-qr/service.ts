import os from 'node:os';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

import { env, readActiveTunnelUrl } from '../../config/env.js';
import { MEDICAL_THRESHOLDS } from '../../config/medical-thresholds.js';
import { AppError } from '../../shared/app-error.js';
import { domainEvents } from '../../shared/domain-events.js';
import { buildPaginationMeta } from '../../shared/pagination.js';
import { normalizePdfText, registerVietnameseFonts } from '../../shared/pdf-fonts.js';
import type { EventStatus, PaginationMeta } from '../../types/domain.js';
import { computeEffectiveEventStatus } from './event-time.js';
import {
  bulkApproveRegistrations,
  changeEventStatus,
  deleteDonationEvent,
  findEventById,
  findEventProgress,
  insertDonationEvent,
  queryDisplayQueue,
  queryDonorRegistrations,
  queryEvents,
  queryPublicEvents,
  updateDonationEvent,
  updateRegistrationApproval,
  type DisplayQueueRow,
  type DonorRegistrationRow,
  type EventRow,
} from './repository.js';
import type {
  BulkApproveInput,
  CreateEventInput,
  ListApprovalsQuery,
  ListEventsQuery,
  UpdateApprovalInput,
  UpdateEventInput,
} from './schemas.js';

function getLocalLanIp(): string | null {
  try {
    const nets = os.networkInterfaces();
    const candidates: { name: string; address: string }[] = [];
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
          candidates.push({ name, address: net.address });
        }
      }
    }
    const isVirtual = (name: string) =>
      /vethernet|wsl|hyper-v|vmware|virtualbox|vbox|docker|loopback|tailscale|zerotier/i.test(name);
    const physical = candidates.find((c) => !isVirtual(c.name));
    return (physical ?? candidates[0])?.address ?? null;
  } catch {
    // fallback
  }
  return null;
}

export function resolveClientBaseUrl(baseUrl?: string): string {
  const tunnelUrl = readActiveTunnelUrl();
  let base = baseUrl ? baseUrl.replace(/\/+$/, '') : tunnelUrl ?? env.APP_BASE_URL;
  // When running locally on localhost/127.0.0.1, prefer active public HTTPS tunnel URL so phones on any network can open QR links directly.
  if (base.includes('localhost') || base.includes('127.0.0.1')) {
    if (tunnelUrl) {
      return tunnelUrl;
    }
    const lanIp = getLocalLanIp();
    if (lanIp) {
      base = base.replace('localhost', lanIp).replace('127.0.0.1', lanIp);
    }
  }
  return base;
}

function buildCheckInUrl(eventId: string, baseUrl?: string): string {
  return `${resolveClientBaseUrl(baseUrl)}/checkin/${eventId}`;
}

async function getEventOrThrow(eventId: string): Promise<EventRow> {
  const event = await findEventById(eventId);
  if (!event) {
    throw new AppError({
      message: 'Không tìm thấy sự kiện hiến máu',
      statusCode: 404,
      code: 'EVENT_NOT_FOUND',
    });
  }
  return event;
}

export async function createDonationEvent(options: {
  input: CreateEventInput;
  createdBy: string;
  ip: string | null;
}): Promise<EventRow & { checkInUrl: string }> {
  const event = await insertDonationEvent(options);
  const effectiveStatus = computeEffectiveEventStatus(event);
  if (effectiveStatus !== event.trangThai) {
    await changeEventStatus({
      eventId: event.id,
      trangThai: effectiveStatus,
      updatedBy: options.createdBy,
      ip: options.ip,
    });
  }
  return { ...event, trangThai: effectiveStatus, checkInUrl: buildCheckInUrl(event.id) };
}

export async function listDonationEvents(query: ListEventsQuery): Promise<{
  items: EventRow[];
  pagination: PaginationMeta;
}> {
  const { rows, total } = await queryEvents(query);
  return {
    items: rows,
    pagination: buildPaginationMeta({ page: query.page, limit: query.limit, total }),
  };
}

export async function listPublicEvents(): Promise<EventRow[]> {
  return queryPublicEvents();
}

export async function getEventProgressSummary(eventId: string) {
  const row = await findEventProgress(eventId);
  if (!row) {
    throw new AppError({
      message: 'Không tìm thấy sự kiện hiến máu',
      statusCode: 404,
      code: 'EVENT_NOT_FOUND',
    });
  }
  const progressPercent = Math.min(
    100,
    Math.round((row.soLuongThucTe / row.chiTieuSoLuong) * 1000) / 10,
  );
  return { ...row, progressPercent };
}

export async function updateEventStatus(options: {
  eventId: string;
  trangThai: EventStatus;
  updatedBy: string;
  ip: string | null;
}) {
  if (options.trangThai === 'CANCELLED') {
    return changeEventStatus(options);
  }
  const event = await getEventOrThrow(options.eventId);
  const autoStatus = computeEffectiveEventStatus({
    ngayToChuc: event.ngayToChuc,
    gioKetThuc: event.gioKetThuc,
    trangThai: 'UPCOMING',
  });
  return changeEventStatus({ ...options, trangThai: autoStatus });
}

export async function editDonationEvent(options: {
  eventId: string;
  input: UpdateEventInput;
  updatedBy: string;
  ip: string | null;
}): Promise<EventRow> {
  const event = await updateDonationEvent(options);
  const effectiveStatus = computeEffectiveEventStatus(event);
  if (event.trangThai !== 'CANCELLED' && effectiveStatus !== event.trangThai) {
    await changeEventStatus({
      eventId: event.id,
      trangThai: effectiveStatus,
      updatedBy: options.updatedBy,
      ip: options.ip,
    });
  }
  return { ...event, trangThai: effectiveStatus };
}

export async function removeDonationEvent(options: {
  eventId: string;
  deletedBy: string;
  ip: string | null;
}): Promise<{ id: string; maSuKien: string; tenSuKien: string }> {
  return deleteDonationEvent(options);
}

async function renderStandeePdf(event: EventRow, qrPngBuffer: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { regularFont, boldFont } = registerVietnameseFonts(doc);

    doc
      .font(boldFont)
      .fillColor('#BA1C1D')
      .fontSize(22)
      .text(normalizePdfText('SMARTBLOOD — NGÀY HỘI HIẾN MÁU NHÂN ĐẠO'), {
        align: 'center',
      });
    doc.moveDown(0.5);
    doc
      .font(boldFont)
      .fillColor('#0F172A')
      .fontSize(17)
      .text(normalizePdfText(event.tenSuKien), { align: 'center' });
    doc.moveDown(0.5);
    doc
      .font(regularFont)
      .fillColor('#334155')
      .fontSize(12)
      .text(normalizePdfText(`Mã sự kiện: ${event.maSuKien} | Địa điểm: ${event.diaDiem}`), {
        align: 'center',
      });
    doc.moveDown(1.5);
    const qrY = doc.y;
    const qrWidth = 260;
    doc.image(qrPngBuffer, (doc.page.width - qrWidth) / 2, qrY, { width: qrWidth });
    doc
      .font(boldFont)
      .fillColor('#00558F')
      .fontSize(13.5)
      .text(
        normalizePdfText('Quét mã QR để check-in nhanh (không cần đăng nhập)'),
        48,
        qrY + qrWidth + 24,
        {
          width: doc.page.width - 96,
          align: 'center',
        },
      );
    doc.end();
  });
}

export async function generateEventQrAsset(options: {
  eventId: string;
  format: 'png' | 'svg' | 'pdf';
  baseUrl?: string;
}): Promise<{ contentType: string; filename: string; body: Buffer | string }> {
  const event = await getEventOrThrow(options.eventId);
  const targetUrl = buildCheckInUrl(event.id, options.baseUrl);
  console.log(`[QR-CODE GENERATED] Event: ${event.maSuKien} | Target URL: ${targetUrl}`);
  if (options.format === 'svg') {
    const svg = await QRCode.toString(targetUrl, { type: 'svg', margin: 2, width: 800 });
    return { contentType: 'image/svg+xml', filename: `${event.maSuKien}-qr.svg`, body: svg };
  }

  const png = await QRCode.toBuffer(targetUrl, { type: 'png', margin: 2, width: 800 });
  if (options.format === 'pdf') {
    const pdf = await renderStandeePdf(event, png);
    return { contentType: 'application/pdf', filename: `${event.maSuKien}-standee.pdf`, body: pdf };
  }
  return { contentType: 'image/png', filename: `${event.maSuKien}-qr.png`, body: png };
}

export async function listDonorRegistrations(query: ListApprovalsQuery): Promise<{
  items: DonorRegistrationRow[];
  pagination: PaginationMeta;
}> {
  const { rows, total } = await queryDonorRegistrations(query);
  return {
    items: rows,
    pagination: buildPaginationMeta({ page: query.page, limit: query.limit, total }),
  };
}

export async function getEventDisplayQueue(eventId: string): Promise<DisplayQueueRow[]> {
  await getEventOrThrow(eventId);
  return queryDisplayQueue(eventId);
}

export async function approveDonorRegistration(options: {
  checkInId: string;
  input: UpdateApprovalInput;
  nguoiDuyet: string;
}) {
  const result = await updateRegistrationApproval({
    checkInId: options.checkInId,
    trangThaiDuyet: options.input.trangThaiDuyet,
    nguoiDuyet: options.nguoiDuyet,
    ghiChuDuyet: options.input.ghiChuDuyet,
  });
  if (result.outcome === 'DONATION_INTERVAL_NOT_MET') {
    const daysSinceLastDonation = result.daysSinceLastDonation ?? 0;
    const daysRemaining = Math.max(
      1,
      MEDICAL_THRESHOLDS.MIN_DONATION_INTERVAL_DAYS - daysSinceLastDonation,
    );
    throw new AppError({
      message: `Không thể duyệt: người hiến mới hiến máu ${daysSinceLastDonation} ngày trước. Cần đủ ${MEDICAL_THRESHOLDS.MIN_DONATION_INTERVAL_DAYS} ngày (còn ${daysRemaining} ngày).`,
      statusCode: 409,
      code: 'DONATION_INTERVAL_NOT_MET',
    });
  }
  if (result.outcome === 'NOT_FOUND') {
    throw new AppError({
      message: 'Không tìm thấy đơn đăng ký hiến máu.',
      statusCode: 404,
      code: 'DONOR_REGISTRATION_NOT_FOUND',
    });
  }
  if (result.approvedMeta) {
    domainEvents.emit('donor:approval_updated', {
      eventId: result.approvedMeta.eventId,
      checkInId: result.approvedMeta.checkInId,
      stt: result.approvedMeta.stt,
      trangThaiDuyet: options.input.trangThaiDuyet,
      ghiChuDuyet: options.input.ghiChuDuyet ?? null,
      buocHienTai: result.approvedMeta.buocHienTai,
    });
    if (options.input.trangThaiDuyet === 'DA_DUYET') {
      domainEvents.emit('medical:step_updated', {
        eventId: result.approvedMeta.eventId,
        checkInId: result.approvedMeta.checkInId,
        stt: result.approvedMeta.stt,
        buocHienTai: result.approvedMeta.buocHienTai,
      });
    }
  }
  return { id: result.id, trangThaiDuyet: result.trangThaiDuyet };
}

export async function bulkApproveDonorRegistrations(options: {
  input: BulkApproveInput;
  nguoiDuyet: string;
}) {
  const result = await bulkApproveRegistrations({
    checkInIds: options.input.checkInIds,
    eventId: options.input.eventId,
    nguoiDuyet: options.nguoiDuyet,
  });
  for (const row of result.approvedRows) {
    domainEvents.emit('donor:approval_updated', {
      eventId: row.eventId,
      checkInId: row.checkInId,
      stt: row.stt,
      trangThaiDuyet: 'DA_DUYET',
      ghiChuDuyet: null,
      buocHienTai: row.buocHienTai,
    });
    domainEvents.emit('medical:step_updated', {
      eventId: row.eventId,
      checkInId: row.checkInId,
      stt: row.stt,
      buocHienTai: row.buocHienTai,
    });
  }
  return { approvedCount: result.approvedCount };
}
