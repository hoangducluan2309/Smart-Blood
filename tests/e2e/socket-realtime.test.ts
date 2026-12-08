import '../helpers/test-env.js';

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';

import { memoryStore } from '../../backend/src/shared/memory-store.js';
import {
  apiRequest,
  loginAs,
  startTestServer,
  stopTestServer,
} from '../helpers/http-test-helper.js';
import { connectSocketNamespace } from '../helpers/socket-test-helper.js';

let server: Server;
let baseUrl = '';
let staffToken = '';
let adminToken = '';
let doctorToken = '';

function todayVn(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

async function createTodayEvent(): Promise<string> {
  const created = await apiRequest<{ id: string }>(baseUrl, {
    method: 'POST',
    path: '/api/v1/events',
    token: staffToken,
    body: {
      tenSuKien: 'Socket Realtime Drive',
      diaDiem: 'Nha Van Hoa Bien Hoa',
      ngayToChuc: todayVn(),
      gioBatDau: '00:00',
      gioKetThuc: '23:59',
      chiTieuSoLuong: 40,
    },
  });
  const eventId = created.body.data!.id;
  await apiRequest(baseUrl, {
    method: 'PATCH',
    path: `/api/v1/events/${eventId}/status`,
    token: adminToken,
    body: { trangThai: 'ACTIVE' },
  });
  return eventId;
}

before(async () => {
  const started = await startTestServer();
  server = started.server;
  baseUrl = started.baseUrl;
  const pwd = 'SmartBlood@2026';
  staffToken = await loginAs(baseUrl, { identifier: 'staff@redcross-bienhoa.vn', matKhau: pwd });
  adminToken = await loginAs(baseUrl, { identifier: 'admin@redcross-bienhoa.vn', matKhau: pwd });
  doctorToken = await loginAs(baseUrl, { identifier: 'doctor@bvdongnai.vn', matKhau: pwd });
});

after(async () => {
  await stopTestServer(server);
});

describe('e2e: socket.io handshakes, privacy filter & red alert latency', () => {
  it('should reject unauthorized /staff and invalid /donor trackingToken handshakes', async () => {
    await assert.rejects(() =>
      connectSocketNamespace({ baseUrl, namespace: '/staff', auth: {} }),
    );
    await assert.rejects(() =>
      connectSocketNamespace({ baseUrl, namespace: '/staff', auth: { token: doctorToken } }),
    );
    await assert.rejects(() =>
      connectSocketNamespace({
        baseUrl,
        namespace: '/donor',
        auth: { checkInId: crypto.randomUUID(), trackingToken: 'invalid-token' },
      }),
    );
  });

  it('should emit queue/medical updates without PII on /display and /donor', async () => {
    const eventId = await createTodayEvent();
    const staffWs = await connectSocketNamespace({
      baseUrl,
      namespace: '/staff',
      auth: { token: staffToken, eventId },
    });
    const displayWs = await connectSocketNamespace({
      baseUrl,
      namespace: '/display',
      auth: { eventId },
    });

    const staffCheckInPromise = staffWs.waitForEvent('donor:checkin_submitted');
    const displayQueuePromise = displayWs.waitForEvent('queue:updated');

    const submit = await apiRequest<{ checkInId: string; trackingToken: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/public/checkin/submit',
      body: {
        clientRequestId: crypto.randomUUID(),
        eventId,
        cccd: `075095${crypto.randomInt(100000, 999999)}`,
        hoTen: 'Le Van Socket',
        ngaySinh: '1995-07-20',
        gioiTinh: 'NAM',
        soDienThoai: '0909888777',
        diaChi: '12 Le Loi, Bien Hoa',
        luongMauDangKy: 350,
        daDongYXuLyDuLieu: true,
        khaiBaoSucKhoe: 'Khoe manh',
      },
    });
    assert.equal(submit.status, 201);
    const { checkInId, trackingToken } = submit.body.data!;

    const staffFrame = await staffCheckInPromise;
    const displayFrame = await displayQueuePromise;
    assert.equal(staffFrame.payload.checkInId, checkInId);
    assert.equal(displayFrame.payload.hoTen, undefined);
    assert.equal(displayFrame.payload.lyDoTamHoan, undefined);

    const donorWs = await connectSocketNamespace({
      baseUrl,
      namespace: '/donor',
      auth: { checkInId, trackingToken },
    });
    const donorStepPromise = donorWs.waitForEvent('medical:step_updated');
    const staffStepPromise = staffWs.waitForEvent('medical:step_updated');
    const displayDeferPromise = displayWs.waitForEvent('queue:updated');

    await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/medical/exam/clinical',
      token: doctorToken,
      body: {
        checkInId,
        huyetApTamThu: 170,
        huyetApTamTruong: 100,
        nhipTim: 90,
        canNang: 60,
        theTichDuocPhep: null,
        ketLuan: 'TAM_HOAN',
        lyDo: 'Bi mat y te khong duoc lo',
      },
    });

    const [staffStep, donorStep, displayDefer] = await Promise.all([
      staffStepPromise,
      donorStepPromise,
      displayDeferPromise,
    ]);
    assert.equal(staffStep.payload.lyDoTamHoan, 'Bi mat y te khong duoc lo');
    assert.equal(donorStep.payload.lyDoTamHoan, undefined);
    assert.equal(displayDefer.payload.lyDoTamHoan, undefined);

    await Promise.all([staffWs.close(), displayWs.close(), donorWs.close()]);
  });

  it('should broadcast emergency:red_alert to /emergency within 1000ms', async () => {
    const emergencyWs = await connectSocketNamespace({
      baseUrl,
      namespace: '/emergency',
      auth: { token: staffToken },
    });
    const alertPromise = emergencyWs.waitForEvent('emergency:red_alert', 2000);
    alertPromise.catch(() => undefined);
    const startMs = Date.now();
    const res = await apiRequest<{ emergency: { id: string } }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/hospital/emergency-alert',
      token: doctorToken,
      body: {
        bloodType: 'AB',
        rhFactor: '-',
        unitsNeeded: 2,
        urgencyLevel: 'NGUY_CAP',
        patientCaseId: 'BA-WS-911',
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const frame = await alertPromise;
    assert.equal(frame.payload.emergencyId, res.body.data!.emergency.id);
    assert.ok(frame.receivedAtMs - startMs < 1000);
    await emergencyWs.close();
  });

  it('should deliver Red Cross CON_MAU / HET_MAU SOS responses realtime to hospital socket and persist in DB', async () => {
    const hospitalWs = await connectSocketNamespace({
      baseUrl,
      namespace: '/hospital',
      auth: { token: doctorToken },
    });

    const alertRes = await apiRequest<{ emergency: { id: string; hospitalId: string } }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/hospital/emergency-alert',
      token: doctorToken,
      body: {
        bloodType: 'O',
        rhFactor: '-',
        unitsNeeded: 2,
        urgencyLevel: 'NGUY_CAP',
        patientCaseId: 'BA-WS-911',
      },
    });
    assert.equal(alertRes.status, 201, JSON.stringify(alertRes.body));
    const emergencyId = alertRes.body.data!.emergency.id;

    // Hospital staff cannot respond on behalf of Red Cross
    const forbiddenResp = await apiRequest(baseUrl, {
      method: 'POST',
      path: `/api/v1/hospital/emergency/${emergencyId}/respond`,
      token: doctorToken,
      body: { stockStatus: 'HET_MAU' },
    });
    assert.equal(forbiddenResp.status, 403);

    // 1. Red Cross responds HET_MAU
    const hetMauEventPromise = hospitalWs.waitForEvent('emergency:updated', 2000);
    hetMauEventPromise.catch(() => undefined);
    const hetMauRes = await apiRequest<{
      id: string;
      trangThaiXuLy: string;
      phanHoiKhoMau: string;
      ghiChuPhanHoi: string | null;
    }>(baseUrl, {
      method: 'POST',
      path: `/api/v1/hospital/emergency/${emergencyId}/respond`,
      token: staffToken,
      body: {
        stockStatus: 'HET_MAU',
        note: 'Kho trung tâm tạm hết O-, đề nghị mở Két máu hiếm',
      },
    });
    assert.equal(hetMauRes.status, 200, JSON.stringify(hetMauRes.body));
    assert.equal(hetMauRes.body.data!.trangThaiXuLy, 'ACKNOWLEDGED');
    assert.equal(hetMauRes.body.data!.phanHoiKhoMau, 'HET_MAU');

    const hetMauFrame = await hetMauEventPromise;
    assert.equal(hetMauFrame.payload.emergencyId, emergencyId);
    assert.equal(hetMauFrame.payload.phanHoiKhoMau, 'HET_MAU');
    assert.equal(
      hetMauFrame.payload.ghiChuPhanHoi,
      'Kho trung tâm tạm hết O-, đề nghị mở Két máu hiếm',
    );

    // 2. Red Cross updates to CON_MAU
    const conMauEventPromise = hospitalWs.waitForEvent('emergency:updated', 2000);
    conMauEventPromise.catch(() => undefined);
    const conMauRes = await apiRequest<{
      id: string;
      phanHoiKhoMau: string;
      ghiChuPhanHoi: string | null;
    }>(baseUrl, {
      method: 'POST',
      path: `/api/v1/hospital/emergency/${emergencyId}/respond`,
      token: staffToken,
      body: {
        stockStatus: 'CON_MAU',
        note: 'Đã bổ sung 2 túi O-, đang chuẩn bị xe 115',
      },
    });
    assert.equal(conMauRes.status, 200, JSON.stringify(conMauRes.body));
    assert.equal(conMauRes.body.data!.phanHoiKhoMau, 'CON_MAU');

    const conMauFrame = await conMauEventPromise;
    assert.equal(conMauFrame.payload.emergencyId, emergencyId);
    assert.equal(conMauFrame.payload.phanHoiKhoMau, 'CON_MAU');

    // 3. Hospital fetches persisted list and sees CON_MAU + note
    const listRes = await apiRequest<
      Array<{ id: string; phanHoiKhoMau?: string | null; ghiChuPhanHoi?: string | null }>
    >(baseUrl, {
      method: 'GET',
      path: '/api/v1/hospital/emergency-requests',
      token: doctorToken,
    });
    assert.equal(listRes.status, 200);
    const persisted = listRes.body.data!.find((item) => item.id === emergencyId);
    assert.ok(persisted);
    assert.equal(persisted!.phanHoiKhoMau, 'CON_MAU');
    assert.equal(persisted!.ghiChuPhanHoi, 'Đã bổ sung 2 túi O-, đang chuẩn bị xe 115');

    await hospitalWs.close();
  });

  it('should stream approval and all medical desk steps continuously to authenticated donor portal socket', async () => {
    await assert.rejects(() =>
      connectSocketNamespace({ baseUrl, namespace: '/donor', auth: { token: doctorToken } }),
    );

    const cccd = `075096${crypto.randomInt(100000, 999999)}`;
    const email = `donor.${cccd}@smartblood-test.vn`;
    const reg = await apiRequest<{ accessToken?: string }>(baseUrl, {
      method: 'POST',
      path: '/api/v1/auth/register-donor',
      body: {
        cccd,
        ngaySinh: '1996-05-10',
        email,
        matKhau: 'DonorPass@2026',
        hoTen: 'Tran Thi Realtime',
        gioiTinh: 'NU',
        soDienThoai: '0909123456',
        diaChi: '45 Dong Khoi, Bien Hoa',
        nhomMau: 'A',
        rhFactor: '+',
      },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    let donorToken = reg.body.data?.accessToken ?? '';
    if (!donorToken) {
      const otpState = memoryStore.get<{ otp: string }>(`otp:verify:${email}`);
      const verify = await apiRequest<{ accessToken: string }>(baseUrl, {
        method: 'POST',
        path: '/api/v1/auth/verify-email-otp',
        body: { email, cccd, ngaySinh: '1996-05-10', otp: otpState!.otp },
      });
      assert.equal(verify.status, 200, JSON.stringify(verify.body));
      donorToken = verify.body.data!.accessToken;
    }

    const eventId = await createTodayEvent();
    const donorWs = await connectSocketNamespace({
      baseUrl,
      namespace: '/donor',
      auth: { token: donorToken },
    });

    const scheduleRes = await apiRequest<{ id: string; buocHienTai: string; trangThaiDuyet: string }>(
      baseUrl,
      {
        method: 'POST',
        path: '/api/v1/donor/register-schedule',
        token: donorToken,
        body: {
          eventId,
          luongMauDangKy: 350,
          khaiBaoSucKhoe: 'Khoe manh binh thuong',
        },
      },
    );
    assert.equal(scheduleRes.status, 201, JSON.stringify(scheduleRes.body));
    const checkInId = scheduleRes.body.data!.id;
    assert.equal(scheduleRes.body.data!.trangThaiDuyet, 'CHO_DUYET');
    assert.equal(scheduleRes.body.data!.buocHienTai, 'CHO_KHAM');

    // 1. Red Cross approves schedule
    const approvalPromise = donorWs.waitForEvent('donor:approval_updated');
    const approveStepPromise = donorWs.waitForEvent('medical:step_updated');
    const approveRes = await apiRequest(baseUrl, {
      method: 'PATCH',
      path: `/api/v1/events/approvals/${checkInId}`,
      token: staffToken,
      body: { trangThaiDuyet: 'DA_DUYET' },
    });
    assert.equal(approveRes.status, 200, JSON.stringify(approveRes.body));
    const [approvalFrame, approveStepFrame] = await Promise.all([
      approvalPromise,
      approveStepPromise,
    ]);
    assert.equal(approvalFrame.payload.trangThaiDuyet, 'DA_DUYET');
    assert.equal(approveStepFrame.payload.buocHienTai, 'CHO_KHAM');

    // 2. Clinical exam passes -> CHO_XET_NGHIEM
    const step2Promise = donorWs.waitForEvent('medical:step_updated');
    const examRes = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/medical/exam/clinical',
      token: doctorToken,
      body: {
        checkInId,
        huyetApTamThu: 120,
        huyetApTamTruong: 80,
        nhipTim: 75,
        canNang: 55,
        theTichDuocPhep: 350,
        ketLuan: 'DAT',
      },
    });
    assert.equal(examRes.status, 200, JSON.stringify(examRes.body));
    const step2Frame = await step2Promise;
    assert.equal(step2Frame.payload.buocHienTai, 'CHO_XET_NGHIEM');

    // 3. Rapid test passes -> CHO_LAY_MAU
    const step3Promise = donorWs.waitForEvent('medical:step_updated');
    const rapidRes = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/medical/exam/rapid-test',
      token: doctorToken,
      body: {
        checkInId,
        hemoglobin: 13.5,
        testHbsAg: 'AM_TINH',
        testHCV: 'AM_TINH',
        testHIV: 'AM_TINH',
        nhomMauXacNhan: 'A',
        rhFactor: '+',
      },
    });
    assert.equal(rapidRes.status, 200, JSON.stringify(rapidRes.body));
    const step3Frame = await step3Promise;
    assert.equal(step3Frame.payload.buocHienTai, 'CHO_LAY_MAU');

    // 4. Blood bag collection -> HOAN_THANH
    const step4Promise = donorWs.waitForEvent('medical:step_updated');
    step4Promise.catch(() => undefined);
    const collectRes = await apiRequest(baseUrl, {
      method: 'POST',
      path: '/api/v1/medical/blood-bag/collect',
      token: doctorToken,
      body: {
        checkInId,
        theTichThucTe: 350,
      },
    });
    assert.equal(collectRes.status, 201, JSON.stringify(collectRes.body));
    const step4Frame = await step4Promise;
    assert.equal(step4Frame.payload.buocHienTai, 'HOAN_THANH');

    // Verify REST API returns buocHienTai + bloodBagStatus
    const myRegs = await apiRequest<
      Array<{ id: string; trangThaiDuyet: string; buocHienTai: string; bloodBagStatus: string | null }>
    >(baseUrl, {
      method: 'GET',
      path: '/api/v1/donor/my-registrations',
      token: donorToken,
    });
    assert.equal(myRegs.status, 200);
    const matched = myRegs.body.data!.find((r) => r.id.toLowerCase() === checkInId.toLowerCase());
    assert.ok(matched);
    assert.equal(matched.trangThaiDuyet, 'DA_DUYET');
    assert.equal(matched.buocHienTai, 'HOAN_THANH');
    assert.equal(matched.bloodBagStatus, 'QUARANTINE');

    await donorWs.close();
  });
});
