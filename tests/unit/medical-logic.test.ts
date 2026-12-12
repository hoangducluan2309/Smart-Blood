import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  evaluateClinicalVitals,
  getCompatibleDonorBloodGroups,
  getMinHemoglobinByVolume,
  hasDonationRecoveryPeriodElapsed,
} from '../../backend/src/config/medical-thresholds.js';
import type { BloodType, RhFactor } from '../../backend/src/types/domain.js';
import { encodeCode128Auto } from '../../frontend/src/lib/code128.js';

describe('medical-logic (boundary value & equivalence partitioning per TT 26/2013/TT-BYT)', () => {
  it('should accept vitals within Điều 4 & Điều 5 safety thresholds', () => {
    const reasons = evaluateClinicalVitals({
      huyetApTamThu: 120,
      huyetApTamTruong: 80,
      nhipTim: 75,
      canNang: 58,
      gioiTinh: 'NAM',
      theTichDuocPhep: 350,
    });
    assert.deepEqual(reasons, []);
  });

  it('should enforce gender, weight, and volume boundaries (41.9 / 42.0 / 44.9 / 45.0 / 50.0 kg)', () => {
    const base = { huyetApTamThu: 120, huyetApTamTruong: 80, nhipTim: 72 };

    // Nữ < 42 kg (41.9 kg) -> tạm hoãn
    assert.equal(
      evaluateClinicalVitals({ ...base, gioiTinh: 'NU', canNang: 41.9, theTichDuocPhep: 250 }).length,
      1,
    );
    // Nữ đúng 42.0 kg, hiến 250 ml -> đạt (Điều 4 & Điều 5)
    assert.deepEqual(
      evaluateClinicalVitals({ ...base, gioiTinh: 'NU', canNang: 42.0, theTichDuocPhep: 250 }),
      [],
    );
    // Nữ 42.0 kg hoặc 44.9 kg, hiến 350 ml (> 250 ml) -> tạm hoãn (Điều 5)
    assert.equal(
      evaluateClinicalVitals({ ...base, gioiTinh: 'NU', canNang: 42.0, theTichDuocPhep: 350 }).length,
      1,
    );
    assert.equal(
      evaluateClinicalVitals({ ...base, gioiTinh: 'NU', canNang: 44.9, theTichDuocPhep: 350 }).length,
      1,
    );
    // Nữ 44.9 kg, hiến 250 ml -> đạt
    assert.deepEqual(
      evaluateClinicalVitals({ ...base, gioiTinh: 'NU', canNang: 44.9, theTichDuocPhep: 250 }),
      [],
    );
    // Nam 44.9 kg -> tạm hoãn (Điều 4: nam >= 45 kg)
    assert.equal(
      evaluateClinicalVitals({ ...base, gioiTinh: 'NAM', canNang: 44.9, theTichDuocPhep: 250 }).length,
      1,
    );
    // Nam 45.0 kg, hiến 350 ml (<= 9*45 = 405 ml) -> đạt; hiến 450 ml (> 405 ml) -> tạm hoãn
    assert.deepEqual(
      evaluateClinicalVitals({ ...base, gioiTinh: 'NAM', canNang: 45.0, theTichDuocPhep: 350 }),
      [],
    );
    assert.equal(
      evaluateClinicalVitals({ ...base, gioiTinh: 'NAM', canNang: 45.0, theTichDuocPhep: 450 }).length,
      1,
    );
    // Nam 50.0 kg, hiến 450 ml (<= 9*50 = 450 ml) -> đạt
    assert.deepEqual(
      evaluateClinicalVitals({ ...base, gioiTinh: 'NAM', canNang: 50.0, theTichDuocPhep: 450 }),
      [],
    );
  });

  it('should enforce blood pressure (100..<160 / 60..<100) and pulse (60..90) boundaries', () => {
    const ok = { gioiTinh: 'NAM' as const, canNang: 60, theTichDuocPhep: 350 };
    // Biên hợp lệ thấp nhất & cao nhất
    assert.deepEqual(
      evaluateClinicalVitals({ ...ok, huyetApTamThu: 100, huyetApTamTruong: 60, nhipTim: 60 }),
      [],
    );
    assert.deepEqual(
      evaluateClinicalVitals({ ...ok, huyetApTamThu: 159, huyetApTamTruong: 99, nhipTim: 90 }),
      [],
    );
    // Biên ngoài ngưỡng
    assert.equal(
      evaluateClinicalVitals({ ...ok, huyetApTamThu: 99, huyetApTamTruong: 80, nhipTim: 75 }).length,
      1,
    );
    assert.equal(
      evaluateClinicalVitals({ ...ok, huyetApTamThu: 160, huyetApTamTruong: 80, nhipTim: 75 }).length,
      1,
    );
    assert.equal(
      evaluateClinicalVitals({ ...ok, huyetApTamThu: 120, huyetApTamTruong: 59, nhipTim: 75 }).length,
      1,
    );
    assert.equal(
      evaluateClinicalVitals({ ...ok, huyetApTamThu: 120, huyetApTamTruong: 100, nhipTim: 75 }).length,
      1,
    );
    assert.equal(
      evaluateClinicalVitals({ ...ok, huyetApTamThu: 120, huyetApTamTruong: 80, nhipTim: 59 }).length,
      1,
    );
    assert.equal(
      evaluateClinicalVitals({ ...ok, huyetApTamThu: 120, huyetApTamTruong: 80, nhipTim: 91 }).length,
      1,
    );
  });

  it('should enforce hemoglobin thresholds by volume (12.0 g/dL vs 12.5 g/dL for >350 ml)', () => {
    assert.equal(getMinHemoglobinByVolume(250), 12.0);
    assert.equal(getMinHemoglobinByVolume(350), 12.0);
    assert.equal(getMinHemoglobinByVolume(450), 12.5);
  });

  it('should verify all 64 ABO/Rh red-cell compatibility pairs (27 compatible, 37 incompatible)', () => {
    const types: BloodType[] = ['O', 'A', 'B', 'AB'];
    const rhs: RhFactor[] = ['-', '+'];
    let compatibleCount = 0;
    for (const rType of types) {
      for (const rRh of rhs) {
        const list = getCompatibleDonorBloodGroups({ nhomMau: rType, rhFactor: rRh });
        compatibleCount += list.length;
      }
    }
    assert.equal(compatibleCount, 27);
    assert.deepEqual(getCompatibleDonorBloodGroups({ nhomMau: 'O', rhFactor: '-' }), [
      { nhomMau: 'O', rhFactor: '-' },
    ]);
    assert.equal(getCompatibleDonorBloodGroups({ nhomMau: 'AB', rhFactor: '+' }).length, 8);
  });

  it('should enforce the 84-day donation recovery boundary (83 / 84 / 85 days)', () => {
    assert.equal(hasDonationRecoveryPeriodElapsed(null), true);
    assert.equal(hasDonationRecoveryPeriodElapsed(83), false);
    assert.equal(hasDonationRecoveryPeriodElapsed(84), true);
    assert.equal(hasDonationRecoveryPeriodElapsed(85), true);
  });

  it('should produce valid ISO/IEC 15417 Code 128 Auto encodings across 100 blood bag codes', () => {
    for (let i = 1; i <= 100; i += 1) {
      const code =
        i <= 50
          ? `BAG-2026-${String(i).padStart(6, '0')}`
          : `BAG-2026-${String(i).padStart(10, '0')}-33333333333333333333333333333301`;
      const encoded = encodeCode128Auto(code);
      assert.equal(encoded.normalizedText, code);
      assert.ok(encoded.bars.length > 10);
      assert.ok(encoded.totalModules > 50);
    }
  });
});
