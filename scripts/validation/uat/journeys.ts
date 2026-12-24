export type Journey = {
  readonly id: string;
  readonly title: string;
  readonly audience: 'STUDENT' | 'LECTURER' | 'MIXED';
  readonly acceptanceIds: readonly string[];
  readonly scenarioIds: readonly string[];
  readonly steps: readonly string[];
  readonly expectedResult: string;
  readonly evidence: string;
  readonly participantLimitation: string;
  readonly status: 'NOT_RUN_OFFLINE';
  readonly blankResultTemplate: {
    readonly actual: string;
    readonly evidence: string;
    readonly outcome: string;
    readonly defect: string;
    readonly retest: string;
  };
};

export const JOURNEY_IDS = Object.freeze([
  'J6-15',
  'J6-16',
  'J6-17',
  'J6-18',
  'J6-19',
  'J6-20',
] as const);

export const J6_15_TO_J6_20: readonly Journey[] = [
  {
    id: 'J6-15',
    title: 'Akun sintetis, peran, dan penemuan konten',
    audience: 'MIXED',
    acceptanceIds: ['P24-A03', 'P24-A04', 'P24-A05'],
    scenarioIds: ['UAT-ST-01', 'UAT-ST-02', 'UAT-LC-01'],
    steps: [
      'Operator menyiapkan akun Student dan Lecturer sintetis.',
      'Student mendaftar, verifikasi email, login, dan menolak akses /admin.',
      'Lecturer membuat draft, mempublikasikan Unit/Skenario/aktivitas, lalu Student memverifikasi katalog.',
    ],
    expectedResult:
      'RBAC ditegakkan di server; draft tidak bocor; konten published tampil lengkap dengan versi terikat.',
    evidence:
      'HTTP status, tangkapan layar tanpa data pribadi, ID konten [UAT SYNTHETIC], catatan waktu.',
    participantLimitation:
      'Synthetic accounts only; no real participant identity or credentials.',
    status: 'NOT_RUN_OFFLINE',
    blankResultTemplate: {
      actual: '',
      evidence: '',
      outcome: '',
      defect: '',
      retest: '',
    },
  },
  {
    id: 'J6-16',
    title: 'Meet the Guest normal, alternatif, izin mikrofon, dan pemulihan',
    audience: 'STUDENT',
    acceptanceIds: ['P24-A06', 'P24-A07', 'P24-A08', 'P24-A09'],
    scenarioIds: ['UAT-ST-03', 'UAT-ST-04', 'UAT-ST-05', 'UAT-ST-06'],
    steps: [
      'Jalankan sesi normal hingga terminal; catat status objektif dan penilaian.',
      'Ulangi dengan resolusi alternatif sah dan manual_finish, lalu dengan sesi dibatalkan.',
      'Tolak izin mikrofon, pulihkan izin, lalu uji barge-in dan reconnect/timeout.',
    ],
    expectedResult:
      'Satu hasil terminal per sesi; resolusi sah dicatat tanpa duplikasi; kegagalan audio/timeout tidak menghasilkan skor rekaan.',
    evidence:
      'Session slug sintetis, status transisi, log aplikasi tanpa audio mentah, tangkapan layar pesan pemulihan.',
    participantLimitation:
      'Synthetic sessions only; no permanent voice recordings or transcript persistence.',
    status: 'NOT_RUN_OFFLINE',
    blankResultTemplate: {
      actual: '',
      evidence: '',
      outcome: '',
      defect: '',
      retest: '',
    },
  },
  {
    id: 'J6-17',
    title:
      'Catch the Point lima soal, jawaban campuran, dan eligibilitas kontekstual',
    audience: 'STUDENT',
    acceptanceIds: ['P24-A10', 'P24-A11'],
    scenarioIds: ['UAT-ST-07', 'UAT-ST-08'],
    steps: [
      'Selesaikan prasyarat percakapan, buka paket lima pertanyaan unik dengan jawaban Boolean/audio campuran.',
      'Sengaja menjawab False benar dan False salah; periksa pemisahan pemahaman dan bicara.',
      'Jika P12 disetujui dan aktif, verifikasi filter bukti, invalidasi, dan kurang dari lima eligible.',
    ],
    expectedResult:
      'Kunci False tidak dianggap hilang; tidak ada penalti bicara untuk Boolean; kekurangan eligible gagal eksplisit tanpa paket parsial.',
    evidence:
      'Session slug sintetis, status penilaian, pesan kegagalan kontekstual; tanpa kunci jawaban di klien.',
    participantLimitation:
      'Synthetic answers only; P12 remains default OFF unless researcher approves mapping.',
    status: 'NOT_RUN_OFFLINE',
    blankResultTemplate: {
      actual: '',
      evidence: '',
      outcome: '',
      defect: '',
      retest: '',
    },
  },
  {
    id: 'J6-18',
    title: 'Vocab Focus, riwayat independen, dan isolasi antar akun',
    audience: 'STUDENT',
    acceptanceIds: ['P24-A12', 'P24-A13'],
    scenarioIds: ['UAT-ST-09', 'UAT-ST-10'],
    steps: [
      'Selesaikan item dengan teks referensi, retry di bawah ambang disetujui, dan satu input invalid/silent.',
      'Periksa riwayat dan detail ketiga aktivitas pada status selesai, pending, withheld, failed, cancelled.',
      'Dengan akun Student kedua, coba akses hasil akun pertama.',
    ],
    expectedResult:
      'Skor tiga aktivitas independen tanpa skor gabungan; hasil withheld/failed bukan nol akademik; akses lintas akun ditolak.',
    evidence:
      'Session slug sintetis, status terminal, respons penolakan lintas akun; tanpa audio mentah.',
    participantLimitation:
      'Synthetic references and accounts only; no aggregate academic score invented.',
    status: 'NOT_RUN_OFFLINE',
    blankResultTemplate: {
      actual: '',
      evidence: '',
      outcome: '',
      defect: '',
      retest: '',
    },
  },
  {
    id: 'J6-19',
    title: 'Kesiapan akademik, konfigurasi tersegel, bank konten, dan aset',
    audience: 'LECTURER',
    acceptanceIds: ['P24-A03', 'P24-A14', 'P24-A15'],
    scenarioIds: [
      'UAT-LC-02',
      'UAT-LC-03',
      'UAT-LC-04',
      'UAT-LC-05',
      'UAT-LC-06',
    ],
    steps: [
      'Periksa /admin/learning/[unitSlug] (panel kesiapan), publikasikan [SYNTHETIC], dan uji penolakan konten real tanpa config sah.',
      'Kelola bank soal, kunci ekspositori tidak kanonik, pool vocab, dan aset mock.',
      'Periksa statistik, detail hasil, penangguhan/aktivasi akun, dan penolakan eskalasi peran.',
      'Uji otorisasi ekspor CSV sintetis, de-identifikasi, dan penolakan ekspor lintas wewenang/peran Student sesuai batas privasi O-12.',
    ],
    expectedResult:
      'Konfigurasi tersegel tidak berubah; kunci tidak kanonik gagal tertutup; akun nonaktif ditolak server; tidak ada eskalasi peran atau ekspor tidak terotorisasi.',
    evidence:
      'ID konfigurasi/versi, pesan kegagalan, status akun; tanpa data participant nyata.',
    participantLimitation:
      'Synthetic content and accounts only; no real provider call.',
    status: 'NOT_RUN_OFFLINE',
    blankResultTemplate: {
      actual: '',
      evidence: '',
      outcome: '',
      defect: '',
      retest: '',
    },
  },
  {
    id: 'J6-20',
    title: 'Bilingual UI, aksesibilitas, dan serah terima Run 6B',
    audience: 'MIXED',
    acceptanceIds: ['P24-A16', 'P24-A17', 'P24-A18', 'P24-A19', 'P24-A20'],
    scenarioIds: ['UAT-ST-11'],
    steps: [
      'Uji bahasa ID/EN, latihan English, 320px, 200% zoom, Dark default/Light optional pada perangkat sesuai matriks P19.',
      'Lengkapi checklist perangkat fisik mobile/desktop di uat-operator.md dan uat-plan.md; verifikasi semua prasyarat UAT-RS-01..UAT-RS-09 sebelum eksekusi Run 6B.',
      'Catat insiden dengan severity dan jalur retest pada template uat-operator.md/uat-researcher.md; kumpulkan bukti kolom kosong tanpa tanda tangan rekaan.',
      'Serahkan paket ke M0 untuk kompilasi `docs/feature/release-validation/run-6a/run-6b-prerequisites.md` (M0-owned artifact) bersama matriks P01-P24.',
    ],
    expectedResult:
      'UI mengikuti locale tanpa mengubah latihan; checklist perangkat fisik dan alur insiden/evidence/sign-off siap pakai; gerbang akademik/privasi tetap OPEN/BLOCKED sampai disetujui pemilik.',
    evidence:
      'Checklist perangkat fisik, template insiden dan sign-off, matriks prasyarat bertanda OPEN/BLOCKED, uat-roadmap-traceability.csv, tanpa tanda tangan rekaan.',
    participantLimitation:
      'Synthetic UI content only; no participant feedback or signoff simulated.',
    status: 'NOT_RUN_OFFLINE',
    blankResultTemplate: {
      actual: '',
      evidence: '',
      outcome: '',
      defect: '',
      retest: '',
    },
  },
];
