import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isEmergencyFromPartnerHospital,
  isPartnerHospitalId,
  resolveEmergencyHospitalId,
} from '../../backend/src/modules/hospital/sos-access.js';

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
});
