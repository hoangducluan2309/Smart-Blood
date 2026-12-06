import crypto from 'node:crypto';

import { env } from '../../config/env.js';
import { AppError } from '../../shared/app-error.js';
import { domainEvents } from '../../shared/domain-events.js';
import { buildOtpEmailHtml, sendEmail } from '../../shared/mailer.js';
import { memoryStore, TTL_POLICIES } from '../../shared/memory-store.js';
import { buildPaginationMeta } from '../../shared/pagination.js';
import {
  decryptVaultField,
  maskPhoneNumber,
  sealRareContact,
} from '../../shared/vault-crypto.js';
import {
  callEmergencyVaultUnlock,
  callGetRareBloodVaultForReveal,
  callRecordBloodBagLabResult,
  callRequestVaultUnlock,
  callUnlockRareBloodVaultWithOtp,
  callUpsertRareBloodVault,
  findDonorPlaintextContact,
  insertManualBloodBags,
  queryAuditLogs,
  queryFefoBags,
  queryInventorySummary,
  queryQuarantineBags,
  queryRareVaultDonors,
  queryVaultDonorsByIds,
  queryVaultRequestsByIds,
  queryVaultUnlockHistory,
} from './repository.js';
import type {
  EmergencyVaultUnlockInput,
  FefoListQuery,
  QuarantineListQuery,
  RecordLabResultInput,
  CreateManualBloodBagsInput,
  RequestVaultUnlockInput,
  VaultOtpUnlockInput,
} from './schemas.js';

interface VaultOtpRecord {
  otp: string;
  attempts: number;
}

function classifyFefoLevel(daysRemaining: number): 'RED' | 'YELLOW' | 'GREEN' {
  if (daysRemaining < 7) {
    return 'RED';
  }
  if (daysRemaining <= 15) {
    return 'YELLOW';
  }
  return 'GREEN';
}

export async function getInventoryOverview() {
  return queryInventorySummary();
}

export async function listFefoBloodBags(query: FefoListQuery) {
  const { rows, total } = await queryFefoBags(query);
  const items = rows.map((row) => ({
    ...row,
    expiryLevel: classifyFefoLevel(row.daysRemaining),
  }));
  return {
    items,
    pagination: buildPaginationMeta({ page: query.page, limit: query.limit, total }),
  };
}

export async function listQuarantineBloodBags(query: QuarantineListQuery) {
  const { rows, total } = await queryQuarantineBags(query);
  return {
    items: rows,
    pagination: buildPaginationMeta({ page: query.page, limit: query.limit, total }),
  };
}

export async function sealRareBloodContactValues(options: {
  donorId: string;
  nhomMauHiem: string;
  soDienThoai: string;
  diaChi: string;
  actorId: string | null;
  ip: string | null;
}): Promise<void> {
  const sealed = sealRareContact({
    soDienThoai: options.soDienThoai,
    diaChi: options.diaChi,
  });
  await callUpsertRareBloodVault({
    donorId: options.donorId,
    nhomMauHiem: options.nhomMauHiem,
    keyVersion: sealed.keyVersion,
    encryptedPhone: sealed.phone.ciphertext,
    ivPhone: sealed.phone.iv,
    authTagPhone: sealed.phone.authTag,
    encryptedAddress: sealed.address.ciphertext,
    ivAddress: sealed.address.iv,
    authTagAddress: sealed.address.authTag,
    actorId: options.actorId,
    ip: options.ip,
  });
}

export async function sealDonorRareBloodContact(options: {
  donorId: string;
  nhomMauHiem: string;
  actorId: string | null;
  ip: string | null;
}): Promise<void> {
  const donor = await findDonorPlaintextContact(options.donorId);
  if (!donor || !donor.soDienThoai || !donor.diaChi) {
    return;
  }
  await sealRareBloodContactValues({
    donorId: options.donorId,
    nhomMauHiem: options.nhomMauHiem,
    soDienThoai: donor.soDienThoai,
    diaChi: donor.diaChi,
    actorId: options.actorId,
    ip: options.ip,
  });
}

export async function recordBloodBagLabResult(options: {
  bloodBagId: string;
  input: RecordLabResultInput;
  reviewedBy: string;
  ip: string | null;
}) {
  const updated = await callRecordBloodBagLabResult(options);
  if (updated.ketQuaSangLoc === 'DAT' && updated.rhFactor === '-') {
    await sealDonorRareBloodContact({
      donorId: updated.donorId,
      nhomMauHiem: `${updated.nhomMau}${updated.rhFactor}`,
      actorId: options.reviewedBy,
      ip: options.ip,
    });
  }
  domainEvents.emit('inventory:stock_changed', {
    nhomMau: updated.nhomMau,
    rhFactor: updated.rhFactor,
    action: updated.trangThai,
  });
  if (updated.donorId) {
    domainEvents.emit('donor:bag_status_updated', {
      donorId: updated.donorId,
      bloodBagId: options.bloodBagId,
      trangThai: updated.trangThai,
    });
  }
  return updated;
}

export async function listMaskedRareDonors() {
  const rows = await queryRareVaultDonors();
  return rows.map((row) => {
    const phone = decryptVaultField(
      { ciphertext: row.encryptedPhone, iv: row.ivPhone, authTag: row.authTagPhone },
      row.keyVersion,
    );
    return {
      donorId: row.donorId,
      hoTen: row.hoTen,
      nhomMauHiem: row.nhomMauHiem,
      maskedPhone: maskPhoneNumber(phone),
    };
  });
}

async function notifyRequesterWithOtp(options: {
  requestId: string;
  maBenhAn: string;
  otp: string;
}): Promise<void> {
  const desc =
    `Mã yêu cầu: <strong>${options.requestId}</strong>. ` +
    `Mã bệnh án cấp cứu: <strong>${options.maBenhAn}</strong>. ` +
    'Nhập mã OTP này ở Bước 3 trong ứng dụng để mở thông tin. Mã có hiệu lực trong 5 phút.';
  await sendEmail({
    to: env.vaultApproverEmails.join(', '),
    subject: `[SmartBlood] Mã OTP mở Két Máu Hiếm - Ca ${options.maBenhAn}`,
    html: buildOtpEmailHtml({
      title: `Mã OTP mở Két Máu Hiếm (Mã yêu cầu: ${options.requestId})`,
      otp: options.otp,
      description: desc,
    }),
  });
}

async function dispatchVaultUnlockOtp(options: {
  requestId: string;
  maBenhAn: string;
}): Promise<void> {
  const key = `otp:vault:${options.requestId}`;
  const otp = String(crypto.randomInt(100000, 1000000));
  memoryStore.set<VaultOtpRecord>(key, {
    value: { otp, attempts: 0 },
    ttlSeconds: TTL_POLICIES.VAULT_OTP_SECONDS,
  });
  try {
    await notifyRequesterWithOtp({ ...options, otp });
  } catch (error) {
    memoryStore.delete(key);
    throw error;
  }
}

export async function requestRareBloodVaultUnlock(options: {
  requesterId: string;
  input: RequestVaultUnlockInput;
  ip: string | null;
}) {
  if (env.NODE_ENV !== 'test' && (!env.SMTP_USER || !env.SMTP_PASS)) {
    throw new AppError({
      message: 'Chưa cấu hình SMTP để gửi mã OTP mở két.',
      statusCode: 503,
      code: 'VAULT_OTP_EMAIL_UNAVAILABLE',
    });
  }
  const request = await callRequestVaultUnlock({
    requesterId: options.requesterId,
    donorId: options.input.donorId,
    maBenhAn: options.input.maBenhAn,
    ip: options.ip,
  });
  await dispatchVaultUnlockOtp({
    requestId: request.requestId,
    maBenhAn: options.input.maBenhAn,
  });
  return { ...request, otpSentTo: env.vaultApproverEmails.join(', ') };
}

export async function emergencyRareBloodVaultUnlock(options: {
  requesterId: string;
  input: EmergencyVaultUnlockInput;
  ip: string | null;
}) {
  if (!options.input.responsibilityConfirmed) {
    throw new AppError({
      message: 'Bác sĩ phải xác nhận chịu trách nhiệm khi mở két khẩn cấp.',
      statusCode: 422,
      code: 'VAULT_RESPONSIBILITY_CONFIRMATION_REQUIRED',
    });
  }
  return callEmergencyVaultUnlock({
    requesterId: options.requesterId,
    donorId: options.input.donorId,
    maBenhAn: options.input.maBenhAn,
    responsibilityConfirmed: options.input.responsibilityConfirmed,
    openerName: options.input.openerName,
    openerIdNumber: options.input.openerIdNumber,
    reason: options.input.reason,
    ip: options.ip,
  });
}

export async function listVaultUnlockHistory() {
  return queryVaultUnlockHistory(50);
}

function handleInvalidVaultOtp(key: string, otpRecord: VaultOtpRecord): never {
  const nextAttempts = otpRecord.attempts + 1;
  if (nextAttempts >= TTL_POLICIES.VAULT_OTP_MAX_ATTEMPTS) {
    memoryStore.delete(key);
  } else {
    memoryStore.set<VaultOtpRecord>(key, {
      value: { otp: otpRecord.otp, attempts: nextAttempts },
      ttlSeconds: TTL_POLICIES.VAULT_OTP_SECONDS,
    });
  }
  throw new AppError({
    message: 'Mã OTP mở két không chính xác.',
    statusCode: 403,
    code: 'VAULT_OTP_INVALID',
  });
}

export async function unlockRareBloodVaultWithOtp(options: {
  requesterId: string;
  input: VaultOtpUnlockInput;
  ip: string | null;
}) {
  const key = `otp:vault:${options.input.requestId}`;
  const otpRecord = memoryStore.get<VaultOtpRecord>(key);
  if (!otpRecord) {
    throw new AppError({
      message: 'Mã OTP mở két đã hết hạn hoặc không tồn tại.',
      statusCode: 403,
      code: 'VAULT_OTP_EXPIRED',
    });
  }
  if (otpRecord.otp !== options.input.otp) {
    handleInvalidVaultOtp(key, otpRecord);
  }

  const result = await callUnlockRareBloodVaultWithOtp({
    requestId: options.input.requestId,
    requesterId: options.requesterId,
    ip: options.ip,
  });
  memoryStore.delete(key);
  return result;
}

export async function revealRareBloodVaultContact(options: {
  requestId: string;
  viewerId: string;
  ip: string | null;
}) {
  const row = await callGetRareBloodVaultForReveal(options);
  const soDienThoai = decryptVaultField(
    { ciphertext: row.encryptedPhone, iv: row.ivPhone, authTag: row.authTagPhone },
    row.keyVersion,
  );
  const diaChi = decryptVaultField(
    { ciphertext: row.encryptedAddress, iv: row.ivAddress, authTag: row.authTagAddress },
    row.keyVersion,
  );
  return {
    donorId: row.donorId,
    hoTen: row.hoTen,
    nhomMauHiem: row.nhomMauHiem,
    soDienThoai,
    diaChi,
    expiresAt: row.expiresAt,
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseAuditKeyValue(chiTiet: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of chiTiet.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) result[key] = val;
  }
  return result;
}

function getVaultActionLabel(hanhDong: string): string {
  switch (hanhDong) {
    case 'VAULT_UNLOCK_REQUESTED':
      return 'Gửi yêu cầu mở két qua OTP Gmail';
    case 'VAULT_UNLOCK_OTP_VERIFIED':
      return 'Xác minh OTP Gmail thành công';
    case 'VAULT_UNLOCK_APPROVED':
      return 'Lãnh đạo phê duyệt mở két';
    case 'VAULT_EMERGENCY_UNLOCKED':
      return 'Bác sĩ mở két khẩn cấp (xác nhận trách nhiệm)';
    case 'VAULT_REVEAL_VIEWED':
      return 'Giải mã & xem thông tin liên hệ người hiến';
    case 'VAULT_UPSERT':
      return 'Cập nhật mã hóa hồ sơ vào két máu hiếm';
    default:
      return hanhDong;
  }
}

export async function listSecurityAuditLogs() {
  const logs = await queryAuditLogs(100);
  const requestIds = new Set<string>();
  const donorIds = new Set<string>();
  const parsedByLogId = new Map<string, Record<string, string>>();

  for (const log of logs) {
    const parsed = parseAuditKeyValue(log.chiTiet ?? '');
    parsedByLogId.set(log.id, parsed);
    if (parsed.requestId && UUID_REGEX.test(parsed.requestId)) {
      requestIds.add(parsed.requestId.toUpperCase());
    }
    if (parsed.donorId && UUID_REGEX.test(parsed.donorId)) {
      donorIds.add(parsed.donorId.toUpperCase());
    }
  }

  const vaultRequests = await queryVaultRequestsByIds([...requestIds]);
  const requestMap = new Map(
    vaultRequests.map((r) => [r.requestId.toUpperCase(), r]),
  );
  for (const req of vaultRequests) {
    if (req.donorId && UUID_REGEX.test(req.donorId)) {
      donorIds.add(req.donorId.toUpperCase());
    }
  }

  const vaultDonors = await queryVaultDonorsByIds([...donorIds]);
  const donorMap = new Map(
    vaultDonors.map((d) => [d.donorId.toUpperCase(), d]),
  );

  return logs.map((log) => {
    const parsed = parsedByLogId.get(log.id) ?? {};
    const reqInfo = parsed.requestId
      ? requestMap.get(parsed.requestId.toUpperCase())
      : undefined;
    const resolvedDonorId = parsed.donorId ?? reqInfo?.donorId;
    const donorInfo = resolvedDonorId
      ? donorMap.get(resolvedDonorId.toUpperCase())
      : undefined;

    const isVault = log.hanhDong.startsWith('VAULT_');
    if (!isVault) {
      return {
        ...log,
        noiDungChiTiet: null,
        vaultMeta: null,
      };
    }

    const maBenhAn = parsed.maBenhAn ?? reqInfo?.maBenhAn ?? null;
    const openerName = parsed.openerName ?? reqInfo?.nguoiMoHoTen ?? null;
    const openerIdNumber = parsed.openerId ?? reqInfo?.nguoiMoId ?? null;
    const reason = parsed.reason ?? reqInfo?.lyDoMo ?? null;
    const nhomMauHiem =
      donorInfo?.nhomMauHiem ??
      (donorInfo ? `${donorInfo.nhomMau}${donorInfo.rhFactor ?? ''}` : null);
    const unlockMode =
      log.hanhDong === 'VAULT_EMERGENCY_UNLOCKED' ||
      parsed.responsibilityConfirmed === 'true'
        ? 'Mở khẩn cấp (BS chịu trách nhiệm)'
        : log.hanhDong === 'VAULT_UNLOCK_REQUESTED' ||
          log.hanhDong === 'VAULT_UNLOCK_OTP_VERIFIED'
        ? 'Xác thực OTP Gmail lãnh đạo'
        : reqInfo?.approverEmail
        ? `Phê duyệt bởi ${reqInfo.approverEmail}`
        : log.hanhDong === 'VAULT_REVEAL_VIEWED'
        ? reqInfo && !reqInfo.approverEmail
          ? 'Đã mở quyền xem (15 phút)'
          : null
        : null;

    const rawParsedExpiresAt =
      parsed.expiresAt && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(parsed.expiresAt)
        ? `${parsed.expiresAt}Z`
        : parsed.expiresAt;
    const expiresAt =
      (reqInfo?.expiresAt ? reqInfo.expiresAt.toISOString() : null) ??
      rawParsedExpiresAt ??
      null;

    const summaryParts = [getVaultActionLabel(log.hanhDong)];
    if (donorInfo) {
      summaryParts.push(
        `Người hiến: ${donorInfo.hoTen}${nhomMauHiem ? ` (${nhomMauHiem})` : ''}`,
      );
    }
    if (maBenhAn) {
      summaryParts.push(`Mã bệnh án: ${maBenhAn}`);
    }
    if (openerName) {
      summaryParts.push(
        `Người mở: ${openerName}${openerIdNumber ? ` (ID: ${openerIdNumber})` : ''}`,
      );
    }
    if (reason) {
      summaryParts.push(`Lý do: ${reason}`);
    }

    return {
      ...log,
      noiDungChiTiet: summaryParts.join(' — '),
      vaultMeta: {
        actionLabel: getVaultActionLabel(log.hanhDong),
        requestId: parsed.requestId ?? reqInfo?.requestId ?? null,
        donorId: resolvedDonorId ?? null,
        donorName: donorInfo?.hoTen ?? null,
        nhomMauHiem,
        maBenhAn,
        openerName,
        openerIdNumber,
        reason,
        unlockMode,
        requestStatus: reqInfo?.trangThai ?? null,
        approverEmail: reqInfo?.approverEmail ?? null,
        expiresAt,
      },
    };
  });
}

export async function createManualBloodBags(options: {
  input: CreateManualBloodBagsInput;
  actorId: string;
  actorRole: string;
  hospitalId: string | null;
}) {
  const { input, actorId, actorRole, hospitalId } = options;
  const isHospital = actorRole === 'HOSPITAL_STAFF' && Boolean(hospitalId);
  const trangThai = isHospital ? 'HOSPITAL_RECEIVED' : input.trangThai;
  const destinationHospitalId = isHospital ? hospitalId : null;

  return insertManualBloodBags({
    nhomMau: input.nhomMau,
    rhFactor: input.rhFactor,
    theTich: input.theTich,
    viTriKhoLanh: input.viTriKhoLanh ?? null,
    trangThai,
    destinationHospitalId,
    nguonGoc: input.nguonGoc ?? null,
    quantity: input.quantity,
    actorId,
  });
}
