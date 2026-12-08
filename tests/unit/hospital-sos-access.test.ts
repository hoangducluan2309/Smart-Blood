import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildLeaderEscalationEmailContent,
  isEmergencyFromPartnerHospital,
  isPartnerHospitalId,
  resolveEmergencyHospitalId,
  resolveLeaderEscalationEmails,
} from '../../backend/src/modules/hospital/sos-access.js';
import { respondEmergencySchema } from '../../backend/src/modules/hospital/schemas.js';

const DONG_NAI_ID = '11111111-1111-1111-1111-111111111101';
const THONG_NHAT_ID = '11111111-1111-1111-1111-111111111102';

describe('hospital SOS partner access', () => {
  it('supports dispatch only to the two partner hospitals', () => {
    assert.equal(isPartnerHospitalId(DONG_NAI_ID), true);
    assert.equal(isPartnerHospitalId(THONG_NHAT_ID.toUpperCase()), true);
    assert.equal(isPartnerHospitalId('11111111-1111-1111-1111-111111111103'), false);
    assert.equal(isPartnerHospitalId(null), false);
  });

  it('allows a hospital to acknowledge SOS requests from its partner', () => {
    assert.equal(isEmergencyFromPartnerHospital(DONG_NAI_ID, THONG_NHAT_ID), true);
    assert.equal(isEmergencyFromPartnerHospital(THONG_NHAT_ID, DONG_NAI_ID), true);
  });

  it('rejects own-hospital requests, unpaired hospitals, and unlinked accounts', () => {
    assert.equal(isEmergencyFromPartnerHospital(DONG_NAI_ID, DONG_NAI_ID), false);
    assert.equal(
      isEmergencyFromPartnerHospital('11111111-1111-1111-1111-111111111103', DONG_NAI_ID),
      false,
    );
    assert.equal(isEmergencyFromPartnerHospital(null, THONG_NHAT_ID), false);
  });

  it('compares hospital identifiers without case sensitivity', () => {
    assert.equal(
      isEmergencyFromPartnerHospital(DONG_NAI_ID.toUpperCase(), THONG_NHAT_ID.toUpperCase()),
      true,
    );
  });

  it('lets Admin issue SOS only for the two supported hospitals', () => {
    assert.equal(
      resolveEmergencyHospitalId({ vaiTro: 'ADMIN', hospitalId: null }, DONG_NAI_ID),
      DONG_NAI_ID,
    );
    assert.throws(() => resolveEmergencyHospitalId({ vaiTro: 'ADMIN', hospitalId: null }));
    assert.throws(() =>
      resolveEmergencyHospitalId(
        { vaiTro: 'ADMIN', hospitalId: null },
        '11111111-1111-1111-1111-111111111103',
      ),
    );
  });

  it('keeps hospital SOS scoped to the logged-in hospital', () => {
    assert.equal(
      resolveEmergencyHospitalId({ vaiTro: 'HOSPITAL_STAFF', hospitalId: THONG_NHAT_ID }),
      THONG_NHAT_ID,
    );
    assert.throws(() =>
      resolveEmergencyHospitalId(
        { vaiTro: 'HOSPITAL_STAFF', hospitalId: THONG_NHAT_ID },
        DONG_NAI_ID,
      ),
    );
    assert.throws(() =>
      resolveEmergencyHospitalId({ vaiTro: 'RED_CROSS_STAFF', hospitalId: null }, DONG_NAI_ID),
    );
  });

  it('resolves leadership escalation emails from both oncall and approver lists without duplicates', () => {
    assert.deepEqual(
      resolveLeaderEscalationEmails([], ['lanhdao@redcross.vn']),
      ['lanhdao@redcross.vn'],
    );
    assert.deepEqual(
      resolveLeaderEscalationEmails(
        [' trucban@redcross.vn ', 'LANHDAO@REDCROSS.VN'],
        ['lanhdao@redcross.vn', 'giamdoc@redcross.vn'],
      ),
      ['trucban@redcross.vn', 'LANHDAO@REDCROSS.VN', 'giamdoc@redcross.vn'],
    );
  });

  it('builds escaped Vietnamese leadership escalation email content for 2-minute SOS timeout', () => {
    const email = buildLeaderEscalationEmailContent({
      emergencyId: '11111111-1111-1111-1111-111111111999',
      tenBenhVien: 'Bệnh viện <Đa khoa> Đồng Nai',
      maBenhAn: 'BA-SOS-01',
      bloodLabel: 'O-',
      unitsNeeded: 3,
      mucDoKhan: 'NGUY_CAP',
      createdAt: new Date('2026-04-20T05:00:00.000Z'),
      timeoutMinutes: 2,
      appBaseUrl: 'https://smartblood.vn/',
    });

    assert.match(email.subject, /BÁO LÃNH ĐẠO/);
    assert.match(email.subject, /2 phút/);
    assert.match(email.html, /Bệnh viện &lt;Đa khoa&gt; Đồng Nai/);
    assert.match(email.html, /BA-SOS-01/);
    assert.match(email.html, /3 túi nhóm O-/);
    assert.match(email.html, /https:\/\/smartblood\.vn\/app\/hospital/);
  });

  it('validates Red Cross SOS stock status response payload', () => {
    assert.equal(
      respondEmergencySchema.safeParse({ stockStatus: 'CON_MAU', note: 'Đang chuẩn bị xe 115' })
        .success,
      true,
    );
    assert.equal(respondEmergencySchema.safeParse({ stockStatus: 'HET_MAU' }).success, true);
    assert.equal(respondEmergencySchema.safeParse({ stockStatus: 'UNKNOWN' }).success, false);
  });
});
