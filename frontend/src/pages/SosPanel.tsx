import { AlertCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Alert, Card } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, ApiClientError } from '../lib/api';
import type { BloodType, EmergencyRequestRecord, HospitalItem, RhFactor } from '../types/api';

export function SosPanel({
  hospitals,
  onCreated,
}: {
  hospitals: HospitalItem[];
  onCreated: (emergency: EmergencyRequestRecord) => void;
}) {
  const { user } = useAuth();
  const isAdmin = user?.vaiTro === 'ADMIN';
  const isHospitalStaff = user?.vaiTro === 'HOSPITAL_STAFF';

  const [hospitalId, setHospitalId] = useState('');
  const [bloodType, setBloodType] = useState<BloodType>('O');
  const [rhFactor, setRhFactor] = useState<RhFactor>('+');
  const [units, setUnits] = useState(2);
  const [urgency, setUrgency] = useState<'NGUY_CAP' | 'RAT_KHAN'>('NGUY_CAP');
  const [patientCaseId, setPatientCaseId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isAdmin && !isHospitalStaff) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      const response = await apiRequest<{ emergency: EmergencyRequestRecord }>(
        '/api/v1/hospital/emergency-alert',
        {
          method: 'POST',
          body: {
            hospitalId: isAdmin ? hospitalId : undefined,
            bloodType,
            rhFactor,
            unitsNeeded: units,
            urgencyLevel: urgency,
            patientCaseId: patientCaseId.trim(),
          },
        },
      );
      setNotice(
        isAdmin
          ? 'Đã tạo lệnh SOS. Kiểm tra tồn FEFO và xác nhận xuất kho trong biểu mẫu điều phối.'
          : 'Đã phát lệnh SOS; Admin/Hội Chữ thập đỏ sẽ điều phối máu theo FEFO.',
      );
      setPatientCaseId('');
      if (isAdmin) onCreated(response.data.emergency);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Phát lệnh SOS thất bại');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card id="hospital-sos-section" className="border-rose-200 p-5">
      <h2 className="mb-1 flex items-center gap-2 font-bold text-rose-700">
        <AlertCircle className="h-5 w-5" />
        Phát lệnh Báo động đỏ (SOS)
      </h2>
      <p className="mb-4 text-xs text-slate-500">
        {isAdmin
          ? 'Chọn bệnh viện cần hỗ trợ. Sau khi tạo SOS, hệ thống điền sẵn yêu cầu vào biểu mẫu điều phối FEFO.'
          : 'SOS ghi nhận nhu cầu cấp cứu; túi máu chỉ được xuất kho sau khi điều phối viên xác nhận điều phối FEFO.'}
      </p>

      {error && <div className="mb-3"><Alert tone="error" message={error} /></div>}
      {notice && <div className="mb-3"><Alert tone="success" message={notice} /></div>}

      <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {isAdmin && (
          <label className="text-xs font-medium text-slate-700 sm:col-span-2 xl:col-span-2">
            Bệnh viện cần hỗ trợ
            <select
              required
              value={hospitalId}
              onChange={(event) => setHospitalId(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Chọn bệnh viện</option>
              {hospitals.map((hospital) => (
                <option key={hospital.id} value={hospital.id}>
                  {hospital.tenBenhVien}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="text-xs font-medium text-slate-700">
          Nhóm máu
          <select
            value={bloodType}
            onChange={(event) => setBloodType(event.target.value as BloodType)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="AB">AB</option>
            <option value="O">O</option>
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700">
          Rh
          <select
            value={rhFactor}
            onChange={(event) => setRhFactor(event.target.value as RhFactor)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="+">Rh+</option>
            <option value="-">Rh-</option>
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700">
          Số túi cần
          <input
            type="number"
            min={1}
            max={50}
            required
            value={units}
            onChange={(event) => setUnits(Number(event.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="text-xs font-medium text-slate-700">
          Mức độ khẩn
          <select
            value={urgency}
            onChange={(event) => setUrgency(event.target.value as 'NGUY_CAP' | 'RAT_KHAN')}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="NGUY_CAP">NGUY CẤP</option>
            <option value="RAT_KHAN">RẤT KHẨN</option>
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700 sm:col-span-2 xl:col-span-2">
          Mã hồ sơ bệnh nhân
          <input
            type="text"
            required
            value={patientCaseId}
            onChange={(event) => setPatientCaseId(event.target.value)}
            placeholder="BN-CC-2026-009"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <div className="flex items-end sm:col-span-2 xl:col-span-2">
          <button
            type="submit"
            disabled={isSubmitting || (isAdmin && hospitals.length === 0)}
            className="w-full rounded-xl bg-rose-600 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? 'Đang phát lệnh...' : 'Phát lệnh SOS ngay'}
          </button>
        </div>
      </form>
    </Card>
  );
}
