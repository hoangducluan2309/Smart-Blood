import { env, readActiveTunnelUrl } from '../../config/env.js';
import { getCompatibleDonorBloodGroups } from '../../config/medical-thresholds.js';
import { domainEvents } from '../../shared/domain-events.js';
import { AppError } from '../../shared/app-error.js';
import { logger } from '../../shared/logger.js';
import { sendEmail } from '../../shared/mailer.js';
import { buildPaginationMeta } from '../../shared/pagination.js';
import type { AuthUser } from '../../types/domain.js';
import { getInventoryOverview } from '../inventory-vault/service.js';
import {
  buildLeaderEscalationEmailContent,
  isEmergencyFromPartnerHospital,
  isPartnerHospitalId,
  resolveEmergencyHospitalId,
  resolveLeaderEscalationEmails,
} from './sos-access.js';
import {
  callAcknowledgeEmergencyRequest,
  callCreateEmergencyRequest,
  callDeleteBloodDispatch,
  callDispatchBloodBagsFefo,
  callDispatchSingleBloodBag,
  callHospitalReceiveBloodBag,
  callMarkEmergencyLeaderEscalated,
  callRespondEmergencyRequest,
  callUpdateBloodDispatch,
  findEmergencyAckStatus,
  lookupBloodBagByCode,
  lookupCheckInStickerByCode,
  queryActiveBags,
  queryDispatches,
  queryEmergencyRequests,
  queryHospitals,
} from './repository.js';
import type {
  DispatchBloodBagsInput,
  DispatchSingleBloodBagInput,
  EmergencyAlertInput,
  ListDispatchesQuery,
  RespondEmergencyInput,
  UpdateDispatchInput,
  VerifyAndReceiveInput,
} from './schemas.js';

interface FallbackEmailOptions {
  emergencyId: string;
  tenBenhVien: string;
  maBenhAn: string;
  bloodLabel: string;
  unitsNeeded: number;
  mucDoKhan: string;
  createdAt: Date;
}

const pendingEscalationTimers = new Map<string, NodeJS.Timeout>();

export function clearEmergencyEscalationTimer(emergencyId: string): void {
  const key = emergencyId.toLowerCase();
  const existing = pendingEscalationTimers.get(key);
  if (existing) {
    clearTimeout(existing);
    pendingEscalationTimers.delete(key);
  }
}

function assertSupportedDispatchHospital(hospitalId?: string | null): void {
  if (isPartnerHospitalId(hospitalId)) return;
  throw new AppError({
    message: 'Chỉ hỗ trợ điều phối đến Bệnh viện Đa khoa Đồng Nai và Bệnh viện Đa khoa Thống Nhất.',
    statusCode: 400,
    code: 'DISPATCH_HOSPITAL_NOT_SUPPORTED',
  });
}

async function sendEmergencyFallbackEmails(options: FallbackEmailOptions): Promise<void> {
  pendingEscalationTimers.delete(options.emergencyId.toLowerCase());
  try {
    const status = await findEmergencyAckStatus(options.emergencyId);
    if (
      !status ||
      status.thoiGianXacNhan !== null ||
      status.phanHoiKhoMau !== null ||
      status.trangThaiXuLy !== 'PENDING' ||
      status.thoiGianBaoLanhDao !== null
    ) {
      return;
    }

    const recipients = resolveLeaderEscalationEmails(
      env.emergencyOncallEmails,
      env.vaultApproverEmails,
    );
    if (recipients.length === 0) {
      logger.warn('emergency_leader_escalation_no_recipients', {
        emergencyId: options.emergencyId,
      });
      return;
    }

    const timeoutMinutes = Math.max(1, Math.round(env.EMERGENCY_ACK_TIMEOUT_MS / 60_000));
    const { subject, html } = buildLeaderEscalationEmailContent({
      emergencyId: status.id,
      tenBenhVien: status.tenBenhVien || options.tenBenhVien,
      maBenhAn: status.maBenhAn || options.maBenhAn,
      bloodLabel: `${status.nhomMauCan}${status.rhFactor}`,
      unitsNeeded: status.soLuongTui,
      mucDoKhan: status.mucDoKhan,
      createdAt: status.createdAt ?? options.createdAt,
      timeoutMinutes,
      appBaseUrl: readActiveTunnelUrl() ?? env.APP_BASE_URL,
    });

    const sendResults = await Promise.allSettled(
      recipients.map((email) => sendEmail({ to: email, subject, html })),
    );
    const failedReasons = sendResults
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

    if (failedReasons.length === recipients.length) {
      logger.error('emergency_fallback_notify_failed', {
        emergencyId: options.emergencyId,
        recipientsCount: recipients.length,
        errorMessage: failedReasons.join('; '),
      });
      return;
    }

    const escalation = await callMarkEmergencyLeaderEscalated({
      emergencyId: options.emergencyId,
      recipientEmails: recipients,
    });

    logger.warn('emergency_leader_escalation_sent', {
      emergencyId: options.emergencyId,
      recipientsCount: recipients.length,
      failedCount: failedReasons.length,
      marked: escalation.marked,
    });

    domainEvents.emit('emergency:updated', {
      emergencyId: status.id,
      hospitalId: status.hospitalId,
      tenBenhVien: status.tenBenhVien,
      maBenhAn: status.maBenhAn,
      nhomMauCan: status.nhomMauCan,
      rhFactor: status.rhFactor,
      soLuongTui: status.soLuongTui,
      mucDoKhan: status.mucDoKhan,
      trangThaiXuLy: status.trangThaiXuLy,
      phanHoiKhoMau: status.phanHoiKhoMau,
      thoiGianBaoLanhDao: escalation.thoiGianBaoLanhDao ?? new Date(),
    });
  } catch (err) {
    logger.error('emergency_fallback_notify_failed', {
      emergencyId: options.emergencyId,
      errorMessage: err instanceof Error ? err.message : String(err),
    });
  }
}

function scheduleEmergencyAckFallback(options: FallbackEmailOptions): void {
  const key = options.emergencyId.toLowerCase();
  clearEmergencyEscalationTimer(key);
  const timer = setTimeout(() => {
    void sendEmergencyFallbackEmails(options);
  }, env.EMERGENCY_ACK_TIMEOUT_MS);
  timer.unref();
  pendingEscalationTimers.set(key, timer);
}

export async function getHospitalInventoryOverview() {
  return getInventoryOverview();
}

function dispatchEmergencySideEffects(
  emergency: Awaited<ReturnType<typeof callCreateEmergencyRequest>>,
): void {
  domainEvents.emit('emergency:red_alert', {
    emergencyId: emergency.id,
    hospitalId: emergency.hospitalId,
    tenBenhVien: emergency.tenBenhVien,
    maBenhAn: emergency.maBenhAn,
    nhomMauCan: emergency.nhomMauCan,
    rhFactor: emergency.rhFactor,
    soLuongTui: emergency.soLuongTui,
    mucDoKhan: emergency.mucDoKhan,
    createdAt: emergency.createdAt,
  });
  scheduleEmergencyAckFallback({
    emergencyId: emergency.id,
    tenBenhVien: emergency.tenBenhVien,
    maBenhAn: emergency.maBenhAn,
    bloodLabel: `${emergency.nhomMauCan}${emergency.rhFactor}`,
    unitsNeeded: emergency.soLuongTui,
    mucDoKhan: emergency.mucDoKhan,
    createdAt: emergency.createdAt,
  });
}

export async function triggerEmergencyAlert(options: {
  requesterUserId: string;
  user: AuthUser;
  input: EmergencyAlertInput;
  ip: string | null;
}) {
  const hospitalId = resolveEmergencyHospitalId(options.user, options.input.hospitalId);

  const emergency = await callCreateEmergencyRequest({
    requesterUserId: options.requesterUserId,
    hospitalId,
    input: options.input,
    ip: options.ip,
  });
  const compatibleGroups = getCompatibleDonorBloodGroups({
    nhomMau: options.input.bloodType,
    rhFactor: options.input.rhFactor,
  });
  dispatchEmergencySideEffects(emergency);
  return { emergency, compatibleGroups };
}

export async function acknowledgeEmergencyAlert(options: {
  emergencyId: string;
  staffUserId: string;
  user: AuthUser;
  ip: string | null;
}) {
  if (options.user.vaiTro === 'HOSPITAL_STAFF') {
    const emergency = await findEmergencyAckStatus(options.emergencyId);
    if (!emergency) {
      throw new AppError({
        message: 'Không tìm thấy lệnh cấp cứu.',
        statusCode: 404,
        code: 'NOT_FOUND',
      });
    }
    if (!isEmergencyFromPartnerHospital(options.user.hospitalId, emergency.hospitalId)) {
      throw new AppError({
        message: 'Bệnh viện chỉ được tiếp nhận lệnh SOS từ bệnh viện đối tác.',
        statusCode: 403,
        code: 'HOSPITAL_SOS_PARTNER_ONLY',
      });
    }
  }
  const ack = await callAcknowledgeEmergencyRequest(options);
  clearEmergencyEscalationTimer(options.emergencyId);
  domainEvents.emit('emergency:updated', {
    emergencyId: ack.id,
    trangThaiXuLy: ack.trangThaiXuLy,
  });
  return ack;
}

export async function respondEmergencyRequest(options: {
  emergencyId: string;
  staffUserId: string;
  input: RespondEmergencyInput;
  ip: string | null;
}) {
  const updated = await callRespondEmergencyRequest({
    emergencyId: options.emergencyId,
    staffUserId: options.staffUserId,
    stockStatus: options.input.stockStatus,
    note: options.input.note,
    ip: options.ip,
  });
  clearEmergencyEscalationTimer(options.emergencyId);
  domainEvents.emit('emergency:updated', {
    emergencyId: updated.id,
    hospitalId: updated.hospitalId,
    tenBenhVien: updated.tenBenhVien,
    maBenhAn: updated.maBenhAn,
    nhomMauCan: updated.nhomMauCan,
    rhFactor: updated.rhFactor,
    soLuongTui: updated.soLuongTui,
    mucDoKhan: updated.mucDoKhan,
    trangThaiXuLy: updated.trangThaiXuLy,
    phanHoiKhoMau: updated.phanHoiKhoMau,
    ghiChuPhanHoi: updated.ghiChuPhanHoi,
    thoiGianPhanHoi: updated.thoiGianPhanHoi,
    nguoiPhanHoiEmail: updated.nguoiPhanHoiEmail,
    thoiGianBaoLanhDao: updated.thoiGianBaoLanhDao,
  });
  return updated;
}

async function emitDispatchBatchEvents(options: {
  dispatchId: string;
  hospitalId: string | null | undefined;
  groups: Array<{ nhomMau: string; rhFactor: string }>;
  action: 'DISPATCHED' | 'DISPATCH_UPDATED';
  units: number;
  bienSoXe?: string | null;
  taiXeHotline?: string | null;
  bags: string[];
}): Promise<string> {
  const hospitals = await listAllHospitals();
  const destHospital = options.hospitalId
    ? hospitals.find((h) => h.id === options.hospitalId)
    : undefined;
  const tenBenhVien = destHospital?.tenBenhVien ?? 'Bệnh viện liên kết';

  for (const grp of options.groups) {
    domainEvents.emit('inventory:stock_changed', {
      nhomMau: grp.nhomMau,
      rhFactor: grp.rhFactor,
      action: options.action,
    });
  }

  domainEvents.emit('hospital:dispatch_created', {
    dispatchId: options.dispatchId,
    destinationHospitalId: options.hospitalId ?? '',
    tenBenhVienXuat: 'Kho Trung tâm Hội Chữ Thập Đỏ',
    tenBenhVien,
    bloodType: options.groups[0]?.nhomMau ?? 'O',
    rhFactor: options.groups[0]?.rhFactor ?? '+',
    units: options.units,
    bienSoXe: options.bienSoXe ?? '',
    taiXeHotline: options.taiXeHotline ?? '',
    bags: options.bags,
  });

  return tenBenhVien;
}

export async function dispatchBloodBagsFefo(options: {
  input: DispatchBloodBagsInput;
  dispatchedBy: string;
  ip: string | null;
}) {
  assertSupportedDispatchHospital(options.input.hospitalId);
  const result = await callDispatchBloodBagsFefo(options);
  const distinctGroups = Array.from(
    new Map(
      result.bags.map((bag) => [
        `${bag.nhomMau}${bag.rhFactor}`,
        { nhomMau: bag.nhomMau, rhFactor: bag.rhFactor },
      ]),
    ).values(),
  );
  const tenBenhVien = await emitDispatchBatchEvents({
    dispatchId: result.dispatch.dispatchId,
    hospitalId: options.input.hospitalId,
    groups: distinctGroups,
    action: 'DISPATCHED',
    units: result.bags.length,
    bienSoXe: options.input.bienSoXe,
    taiXeHotline: options.input.taiXeHotline,
    bags: result.bags.map((b) => b.maVachTuiMau),
  });

  if (options.input.emergencyRequestId) {
    clearEmergencyEscalationTimer(options.input.emergencyRequestId);
    domainEvents.emit('emergency:updated', {
      emergencyId: options.input.emergencyRequestId,
      hospitalId: options.input.hospitalId,
      tenBenhVien,
      trangThaiXuLy: 'DISPATCHED',
      phanHoiKhoMau: 'CON_MAU',
    });
  }

  return { ...result, tenBenhVien };
}

export async function updateBloodDispatch(options: {
  dispatchId: string;
  input: UpdateDispatchInput;
  updatedBy: string;
  ip: string | null;
}) {
  assertSupportedDispatchHospital(options.input.hospitalId);
  const result = await callUpdateBloodDispatch(options);
  const tenBenhVien = await emitDispatchBatchEvents({
    dispatchId: result.dispatch.dispatchId,
    hospitalId: options.input.hospitalId,
    groups: result.affectedGroups,
    action: 'DISPATCH_UPDATED',
    units: options.input.items?.reduce((acc, item) => acc + item.unitsNeeded, 0) ?? 1,
    bienSoXe: options.input.bienSoXe,
    taiXeHotline: options.input.taiXeHotline,
    bags: [],
  });

  return { ...result, tenBenhVien };
}

export async function deleteBloodDispatch(options: {
  dispatchId: string;
  deletedBy: string;
  ip: string | null;
}) {
  const result = await callDeleteBloodDispatch(options);

  const distinctGroups = new Map<string, { nhomMau: string; rhFactor: string }>();
  for (const bag of result.releasedBags) {
    distinctGroups.set(`${bag.nhomMau}${bag.rhFactor}`, {
      nhomMau: bag.nhomMau,
      rhFactor: bag.rhFactor,
    });
  }
  for (const grp of distinctGroups.values()) {
    domainEvents.emit('inventory:stock_changed', {
      nhomMau: grp.nhomMau,
      rhFactor: grp.rhFactor,
      action: 'DISPATCH_CANCELLED',
    });
  }
  domainEvents.emit('hospital:dispatch_created', {
    dispatchId: result.dispatch.dispatchId,
    destinationHospitalId: result.dispatch.hospitalId,
    tenBenhVienXuat: 'Kho Trung tâm Hội Chữ Thập Đỏ',
    tenBenhVien: '',
    bloodType: result.releasedBags[0]?.nhomMau ?? 'O',
    rhFactor: result.releasedBags[0]?.rhFactor ?? '+',
    units: 0,
    bienSoXe: '',
    taiXeHotline: '',
    bags: [],
  });

  return result;
}

export async function dispatchSingleBloodBag(options: {
  input: DispatchSingleBloodBagInput;
  dispatchedBy: string;
  ip: string | null;
}) {
  if (options.input.hospitalId) {
    assertSupportedDispatchHospital(options.input.hospitalId);
  }
  const result = await callDispatchSingleBloodBag(options);

  domainEvents.emit('inventory:stock_changed', {
    nhomMau: result.nhomMau,
    rhFactor: result.rhFactor,
    action: 'DISPATCHED',
  });
  domainEvents.emit('hospital:dispatch_created', {
    dispatchId: result.dispatchId,
    destinationHospitalId: options.input.hospitalId ?? result.hospitalId ?? '',
    tenBenhVienXuat: result.tenBenhVienXuat,
    tenBenhVien: result.tenBenhVien,
    bloodType: result.nhomMau,
    rhFactor: result.rhFactor,
    units: 1,
    bienSoXe: options.input.bienSoXe ?? '',
    taiXeHotline: options.input.taiXeHotline ?? '',
    bags: [result.maVachTuiMau],
  });

  return result;
}

async function sendClosedLoopThankYou(options: {
  donorEmail: string | null;
  donorName: string;
  tenBenhVien: string;
  maVachTuiMau: string;
}): Promise<void> {
  if (options.donorEmail) {
    const html =
      `<p>Xin cảm ơn <strong>${options.donorName}</strong>! ` +
      `Túi máu <strong>${options.maVachTuiMau}</strong> của bạn vừa được ` +
      `<strong>${options.tenBenhVien}</strong> tiếp nhận an toàn để phục vụ người bệnh.</p>`;
    await sendEmail({
      to: options.donorEmail,
      subject: '[SmartBlood] Giọt máu của bạn đã đến bệnh viện an toàn',
      html,
    });
  }
  logger.info('closed_loop_thank_you_triggered', {
    maVachTuiMau: options.maVachTuiMau,
    tenBenhVien: options.tenBenhVien,
    hasEmail: Boolean(options.donorEmail),
  });
}

function emitBagReceivedEvents(
  receipt: Awaited<ReturnType<typeof callHospitalReceiveBloodBag>>,
): void {
  domainEvents.emit('hospital:bag_received', {
    bagId: receipt.bagId,
    maVachTuiMau: receipt.maVachTuiMau,
    tenBenhVien: receipt.tenBenhVien,
    nhomMau: receipt.nhomMau,
    rhFactor: receipt.rhFactor,
  });
  domainEvents.emit('inventory:stock_changed', {
    nhomMau: receipt.nhomMau,
    rhFactor: receipt.rhFactor,
    action: 'HOSPITAL_RECEIVED',
  });
}

export async function verifyAndReceiveBloodBag(options: {
  input: VerifyAndReceiveInput;
  receiverUserId: string;
  ip: string | null;
}) {
  if (options.input.nhomMauXacNhan || options.input.rhFactorXacNhan) {
    const existingBag = await lookupBloodBagByCode(options.input.bagCode.trim());
    if (existingBag) {
      const matchBlood =
        !options.input.nhomMauXacNhan || existingBag.nhomMau === options.input.nhomMauXacNhan;
      const matchRh =
        !options.input.rhFactorXacNhan || existingBag.rhFactor === options.input.rhFactorXacNhan;
      if (!matchBlood || !matchRh) {
        throw new AppError({
          message: `Nhóm máu đối chứng (${options.input.nhomMauXacNhan ?? ''}${options.input.rhFactorXacNhan ?? ''}) KHÔNG trùng khớp với hồ sơ túi máu (${existingBag.nhomMau}${existingBag.rhFactor})! Không thể tiếp nhận.`,
          statusCode: 400,
          code: 'BLOOD_GROUP_MISMATCH',
        });
      }
    }
  }

  const receipt = await callHospitalReceiveBloodBag(options);
  emitBagReceivedEvents(receipt);
  await sendClosedLoopThankYou({
    donorEmail: receipt.donorEmail,
    donorName: receipt.donorName,
    tenBenhVien: receipt.tenBenhVien,
    maVachTuiMau: receipt.maVachTuiMau,
  });
  return {
    bagId: receipt.bagId,
    maVachTuiMau: receipt.maVachTuiMau,
    nhomMau: receipt.nhomMau,
    rhFactor: receipt.rhFactor,
    theTich: receipt.theTich,
    trangThai: receipt.trangThai,
    tenBenhVien: receipt.tenBenhVien,
    thoiGianTiepNhan: receipt.thoiGianTiepNhan,
  };
}

function getHospitalScopeId(user: AuthUser): string | null {
  if (user.vaiTro !== 'HOSPITAL_STAFF') return null;
  if (!user.hospitalId) {
    throw new AppError({
      message: 'Tài khoản bệnh viện chưa được liên kết với bệnh viện.',
      statusCode: 403,
      code: 'HOSPITAL_ACCOUNT_NOT_LINKED',
    });
  }
  return user.hospitalId;
}

export async function listEmergencyRequestsForUser(user: AuthUser) {
  return queryEmergencyRequests(getHospitalScopeId(user));
}

export async function listDispatchesForUser(options: {
  user: AuthUser;
  query: ListDispatchesQuery;
}) {
  const hospitalId = getHospitalScopeId(options.user);
  const { rows, total } = await queryDispatches({ hospitalId, query: options.query });
  return {
    items: rows,
    pagination: buildPaginationMeta({
      page: options.query.page,
      limit: options.query.limit,
      total,
    }),
  };
}

let cachedHospitals: { items: Awaited<ReturnType<typeof queryHospitals>>; expiresAt: number } | null = null;
const HOSPITALS_CACHE_TTL_MS = 60_000;

export async function listAllHospitals() {
  const now = Date.now();
  if (cachedHospitals && cachedHospitals.expiresAt > now) {
    return cachedHospitals.items;
  }
  const items = await queryHospitals();
  cachedHospitals = { items, expiresAt: now + HOSPITALS_CACHE_TTL_MS };
  return items;
}

export async function getBloodBagLookup(code: string) {
  const trimmed = code.trim();
  const row = (await lookupBloodBagByCode(trimmed)) ?? (await lookupCheckInStickerByCode(trimmed));
  if (!row) {
    throw new AppError({
      message: 'Không tìm thấy thông tin túi máu.',
      statusCode: 404,
      code: 'NOT_FOUND',
    });
  }
  return row;
}

export async function listActiveBagsForUser(user: AuthUser) {
  return queryActiveBags(getHospitalScopeId(user));
}
