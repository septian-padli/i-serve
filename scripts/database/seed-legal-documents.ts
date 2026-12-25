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
        'i-serve is a bilingual (English and Indonesian) web application supporting English for Hospitality speaking practice and related doctoral research using the Beyond the Menu module. The platform is operated by the Luh Eka Susanti Research Team.',
      ),
      paragraph(
        'This policy applies to visitors, Student accounts, and Lecturer accounts accessing the public site and authenticated workspaces. The platform is intended for adult hospitality learners aged 18 and over.',
      ),
      heading('2. Information we handle'),
      paragraph(
        'Depending on how you use i-serve, the platform handles the following categories of data:',
      ),
      bullets([
        'Account and profile information: name, email address, role (Student or Lecturer), account status, password hash when email sign-in is used, email verification state, and appearance preference.',
        'Optional Google sign-in linking: if you explicitly link a Google account, basic identity details required to authenticate your sign-in method. The request uses openid, email, and profile scopes with online access only and stores no refresh token.',
        'Learning activity records: selected units and scenarios, activity types (Meet the Guest, Catch the Point, Language Boost), timestamps, attempt history, session status, scores, rubric breakdowns, textual feedback, conversation objective outcomes, and learning statistics.',
        'Operational and security records: session cookies, basic request logs, anti-abuse records, and AI usage metadata such as provider, capability, status, timing, and usage metrics. These records do not include raw voice recordings or transcript content.',
      ]),
      heading('3. Voice recordings and transcripts'),
      paragraph(
        'Speaking practice uses microphone input in authenticated Student sessions. Raw voice audio is processed only temporarily to deliver the active session and generate assessment evidence. i-serve does not permanently archive Student voice recordings: raw audio is excluded from permanent results, application logs, backups, and CSV exports.',
      ),
      bullets([
        'Meet the Guest: role-play audio is proxied through the application backend to Google Gemini Live for session delivery, then processed after the session by Azure Speech and the configured Gemini evaluator to produce rubric evidence.',
        'Catch the Point: spoken answers to the five selected questions are processed after completion through Azure Speech and Gemini rubric evaluation, then the temporary audio is purged.',
        'Language Boost: short spoken attempts are compared with the configured reference text through Azure Speech for pronunciation and fluency feedback.',
      ]),
      paragraph(
        'Conversation transcripts are not stored permanently. A temporary conversation timeline is kept only in isolated temporary evidence storage for assessment and session resumption, and is purged when assessment completes or fails, when the session is cancelled, or when the 15-minute evidence lifetime expires, whichever comes first. Temporary evidence storage is excluded from backups and is not part of permanent learning results. Real-time transcript display is disabled by default and does not stream transcript text to the browser unless explicitly enabled.',
      ),
      heading('4. How information is used'),
      paragraph('Information is used only to:'),
      bullets([
        'Create, verify, secure, and manage Student and Lecturer accounts.',
        'Deliver published learning units, scenarios, and speaking activities.',
        'Generate rubric-based feedback, personal learning history, and unit or activity statistics.',
        'Enable authorized Lecturers to monitor progress and export approved research data fields. Research CSV exports use fresh pseudonymous references per export and never include raw audio or conversation transcripts.',
        'Conduct the approved doctoral research using the Beyond the Menu module after the required ethics and participant consent approvals are in place.',
        'Maintain reliability, prevent misuse, and respond to technical issues.',
      ]),
      heading('5. AI and infrastructure providers'),
      paragraph(
        'To run voice conversations, speech evaluation, text-to-speech, email delivery, storage, and hosting, i-serve uses configured providers and self-hosted infrastructure:',
      ),
      bullets([
        'Google Gemini: Gemini Live for real-time Meet the Guest conversations, Gemini LLM for rubric evaluation and Language Boost textual summaries, and Gemini TTS for pre-generated reviewed activity audio. Student audio and text prompts are sent to Google for these functions.',
        'Microsoft Azure Speech: pronunciation and acoustic evidence for Meet the Guest post-session evaluation, Catch the Point spoken responses, and Language Boost pronunciation assessment.',
        'Brevo: transactional email delivery over SMTP for account verification, password recovery, Lecturer invitations, and account security notifications.',
        'Asset storage: self-hosted Garage in local development and staging, and Cloudflare R2 in production, for persistent learning assets and reviewed TTS audio.',
        'Hosting and infrastructure: a self-managed VPS running Docker Compose, a PostgreSQL database, Caddy as reverse proxy, and Cloudflare for DNS and proxied ingress.',
        'Google OAuth: optional Google sign-in and explicit account linking using the openid, email, and profile scopes with online access only.',
      ]),
      paragraph(
        'Provider processing regions follow each provider configuration, so data may be processed outside Indonesia. Before real participant data is processed, the research team verifies each active provider account tier, region, data-handling terms, and retention settings, and records the required approvals.',
      ),
      heading('6. Retention and deletion'),
      bullets([
        'Raw voice audio and temporary conversation timelines are deleted after processing completes, fails, or is cancelled, and in any case within 15 minutes of capture.',
        'Account, profile, learning results, statistics, consent evidence, and research records are retained for the approved research period and for no more than 6 months after the research period ends, after which they are deleted or anonymised, unless a shorter period is required by an approved request or policy.',
        'When an authorized Lecturer deactivates a Student account, sign-in access is revoked immediately while historical learning and research records remain subject to this retention period.',
        'Encrypted database backups follow the same 6-month maximum retention period, exclude raw audio and temporary transcript evidence, and are rotated by the operator.',
        'To request access, correction, deletion, or restriction of your data, or to withdraw research consent, contact i.serve2027@gmail.com. Requests are processed after identity verification and may be limited where retention is required for research integrity or legal obligations.',
      ]),
      heading('7. Access control and security'),
      paragraph(
        'Access to learning records and management features is enforced on the server by role (Student or Lecturer) and account status. Public registration never grants Lecturer privileges; Lecturer onboarding requires an authorized invitation.',
      ),
      paragraph(
        'Passwords are stored as password hashes, Google sign-in tokens are encrypted at rest, provider credentials stay on the server, and database backups are encrypted. Please keep your password private and avoid sharing personal, sensitive, or third-party confidential information during speaking practice.',
      ),
      heading('8. Your choices and contact'),
      paragraph(
        'By creating an account, you agree to the processing described in this policy, including voice processing by the AI providers listed in section 5. You may withdraw this agreement at any time through the contact below.',
      ),
      paragraph(
        'You can update basic profile settings and appearance preferences inside your account settings. For privacy questions, consent withdrawal, data access, correction, or deletion requests, contact the data controller: Luh Eka Susanti Research Team, email i.serve2027@gmail.com.',
      ),
      paragraph(
        'This policy is updated when platform or research practices change. The latest version and server-generated revision date appear on this page.',
      ),
    ),
  },
  {
    documentId: 'privacy',
    locale: 'id',
    content: document(
      heading('1. Tentang platform ini'),
      paragraph(
        'i-serve adalah aplikasi web dwibahasa (Inggris dan Indonesia) untuk mendukung latihan berbicara English for Hospitality serta penelitian doktoral terkait modul Beyond the Menu. Platform ini dikelola oleh Tim Peneliti Luh Eka Susanti.',
      ),
      paragraph(
        'Kebijakan ini berlaku bagi pengunjung, akun Mahasiswa, dan akun Dosen yang mengakses halaman publik maupun ruang kerja terautentikasi. Platform ini ditujukan untuk pembelajar perhotelan dewasa berusia 18 tahun ke atas.',
      ),
      heading('2. Data yang kami kelola'),
      paragraph(
        'Bergantung pada cara Anda menggunakan i-serve, platform mengelola kategori data berikut:',
      ),
      bullets([
        'Data akun dan profil: nama, alamat email, peran (Mahasiswa atau Dosen), status akun, hash kata sandi untuk login email, status verifikasi email, dan preferensi tampilan.',
        'Penautan login Google opsional: jika Anda menautkan akun Google secara eksplisit, data identitas dasar yang diperlukan untuk autentikasi. Permintaan memakai scope openid, email, dan profile dengan akses online saja dan tidak menyimpan refresh token.',
        'Catatan aktivitas belajar: unit dan skenario yang dipilih, jenis aktivitas (Meet the Guest, Catch the Point, Language Boost), waktu pelaksanaan, riwayat percobaan, status sesi, skor, rincian rubrik, umpan balik tekstual, capaian objektif percakapan, dan statistik belajar.',
        'Catatan operasional dan keamanan: cookie sesi, log permintaan dasar, catatan pencegahan penyalahgunaan, serta metadata penggunaan AI seperti provider, kapabilitas, status, waktu, dan metrik penggunaan. Catatan ini tidak memuat rekaman suara mentah atau isi transkrip.',
      ]),
      heading('3. Rekaman suara dan transkrip'),
      paragraph(
        'Latihan berbicara menggunakan input mikrofon di dalam sesi Mahasiswa yang sudah masuk. Audio suara mentah hanya diproses sementara untuk menjalankan sesi aktif dan menghasilkan bukti penilaian. i-serve tidak mengarsipkan rekaman suara Mahasiswa secara permanen: audio mentah tidak dimasukkan ke hasil permanen, log aplikasi, cadangan (backup), maupun ekspor CSV.',
      ),
      bullets([
        'Meet the Guest: audio bermain peran disalurkan melalui backend aplikasi ke Google Gemini Live untuk sesi, lalu diproses setelah sesi oleh Azure Speech dan evaluator Gemini untuk menghasilkan bukti rubrik.',
        'Catch the Point: jawaban lisan atas lima pertanyaan terpilih diproses setelah selesai melalui Azure Speech dan evaluasi rubrik Gemini, lalu audio sementara dihapus.',
        'Language Boost: percobaan pengucapan singkat dibandingkan dengan teks rujukan melalui Azure Speech untuk umpan balik pelafalan dan kelancaran.',
      ]),
      paragraph(
        'Transkrip percakapan tidak disimpan permanen. Timeline percakapan sementara hanya disimpan di penyimpanan bukti sementara yang terisolasi untuk penilaian dan melanjutkan sesi, lalu dihapus saat penilaian selesai atau gagal, saat sesi dibatalkan, atau saat masa hidup bukti 15 menit berakhir, mana yang lebih dahulu. Penyimpanan bukti sementara dikecualikan dari backup dan bukan bagian dari hasil belajar permanen. Tampilan transkrip waktu nyata nonaktif secara default dan tidak mengalirkan teks transkrip ke peramban kecuali diaktifkan secara eksplisit.',
      ),
      heading('4. Tujuan penggunaan data'),
      paragraph('Data hanya digunakan untuk:'),
      bullets([
        'Membuat, memverifikasi, mengamankan, dan mengelola akun Mahasiswa serta Dosen.',
        'Menyediakan unit pembelajaran, skenario, dan aktivitas berbicara yang telah dipublikasikan.',
        'Menghasilkan umpan balik berbasis rubrik, riwayat belajar pribadi, serta statistik unit atau aktivitas.',
        'Memungkinkan Dosen yang berwenang memantau perkembangan dan mengekspor kolom data penelitian yang disetujui. Ekspor CSV penelitian memakai referensi pseudonim baru per ekspor dan tidak pernah memuat audio mentah atau transkrip percakapan.',
        'Menjalankan penelitian doktoral yang disetujui dengan modul Beyond the Menu setelah persetujuan etik dan persetujuan partisipan yang berlaku diperoleh.',
        'Menjaga keandalan sistem, mencegah penyalahgunaan, dan menangani kendala teknis.',
      ]),
      heading('5. Provider AI dan infrastruktur'),
      paragraph(
        'Untuk menjalankan percakapan suara, evaluasi ucapan, text-to-speech, pengiriman email, penyimpanan, dan hosting, i-serve memakai provider yang dikonfigurasi serta infrastruktur self-hosted:',
      ),
      bullets([
        'Google Gemini: Gemini Live untuk percakapan Meet the Guest waktu nyata, Gemini LLM untuk evaluasi rubrik dan ringkasan teks Language Boost, serta Gemini TTS untuk audio aktivitas yang telah ditinjau. Audio dan prompt teks Mahasiswa dikirim ke Google untuk fungsi tersebut.',
        'Microsoft Azure Speech: bukti pelafalan dan akustik untuk evaluasi Meet the Guest setelah sesi, jawaban lisan Catch the Point, dan penilaian pelafalan Language Boost.',
        'Brevo: pengiriman email transaksional melalui SMTP untuk verifikasi akun, pemulihan kata sandi, undangan Dosen, dan notifikasi keamanan akun.',
        'Penyimpanan aset: Garage self-hosted untuk pengembangan lokal dan staging, serta Cloudflare R2 untuk production, guna menyimpan aset pembelajaran persisten dan audio TTS yang telah ditinjau.',
        'Hosting dan infrastruktur: VPS self-managed yang menjalankan Docker Compose, basis data PostgreSQL, Caddy sebagai reverse proxy, dan Cloudflare untuk DNS serta ingress yang diproksikan.',
        'Google OAuth: login Google opsional dan penautan akun eksplisit dengan scope openid, email, dan profile serta akses online saja.',
      ]),
      paragraph(
        'Wilayah pemrosesan provider mengikuti konfigurasi masing-masing, sehingga data dapat diproses di luar Indonesia. Sebelum data partisipan nyata diproses, tim peneliti memverifikasi tier akun, wilayah, ketentuan penanganan data, dan pengaturan retensi setiap provider aktif, lalu mencatat persetujuan yang diperlukan.',
      ),
      heading('6. Retensi dan penghapusan'),
      bullets([
        'Audio suara mentah dan timeline percakapan sementara dihapus setelah pemrosesan selesai, gagal, atau dibatalkan, dan paling lama dalam 15 menit setelah perekaman.',
        'Data akun, profil, hasil belajar, statistik, bukti persetujuan, dan catatan penelitian disimpan selama periode penelitian yang disetujui dan paling lama 6 bulan setelah periode penelitian berakhir, lalu dihapus atau dianonimkan, kecuali diperlukan periode lebih singkat berdasarkan permintaan atau kebijakan yang disetujui.',
        'Saat Dosen yang berwenang menonaktifkan akun Mahasiswa, akses masuk dicabut segera sementara catatan belajar dan penelitian historis tetap mengikuti periode retensi ini.',
        'Cadangan basis data terenkripsi mengikuti periode retensi maksimal 6 bulan yang sama, tidak memuat audio mentah maupun bukti transkrip sementara, dan dirotasi oleh operator.',
        'Untuk meminta akses, koreksi, penghapusan, atau pembatasan data, atau untuk menarik persetujuan penelitian, hubungi i.serve2027@gmail.com. Permintaan diproses setelah verifikasi identitas dan dapat dibatasi jika retensi diperlukan untuk integritas penelitian atau kewajiban hukum.',
      ]),
      heading('7. Kontrol akses dan keamanan'),
      paragraph(
        'Akses ke catatan belajar dan fitur pengelolaan ditegakkan di server berdasarkan peran (Mahasiswa atau Dosen) dan status akun. Registrasi publik tidak pernah memberikan hak Dosen; onboarding Dosen memerlukan undangan resmi.',
      ),
      paragraph(
        'Kata sandi disimpan sebagai hash, token login Google dienkripsi saat disimpan, kredensial provider tetap di server, dan cadangan basis data dienkripsi. Jaga kerahasiaan kata sandi Anda dan hindari membagikan informasi pribadi, sensitif, atau rahasia pihak ketiga selama latihan berbicara.',
      ),
      heading('8. Pilihan Anda dan kontak'),
      paragraph(
        'Dengan membuat akun, Anda menyetujui pemrosesan yang dijelaskan dalam kebijakan ini, termasuk pemrosesan suara oleh provider AI pada bagian 5. Anda dapat menarik persetujuan ini kapan saja melalui kontak di bawah.',
      ),
      paragraph(
        'Anda dapat memperbarui pengaturan profil dasar dan preferensi tampilan di pengaturan akun. Untuk pertanyaan privasi, penarikan persetujuan, akses data, koreksi, atau permintaan penghapusan, hubungi pengendali data: Tim Peneliti Luh Eka Susanti, email i.serve2027@gmail.com.',
      ),
      paragraph(
        'Kebijakan ini diperbarui saat praktik platform atau penelitian berubah. Versi terbaru dan tanggal revisi yang dibuat server tersedia di halaman ini.',
      ),
    ),
  },
  {
    documentId: 'terms',
    locale: 'en',
    content: document(
      heading('1. Acceptance of these terms'),
      paragraph(
        'By accessing or using i-serve (Beyond the Menu module), you agree to follow these Terms of Service and our Privacy Policy. The platform is operated by the Luh Eka Susanti Research Team. If you do not agree with these terms, do not create an account or use the platform.',
      ),
      heading('2. Accounts and access'),
      paragraph(
        'Use your own account and keep your sign-in details secure. You must be at least 18 years old to use the platform. Lecturer access is invitation-only, and public registration never grants Lecturer privileges.',
      ),
      bullets([
        'Provide accurate account information and keep your profile details current.',
        'Do not share your password or allow another person to use your account.',
        'Report suspected unauthorized access to the platform administrator or research lead.',
        'Accounts may be deactivated by an authorized Lecturer or administrator. Self-service account deletion is not provided, but you may request deletion using the privacy contact.',
      ]),
      heading('3. Acceptable use'),
      paragraph(
        'Use i-serve only for its intended English for Hospitality learning and research activities. Do not misuse the platform, attempt to bypass role checks, or submit harmful content in voice sessions.',
      ),
      bullets([
        'Do not probe, attack, or disrupt the platform or its supporting infrastructure.',
        'Do not upload or speak content that is unlawful, abusive, or contains confidential information belonging to another person.',
        'Do not attempt to access Student or Lecturer records you are not authorized to view.',
      ]),
      heading('4. Learning scope and assessment'),
      paragraph(
        'i-serve supports hospitality English speaking practice and research; it is not a formal certification platform. Scores, rubric breakdowns, and AI feedback are intended for learning and research evidence, not official qualifications.',
      ),
      paragraph(
        'The interface supports English and Indonesian, while speaking exercises remain in English.',
      ),
      heading('5. Research participation and privacy'),
      paragraph(
        'Learning activity and assessment records may be used for approved doctoral research monitoring and reporting. Participation in research is voluntary; you may withdraw consent at any time by contacting i.serve2027@gmail.com without affecting access to learning features. Processing of real participant data begins only after the required ethics and participant consent approvals are in place.',
      ),
      paragraph(
        'Account details, temporary voice processing, provider relationships, and retention rules are described in the Privacy Policy. Raw voice audio and conversation transcripts are not permanently stored.',
      ),
      heading('6. Availability and service changes'),
      paragraph(
        'Units, scenarios, and optional activities (Meet the Guest, Catch the Point, Language Boost) may be updated, paused, or removed as content readiness and the pilot schedule require.',
      ),
      paragraph(
        'Voice sessions depend on network quality, browser microphone support, and third-party AI services, so uninterrupted availability cannot be guaranteed.',
      ),
      heading('7. Suspension and account deactivation'),
      paragraph(
        'Accounts may be deactivated or restricted if these terms are violated, unauthorized activity is detected, or a participant access period ends. Deactivation revokes sign-in access; historical learning and research records are handled according to the Privacy Policy and the approved retention period.',
      ),
      heading('8. Intellectual property and content'),
      paragraph(
        'i-serve, the Beyond the Menu module, learning materials, rubrics, questions, user interface, and platform content are owned by the research team or their respective authors and rights holders, or used with permission. You receive a limited, non-transferable, revocable right to use the platform for learning and approved research activities. You may not copy, resell, scrape, or redistribute platform content without written permission, except as permitted by applicable law.',
      ),
      heading('9. Limitation of liability and governing law'),
      paragraph(
        'i-serve is provided for learning and research purposes. To the extent permitted by Indonesian law, the research team is not liable for indirect or consequential loss arising from use of the platform, network interruptions, browser limitations, or third-party service outages. Nothing in these terms excludes liability that cannot be excluded under Indonesian law.',
      ),
      paragraph(
        'These terms are governed by the laws of the Republic of Indonesia. Disputes will first be discussed in good faith; if unresolved, they may be submitted to a competent court in Indonesia.',
      ),
      heading('10. Updates and contact'),
      paragraph(
        'These terms may be updated as the platform moves from pilot to broader release. Material changes are reflected on this page with a server-generated revision date.',
      ),
      paragraph(
        'For questions about these terms, contact the Luh Eka Susanti Research Team at i.serve2027@gmail.com.',
      ),
    ),
  },
  {
    documentId: 'terms',
    locale: 'id',
    content: document(
      heading('1. Persetujuan ketentuan'),
      paragraph(
        'Dengan mengakses atau menggunakan i-serve (modul Beyond the Menu), Anda menyetujui Ketentuan Layanan ini serta Kebijakan Privasi kami. Platform ini dikelola oleh Tim Peneliti Luh Eka Susanti. Jika Anda tidak menyetujuinya, jangan membuat akun atau menggunakan platform.',
      ),
      heading('2. Akun dan akses'),
      paragraph(
        'Gunakan akun milik sendiri dan jaga keamanan kredensial masuk. Anda harus berusia minimal 18 tahun untuk menggunakan platform. Akses Dosen hanya melalui undangan resmi, dan registrasi publik tidak pernah memberikan hak Dosen.',
      ),
      bullets([
        'Berikan informasi akun yang akurat dan perbarui detail profil Anda.',
        'Jangan membagikan kata sandi atau membiarkan orang lain memakai akun Anda.',
        'Laporkan dugaan akses tidak sah kepada administrator platform atau penanggung jawab penelitian.',
        'Akun dapat dinonaktifkan oleh Dosen atau administrator yang berwenang. Penghapusan akun mandiri tidak disediakan, tetapi Anda dapat meminta penghapusan melalui kontak privasi.',
      ]),
      heading('3. Penggunaan yang dapat diterima'),
      paragraph(
        'Gunakan i-serve hanya untuk kegiatan pembelajaran English for Hospitality dan penelitian yang dimaksudkan. Jangan menyalahgunakan platform, melewati batasan peran, atau mengirim konten berbahaya dalam sesi suara.',
      ),
      bullets([
        'Jangan menyelidiki, menyerang, atau mengganggu platform maupun infrastruktur pendukungnya.',
        'Jangan mengunggah atau mengucapkan konten yang melanggar hukum, kasar, atau memuat informasi rahasia milik orang lain.',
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
        'Catatan aktivitas belajar dan penilaian dapat digunakan untuk pemantauan dan pelaporan penelitian doktoral yang disetujui. Partisipasi dalam penelitian bersifat sukarela; Anda dapat menarik persetujuan kapan saja dengan menghubungi i.serve2027@gmail.com tanpa memengaruhi akses ke fitur pembelajaran. Pemrosesan data partisipan nyata hanya dimulai setelah persetujuan etik dan persetujuan partisipan yang berlaku diperoleh.',
      ),
      paragraph(
        'Data akun, pemrosesan suara sementara, hubungan provider, dan aturan retensi dijelaskan dalam Kebijakan Privasi. Audio suara mentah dan transkrip percakapan tidak disimpan permanen.',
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
        'Akun dapat dinonaktifkan atau dibatasi aksesnya jika melanggar ketentuan ini, ditemukan aktivitas tidak sah, atau saat masa akses partisipan berakhir. Penonaktifan mencabut akses masuk; catatan belajar dan penelitian historis ditangani sesuai Kebijakan Privasi dan periode retensi yang disetujui.',
      ),
      heading('8. Kekayaan intelektual dan konten'),
      paragraph(
        'i-serve, modul Beyond the Menu, materi pembelajaran, rubrik, pertanyaan, antarmuka pengguna, dan konten platform dimiliki oleh tim peneliti atau penulis dan pemegang hak masing-masing, atau digunakan dengan izin. Anda memperoleh hak terbatas, tidak dapat dipindahtangankan, dan dapat dicabut untuk menggunakan platform bagi pembelajaran dan kegiatan penelitian yang disetujui. Anda tidak boleh menyalin, menjual kembali, mengambil data secara otomatis, atau menyebarkan konten platform tanpa izin tertulis, kecuali diizinkan oleh hukum yang berlaku.',
      ),
      heading('9. Batasan tanggung jawab dan hukum yang mengatur'),
      paragraph(
        'i-serve disediakan untuk tujuan pembelajaran dan penelitian. Sejauh diizinkan oleh hukum Indonesia, tim peneliti tidak bertanggung jawab atas kerugian tidak langsung atau konsekuensial yang timbul dari penggunaan platform, gangguan jaringan, keterbatasan peramban, atau gangguan layanan pihak ketiga. Ketentuan ini tidak mengecualikan tanggung jawab yang tidak dapat dikecualikan berdasarkan hukum Indonesia.',
      ),
      paragraph(
        'Ketentuan ini diatur oleh hukum Republik Indonesia. Sengketa akan terlebih dahulu dibicarakan dengan itikad baik; jika tidak selesai, sengketa dapat diajukan ke pengadilan yang berwenang di Indonesia.',
      ),
      heading('10. Pembaruan dan kontak'),
      paragraph(
        'Ketentuan ini dapat diperbarui seiring pengembangan platform dari tahap pilot ke rilis yang lebih luas. Perubahan penting dicantumkan di halaman ini beserta tanggal revisi yang dibuat server.',
      ),
      paragraph(
        'Untuk pertanyaan terkait ketentuan ini, hubungi Tim Peneliti Luh Eka Susanti di i.serve2027@gmail.com.',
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
