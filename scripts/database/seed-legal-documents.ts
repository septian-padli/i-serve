import { sql } from 'drizzle-orm';
import type {
  LegalDocumentId,
  LegalDocumentLocale,
} from '../../src/contracts/dto/legal';
import type {
  RichTextDocument,
  RichTextNode,
} from '../../src/components/patterns/rich-text-types';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import { legalDocuments } from '../../src/infrastructure/database/schema';

type Db = DatabaseClient['db'];

function heading(text: string): RichTextNode {
  return {
    type: 'heading',
    attrs: { level: 2 },
    content: [{ type: 'text', text }],
  };
}

function paragraph(text: string): RichTextNode {
  return {
    type: 'paragraph',
    content: [{ type: 'text', text }],
  };
}

function bullets(items: readonly string[]): RichTextNode {
  return {
    type: 'bulletList',
    content: items.map((item) => ({
      type: 'listItem',
      content: [paragraph(item)],
    })),
  };
}

function note(text: string): RichTextNode {
  return {
    type: 'blockquote',
    content: [paragraph(text)],
  };
}

function document(...content: RichTextNode[]): RichTextDocument {
  return { type: 'doc', content };
}

interface SeedLegalDocument {
  documentId: LegalDocumentId;
  locale: LegalDocumentLocale;
  content: RichTextDocument;
}

export const SEED_LEGAL_DOCUMENTS: readonly SeedLegalDocument[] = [
  {
    documentId: 'privacy',
    locale: 'en',
    content: document(
      heading('1. About this platform'),
      paragraph(
        'i-serve is a bilingual (English and Indonesian) web application supporting English for Hospitality speaking practice and related research using the Beyond the Menu module. The official product name and managing entity details remain open for confirmation.',
      ),
      paragraph(
        'This policy applies to visitors, Student accounts, and Lecturer accounts accessing the public site and authenticated workspaces.',
      ),
      note(
        'Placeholder: Replace with the confirmed product name and data controller details ([institution / research team name]).',
      ),
      heading('2. Information we handle'),
      paragraph(
        'Depending on how you use i-serve, the platform handles the following categories of data:',
      ),
      bullets([
        'Account and profile information: name, email address, role (Student or Lecturer), account status, password hash (when using email sign-in), email verification state, and appearance preference.',
        'Optional sign-in linking: if you explicitly link a Google account, basic identity details required to authenticate your sign-in method.',
        'Learning activity records: selected units and scenarios, activity types (Meet the Guest, Catch the Point, Language Boost), timestamps, attempt history, session status, scores, rubric breakdowns, and textual feedback.',
        'Temporary technical and security records: session cookies, basic request logs, and anti-abuse records needed to keep accounts and services working safely.',
      ]),
      heading('3. Voice recordings and transcripts'),
      paragraph(
        'Speaking practice relies on microphone input inside authenticated Student sessions. Raw voice recordings are processed temporarily only to deliver the active session and generate assessment evidence.',
      ),
      paragraph(
        'Raw student audio is excluded from permanent results, application logs, backups, and CSV exports. The platform does not maintain a permanent archive of student voice recordings.',
      ),
      bullets([
        'Meet the Guest: real-time role-play audio is proxied through the application backend to the configured live voice service for session delivery and post-session evaluation.',
        'Catch the Point: spoken responses to five unique scenario questions are processed for assessment after completion.',
        'Language Boost: short spoken attempts are compared against configured reference text for pronunciation and fluency feedback.',
      ]),
      note(
        'Open decision (O-07): Whether and how long conversation transcripts may be stored, plus exact cleanup and consent rules, must be confirmed by the researcher and team before real participant data is processed.',
      ),
      heading('4. How information is used'),
      paragraph('Information is used only to:'),
      bullets([
        'Create, verify, secure, and manage Student and Lecturer accounts.',
        'Deliver published learning units, scenarios, and speaking activities.',
        'Generate rubric-based feedback, personal learning history, and unit/activity statistics.',
        'Enable authorized Lecturers to monitor progress and export approved research data fields.',
        'Maintain reliability, prevent misuse, and respond to technical issues.',
      ]),
      heading('5. AI and infrastructure providers'),
      paragraph(
        'To run voice conversations, speech evaluation, email delivery, and storage, i-serve relies on configured external and self-hosted services. Under the current architecture baseline, candidate services include Google Gemini (live voice, evaluation, and TTS), Azure Speech (pronunciation assessment), transactional email delivery, and S3-compatible object storage.',
      ),
      paragraph(
        'Before processing real participant data, the team and researcher will verify each selected provider’s account tier, region, data-handling terms, and retention settings.',
      ),
      note(
        'Placeholder: List the final active providers, regions, and links to their privacy terms once confirmed (O-07 / O-11).',
      ),
      heading('6. Retention and deletion'),
      paragraph(
        'Learning results and research records are intended to be retained only for the duration required by the approved research period. Temporary audio files are removed after processing completes, fails, or is cancelled.',
      ),
      paragraph(
        'If you deactivate an account, sign-in access is revoked while historical records follow the approved research retention policy.',
      ),
      note(
        'Placeholder: Specify the exact retention period, deletion request timeline, and backup expiry rules once approved under O-07.',
      ),
      heading('7. Access control and security'),
      paragraph(
        'Access to learning records and management features is enforced on the server by role (Student vs Lecturer) and account status. Public registration never grants Lecturer privileges; Lecturer onboarding requires an authorized invitation.',
      ),
      paragraph(
        'Please keep your password private and avoid sharing personal, sensitive, or third-party confidential information during speaking practice.',
      ),
      heading('8. Your choices and contact'),
      paragraph(
        'You can update basic profile settings and appearance preferences inside your account settings. For questions about privacy, consent withdrawal, data access, or deletion requests during a research study, please contact the responsible researcher or platform administrator.',
      ),
      note(
        'Placeholder: [researcher / administrator name and official contact email].',
      ),
    ),
  },
  {
    documentId: 'privacy',
    locale: 'id',
    content: document(
      heading('1. Tentang platform ini'),
      paragraph(
        'i-serve adalah aplikasi web dwibahasa (Inggris dan Indonesia) untuk mendukung latihan berbicara English for Hospitality serta penelitian terkait modul Beyond the Menu. Nama resmi produk dan detail pengelola masih menunggu konfirmasi.',
      ),
      paragraph(
        'Kebijakan ini berlaku bagi pengunjung, akun Mahasiswa, dan akun Dosen yang mengakses halaman publik maupun ruang kerja terautentikasi.',
      ),
      note(
        'Placeholder: Ganti dengan nama resmi produk dan pengendali data ([nama institusi / tim peneliti]).',
      ),
      heading('2. Data yang kami kelola'),
      paragraph(
        'Bergantung pada cara Anda menggunakan i-serve, platform mengelola kategori data berikut:',
      ),
      bullets([
        'Data akun dan profil: nama, alamat email, peran (Mahasiswa atau Dosen), status akun, hash kata sandi (untuk login email), status verifikasi email, dan preferensi tampilan.',
        'Penautan login opsional: jika Anda menautkan akun Google secara eksplisit, data identitas dasar yang diperlukan untuk autentikasi.',
        'Catatan aktivitas belajar: unit dan skenario yang dipilih, jenis aktivitas (Meet the Guest, Catch the Point, Language Boost), waktu pelaksanaan, riwayat percobaan, status sesi, skor, rincian rubrik, dan umpan balik tekstual.',
        'Catatan teknis dan keamanan sementara: cookie sesi, log permintaan dasar, serta catatan pencegahan penyalahgunaan agar layanan tetap aman.',
      ]),
      heading('3. Rekaman suara dan transkrip'),
      paragraph(
        'Latihan berbicara menggunakan input mikrofon di dalam sesi Mahasiswa yang sudah masuk. Rekaman suara mentah hanya diproses sementara untuk menjalankan sesi aktif dan menghasilkan bukti penilaian.',
      ),
      paragraph(
        'Audio mentah mahasiswa tidak dimasukkan ke hasil permanen, log aplikasi, cadangan (backup), maupun ekspor CSV. Platform tidak menyimpan arsip permanen rekaman suara mahasiswa.',
      ),
      bullets([
        'Meet the Guest: audio bermain peran waktu nyata disalurkan melalui backend aplikasi ke layanan suara aktif yang dikonfigurasi untuk sesi dan evaluasi setelah sesi selesai.',
        'Catch the Point: jawaban lisan atas lima pertanyaan unik diproses untuk penilaian setelah seluruh jawaban selesai.',
        'Language Boost: percobaan pengucapan singkat dibandingkan terhadap teks rujukan untuk umpan balik pelafalan dan kelancaran.',
      ]),
      note(
        'Keputusan terbuka (O-07): Apakah dan berapa lama transkrip percakapan dapat disimpan, beserta aturan pembersihan dan consent yang tepat, harus dikonfirmasi peneliti dan tim sebelum data partisipan nyata diproses.',
      ),
      heading('4. Tujuan penggunaan data'),
      paragraph('Data hanya digunakan untuk:'),
      bullets([
        'Membuat, memverifikasi, mengamankan, dan mengelola akun Mahasiswa serta Dosen.',
        'Menyediakan unit pembelajaran, skenario, dan aktivitas berbicara yang telah dipublikasikan.',
        'Menghasilkan umpan balik berbasis rubrik, riwayat belajar pribadi, serta statistik unit dan aktivitas.',
        'Memungkinkan Dosen yang berwenang memantau perkembangan dan mengekspor data penelitian yang disetujui.',
        'Menjaga keandalan sistem, mencegah penyalahgunaan, dan menangani kendala teknis.',
      ]),
      heading('5. Provider AI dan infrastruktur'),
      paragraph(
        'Untuk menjalankan percakapan suara, evaluasi ucapan, pengiriman email, dan penyimpanan, i-serve memakai layanan eksternal dan self-hosted yang dikonfigurasi. Pada baseline arsitektur saat ini, kandidat layanan meliputi Google Gemini (live voice, evaluasi, dan TTS), Azure Speech (penilaian pelafalan), pengiriman email transaksional, serta penyimpanan objek kompatibel S3.',
      ),
      paragraph(
        'Sebelum memproses data partisipan nyata, tim dan peneliti akan memverifikasi tier akun, wilayah, ketentuan penanganan data, dan pengaturan retensi setiap provider yang dipilih.',
      ),
      note(
        'Placeholder: Daftar provider aktif final, wilayah, dan tautan ketentuan privasinya setelah dikonfirmasi (O-07 / O-11).',
      ),
      heading('6. Retensi dan penghapusan'),
      paragraph(
        'Hasil belajar dan catatan penelitian dimaksudkan untuk disimpan hanya selama periode penelitian yang disetujui. File audio sementara dihapus setelah pemrosesan selesai, gagal, atau dibatalkan.',
      ),
      paragraph(
        'Jika Anda menonaktifkan akun, akses masuk dicabut sementara catatan historis mengikuti kebijakan retensi penelitian yang disetujui.',
      ),
      note(
        'Placeholder: Tetapkan periode retensi pasti, tenggat permintaan penghapusan, dan aturan kedaluwarsa cadangan setelah disetujui pada O-07.',
      ),
      heading('7. Kontrol akses dan keamanan'),
      paragraph(
        'Akses ke catatan belajar dan fitur pengelolaan ditegakkan di server berdasarkan peran (Mahasiswa atau Dosen) dan status akun. Registrasi publik tidak pernah memberikan hak Dosen; onboarding Dosen memerlukan undangan resmi.',
      ),
      paragraph(
        'Jaga kerahasiaan kata sandi Anda dan hindari membagikan informasi pribadi, sensitif, atau rahasia pihak ketiga selama latihan berbicara.',
      ),
      heading('8. Pilihan Anda dan kontak'),
      paragraph(
        'Anda dapat memperbarui pengaturan profil dasar dan preferensi tampilan di pengaturan akun. Untuk pertanyaan tentang privasi, penarikan consent, akses data, atau permintaan penghapusan selama studi penelitian, silakan hubungi peneliti atau administrator platform yang bertanggung jawab.',
      ),
      note(
        'Placeholder: [nama peneliti / administrator dan email kontak resmi].',
      ),
    ),
  },
  {
    documentId: 'terms',
    locale: 'en',
    content: document(
      heading('1. Acceptance of these terms'),
      paragraph(
        'By accessing or using i-serve (Beyond the Menu), you agree to follow these Terms of Service and our Privacy Policy. If you do not agree with these terms, please do not create an account or use the platform.',
      ),
      note(
        'Placeholder: Replace with the confirmed legal entity or research team details governing these terms.',
      ),
      heading('2. Accounts and access'),
      paragraph(
        'Use your own account and keep your sign-in details secure. Lecturer access is invitation-only, and public registration never grants Lecturer privileges.',
      ),
      bullets([
        'Provide accurate account information and keep your profile details current.',
        'Do not share your password or allow another person to use your account.',
        'Report suspected unauthorized access to the platform administrator or research lead.',
      ]),
      heading('3. Acceptable use'),
      paragraph(
        'Use i-serve only for its intended English for Hospitality learning and research activities. Do not misuse the platform, attempt to bypass role checks, or submit harmful content in voice sessions.',
      ),
      bullets([
        'Do not probe, attack, or disrupt the platform or its supporting infrastructure.',
        'Do not upload or speak content that is unlawful, abusive, or contains another person’s confidential information.',
        'Do not attempt to access Student or Lecturer records you are not authorized to view.',
      ]),
      heading('4. Learning scope and assessment'),
      paragraph(
        'i-serve supports hospitality English speaking practice and research; it is not a formal certification platform. Scores, rubric breakdowns, and AI feedback are intended for learning and research evidence, not official qualification.',
      ),
      paragraph(
        'The interface supports English and Indonesian, while speaking exercises remain in English.',
      ),
      heading('5. Research participation and privacy'),
      paragraph(
        'Learning activity and assessment records may be used for approved research monitoring and reporting. Account details, temporary voice processing, provider relationships, and retention rules are described in the Privacy Policy.',
      ),
      note(
        'Open decision (O-07): Transcript handling, exact retention periods, consent wording, and external provider terms remain subject to researcher and team confirmation.',
      ),
      heading('6. Availability and service changes'),
      paragraph(
        'Units, scenarios, and optional activities (Meet the Guest, Catch the Point, Language Boost) may be updated, paused, or removed as content readiness and the pilot schedule require.',
      ),
      paragraph(
        'Voice sessions depend on network quality, browser microphone support, and third-party AI services, so uninterrupted availability cannot be fully guaranteed.',
      ),
      heading('7. Suspension and account deactivation'),
      paragraph(
        'Accounts may be deactivated or restricted if these terms are violated, unauthorized activity is detected, or a participant’s access period ends. Historical learning and research records are handled according to the Privacy Policy and the approved research policy.',
      ),
      heading('8. Updates and contact'),
      paragraph(
        'These terms may be updated as the platform moves from pilot to broader release. Material changes will be reflected on this page with an updated revision date.',
      ),
      paragraph(
        'If you have questions about these terms, please contact the platform administrator or research lead.',
      ),
      note(
        'Placeholder: [researcher / administrator name, official contact email, and governing jurisdiction if applicable].',
      ),
    ),
  },
  {
    documentId: 'terms',
    locale: 'id',
    content: document(
      heading('1. Persetujuan ketentuan'),
      paragraph(
        'Dengan mengakses atau menggunakan i-serve (Beyond the Menu), Anda menyetujui Ketentuan Layanan ini serta Kebijakan Privasi kami. Jika Anda tidak menyetujuinya, mohon jangan membuat akun atau menggunakan platform.',
      ),
      note(
        'Placeholder: Ganti dengan detail entitas hukum atau tim peneliti resmi yang mengelola ketentuan ini.',
      ),
      heading('2. Akun dan akses'),
      paragraph(
        'Gunakan akun milik sendiri dan jaga keamanan kredensial masuk. Akses Dosen hanya melalui undangan resmi, dan registrasi publik tidak pernah memberikan hak Dosen.',
      ),
      bullets([
        'Berikan informasi akun yang akurat dan perbarui detail profil Anda.',
        'Jangan membagikan kata sandi atau membiarkan orang lain memakai akun Anda.',
        'Laporkan dugaan akses tidak sah kepada administrator platform atau penanggung jawab penelitian.',
      ]),
      heading('3. Penggunaan yang dapat diterima'),
      paragraph(
        'Gunakan i-serve hanya untuk kegiatan pembelajaran English for Hospitality dan penelitian yang dimaksudkan. Jangan menyalahgunakan platform, melewati batasan peran, atau mengirim konten berbahaya dalam sesi suara.',
      ),
      bullets([
        'Jangan menyelidiki, menyerang, atau mengganggu platform maupun infrastruktur pendukungnya.',
        'Jangan mengunggah atau mengucapkan konten yang melanggar hukum, kasar, atau memuat informasi rahasia orang lain.',
        'Jangan mencoba mengakses catatan Mahasiswa atau Dosen yang tidak berwenang Anda lihat.',
      ]),
      heading('4. Ruang lingkup belajar dan penilaian'),
      paragraph(
        'i-serve mendukung latihan berbicara bahasa Inggris perhotelan dan penelitian; ini bukan platform sertifikasi resmi. Skor, rincian rubrik, dan umpan balik AI ditujukan untuk pembelajaran dan bukti penelitian, bukan kualifikasi resmi.',
      ),
      paragraph(
        'Antarmuka tersedia dalam bahasa Inggris dan Indonesia, sedangkan latihan berbicara tetap berbahasa Inggris.',
      ),
      heading('5. Partisipasi penelitian dan privasi'),
      paragraph(
        'Catatan aktivitas belajar dan penilaian dapat digunakan untuk pemantauan dan pelaporan penelitian yang disetujui. Data akun, pemrosesan suara sementara, hubungan provider, dan aturan retensi dijelaskan dalam Kebijakan Privasi.',
      ),
      note(
        'Keputusan terbuka (O-07): Penanganan transkrip, periode retensi pasti, rumusan consent, dan ketentuan provider eksternal masih menunggu konfirmasi peneliti dan tim.',
      ),
      heading('6. Ketersediaan dan perubahan layanan'),
      paragraph(
        'Unit, skenario, dan aktivitas opsional (Meet the Guest, Catch the Point, Language Boost) dapat diperbarui, dijeda, atau dihapus menyesuaikan kesiapan konten dan jadwal pilot.',
      ),
      paragraph(
        'Karena sesi suara bergantung pada kualitas jaringan, dukungan mikrofon peramban, dan layanan AI pihak ketiga, ketersediaan tanpa gangguan tidak dapat dijamin sepenuhnya.',
      ),
      heading('7. Penangguhan dan penonaktifan akun'),
      paragraph(
        'Akun dapat dinonaktifkan atau dibatasi aksesnya jika melanggar ketentuan ini, ditemukan aktivitas tidak sah, atau saat masa akses partisipan berakhir. Data historis belajar dan penelitian ditangani sesuai Kebijakan Privasi dan kebijakan penelitian yang disetujui.',
      ),
      heading('8. Pembaruan dan kontak'),
      paragraph(
        'Ketentuan ini dapat diperbarui seiring pengembangan platform dari tahap pilot ke rilis yang lebih luas. Perubahan penting akan dicantumkan di halaman ini beserta tanggal revisi terbaru.',
      ),
      paragraph(
        'Jika Anda memiliki pertanyaan terkait ketentuan ini, silakan hubungi administrator platform atau penanggung jawab penelitian.',
      ),
      note(
        'Placeholder: [nama peneliti / administrator, email kontak resmi, dan yurisdiksi hukum bila berlaku].',
      ),
    ),
  },
];

export interface SeedLegalDocumentsResult {
  created: number;
  existing: number;
  total: number;
}

/**
 * Seeds missing legal document locales without overwriting Lecturer content.
 * `make db-reset` runs this as part of the full local seed.
 */
export async function seedLegalDocuments(
  db: Db,
  lecturerId: string,
): Promise<SeedLegalDocumentsResult> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('app.legal_documents'))`,
    );
    let created = 0;
    for (const spec of SEED_LEGAL_DOCUMENTS) {
      const inserted = await tx
        .insert(legalDocuments)
        .values({
          documentId: spec.documentId,
          locale: spec.locale,
          content: spec.content,
          updatedBy: lecturerId,
        })
        .onConflictDoNothing({
          target: [legalDocuments.documentId, legalDocuments.locale],
        })
        .returning({ documentId: legalDocuments.documentId });
      created += inserted.length;
    }
    return {
      created,
      existing: SEED_LEGAL_DOCUMENTS.length - created,
      total: SEED_LEGAL_DOCUMENTS.length,
    };
  });
}
