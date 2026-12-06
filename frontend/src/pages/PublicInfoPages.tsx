import {
  Activity,
  AlertCircle,
  Ambulance,
  Award,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Droplets,
  Heart,
  HelpCircle,
  Hospital,
  Lock,
  Mail,
  MapPin,
  Phone,
  QrCode,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Footer } from '../components/Footer';
import { HeaderNav } from '../components/HeaderNav';
import { Badge, Card } from '../components/ui';

// ============================================================================
// 1. TRANG QUY TRÌNH & TIÊU CHUẨN HIẾN MÁU (GuidelinesPage)
// ============================================================================
export function GuidelinesPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <HeaderNav />

      <main className="max-w-5xl mx-auto px-4 py-10 md:py-14 space-y-12">
        <section className="grid gap-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(230px,0.8fr)] lg:items-center">
          <div className="space-y-4 text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1 text-xs font-bold text-rose-700">
              <ShieldCheck className="h-4 w-4" />
              Theo Thông tư 26/2013/TT-BYT của Bộ Y tế
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Quy trình &amp; Tiêu chuẩn An toàn Người hiến máu
            </h1>
            <p className="max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
              Hiến máu nhân đạo là nghĩa cử cao đẹp. Để đảm bảo an toàn tuyệt đối cho người hiến và
              chất lượng túi máu truyền cho người bệnh, vui lòng tham khảo các quy định y tế dưới đây.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 lg:grid-cols-1">
            <div className="rounded-2xl border border-rose-100 bg-rose-50/70 p-3">
              <div className="text-xl font-extrabold text-rose-700">4 bước</div>
              <div className="mt-1 text-xs leading-relaxed text-slate-600">Quy trình hiến máu</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-xl font-extrabold text-slate-800">84 ngày</div>
              <div className="mt-1 text-xs leading-relaxed text-slate-600">Khoảng cách tối thiểu giữa hai lần hiến</div>
            </div>
            <div className="rounded-2xl border border-sky-100 bg-sky-50/70 p-3">
              <div className="text-xl font-extrabold text-sky-700">2–6°C</div>
              <div className="mt-1 text-xs leading-relaxed text-slate-600">Nhiệt độ bảo quản túi máu</div>
            </div>
          </div>
        </section>

        {/* 4 BƯỚC HIẾN MÁU */}
        <section className="space-y-6">
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-3">
            <Activity className="h-5 w-5 text-rose-600" />
            Quy trình 4 bước tại ngày hội hiến máu
          </h2>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-5 border-rose-200 bg-white relative space-y-2.5 shadow-xs">
              <div className="h-9 w-9 rounded-xl bg-rose-100 text-rose-700 font-extrabold text-sm flex items-center justify-center">
                01
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Đăng ký &amp; Check-in QR</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Quét mã QR tại điểm hoặc nhập số thẻ CCCD trên điện thoại để tra cứu điều kiện y tế,
                lấy số thứ tự điện tử (STT) hoàn toàn tự động.
              </p>
            </Card>

            <Card className="p-5 border-slate-200 bg-white relative space-y-2.5 shadow-xs">
              <div className="h-9 w-9 rounded-xl bg-sky-100 text-sky-700 font-extrabold text-sm flex items-center justify-center">
                02
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Khám lâm sàng &amp; Tư vấn</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Bác sĩ kiểm tra huyết áp, đo nhịp tim, cân nặng và tiền sử sức khỏe. Bác sĩ trực
                tiếp chỉ định thể tích máu được phép hiến (250ml, 350ml hoặc 450ml).
              </p>
            </Card>

            <Card className="p-5 border-slate-200 bg-white relative space-y-2.5 shadow-xs">
              <div className="h-9 w-9 rounded-xl bg-amber-100 text-amber-700 font-extrabold text-sm flex items-center justify-center">
                03
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Xét nghiệm &amp; Lấy máu</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Test nhanh định nhóm máu và virus lây truyền. Kỹ thuật viên tiến hành lấy máu bằng
                dụng cụ tiệt trùng dùng một lần. Dán tem mã vạch định danh túi máu.
              </p>
            </Card>

            <Card className="p-5 border-slate-200 bg-white relative space-y-2.5 shadow-xs">
              <div className="h-9 w-9 rounded-xl bg-emerald-100 text-emerald-700 font-extrabold text-sm flex items-center justify-center">
                04
              </div>
              <h3 className="font-bold text-slate-900 text-sm">Nghỉ ngơi &amp; Chứng nhận</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Nghỉ ngơi tại chỗ 15-20 phút, dùng suất ăn nhẹ bồi dưỡng. Cấp Giấy chứng nhận hiến
                máu tình nguyện điện tử có mã QR để tra cứu quyền lợi.
              </p>
            </Card>
          </div>
        </section>

        {/* TIÊU CHUẨN ĐỦ ĐIỀU KIỆN & TẠM HOÃN */}
        <section className="grid md:grid-cols-2 gap-6">
          <Card className="p-6 border-emerald-200 bg-gradient-to-br from-white to-emerald-50/30 space-y-4">
            <h3 className="font-bold text-base text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Điều kiện tham gia hiến máu
            </h3>
            <ul className="space-y-3 text-xs text-slate-700 leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="font-bold text-emerald-700">•</span>
                <span>
                  <strong>Độ tuổi:</strong> Từ đủ <strong>18 tuổi đến 60 tuổi</strong> (tính theo ngày tháng năm sinh trên CCCD).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-emerald-700">•</span>
                <span>
                  <strong>Cân nặng:</strong> Nữ từ đủ <strong>45 kg</strong> trở lên, Nam từ đủ <strong>42 kg</strong> trở lên.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-emerald-700">•</span>
                <span>
                  <strong>Khoảng cách lần hiến trước:</strong> Ít nhất <strong>84 ngày (12 tuần)</strong> đối với hiến máu toàn phần.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-emerald-700">•</span>
                <span>
                  <strong>Huyết áp:</strong> Huyết áp tâm thu từ 100 - 160 mmHg; huyết áp tâm trương từ 60 - 100 mmHg. Nhịp tim đều từ 60 - 90 lần/phút.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-emerald-700">•</span>
                <span>
                  <strong>Sức khỏe:</strong> Cảm thấy hoàn toàn khỏe mạnh, không mắc các bệnh lý mãn tính, không có triệu chứng sốt, ho, mệt mỏi.
                </span>
              </li>
            </ul>
          </Card>

          <Card className="p-6 border-rose-200 bg-gradient-to-br from-white to-rose-50/30 space-y-4">
            <h3 className="font-bold text-base text-rose-900 flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-rose-600" />
              Trường hợp cần tạm hoãn hiến máu
            </h3>
            <ul className="space-y-3 text-xs text-slate-700 leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="font-bold text-rose-700">•</span>
                <span>
                  <strong>Tạm hoãn 7 ngày:</strong> Sau khi dùng thuốc kháng sinh, cảm cúm, nhổ răng hoặc sốt nhẹ.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-rose-700">•</span>
                <span>
                  <strong>Tạm hoãn 1 tháng:</strong> Sau khi tiêm một số loại vaccine sống giảm độc lực (sởi, quai bị, rubella, thủy đậu).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-rose-700">•</span>
                <span>
                  <strong>Tạm hoãn 6 tháng:</strong> Sau khi xăm mình, xỏ lỗ tai, châm cứu, phẫu thuật hoặc bị kim tiêm đâm.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-rose-700">•</span>
                <span>
                  <strong>Tạm hoãn 12 tháng:</strong> Phụ nữ sau khi sinh con hoặc sau khi kết thúc thời kỳ nuôi con bằng sữa mẹ.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-rose-700">•</span>
                <span>
                  <strong>Không được hiến:</strong> Người nhiễm HIV, Viêm gan B, Viêm gan C, Giang mai hoặc các bệnh lý tim mạch, ung thư, suy thận.
                </span>
              </li>
            </ul>
          </Card>
        </section>

        {/* LỜI KHUYÊN TRƯỚC VÀ SAU KHI HIẾN MÁU */}
        <section id="luu-y" className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-3">
            <Heart className="h-5 w-5 text-rose-600" />
            Lời khuyên vàng trước &amp; sau khi hiến máu
          </h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5 text-xs">
              <div className="font-bold text-slate-900 text-sm flex items-center gap-2 text-rose-600">
                <span>Trước khi hiến máu:</span>
              </div>
              <ul className="list-disc list-inside space-y-2 text-slate-600 leading-relaxed">
                <li>Đêm trước ngày hiến nên ngủ đủ giấc (ít nhất 6 tiếng).</li>
                <li>Ăn nhẹ buổi sáng (bánh mì, xôi, cháo,...). <strong>KHÔNG</strong> uống sữa hoặc ăn thức ăn nhiều dầu mỡ.</li>
                <li><strong>KHÔNG</strong> uống rượu, bia hoặc chất kích thích trong vòng 24 giờ trước khi hiến.</li>
                <li>Uống khoảng 300 - 500ml nước lọc hoặc nước trà đường trước khi lấy máu.</li>
                <li>Mang theo thẻ Căn cước công dân (CCCD) gắn chip khi đi hiến máu.</li>
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5 text-xs">
              <div className="font-bold text-slate-900 text-sm flex items-center gap-2 text-emerald-600">
                <span>Sau khi hiến máu:</span>
              </div>
              <ul className="list-disc list-inside space-y-2 text-slate-600 leading-relaxed">
                <li>Nghỉ ngơi tại chỗ ít nhất 15 - 20 phút trước khi đứng dậy ra về.</li>
                <li>Giữ miếng gạc và băng dính ép nhẹ vào tĩnh mạch lấy máu trong ít nhất 4 - 6 tiếng.</li>
                <li>Uống nhiều nước (khoảng 2 lít nước) trong ngày để bù lại lượng thể tích dịch đã cho.</li>
                <li>Tránh lao động nặng, vận động mạnh, mang vác vật nặng bằng tay lấy máu trong 24 giờ.</li>
                <li>Nếu thấy chóng mặt, hãy ngồi xuống hoặc nằm kê cao chân trong vài phút.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* QUYỀN LỢI NGƯỜI HIẾN MÁU */}
        <section id="quyen-loi" className="rounded-3xl bg-gradient-to-br from-rose-900 via-slate-950 to-slate-900 text-white p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2 text-rose-400 font-bold text-xs uppercase tracking-wider">
            <Award className="h-4 w-4" />
            Chế độ chính sách của Nhà nước
          </div>

          <h2 className="text-2xl font-extrabold tracking-tight">
            Quyền lợi khi tham gia Hiến máu tình nguyện
          </h2>

          <div className="grid sm:grid-cols-3 gap-4 text-xs text-slate-300">
            <div className="bg-white/10 rounded-2xl p-4 border border-white/10 space-y-1.5">
              <div className="font-bold text-white text-sm">1. Bồi hoàn máu miễn phí</div>
              <p className="leading-relaxed text-slate-400">
                Được bồi hoàn lượng máu đã hiến miễn phí khi bản thân có nhu cầu truyền máu tại bất kỳ bệnh viện công lập nào trên toàn quốc.
              </p>
            </div>

            <div className="bg-white/10 rounded-2xl p-4 border border-white/10 space-y-1.5">
              <div className="font-bold text-white text-sm">2. Khám &amp; Xét nghiệm máu</div>
              <p className="leading-relaxed text-slate-400">
                Được kiểm tra huyết áp, nhóm máu và xét nghiệm sàng lọc miễn phí các bệnh lây nhiễm (HIV, Viêm gan B, C, Giang mai).
              </p>
            </div>

            <div className="bg-white/10 rounded-2xl p-4 border border-white/10 space-y-1.5">
              <div className="font-bold text-white text-sm">3. Giấy chứng nhận điện tử</div>
              <p className="leading-relaxed text-slate-400">
                Được cấp Giấy chứng nhận hiến máu tình nguyện, hỗ trợ chi phí đi lại và nhận quà tặng bồi dưỡng theo quy định của Bộ Tài chính.
              </p>
            </div>
          </div>

          <div className="pt-2 text-center sm:text-left">
            <Link
              to="/checkin"
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 px-5 py-2.5 text-xs font-bold text-white transition shadow-md"
            >
              <QrCode className="h-4 w-4" />
              Đăng ký hiến máu ngay hôm nay
            </Link>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

// ============================================================================
// 2. TRANG MA TRẬN TƯƠNG THÍCH NHÓM MÁU (BloodMatrixPage)
// ============================================================================
export function BloodMatrixPage() {
  const [selectedGroup, setSelectedGroup] = useState<string>('O-');

  // Dữ liệu ma trận tương thích truyền máu
  const matrixData: Record<
    string,
    {
      giveTo: string[];
      receiveFrom: string[];
      description: string;
      rarity: string;
      badgeTone: 'slate' | 'red' | 'amber' | 'emerald' | 'blue' | 'purple';
    }
  > = {
    'O-': {
      giveTo: ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'],
      receiveFrom: ['O-'],
      description:
        'Nhóm máu "vàng" cho toàn năng: Có thể truyền cho mọi người trong tình huống cấp cứu khẩn cấp mà không cần chờ thử phản ứng chéo.',
      rarity: 'Máu cực hiếm tại VN (~0.08% dân số)',
      badgeTone: 'red',
    },
    'O+': {
      giveTo: ['O+', 'A+', 'B+', 'AB+'],
      receiveFrom: ['O+', 'O-'],
      description:
        'Nhóm máu phổ biến nhất tại Việt Nam. Có vai trò sống còn trong việc cung cấp hồng cầu cho các bệnh viện điều trị nội khoa và chấn thương.',
      rarity: 'Nhóm phổ biến nhất (~45% dân số)',
      badgeTone: 'amber',
    },
    'A-': {
      giveTo: ['A-', 'A+', 'AB-', 'AB+'],
      receiveFrom: ['A-', 'O-'],
      description:
        'Thuộc nhóm máu Rh âm tính hiếm. Cần được lưu trữ và bảo vệ nghiêm ngặt trong ngân hàng két máu hiếm Zero-Trust.',
      rarity: 'Máu hiếm tại VN (~0.04% dân số)',
      badgeTone: 'red',
    },
    'A+': {
      giveTo: ['A+', 'AB+'],
      receiveFrom: ['A+', 'A-', 'O+', 'O-'],
      description:
        'Nhóm máu phổ biến thứ hai tại Việt Nam. Hồng cầu của người nhóm A có kháng nguyên A trên bề mặt và kháng thể Anti-B trong huyết thanh.',
      rarity: 'Phổ biến (~20% dân số)',
      badgeTone: 'blue',
    },
    'B-': {
      giveTo: ['B-', 'B+', 'AB-', 'AB+'],
      receiveFrom: ['B-', 'O-'],
      description:
        'Nhóm máu hiếm. Khi người bệnh nhóm B- cần truyền máu, chỉ có thể tiếp nhận từ người hiến nhóm B- hoặc O-.',
      rarity: 'Máu hiếm tại VN (~0.06% dân số)',
      badgeTone: 'red',
    },
    'B+': {
      giveTo: ['B+', 'AB+'],
      receiveFrom: ['B+', 'B-', 'O+', 'O-'],
      description:
        'Nhóm máu khá phổ biến tại các tỉnh miền Đông Nam Bộ. Luôn cần dự trữ ổn định phục vụ các ca phẫu thuật sản khoa và tim mạch.',
      rarity: 'Khá phổ biến (~30% dân số)',
      badgeTone: 'emerald',
    },
    'AB-': {
      giveTo: ['AB-', 'AB+'],
      receiveFrom: ['AB-', 'A-', 'B-', 'O-'],
      description:
        'Nhóm máu hiếm nhất trong các nhóm máu hiếm tại Việt Nam. Huyết tương của người nhóm AB lại là nguồn huyết tương cho toàn năng!',
      rarity: 'Cực hiếm (~0.01% dân số)',
      badgeTone: 'purple',
    },
    'AB+': {
      giveTo: ['AB+'],
      receiveFrom: ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
      description:
        'Người nhận hồng cầu toàn năng: Có thể tiếp nhận hồng cầu từ bất kỳ nhóm máu nào trong số 8 nhóm máu khi cần truyền máu khẩn cấp!',
      rarity: 'Tương đối ít (~5% dân số)',
      badgeTone: 'purple',
    },
  };

  const current = matrixData[selectedGroup] ?? matrixData['O-'];
  const allGroups = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <HeaderNav />

      <main className="max-w-5xl mx-auto px-4 py-10 md:py-14 space-y-12">
        <section className="grid gap-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(230px,0.8fr)] lg:items-center">
          <div className="space-y-4 text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1 text-xs font-bold text-rose-700">
              <Droplets className="h-4 w-4" />
              Hệ thống nhóm máu ABO và Kháng nguyên Rhesus (Rh)
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Ma trận Tương thích Truyền máu Tương tác
            </h1>
            <p className="max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
              Chọn nhóm máu của bạn bên dưới để xem trực quan bạn có thể hiến cho ai và có thể nhận
              máu từ những nhóm nào trong tình huống khẩn cấp.
            </p>
          </div>
          <div className="rounded-2xl border border-rose-100 bg-rose-50/60 p-4 sm:p-5">
            <div className="mb-3">
              <div className="text-sm font-bold text-slate-900">8 nhóm máu ABO và Rh</div>
              <div className="mt-1 text-xs text-slate-600">Chọn một nhóm để xem khả năng tương thích</div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {allGroups.map((group) => (
                <span
                  key={group}
                  className="rounded-lg border border-white bg-white px-2 py-2 text-center font-mono text-xs font-extrabold text-rose-700 shadow-xs"
                >
                  {group}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* BỘ CHỌN NHÓM MÁU TƯƠNG TÁC */}
        <section className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Nhấp chọn nhóm máu của bạn:
            </span>
            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 pt-2">
              {allGroups.map((g) => {
                const isSelected = selectedGroup === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setSelectedGroup(g)}
                    className={`h-12 min-w-14 sm:min-w-16 px-3 rounded-2xl font-black text-sm sm:text-base transition cursor-pointer flex flex-col items-center justify-center border-2 ${
                      isSelected
                        ? 'bg-rose-600 text-white border-rose-600 shadow-md shadow-rose-600/30 scale-105'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-rose-300 hover:bg-rose-50/40'
                    }`}
                  >
                    <span>{g}</span>
                    {g.endsWith('-') && (
                      <span className="text-[9px] font-semibold -mt-1 opacity-90">Hiếm</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* KẾT QUẢ CHO / NHẬN */}
          <div className="grid md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
            {/* CÓ THỂ CHO */}
            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-rose-900 text-sm flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600 animate-ping" />
                  Bạn có thể HIẾN MÁU cho:
                </span>
                <span className="text-xs font-bold text-rose-700">
                  {current.giveTo.length} nhóm máu
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {allGroups.map((g) => {
                  const canGive = current.giveTo.includes(g);
                  return (
                    <div
                      key={g}
                      className={`h-9 px-3 rounded-xl font-bold text-xs flex items-center gap-1.5 border transition ${
                        canGive
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-slate-100 text-slate-300 border-slate-200 line-through opacity-40'
                      }`}
                    >
                      <span>{g}</span>
                      {canGive && <CheckCircle2 className="h-3 w-3" />}
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-rose-800 leading-relaxed pt-1">
                Người mang nhóm máu <strong>{selectedGroup}</strong> có thể an toàn truyền hồng cầu cho các bệnh nhân thuộc các nhóm được tô màu đỏ ở trên.
              </p>
            </div>

            {/* CÓ THỂ NHẬN */}
            <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sky-900 text-sm flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
                  Bạn có thể TIẾP NHẬN từ:
                </span>
                <span className="text-xs font-bold text-sky-700">
                  {current.receiveFrom.length} nhóm máu
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {allGroups.map((g) => {
                  const canReceive = current.receiveFrom.includes(g);
                  return (
                    <div
                      key={g}
                      className={`h-9 px-3 rounded-xl font-bold text-xs flex items-center gap-1.5 border transition ${
                        canReceive
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : 'bg-slate-100 text-slate-300 border-slate-200 line-through opacity-40'
                      }`}
                    >
                      <span>{g}</span>
                      {canReceive && <CheckCircle2 className="h-3 w-3" />}
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-sky-800 leading-relaxed pt-1">
                Nếu bạn cần truyền máu cấp cứu, bác sĩ chỉ được phép lựa chọn các nhóm máu tương thích được tô màu xanh dương ở trên.
              </p>
            </div>
          </div>

          {/* ĐẶC TÍNH NHÓM MÁU ĐÃ CHỌN */}
          <div className="bg-gradient-to-r from-[#00558F] to-[#0B6BA8] text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xl font-black text-amber-200">{selectedGroup}</span>
                <Badge tone={current.badgeTone}>{current.rarity}</Badge>
              </div>
              <p className="text-xs text-sky-50 max-w-2xl leading-relaxed">
                {current.description}
              </p>
            </div>

            <Link
              to="/checkin"
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-[#D31820] hover:bg-[#B8141B] px-4 py-2 text-xs font-bold text-white transition shadow-sm"
            >
              <span>Đăng ký hiến {selectedGroup}</span>
              <span>→</span>
            </Link>
          </div>
        </section>

        {/* CHUYÊN MỤC NHÓM MÁU HIẾM Rh- & KÉT MÁU ZERO-TRUST */}
        <section id="mau-hiem" className="space-y-4">
          <div className="rounded-3xl border border-rose-300 bg-gradient-to-br from-rose-50 via-white to-rose-50/60 p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2 text-rose-700 font-extrabold text-xs uppercase tracking-wider">
              <ShieldAlert className="h-4 w-4" />
              Ngân hàng máu hiếm Thành phố Đồng Nai
            </div>

            <h2 className="text-2xl font-black text-slate-900">
              Nhóm máu hiếm Rh- và Cơ chế Két Máu Zero-Trust
            </h2>

            <div className="grid md:grid-cols-2 gap-5 text-xs text-slate-600 leading-relaxed">
              <div className="space-y-2">
                <p>
                  Tại Việt Nam, nhóm máu Rh- (bao gồm O-, A-, B-, AB-) chỉ chiếm khoảng{' '}
                  <strong className="text-rose-600">0.08% đến 0.1%</strong> tổng dân số. Tức là trong 1.000 người mới có khoảng 1 người mang nhóm máu này.
                </p>
                <p>
                  Khi người mang nhóm máu Rh- bị tai nạn, mất máu nặng hoặc sinh con có tai biến, nếu không có sẵn túi máu cùng nhóm Rh- thì tính mạng rơi vào tình thế ngàn cân treo sợi tóc.
                </p>
              </div>

              <div className="space-y-2 bg-white/80 p-4 rounded-2xl border border-rose-200">
                <div className="font-bold text-slate-900 flex items-center gap-1.5 text-rose-700">
                  <Lock className="h-4 w-4" />
                  Bảo vệ bằng Két Máu Hiếm 4 mắt (Dual Custody):
                </div>
                <p>
                  SmartBlood áp dụng cơ chế <strong>Zero-Trust &amp; Mã hóa AES-256</strong>: Số điện thoại và địa chỉ của người hiến máu hiếm được niêm phong trong két mã hóa.
                  Chỉ khi có lệnh <strong>Báo động đỏ liên viện</strong> và được sự đồng ý kép của Lãnh đạo Hội CTĐ + Bác sĩ trực, thông tin mới được mở khóa để liên hệ khẩn cấp.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

// ============================================================================
// 3. TRANG MẠNG LƯỚI BỆNH VIỆN LIÊN KẾT (HospitalsNetworkPage)
// ============================================================================
export function HospitalsNetworkPage() {
  const hospitals = [
    {
      id: 'dong-nai',
      name: 'Bệnh viện Đa khoa Thành phố Đồng Nai',
      tier: 'Bệnh viện Hạng I — Tuyến tỉnh',
      address: 'Số 02 Đồng Khởi, Phường Tam Hòa, TP. Biên Hòa, Đồng Nai',
      phone: '(0251) 896 9999',
      beds: '1.400 giường bệnh',
      role: 'Trung tâm tiếp nhận máu trọng điểm & Phẫu thuật cấp cứu tuyến cuối của tỉnh.',
    },
    {
      id: 'thong-nhat',
      name: 'Bệnh viện Đa khoa Thống Nhất',
      tier: 'Bệnh viện Hạng I — Đa khoa khu vực',
      address: 'Đường Nguyễn Ái Quốc, Phường Tân Biên, TP. Biên Hòa, Đồng Nai',
      phone: '(0251) 388 3660',
      beds: '1.000 giường bệnh',
      role: 'Đầu mối chấn thương chỉnh hình và cấp cứu ngoại khoa khu vực quốc lộ 1A.',
    },
    {
      id: 'nhi-dong',
      name: 'Bệnh viện Nhi đồng Đồng Nai',
      tier: 'Bệnh viện Chuyên khoa Hạng I',
      address: 'Khu phố 5, Phường Tân Hiệp, TP. Biên Hòa, Đồng Nai',
      phone: '(0251) 389 1483',
      beds: '800 giường bệnh',
      role: 'Chuyên khoa Nhi, Hồi sức sơ sinh và điều trị các bệnh lý huyết học trẻ em.',
    },
    {
      id: 'long-khanh',
      name: 'Bệnh viện Đa khoa Khu vực Long Khánh',
      tier: 'Bệnh viện Hạng II',
      address: 'Số 91 Cách Mạng Tháng Tám, P. Xuân An, TP. Long Khánh, Đồng Nai',
      phone: '(0251) 387 7236',
      beds: '500 giường bệnh',
      role: 'Điểm trung chuyển và tiếp nhận máu cho khu vực phía Đông Thành phố Đồng Nai.',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <HeaderNav />

      <main className="max-w-5xl mx-auto px-4 py-10 md:py-14 space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1 text-xs font-bold text-sky-700">
            <Hospital className="h-4 w-4" />
            Hệ thống liên thông y tế Thành phố Đồng Nai
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            Mạng lưới Bệnh viện &amp; Ngân hàng Máu
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            SmartBlood kết nối trực tiếp kho máu lưu động của Hội Chữ Thập Đỏ với các bệnh viện
            trọng điểm trên địa bàn Thành phố Đồng Nai, đảm bảo lượng máu dự trữ an toàn và sẵn sàng 24/7.
          </p>
        </div>

        {/* DANH SÁCH BỆNH VIỆN */}
        <section className="grid sm:grid-cols-2 gap-5">
          {hospitals.map((h) => (
            <Card key={h.id} id={h.id} className="p-6 border-slate-200 bg-white space-y-3 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="h-10 w-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                  <Hospital className="h-5 w-5" />
                </div>
                <Badge tone="blue">{h.tier}</Badge>
              </div>

              <div>
                <h3 className="font-bold text-base text-slate-900">{h.name}</h3>
                <p className="text-xs text-rose-600 font-semibold mt-0.5">{h.beds}</p>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{h.role}</p>

              <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 space-y-1.5">
                <div className="flex items-start gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{h.address}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>{h.phone}</span>
                </div>
              </div>
            </Card>
          ))}
        </section>

        {/* QUY TRÌNH BÁO ĐỘNG ĐỎ LIÊN VIỆN */}
        <section className="rounded-3xl border border-rose-300 bg-gradient-to-br from-rose-950 via-slate-900 to-slate-950 text-white p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-2 text-rose-400 font-bold text-xs uppercase tracking-wider">
            <Ambulance className="h-4 w-4" />
            Quy trình khẩn cấp 115
          </div>

          <h2 className="text-2xl font-black">
            Cơ chế Điều phối Báo Động Đỏ (Red Alert)
          </h2>

          <div className="grid sm:grid-cols-3 gap-4 text-xs text-slate-300">
            <div className="bg-white/10 rounded-2xl p-4 border border-white/10 space-y-2">
              <div className="font-bold text-white text-sm">Bước 1: Phát lệnh SOS</div>
              <p className="leading-relaxed text-slate-400">
                Bác sĩ cấp cứu phát lệnh Báo động đỏ trên cổng bệnh viện khi có ca mổ mất máu cấp. Hệ thống phát còi và push thông báo tức thì đến điều phối viên.
              </p>
            </div>

            <div className="bg-white/10 rounded-2xl p-4 border border-white/10 space-y-2">
              <div className="font-bold text-white text-sm">Bước 2: Xuất kho FEFO</div>
              <p className="leading-relaxed text-slate-400">
                Kho máu quét mã vạch túi máu hạn dùng tối ưu nhất theo thuật toán FEFO. Đóng thùng bảo quản lạnh kiểm soát nhiệt độ từ 2°C - 6°C.
              </p>
            </div>

            <div className="bg-white/10 rounded-2xl p-4 border border-white/10 space-y-2">
              <div className="font-bold text-white text-sm">Bước 3: Vận chuyển xe 115</div>
              <p className="leading-relaxed text-slate-400">
                Tài xế chuyên trách nhận lệnh, xe cấp cứu xuất phát với tốc độ cao nhất. Bệnh viện tiếp nhận quét mã vạch xác thực nhiệt độ và truyền ngay cho người bệnh.
              </p>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

// ============================================================================
// 4. TRANG LIÊN HỆ & HỖ TRỢ NGƯỜI HIẾN MÁU (ContactPage)
// ============================================================================
export function ContactPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const faqs = [
    {
      q: 'Hiến máu có làm cơ thể bị gầy đi hoặc mập lên không?',
      a: 'Không. Hiến máu kích thích tủy xương sản sinh hồng cầu mới, giúp quá trình trao đổi chất diễn ra tốt hơn. Sau khi hiến máu, nhiều người ăn ngon ngủ tốt hơn nên có cảm giác tăng cân nhẹ, nhưng điều này hoàn toàn bình thường và lành mạnh.',
    },
    {
      q: 'Một người có thể hiến máu tối đa bao nhiêu lần trong năm?',
      a: 'Theo quy định Bộ Y tế, khoảng cách tối thiểu giữa 2 lần hiến máu toàn phần là 84 ngày (12 tuần). Như vậy, một người trưởng thành khỏe mạnh có thể tham gia hiến máu tối đa 4 lần trong một năm.',
    },
    {
      q: 'Người bị cận thị có được hiến máu không?',
      a: 'Người cận thị dưới 6 độ vẫn hoàn toàn đủ điều kiện hiến máu bình thường. Nếu cận thị nặng trên 6 độ hoặc thoái hóa võng mạc, bác sĩ sẽ tư vấn kiểm tra kỹ lưỡng trước khi quyết định.',
    },
    {
      q: 'Giấy chứng nhận hiến máu có giá trị sử dụng như thế nào?',
      a: 'Giấy chứng nhận có giá trị trọn đời: Người hiến máu khi cần truyền máu tại mọi bệnh viện công lập trên toàn quốc sẽ được bồi hoàn lượng máu đã hiến hoàn toàn miễn phí. Ngoài ra, giấy chứng nhận còn ghi nhận đóng góp nhân đạo của bạn với cộng đồng.',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <HeaderNav />

      <main className="max-w-5xl mx-auto px-4 py-10 md:py-14 space-y-12">
        <section className="grid gap-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(230px,0.8fr)] lg:items-center">
          <div className="space-y-4 text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1 text-xs font-bold text-rose-700">
              <Phone className="h-4 w-4" />
              Hội Chữ Thập Đỏ Thành phố Đồng Nai
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Liên hệ &amp; Hỗ trợ Người hiến máu
            </h1>
            <p className="max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
              Bạn có thắc mắc về điều kiện sức khỏe, cần hỗ trợ tra cứu lịch sử hiến máu hoặc liên hệ
              với Ban Chỉ đạo Vận động hiến máu Thành phố Đồng Nai? Chúng tôi luôn sẵn sàng hỗ trợ bạn.
            </p>
          </div>
          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-rose-900">
              <Ambulance className="h-5 w-5 text-rose-600" />
              Cần hỗ trợ ngay?
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Tổng đài cấp cứu và điều phối máu hiếm hoạt động 24/7.
            </p>
            <a
              href="tel:19006868"
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-extrabold text-white transition hover:bg-rose-700"
            >
              <Phone className="h-4 w-4" />
              Gọi 1900 6868
            </a>
          </div>
        </section>

        {/* THÔNG TIN LIÊN HỆ TRỤ SỞ & TỔNG ĐÀI */}
        <section className="grid md:grid-cols-2 gap-6 items-stretch">
          <Card className="p-6 border-slate-200 bg-white space-y-4 shadow-xs">
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <Building2 className="h-5 w-5 text-rose-600" />
              Cơ quan thường trực Ban Chỉ đạo
            </h3>

            <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <div className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Địa chỉ:</strong> Số 01, đường Võ Thị Sáu, Phường Trấn Biên, TP. Đồng Nai
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-rose-600 shrink-0" />
                <span>
                  <strong>Điện thoại cơ quan:</strong> (0251) 3822 584 — (0251) 3823 115
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 text-rose-600 shrink-0" />
                <span>
                  <strong>Hòm thư điện tử:</strong> hienmau@redcross-dongnai.vn
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 text-rose-600 shrink-0" />
                <span>
                  <strong>Giờ làm việc:</strong> 07:30 - 11:30 | 13:30 - 17:00 (Thứ 2 đến Thứ 6)
                </span>
              </div>
            </div>
          </Card>

          <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-6 flex flex-col justify-between gap-4 text-xs">
            <div className="space-y-2.5">
              <div className="font-bold text-rose-900 text-base flex items-center gap-2">
                <Ambulance className="h-5 w-5 text-rose-600" />
                Tổng đài Cấp cứu &amp; Máu hiếm 24/7
              </div>
              <p className="text-slate-600 leading-relaxed">
                Phục vụ các trường hợp khẩn cấp, bệnh nhân cần máu hiếm Rh- hoặc điều phối máu liên
                viện 115 trên toàn địa bàn Thành phố Đồng Nai.
              </p>
            </div>
            <div className="pt-2 border-t border-rose-200/70 flex flex-wrap items-center justify-between gap-3">
              <div className="text-2xl font-extrabold text-rose-600">
                Hotline: 1900 6868
              </div>
              <Link
                to="/checkin"
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition"
              >
                <QrCode className="h-3.5 w-3.5" />
                Check-in CCCD
              </Link>
            </div>
          </div>
        </section>

        {/* CÂU HỎI THƯỜNG GẶP (FAQ) */}
        <section id="faq" className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-3">
            <HelpCircle className="h-5 w-5 text-rose-600" />
            Câu hỏi thường gặp của Người hiến máu (FAQ)
          </h2>

          <div className="space-y-2.5">
            {faqs.map((faq, index) => {
              const isOpen = openFaq === index;
              return (
                <div
                  key={faq.q}
                  className="rounded-2xl border border-slate-200 bg-white overflow-hidden transition"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : index)}
                    className="w-full p-4 text-left flex items-center justify-between gap-3 font-bold text-slate-900 text-xs sm:text-sm hover:text-rose-600 cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180 text-rose-600' : 'text-slate-400'
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-4 text-xs text-slate-600 leading-relaxed border-t border-slate-100 pt-3 animate-in fade-in">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
