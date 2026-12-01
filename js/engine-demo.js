// Demo engine: plays scripted sentences so you can preview the screen / phone view
// without a microphone or API key. Open index.html?demo=1 and press Start.
const SCRIPT = [
  { src: 'th', tr: {
    th: 'สวัสดีครับทุกท่าน ยินดีต้อนรับสู่การประชุมประจำเดือน',
    en: 'Hello everyone, welcome to the monthly meeting.',
    vi: 'Xin chào tất cả mọi người, chào mừng đến với cuộc họp hàng tháng.',
    zh: '大家好，欢迎参加月度会议。',
    km: 'សួស្តីអ្នកទាំងអស់គ្នា សូមស្វាគមន៍មកកាន់កិច្ចប្រជុំប្រចាំខែ។',
    id: 'Halo semuanya, selamat datang di rapat bulanan.',
    my: 'အားလုံးပဲ မင်္ဂလာပါ၊ လစဉ်အစည်းအဝေးမှ ကြိုဆိုပါတယ်။' } },
  { src: 'en', tr: {
    en: 'Today we will review the production results for the third quarter.',
    th: 'วันนี้เราจะทบทวนผลการผลิตของไตรมาสที่สาม',
    vi: 'Hôm nay chúng ta sẽ xem xét kết quả sản xuất của quý ba.',
    zh: '今天我们将回顾第三季度的生产结果。',
    km: 'ថ្ងៃនេះ យើងនឹងពិនិត្យលទ្ធផលផលិតកម្មសម្រាប់ត្រីមាសទីបី។',
    id: 'Hari ini kita akan meninjau hasil produksi kuartal ketiga.',
    my: 'ယနေ့ ကျွန်ုပ်တို့သည် တတိယသုံးလပတ်အတွက် ထုတ်လုပ်မှုရလဒ်များကို ပြန်လည်သုံးသပ်ပါမည်။' } },
  { src: 'th', tr: {
    th: 'ขอให้ทุกโรงงานส่งรายงานความปลอดภัยภายในวันศุกร์นี้',
    en: 'Please ask every factory to submit its safety report by this Friday.',
    vi: 'Đề nghị tất cả các nhà máy gửi báo cáo an toàn trước thứ Sáu tuần này.',
    zh: '请各工厂在本周五之前提交安全报告。',
    km: 'សូមឱ្យរោងចក្រទាំងអស់ដាក់របាយការណ៍សុវត្ថិភាពត្រឹមថ្ងៃសុក្រនេះ។',
    id: 'Mohon setiap pabrik menyerahkan laporan keselamatan paling lambat Jumat ini.',
    my: 'စက်ရုံတိုင်း ဤသောကြာနေ့နောက်ဆုံးထား၍ ဘေးကင်းရေးအစီရင်ခံစာကို တင်သွင်းပေးပါ။' } },
];

export class DemoEngine {
  constructor(o) { this.o = o; this.timers = []; }
  async start() {
    this.o.onStatus('Demo mode: กำลังเล่นตัวอย่าง', 'ok');
    const loop = (round) => {
      let t = 300;
      SCRIPT.forEach((line, i) => {
        const id = `demo-${round}-${i}`;
        const full = line.tr[line.src];
        const words = line.src === 'th' ? Math.ceil(full.length / 6) : full.split(' ').length;
        for (let k = 1; k <= words; k++) {
          const part = line.src === 'th' ? full.slice(0, k * 6) : full.split(' ').slice(0, k).join(' ');
          const ratio = k / words;
          this.timers.push(setTimeout(() => this.o.onInterim({ id, src: line.src, text: part,
            tr: ratio > 0.6 ? pick(line.tr, this.o.targets) : { [line.src]: part } }), t));
          t += 180;
        }
        this.timers.push(setTimeout(() => this.o.onFinal({ id, src: line.src, text: full, tr: pick(line.tr, this.o.targets) }), t));
        t += 1600;
      });
      if (round < 4) this.timers.push(setTimeout(() => loop(round + 1), t));
    };
    loop(0);
  }
  stop() { this.timers.forEach(clearTimeout); this.timers = []; }
}

function pick(tr, targets) {
  return Object.fromEntries(Object.entries(tr).filter(([k]) => targets.includes(k)));
}
