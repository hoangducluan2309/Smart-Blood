import '../helpers/test-env.js';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';

import { mainPool } from '../../backend/src/config/database.js';
import { env } from '../../backend/src/config/env.js';
import { memoryStore } from '../../backend/src/shared/memory-store.js';
import {
  apiRequest,
  loginAs,
  startTestServer,
  stopTestServer,
} from '../helpers/http-test-helper.js';

let server: Server;
let baseUrl = '';
let staffToken = '';
let adminToken = '';
let directorToken = '';
let doctorDongNaiToken = '';
let doctorThongNhatToken = '';

function todayVn(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

function runAdminSql(query: string): void {
  const args = ['-S', '127.0.0.1,1433', '-d', 'HienMauDB', '-E', '-I', '-b', '-Q', query];
  execFileSync('sqlcmd', args);
}

async function createActiveEvent(): Promise<string> {
  const created = await apiRequest<{ id: string }>(baseUrl, {
    method: 'POST',
    path: '/api/v1/events',
    token: staffToken,
    body: {
      tenSuKien: 'Security Test Drive',
      diaDiem: 'Bien Hoa Center',
      ngayToChuc: todayVn(),
      gioBatDau: '00:00',
      gioKetThuc: '23:59',
      chiTieuSoLuong: 30,
    },
  });
  assert.equal(created.status, 201);
  const eventId = created.body.data!.id;
  await apiRequest(baseUrl, {
    method: 'PATCH',
    path: `/api/v1/events/${eventId}/status`,
    token: adminToken,
    body: { trangThai: 'ACTIVE' },
  });
  return eventId;
}

async function submitDonor(options: {
  eventId: string;
  cccd: string;
  hoTen?: string;
  ngaySinh?: string;
}): Promise<{ status: number; checkInId?: string; code?: string }> {
  const res = await apiRequest<{ checkInId: string }>(baseUrl, {
    method: 'POST',
    path: '/api/v1/public/checkin/submit',
    body: {
      clientRequestId: crypto.randomUUID(),
      eventId: options.eventId,
      cccd: options.cccd,
      hoTen: options.hoTen ?? 'Tran Thi Minh',
      ngaySinh: options.ngaySinh ?? '1993-04-10',
      gioiTinh: 'NU',
      soDienThoai: '0908111222',
      diaChi: '45 Vo Thi Sau, Bien Hoa',
      luongMauDangKy: 350,
      daDongYXuLyDuLieu: true,
      khaiBaoSucKhoe: 'Suc khoe binh thuong',
    },
  });
  return { status: res.status, checkInId: res.body.data?.checkInId, code: res.body.error?.code };
}

async function runClinicalAndRapid(checkInId: string): Promise<string> {
  const clinBody = {
    checkInId, huyetApTamThu: 115, huyetApTamTruong: 75, nhipTim: 72,
    canNang: 56, theTichDuocPhep: 350, ketLuan: 'DAT',
  };
  await apiRequest(baseUrl, {
    method: 'POST', path: '/api/v1/medical/exam/clinical', token: doctorDongNaiToken, body: clinBody,
  });
  const rapidBody = {
    checkInId, hemoglobin: 13.5, testHbsAg: 'AM_TINH', testHCV: 'AM_TINH',
    testHIV: 'AM_TINH', nhomMauXacNhan: 'AB', rhFactor: '-',
  };
  const rapid = await apiRequest<{ donorId: string }>(baseUrl, {
    method: 'POST', path: '/api/v1/medical/exam/rapid-test', token: doctorDongNaiToken, body: rapidBody,
  });
  return rapid.body.data!.donorId;
}

async function completeRareBloodDonation(eventId: string, cccd: string) {
  const sub = await submitDonor({ eventId, cccd });
  assert.equal(sub.status, 201);
  const checkInId = sub.checkInId!;
  const donorId = await runClinicalAndRapid(checkInId);
  const bag = await apiRequest<{ bloodBagId: string; maVachTuiMau: string }>(baseUrl, {
    method: 'POST',
    path: '/api/v1/medical/blood-bag/collect',
    token: doctorDongNaiToken,
    body: { checkInId, theTichThucTe: 350 },
  });
  await apiRequest(baseUrl, {
    method: 'POST',
    path: `/api/v1/inventory/blood-bag/${bag.body.data!.bloodBagId}/lab-result`,
    token: doctorDongNaiToken,
    body: { ketQuaSangLoc: 'DAT', nhomMauChinhThuc: 'AB', rhFactorChinhThuc: '-' },
  });
  return { donorId, maVachTuiMau: bag.body.data!.maVachTuiMau };
}

before(async () => {
  const started = await startTestServer();
  server = started.server;
  baseUrl = started.baseUrl;
  const pwd = 'SmartBlood@2026';
  staffToken = await loginAs(baseUrl, { identifier: 'staff@redcross-bienhoa.vn', matKhau: pwd });
  adminToken = await loginAs(baseUrl, { identifier: 'admin@redcross-bienhoa.vn', matKhau: pwd });
  directorToken = await loginAs(baseUrl, {
    identifier: 'director@redcross-bienhoa.vn',
    matKhau: pwd,
  });
  doctorDongNaiToken = await loginAs(baseUrl, {
    identifier: 'doctor@bvdongnai.vn',
    matKhau: pwd,
  });
  doctorThongNhatToken = await loginAs(baseUrl, {
    identifier: 'doctor@bvthongnhat.vn',
    matKhau: pwd,
  });
});

after(async () => {
  await stopTestServer(server);
});

describe('integration: medical rules, 84-day boundary & wrong DOB', () => {
  it('should enforce 83-day rejection, 84-day acceptance, and wrong DOB protection', async () => {
    const event1 = await createActiveEvent();
    const cccd = `075093${crypto.randomInt(100000, 999999)}`;
    const { donorId } = await completeRareBloodDonation(event1, cccd);

    const wrongLookup = await apiRequest<{ isNewDonor: boolean }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/public/checkin/lookup-cccd',
      body: { cccd, ngaySinh: '1999-01-01' },
    });
    assert.equal(wrongLookup.body.data?.isNewDonor, true);

    const event2 = await createActiveEvent();
    const mismatch = await submitDonor({
      eventId: event2,
      cccd,
      hoTen: 'Fake Name',
      ngaySinh: '1999-01-01',
    });
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.code, 'DONOR_IDENTITY_MISMATCH');

    runAdminSql(`UPDATE dbo.DonationHistory SET ngayHien = DATEADD(DAY, -83, SYSUTCDATETIME())
      WHERE donorId = '${donorId}';`);
    const day83 = await submitDonor({ eventId: event2, cccd });
    assert.equal(day83.status, 409);
    assert.equal(day83.code, 'DONATION_INTERVAL_NOT_MET');

    runAdminSql(`UPDATE dbo.DonationHistory SET ngayHien = DATEADD(DAY, -84, SYSUTCDATETIME())
      WHERE donorId = '${donorId}';`);
    const day84 = await submitDonor({ eventId: event2, cccd });
    assert.equal(day84.status, 201);
  });

  it('should transition clinical fail to TAM_HOAN and enforce TT 26/2013 weight/volume & BP rules', async () => {
    const eventId = await createActiveEvent();
    const cccd1 = `075092${crypto.randomInt(100000, 999999)}`;
    const sub1 = await submitDonor({ eventId, cccd: cccd1 });

    // Nu 43 kg (< 45 kg) dang ky 350 ml (> 250 ml) -> he thong tu chuyen TAM_HOAN theo Dieu 5 TT 26/2013
    const overVolRes = await apiRequest<{ buocHienTai: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/medical/exam/clinical',
      token: staffToken,
      body: {
        checkInId: sub1.checkInId,
        huyetApTamThu: 120,
        huyetApTamTruong: 80,
        nhipTim: 75,
        canNang: 43,
        theTichDuocPhep: 350,
        ketLuan: 'DAT',
      },
    });
    assert.equal(overVolRes.status, 200);
    assert.equal(overVolRes.body.data?.buocHienTai, 'TAM_HOAN');

    const cccd2 = `075092${crypto.randomInt(100000, 999999)}`;
    const sub2 = await submitDonor({ eventId, cccd: cccd2 });
    const deferRes = await apiRequest<{ buocHienTai: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/medical/exam/clinical',
      token: doctorDongNaiToken,
      body: {
        checkInId: sub2.checkInId,
        huyetApTamThu: 175,
        huyetApTamTruong: 105,
        nhipTim: 96,
        canNang: 58,
        theTichDuocPhep: null,
        ketLuan: 'TAM_HOAN',
        lyDo: 'Huyet ap cao tam thoi',
      },
    });
    assert.equal(deferRes.status, 200);
    assert.equal(deferRes.body.data?.buocHienTai, 'TAM_HOAN');
  });
});

describe('integration: vault zero-trust & cross-hospital IDOR', () => {
  it('should seal rare contact info, unlock with emailed OTP, and block expired grants', async () => {
    const eventId = await createActiveEvent();
    const cccd = `075091${crypto.randomInt(100000, 999999)}`;
    const { donorId, maVachTuiMau } = await completeRareBloodDonation(eventId, cccd);

    const donorRow = await mainPool.request()
      .input('DonorId', donorId)
      .query<{ soDienThoai: string | null; diaChi: string | null }>(
        'SELECT soDienThoai, diaChi FROM dbo.Donors WHERE id = CAST(@DonorId AS UNIQUEIDENTIFIER);',
      );
    assert.equal(donorRow.recordset[0]?.soDienThoai, null);
    assert.equal(donorRow.recordset[0]?.diaChi, null);

    const reqUnlock = await apiRequest<{ requestId: string; otpSentTo?: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/request-unlock',
      token: adminToken,
      body: { donorId, maBenhAn: 'BA-SEC-01' },
    });
    assert.equal(reqUnlock.status, 201, JSON.stringify(reqUnlock.body));
    const requestId = reqUnlock.body.data!.requestId;
    const expectedApprover = (env.VAULT_APPROVER_EMAIL || env.SMTP_USER || '').trim();
    assert.equal(reqUnlock.body.data!.otpSentTo, expectedApprover);
    const otp = memoryStore.get<{ otp: string }>(`otp:vault:${requestId}`)!.otp;

    const otpUnlock = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/unlock-with-otp',
      token: adminToken,
      body: { requestId, otp },
    });
    assert.equal(otpUnlock.status, 200, JSON.stringify(otpUnlock.body));

    const doctorRequest = await apiRequest<{ requestId: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/request-unlock',
      token: doctorDongNaiToken,
      body: { donorId, maBenhAn: 'BA-SEC-DOCTOR-01' },
    });
    assert.equal(doctorRequest.status, 201, JSON.stringify(doctorRequest.body));
    const doctorRequestId = doctorRequest.body.data!.requestId;
    const doctorOtp = memoryStore.get<{ otp: string }>(`otp:vault:${doctorRequestId}`)!.otp;

    const wrongRequesterUnlock = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/unlock-with-otp',
      token: directorToken,
      body: { requestId: doctorRequestId, otp: doctorOtp },
    });
    assert.equal(wrongRequesterUnlock.status, 403);
    assert.equal(wrongRequesterUnlock.body.error?.code, 'VAULT_ACCESS_DENIED');

    const doctorOtpUnlock = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/unlock-with-otp',
      token: doctorDongNaiToken,
      body: { requestId: doctorRequestId, otp: doctorOtp },
    });
    assert.equal(doctorOtpUnlock.status, 200, JSON.stringify(doctorOtpUnlock.body));

    const doctorReveal = await apiRequest(baseUrl, {
      method: 'GET',
      path: `/api/v1/vault/${doctorRequestId}/reveal`,
      token: doctorDongNaiToken,
    });
    assert.equal(doctorReveal.status, 200);

    const emergencyConsentRequired = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/emergency-unlock',
      token: doctorDongNaiToken,
      body: {
        donorId,
        maBenhAn: 'BA-SEC-EMERGENCY-01',
        openerName: 'BS. Trần Văn Bình',
        openerIdNumber: 'BS-DN-108',
        reason: 'Ca phẫu thuật cấp cứu cần máu hiếm ngay',
        responsibilityConfirmed: false,
      },
    });
    assert.equal(emergencyConsentRequired.status, 422);

    const emergencyUnlock = await apiRequest<{ requestId: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/emergency-unlock',
      token: doctorDongNaiToken,
      body: {
        donorId,
        maBenhAn: 'BA-SEC-EMERGENCY-01',
        openerName: 'BS. Trần Văn Bình',
        openerIdNumber: 'BS-DN-108',
        reason: 'Ca phẫu thuật cấp cứu cần máu hiếm ngay',
        responsibilityConfirmed: true,
      },
    });
    assert.equal(emergencyUnlock.status, 200, JSON.stringify(emergencyUnlock.body));

    const emergencyReveal = await apiRequest(baseUrl, {
      method: 'GET',
      path: `/api/v1/vault/${emergencyUnlock.body.data!.requestId}/reveal`,
      token: doctorDongNaiToken,
    });
    assert.equal(emergencyReveal.status, 200);

    const redCrossRequest = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/request-unlock',
      token: staffToken,
      body: { donorId, maBenhAn: 'BA-SEC-STAFF-01' },
    });
    assert.equal(redCrossRequest.status, 403);

    const noApproverRequired = await apiRequest<{ requestId: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/request-unlock',
      token: directorToken,
      body: { donorId, maBenhAn: 'BA-SEC-02' },
    });
    assert.equal(noApproverRequired.status, 201, JSON.stringify(noApproverRequired.body));
    const soloOtp = memoryStore.get<{ otp: string }>(`otp:vault:${noApproverRequired.body.data!.requestId}`)!.otp;
    const soloUnlock = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/vault/unlock-with-otp',
      token: directorToken,
      body: { requestId: noApproverRequired.body.data!.requestId, otp: soloOtp },
    });
    assert.equal(soloUnlock.status, 200, JSON.stringify(soloUnlock.body));

    runAdminSql(
      `UPDATE dbo.VaultUnlockRequests SET expiresAt = DATEADD(MINUTE, -1, SYSUTCDATETIME())`
        + ` WHERE id = '${requestId}';`,
    );
    const expiredReveal = await apiRequest(baseUrl, {
      method: 'GET',
      path: `/api/v1/vault/${requestId}/reveal`,
      token: adminToken,
    });
    assert.equal(expiredReveal.status, 403);
    assert.equal(expiredReveal.body.error?.code, 'VAULT_GRANT_EXPIRED');

    await verifyHospitalIdor(maVachTuiMau);
  });
});

async function dispatchEmergencyBag(): Promise<string> {
  const alert = await apiRequest<{ emergency: { id: string } }>(baseUrl, {
    method: 'POST',
    path: '/api/v1/hospital/emergency-alert',
    token: doctorDongNaiToken,
    body: {
      bloodType: 'AB',
      rhFactor: '-',
      unitsNeeded: 1,
      urgencyLevel: 'RAT_KHAN',
      patientCaseId: 'BA-IDOR-01',
    },
  });
  assert.equal(alert.status, 201, JSON.stringify(alert.body));
  const dispatch = await apiRequest<{ bags: Array<{ maVachTuiMau: string }> }>(baseUrl, {
    method: 'POST',
    path: '/api/v1/hospital/dispatch',
    token: staffToken,
    body: {
      hospitalId: '11111111-1111-1111-1111-111111111101',
      bloodType: 'AB',
      rhFactor: '-',
      unitsNeeded: 1,
      bienSoXe: '60B-999.01',
      taiXeHotline: '0909123456',
      emergencyRequestId: alert.body.data!.emergency.id,
    },
  });
  return dispatch.body.data!.bags[0]!.maVachTuiMau;
}

async function verifyHospitalIdor(_bagCode: string): Promise<void> {
  const dispatchedCode = await dispatchEmergencyBag();
  const wrongHospital = await apiRequest(baseUrl, {
    method: 'POST',
    path: '/api/v1/hospital/verify-and-receive',
    token: doctorThongNhatToken,
    body: { bagCode: dispatchedCode, temperatureRecorded: 4.1 },
  });
  assert.equal(wrongHospital.status, 400);
  assert.equal(wrongHospital.body.error?.code, 'WRONG_DESTINATION_HOSPITAL');
}

describe('integration: brute-force lock & admin user unlock management', () => {
  it('should temporarily lock after 5 bad logins and allow admin unlock', async () => {
    const cccd = `075090${crypto.randomInt(100000, 999999)}`;
    const email = `locktest.${cccd}@smartblood-test.vn`;
    const eventId = await createActiveEvent();
    await submitDonor({ eventId, cccd });
    await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/register-donor',
      body: { cccd, ngaySinh: '1993-04-10', email, matKhau: 'RightPass@2026' },
    });
    const otp = memoryStore.get<{ otp: string }>(`otp:verify:${email}`)!.otp;
    const verified = await apiRequest<{ user: { userId: string } }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/verify-email-otp',
      body: { email, cccd, ngaySinh: '1993-04-10', otp },
    });
    const userId = verified.body.data!.user.userId;

    for (let i = 0; i < 4; i += 1) {
      const fail = await apiRequest(baseUrl, {
        method: 'POST',
        path: '/api/v1/auth/login',
        body: { identifier: email, matKhau: 'WrongPass!123' },
      });
      assert.equal(fail.status, 401);
    }
    const fifth = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { identifier: email, matKhau: 'WrongPass!123' },
    });
    assert.equal(fifth.status, 429);
    assert.equal(fifth.body.error?.code, 'ACCOUNT_TEMPORARILY_LOCKED');

    const users = await apiRequest<{
      items: Array<{ id: string; trangThai: string; tempLocked: boolean }>;
    }>(baseUrl, { method: 'GET', path: '/api/v1/admin/users?limit=all', token: adminToken });
    const listed = users.body.data?.items.find((u) => u.id === userId);
    assert.equal(listed?.trangThai, 'ACTIVE');
    assert.equal(listed?.tempLocked, true);

    const adminUnlock = await apiRequest(baseUrl, {
      method: 'PATCH',
      path: `/api/v1/admin/users/${userId}/status`,
      token: adminToken,
      body: { trangThai: 'ACTIVE' },
    });
    assert.equal(adminUnlock.status, 200);
    const okLogin = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { identifier: email, matKhau: 'RightPass@2026' },
    });
    assert.equal(okLogin.status, 200);

    const lockedRes = await apiRequest(baseUrl, {
      method: 'PATCH',
      path: `/api/v1/admin/users/${userId}/status`,
      token: adminToken,
      body: { trangThai: 'LOCKED' },
    });
    assert.equal(lockedRes.status, 200);
    const blockedLogin = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { identifier: email, matKhau: 'RightPass@2026' },
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.body.error?.code, 'ACCOUNT_LOCKED_BY_ADMIN');
  });

  it('should support admin user stats, hospital list, user creation, and role updates', async () => {
    // 1. Stats
    const statsRes = await apiRequest<{
      totalUsers: number;
      activeUsers: number;
      adminUsers: number;
    }>(baseUrl, {
      method: 'GET',
      path: '/api/v1/admin/users/stats',
      token: adminToken,
    });
    assert.equal(statsRes.status, 200);
    assert.ok(statsRes.body.data!.totalUsers >= 5);
    assert.ok(statsRes.body.data!.adminUsers >= 2);

    // 2. Hospitals
    const hospRes = await apiRequest<Array<{ id: string; tenBenhVien: string }>>(baseUrl, {
      method: 'GET',
      path: '/api/v1/hospital/hospitals',
      token: adminToken,
    });
    assert.equal(hospRes.status, 200);
    assert.ok(hospRes.body.data!.length >= 2);
    const firstHospId = hospRes.body.data![0]!.id;

    // 3. Create user
    const uniqueEmail = `admincreated.${Date.now()}@smartblood-test.vn`;
    const createRes = await apiRequest<{ id: string; email: string; vaiTro: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/admin/users',
      token: adminToken,
      body: {
        email: uniqueEmail,
        matKhau: 'SmartBlood@2026',
        vaiTro: 'RED_CROSS_STAFF',
        hospitalId: null,
        laNguoiPheDuyet: false,
      },
    });
    assert.equal(createRes.status, 201);
    const newId = createRes.body.data!.id;

    // 4. Update role
    const updateRoleRes = await apiRequest<{ vaiTro: string; hospitalId: string }>(baseUrl, {
      method: 'PATCH',
      path: `/api/v1/admin/users/${newId}/role`,
      token: adminToken,
      body: {
        vaiTro: 'HOSPITAL_STAFF',
        hospitalId: firstHospId,
        laNguoiPheDuyet: false,
      },
    });
    assert.equal(updateRoleRes.status, 200);
    assert.equal(updateRoleRes.body.data?.vaiTro, 'HOSPITAL_STAFF');
    assert.equal(updateRoleRes.body.data?.hospitalId, firstHospId);

    // 5. Query with search filter
    const searchRes = await apiRequest<{ items: Array<{ email: string }> }>(baseUrl, {
      method: 'GET',
      path: `/api/v1/admin/users?q=${encodeURIComponent(uniqueEmail)}`,
      token: adminToken,
    });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.data?.items.length, 1);
    assert.equal(searchRes.body.data?.items[0]?.email, uniqueEmail);
  });

  it('should support full donor registration with personal info, /auth/me, and profile update', async () => {
    const rawCccd = `079${Date.now().toString().slice(-9)}`;
    const email = `newdonor.${rawCccd}@smartblood-test.vn`;
    const password = 'DonorPass@2026';

    const reg = await apiRequest<{ userId: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/register-donor',
      body: {
        cccd: rawCccd,
        ngaySinh: '1995-10-20',
        email,
        matKhau: password,
        hoTen: 'Trần Văn Mới',
        gioiTinh: 'NAM',
        soDienThoai: '0912345678',
        diaChi: '123 Đường 30/4, Biên Hòa, Đồng Nai',
        nhomMau: 'O',
        rhFactor: '+',
      },
    });
    assert.equal(reg.status, 201);
    const userId = reg.body.data!.userId;

    const otpState = memoryStore.get<{ otp: string }>(`otp:verify:${email}`);
    assert.ok(otpState?.otp);

    const verify = await apiRequest<{
      accessToken: string;
      profile: { hoTen: string; soDienThoai: string };
    }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/verify-email-otp',
      body: {
        email,
        cccd: rawCccd,
        ngaySinh: '1995-10-20',
        otp: otpState.otp,
      },
    });
    assert.equal(verify.status, 200);
    assert.equal(verify.body.data?.profile?.hoTen, 'Trần Văn Mới');
    assert.equal(verify.body.data?.profile?.soDienThoai, '0912345678');
    const donorToken = verify.body.data!.accessToken;

    const meRes = await apiRequest<{
      profile: { cccd: string; hoTen: string; soDienThoai: string; diaChi: string };
    }>(baseUrl, {
      method: 'GET',
      path: '/api/v1/auth/me',
      token: donorToken,
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data?.profile?.cccd, rawCccd);
    assert.equal(meRes.body.data?.profile?.hoTen, 'Trần Văn Mới');

    const profileRes = await apiRequest<{ hoTen: string; diaChi: string }>(baseUrl, {
      method: 'GET',
      path: '/api/v1/donor/profile',
      token: donorToken,
    });
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.body.data?.hoTen, 'Trần Văn Mới');

    const updateRes = await apiRequest<{ soDienThoai: string; diaChi: string }>(baseUrl, {
      method: 'PATCH',
      path: '/api/v1/donor/profile',
      token: donorToken,
      body: {
        soDienThoai: '0987654321',
        diaChi: '456 Cách Mạng Tháng 8, Biên Hòa, Đồng Nai',
      },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data?.soDienThoai, '0987654321');
    assert.equal(updateRes.body.data?.diaChi, '456 Cách Mạng Tháng 8, Biên Hòa, Đồng Nai');

    // 3. Dang ky lai voi CCCD da co tai khoan phai bao loi 400
    const dupCccdRes = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/register-donor',
      body: {
        cccd: rawCccd,
        ngaySinh: '1995-10-20',
        email: `another.${rawCccd}@smartblood-test.vn`,
        matKhau: 'NewPass@2026',
        hoTen: 'Trần Văn Mới',
        gioiTinh: 'NAM',
        soDienThoai: '0912345678',
        diaChi: '123 Đường 30/4, Biên Hòa',
      },
    });
    assert.equal(dupCccdRes.status, 400);

    // 4. So dien thoai khong dung 10 so phai bao loi 422
    const invalidPhoneRes = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/register-donor',
      body: {
        cccd: `079${Date.now().toString().slice(-9)}`,
        ngaySinh: '1995-10-20',
        email: `phoneerr.${Date.now()}@smartblood-test.vn`,
        matKhau: 'NewPass@2026',
        soDienThoai: '09123456789',
      },
    });
    assert.equal(invalidPhoneRes.status, 422);

    // 5. CCCD khong dung 12 so phai bao loi 422
    const invalidCccdRes = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/register-donor',
      body: {
        cccd: '12345678901',
        ngaySinh: '1995-10-20',
        email: `cccderr.${Date.now()}@smartblood-test.vn`,
        matKhau: 'NewPass@2026',
      },
    });
    assert.equal(invalidCccdRes.status, 422);
  });

  it('should support editing medical record and quick volume selection', async () => {
    const eventId = await createActiveEvent();
    const cccd = `07509${Math.floor(1000000 + Math.random() * 9000000)}`;
    const donorRes = await submitDonor({
      eventId,
      cccd,
      hoTen: 'Phạm Y Tế Mới',
      ngaySinh: '1992-05-15',
    });
    assert.equal(donorRes.status, 201, JSON.stringify(donorRes));
    const checkInId = donorRes.checkInId!;

    // 1. Quick volume selection (Doctor)
    const volRes = await apiRequest<{ luongMauDangKy: number }>(baseUrl, {
      method: 'PATCH',
      path: `/api/v1/medical/quick-volume/${checkInId}`,
      token: doctorDongNaiToken,
      body: { theTich: 450 },
    });
    assert.equal(volRes.status, 200, JSON.stringify(volRes.body));
    assert.equal(volRes.body.data?.luongMauDangKy, 450);

    // 2. Edit medical record (Doctor)
    const editRes = await apiRequest<{ buocHienTai: string; luongMauDangKy: number }>(baseUrl, {
      method: 'PUT',
      path: '/api/v1/medical/exam/edit',
      token: doctorDongNaiToken,
      body: {
        checkInId,
        huyetApTamThu: 118,
        huyetApTamTruong: 78,
        nhipTim: 74,
        canNang: 68,
        theTichDuocPhep: 450,
        ketLuan: 'DAT',
        hemoglobin: 14.2,
        testHbsAg: 'AM_TINH',
        testHCV: 'AM_TINH',
        testHIV: 'AM_TINH',
        nhomMauXacNhan: 'O',
        rhFactor: '+',
        buocHienTai: 'CHO_LAY_MAU',
      },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data?.buocHienTai, 'CHO_LAY_MAU');
    assert.equal(editRes.body.data?.luongMauDangKy, 450);

    // 3. Verify queue has updated record
    const qRes = await apiRequest<Array<{ checkInId: string; buocHienTai: string; barcode: string; cccd: string }>>(baseUrl, {
      method: 'GET',
      path: `/api/v1/medical/queue/${eventId}`,
      token: staffToken,
    });
    assert.equal(qRes.status, 200);
    const item = qRes.body.data?.find((i) => i.checkInId === checkInId);
    assert.ok(item);
    assert.equal(item.buocHienTai, 'CHO_LAY_MAU');
    assert.ok(item.barcode && item.barcode.startsWith('BAG-'));
    assert.equal(item.cccd, cccd);
  });
});
