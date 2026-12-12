import type { UiLocale } from '@/lib/ui/types';
import type { OrbVoiceState } from './orb-director';

export interface LandingCopy {
  nav: {
    skipToContent: string;
    primaryNavLabel: string;
    pageSectionsLabel: string;
    menuLabel: string;
    menuCloseLabel: string;
    menuTitle: string;
    dashboardCta: string;
    sceneLinks: {
      practice: string;
      journey: string;
      roles: string;
    };
  };
  orb: {
    stageLabel: string;
    fallbackBadge: string;
    stateNames: Record<OrbVoiceState, string>;
  };
  hero: {
    titleLead: string;
    titleAccent: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    bilingualNote: string;
    availabilityNote: string;
    scrollCue: string;
    serviceTag: string;
    serverLabel: string;
    serverLine: string;
    illustrationLabel: string;
    chapterLabel: string;
  };
  enter: {
    kicker: string;
    words: readonly string[];
    body: string;
    orbActionLabel: string;
    orbCue: string;
    orbStates: readonly {
      id: Exclude<OrbVoiceState, 'transition'>;
      label: string;
    }[];
  };
  conversation: {
    titleLead: string;
    titleAccent: string;
    description: string;
    previewTag: string;
    scenarioTitle: string;
    scenarioRole: string;
    guestLabel: string;
    guestTurn: string;
    studentLabel: string;
    studentTurn: string;
    objectivesTitle: string;
    objectives: readonly string[];
    statePrompt: string;
    interactiveStates: readonly {
      id: Exclude<OrbVoiceState, 'transition'>;
      label: string;
      caption: string;
    }[];
    timingNote: string;
    turnFlowTitle: string;
    turnFlow: readonly { step: string; detail: string }[];
    illustrationLabel: string;
  };
  activity: {
    titleLead: string;
    titleAccent: string;
    description: string;
    previewTag: string;
    progressLabel: string;
    tabHint: string;
    questions: readonly {
      stage: string;
      focus: string;
      prompt: string;
    }[];
    assessmentRule: string;
  };
  vocab: {
    titleLead: string;
    titleAccent: string;
    description: string;
    previewTag: string;
    tierLabel: string;
    practiceCue: string;
    tiers: readonly {
      id: 'word' | 'phrase' | 'sentence';
      label: string;
      referenceText: string;
      contextNote: string;
    }[];
    assessmentRule: string;
  };
  journey: {
    titleLead: string;
    titleAccent: string;
    description: string;
    steps: readonly {
      step: string;
      title: string;
      detail: string;
      example: string;
    }[];
    freedomNote: string;
    diagramLabel: string;
  };
  roles: {
    titleLead: string;
    titleAccent: string;
    description: string;
    roleSeparationNote: string;
    student: {
      badge: string;
      title: string;
      description: string;
      points: readonly string[];
      ctaLabel: string;
    };
    lecturer: {
      badge: string;
      title: string;
      description: string;
      points: readonly string[];
      ctaLabel: string;
    };
  };
  closing: {
    title: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    scopeTitle: string;
    scopeBody: string;
    privacyTitle: string;
    privacyBody: string;
    footerNote: string;
    footerRights: string;
    footerBackToTop: string;
    footerLinks: { href: string; label: string }[];
  };
}

const LANDING_COPY: Record<UiLocale, LandingCopy> = {
  en: {
    nav: {
      skipToContent: 'Skip to main content',
      primaryNavLabel: 'Primary navigation',
      pageSectionsLabel: 'Page sections',
      menuLabel: 'Open menu',
      menuCloseLabel: 'Close menu',
      menuTitle: 'Menu',
      dashboardCta: 'Go to dashboard',
      sceneLinks: {
        practice: 'The practice',
        journey: 'The route',
        roles: 'Who it’s for',
      },
    },
    orb: {
      stageLabel: 'Illustrative voice-state visual',
      fallbackBadge: 'Reduced visual mode',
      stateNames: {
        idle: 'Ready',
        listening: 'Listening',
        processing: 'Processing',
        speaking: 'Speaking',
        transition: 'Moving on',
      },
    },
    hero: {
      titleLead: 'Go beyond',
      titleAccent: 'the menu.',
      lead: 'Practise the English a dining room actually asks for, the greeting, the dietary question, the answer that saves the service.',
      primaryCta: 'Register as Student',
      secondaryCta: 'Sign in',
      bilingualNote:
        'Interface in English and Indonesian. Every speaking exercise stays in English.',
      availabilityNote:
        'Student and Lecturer accounts are live. Voice previews on this page are illustrative samples of the practice, not live AI.',
      scrollCue: 'Scroll into the service',
      serviceTag: 'Table 04 · evening service',
      serverLabel: 'You',
      serverLine:
        '“Let me check with the kitchen, and bring you something warm.”',
      illustrationLabel:
        'Flat illustration of a server taking a dietary question from a seated guest',
      chapterLabel: 'Arrival',
    },
    enter: {
      kicker: 'The pass',
      words: ['Listen.', 'Answer.', 'Be understood.'],
      body: 'Every service moment is a conversation. i-serve gives yours a place to begin, out loud, in English, before the doors open.',
      orbActionLabel: 'Preview a voice state on the orb',
      orbCue: 'Choose a voice state to preview the orb.',
      orbStates: [
        { id: 'listening', label: 'Listening' },
        { id: 'speaking', label: 'Speaking' },
        { id: 'processing', label: 'Processing' },
        { id: 'idle', label: 'Ready' },
      ],
    },
    conversation: {
      titleLead: 'A guest at table four.',
      titleAccent: 'And you, mid-service.',
      description:
        'A Virtual Guest answers inside the scenario your lecturer published. You reply out loud, and the exchange keeps its rhythm.',
      previewTag: 'Illustrative preview',
      scenarioTitle: 'Menu Talk · Table 4',
      scenarioRole: 'Server ↔ Virtual Guest',
      guestLabel: 'Virtual Guest',
      guestTurn:
        '“Could you tell me if the mushroom risotto can be prepared without dairy, or suggest another warm starter?”',
      studentLabel: 'Your reply',
      studentTurn:
        '“Certainly, the risotto uses parmesan and butter, so may I bring you the roasted tomato soup instead?”',
      objectivesTitle: 'What this scenario practises',
      objectives: [
        'Acknowledge a dietary restriction politely',
        'Describe a dish and its ingredients accurately',
        'Offer a relevant alternative from the menu',
      ],
      statePrompt: 'Move the voice state',
      interactiveStates: [
        {
          id: 'idle',
          label: 'Ready',
          caption: 'A calm surface before the first turn.',
        },
        {
          id: 'listening',
          label: 'Listening',
          caption: 'The orb gathers inward while your reply is captured.',
        },
        {
          id: 'processing',
          label: 'Processing',
          caption: 'Orbital particles reorganise between turns.',
        },
        {
          id: 'speaking',
          label: 'Speaking',
          caption: 'Energy rings leave the surface as the guest responds.',
        },
      ],
      timingNote:
        'Assessment happens once the whole conversation session is finished, never mid-exchange.',
      turnFlowTitle: 'How one exchange flows',
      turnFlow: [
        {
          step: 'Guest asks',
          detail: 'The Virtual Guest opens with a question in the scenario.',
        },
        {
          step: 'You reply out loud',
          detail: 'Your answer is captured as speech, not typed.',
        },
        {
          step: 'Assessed after the session',
          detail: 'The full exchange is scored once it is finished.',
        },
      ],
      illustrationLabel:
        'Flat illustration of two people in conversation across a restaurant table',
    },
    activity: {
      titleLead: 'Five questions.',
      titleAccent: 'One voice.',
      description:
        'Each session draws five eligible questions from the scenario bank. You answer them in sequence, out loud.',
      previewTag: 'Illustrative preview',
      progressLabel: 'Five-question session',
      tabHint:
        'Tap a question, or use the arrow keys, to move through the five questions.',
      questions: [
        {
          stage: '01',
          focus: 'Telephone courtesy',
          prompt:
            '“Good evening, thank you for calling. A guest asks for a quiet corner table for four at seven, how do you confirm availability?”',
        },
        {
          stage: '02',
          focus: 'Allergen check',
          prompt:
            '“The guest mentions a shellfish allergy before ordering starters. How do you reassure them and check kitchen preparation?”',
        },
        {
          stage: '03',
          focus: 'Order confirmation',
          prompt:
            '“Two guests ordered the grilled salmon with different side dishes. Repeat the order back accurately before leaving the table.”',
        },
        {
          stage: '04',
          focus: 'Service delay',
          prompt:
            '“Main courses are delayed by ten minutes during peak service. Inform the table politely and offer bread or water.”',
        },
        {
          stage: '05',
          focus: 'Bill settlement',
          prompt:
            '“A table asks to split the bill between two cards. Explain the next step clearly and thank them for dining.”',
        },
      ],
      assessmentRule:
        'In the app, final evaluation runs only after all five spoken answers are submitted. No partial score, no invented question.',
    },
    vocab: {
      titleLead: 'Say it until it',
      titleAccent: 'sounds like yours.',
      description:
        'Words, phrases and full service sentences, read against a reference. Pronunciation practice, one item at a time.',
      previewTag: 'Illustrative preview',
      tierLabel: 'Choose a reference length',
      practiceCue: 'Read it aloud, then compare with the reference.',
      tiers: [
        {
          id: 'word',
          label: 'Word',
          referenceText: 'Allergen',
          contextNote: 'Stress the first syllable; finish the nasal cleanly.',
        },
        {
          id: 'phrase',
          label: 'Phrase',
          referenceText: 'Complimentary appetizer',
          contextNote: 'Keep the phrase connected, not word by word.',
        },
        {
          id: 'sentence',
          label: 'Sentence',
          referenceText:
            'May I confirm your dietary preferences before I place the order?',
          contextNote: 'A polite rise, then a steady finish.',
        },
      ],
      assessmentRule:
        'In the app, your reading is compared with the reference text and recorded as its own session outcome. On this page nothing is scored.',
    },
    journey: {
      titleLead: 'A path,',
      titleAccent: 'never a queue.',
      description:
        'Lecturers publish the units and scenarios. You choose what to practise, and each activity keeps its own result.',
      steps: [
        {
          step: '01',
          title: 'Published unit',
          detail:
            'A hospitality theme with objectives and reading material, live only when the lecturer publishes it.',
          example: 'Telephone Courtesy · Menu Talk',
        },
        {
          step: '02',
          title: 'Hospitality scenario',
          detail:
            'The restaurant moment, your role and the communication goal for the exchange.',
          example: 'Reservation call · Table dietary inquiry',
        },
        {
          step: '03',
          title: 'Available activity',
          detail:
            'Conversation, AI Activity or Vocab Focus, whichever the scenario offers.',
          example: 'Independent results · No fixed order',
        },
      ],
      freedomNote:
        'Nothing forces a sequence. Open the activities enabled for the scenario you are working on.',
      diagramLabel:
        'Diagram connecting a published unit, a hospitality scenario and an available activity',
    },
    roles: {
      titleLead: 'For the ones learning.',
      titleAccent: 'And the ones researching.',
      description:
        'Public registration creates Student accounts only. Lecturer access is provisioned, never self-selected.',
      roleSeparationNote:
        'Only two roles exist: Student and Lecturer. There is no third administrator role.',
      student: {
        badge: 'Student',
        title: 'Practise on your own terms',
        description:
          'Self-register, pick any published scenario, and speak. Your feedback and history stay attached to you alone.',
        points: [
          'Self-register for an immediately active Student account',
          'Choose published units and scenarios in any order',
          'Review each activity’s feedback and your own session history',
        ],
        ctaLabel: 'Create Student account',
      },
      lecturer: {
        badge: 'Lecturer',
        title: 'Shape the practice',
        description:
          'Sign in with a provisioned Lecturer account to publish content, set which activities run, and review research results.',
        points: [
          'Sign in with authorised Lecturer credentials',
          'Manage units, scenarios and activity readiness',
          'Review participant progress and structured research records',
        ],
        ctaLabel: 'Lecturer sign in',
      },
    },
    closing: {
      title: 'Step into the conversation.',
      lead: 'Create a Student account, or sign in and pick up where the service left off.',
      primaryCta: 'Start with a Student account',
      secondaryCta: 'Go to sign in',
      scopeTitle: 'Research scope',
      scopeBody:
        'Built for doctoral research around the Beyond the Menu hospitality English module: focused speaking practice, not a general-purpose chatbot or a restaurant booking system.',
      privacyTitle: 'Audio privacy',
      privacyBody:
        'When voice practice is active, student audio is processed temporarily for the session and its assessment. It is never kept as a permanent voice recording.',
      footerNote:
        'Bilingual research web application · Beyond the Menu (English for Hospitality)',
      footerLinks: [
        { href: '#scene-conversation', label: 'The practice' },
        { href: '#scene-journey', label: 'The route' },
        { href: '#scene-roles', label: 'Who it’s for' },
      ],
      footerRights: 'English for hospitality · Speaking practice',
      footerBackToTop: 'Back to top',
    },
  },
  id: {
    nav: {
      skipToContent: 'Langsung ke konten utama',
      primaryNavLabel: 'Navigasi utama',
      pageSectionsLabel: 'Bagian halaman',
      menuLabel: 'Buka menu',
      menuCloseLabel: 'Tutup menu',
      menuTitle: 'Menu',
      dashboardCta: 'Buka dasbor',
      sceneLinks: {
        practice: 'Latihannya',
        journey: 'Alurnya',
        roles: 'Untuk siapa',
      },
    },
    orb: {
      stageLabel: 'Visual ilustratif status suara',
      fallbackBadge: 'Mode visual ringan',
      stateNames: {
        idle: 'Siap',
        listening: 'Mendengarkan',
        processing: 'Memproses',
        speaking: 'Berbicara',
        transition: 'Beralih',
      },
    },
    hero: {
      titleLead: 'Melampaui',
      titleAccent: 'sekadar menu.',
      lead: 'Latih bahasa Inggris yang benar-benar dibutuhkan di ruang makan, sapaan, pertanyaan soal makanan, dan jawaban yang menyelamatkan layanan.',
      primaryCta: 'Daftar sebagai Mahasiswa',
      secondaryCta: 'Masuk',
      bilingualNote:
        'Antarmuka tersedia dalam bahasa Inggris dan Indonesia. Seluruh latihan berbicara tetap berbahasa Inggris.',
      availabilityNote:
        'Akun Mahasiswa dan Dosen sudah aktif. Pratinjau suara di halaman ini adalah contoh ilustratif latihan, bukan sesi AI langsung.',
      scrollCue: 'Gulir masuk ke suasana layanan',
      serviceTag: 'Meja 04 · layanan malam',
      serverLabel: 'Anda',
      serverLine:
        '“Saya cek dulu ke dapur, dan bawakan sesuatu yang hangat untuk Anda.”',
      illustrationLabel:
        'Ilustrasi datar seorang pramusaji menerima pertanyaan makanan dari tamu yang duduk',
      chapterLabel: 'Kedatangan',
    },
    enter: {
      kicker: 'Garis pass',
      words: ['Dengar.', 'Jawab.', 'Dipahami.'],
      body: 'Setiap momen layanan adalah percakapan. i-serve memberinya tempat untuk dimulai, dengan suara, dalam bahasa Inggris, sebelum pintu dibuka.',
      orbActionLabel: 'Pratinjau status suara pada orb',
      orbCue: 'Pilih status suara untuk pratinjau orb.',
      orbStates: [
        { id: 'listening', label: 'Mendengarkan' },
        { id: 'speaking', label: 'Berbicara' },
        { id: 'processing', label: 'Memproses' },
        { id: 'idle', label: 'Siap' },
      ],
    },
    conversation: {
      titleLead: 'Seorang tamu di meja empat.',
      titleAccent: 'Dan Anda, di tengah layanan.',
      description:
        'Virtual Guest menjawab di dalam skenario yang diterbitkan dosen Anda. Anda membalas dengan suara, dan percakapan menjaga ritmenya.',
      previewTag: 'Pratinjau ilustratif',
      scenarioTitle: 'Menu Talk · Meja 4',
      scenarioRole: 'Pramusaji ↔ Virtual Guest',
      guestLabel: 'Virtual Guest',
      guestTurn:
        '“Could you tell me if the mushroom risotto can be prepared without dairy, or suggest another warm starter?”',
      studentLabel: 'Balasan Anda',
      studentTurn:
        '“Certainly, the risotto uses parmesan and butter, so may I bring you the roasted tomato soup instead?”',
      objectivesTitle: 'Yang dilatih skenario ini',
      objectives: [
        'Menanggapi pantangan makanan dengan sopan',
        'Menjelaskan hidangan dan bahannya secara akurat',
        'Menawarkan alternatif yang relevan dari menu',
      ],
      statePrompt: 'Geser status suara',
      interactiveStates: [
        {
          id: 'idle',
          label: 'Siap',
          caption: 'Permukaan tenang sebelum giliran pertama.',
        },
        {
          id: 'listening',
          label: 'Mendengarkan',
          caption: 'Orb menarik diri ke dalam saat balasan Anda ditangkap.',
        },
        {
          id: 'processing',
          label: 'Memproses',
          caption: 'Partikel orbital menata ulang di antara giliran.',
        },
        {
          id: 'speaking',
          label: 'Berbicara',
          caption: 'Cincin energi keluar dari permukaan saat tamu menjawab.',
        },
      ],
      timingNote:
        'Penilaian dilakukan setelah seluruh sesi percakapan selesai, tidak pernah di tengah percakapan.',
      turnFlowTitle: 'Alur satu pertukaran',
      turnFlow: [
        {
          step: 'Tamu bertanya',
          detail: 'Virtual Guest membuka dengan pertanyaan di skenario.',
        },
        {
          step: 'Anda membalas dengan suara',
          detail: 'Jawaban Anda ditangkap sebagai suara, bukan diketik.',
        },
        {
          step: 'Dinilai setelah sesi',
          detail: 'Seluruh percakapan dinilai setelah selesai.',
        },
      ],
      illustrationLabel:
        'Ilustrasi datar dua orang bercakap di seberang meja restoran',
    },
    activity: {
      titleLead: 'Lima pertanyaan.',
      titleAccent: 'Satu suara.',
      description:
        'Setiap sesi mengambil lima pertanyaan yang memenuhi syarat dari bank soal skenario. Anda menjawabnya berurutan, dengan suara.',
      previewTag: 'Pratinjau ilustratif',
      progressLabel: 'Sesi lima pertanyaan',
      tabHint:
        'Ketuk pertanyaan, atau gunakan tombol panah, untuk berpindah di antara lima pertanyaan.',
      questions: [
        {
          stage: '01',
          focus: 'Telephone courtesy',
          prompt:
            '“Good evening, thank you for calling. A guest asks for a quiet corner table for four at seven, how do you confirm availability?”',
        },
        {
          stage: '02',
          focus: 'Allergen check',
          prompt:
            '“The guest mentions a shellfish allergy before ordering starters. How do you reassure them and check kitchen preparation?”',
        },
        {
          stage: '03',
          focus: 'Order confirmation',
          prompt:
            '“Two guests ordered the grilled salmon with different side dishes. Repeat the order back accurately before leaving the table.”',
        },
        {
          stage: '04',
          focus: 'Service delay',
          prompt:
            '“Main courses are delayed by ten minutes during peak service. Inform the table politely and offer bread or water.”',
        },
        {
          stage: '05',
          focus: 'Bill settlement',
          prompt:
            '“A table asks to split the bill between two cards. Explain the next step clearly and thank them for dining.”',
        },
      ],
      assessmentRule:
        'Di dalam aplikasi, evaluasi akhir baru berjalan setelah kelima jawaban lisan dikirim. Tidak ada skor parsial, tidak ada pertanyaan pengganti.',
    },
    vocab: {
      titleLead: 'Ucapkan sampai',
      titleAccent: 'terdengar milik Anda.',
      description:
        'Kata, frasa, dan kalimat layanan utuh, dibaca terhadap teks rujukan. Latihan pelafalan, satu per satu.',
      previewTag: 'Pratinjau ilustratif',
      tierLabel: 'Pilih panjang rujukan',
      practiceCue: 'Baca dengan lantang, lalu bandingkan dengan rujukan.',
      tiers: [
        {
          id: 'word',
          label: 'Kata',
          referenceText: 'Allergen',
          contextNote:
            'Tekan suku kata pertama; akhiri bunyi nasal dengan bersih.',
        },
        {
          id: 'phrase',
          label: 'Frasa',
          referenceText: 'Complimentary appetizer',
          contextNote: 'Sambungkan frasa, jangan terpisah kata per kata.',
        },
        {
          id: 'sentence',
          label: 'Kalimat',
          referenceText:
            'May I confirm your dietary preferences before I place the order?',
          contextNote: 'Naikkan nada dengan sopan, lalu tutup dengan mantap.',
        },
      ],
      assessmentRule:
        'Di dalam aplikasi, bacaan Anda dibandingkan dengan teks rujukan dan dicatat sebagai hasil sesi tersendiri. Tidak ada penilaian di halaman ini.',
    },
    journey: {
      titleLead: 'Sebuah jalur,',
      titleAccent: 'bukan antrean.',
      description:
        'Dosen menerbitkan unit dan skenario. Anda memilih apa yang ingin dilatih, dan setiap aktivitas menyimpan hasilnya sendiri.',
      steps: [
        {
          step: '01',
          title: 'Unit terbit',
          detail:
            'Tema perhotelan dengan tujuan dan materi bacaan, aktif hanya setelah dosen menerbitkannya.',
          example: 'Telephone Courtesy · Menu Talk',
        },
        {
          step: '02',
          title: 'Skenario layanan',
          detail:
            'Momen restoran, peran Anda, dan tujuan komunikasi dalam percakapan.',
          example: 'Panggilan reservasi · Pertanyaan diet meja',
        },
        {
          step: '03',
          title: 'Aktivitas tersedia',
          detail:
            'Conversation, AI Activity, atau Vocab Focus, sesuai yang disediakan skenario.',
          example: 'Hasil mandiri · Tanpa urutan wajib',
        },
      ],
      freedomNote:
        'Tidak ada urutan yang dipaksakan. Buka aktivitas yang aktif untuk skenario yang sedang Anda kerjakan.',
      diagramLabel:
        'Diagram yang menghubungkan unit terbit, skenario perhotelan, dan aktivitas yang tersedia',
    },
    roles: {
      titleLead: 'Untuk yang belajar.',
      titleAccent: 'Dan yang meneliti.',
      description:
        'Pendaftaran publik hanya membuat akun Mahasiswa. Akses Dosen disediakan, tidak pernah dipilih sendiri.',
      roleSeparationNote:
        'Hanya ada dua peran: Mahasiswa dan Dosen. Tidak ada peran administrator ketiga.',
      student: {
        badge: 'Mahasiswa',
        title: 'Berlatih dengan cara Anda',
        description:
          'Daftar sendiri, pilih skenario terbit mana pun, lalu berbicara. Umpan balik dan riwayat tetap melekat pada Anda.',
        points: [
          'Daftar mandiri untuk akun Mahasiswa yang langsung aktif',
          'Pilih unit dan skenario terbit tanpa urutan wajib',
          'Tinjau umpan balik tiap aktivitas dan riwayat sesi Anda',
        ],
        ctaLabel: 'Buat akun Mahasiswa',
      },
      lecturer: {
        badge: 'Dosen',
        title: 'Menyusun latihannya',
        description:
          'Masuk dengan akun Dosen yang disediakan untuk menerbitkan materi, mengatur aktivitas, dan meninjau hasil penelitian.',
        points: [
          'Masuk dengan kredensial Dosen yang diotorisasi',
          'Kelola unit, skenario, dan kesiapan aktivitas',
          'Pantau progres peserta dan catatan penelitian terstruktur',
        ],
        ctaLabel: 'Masuk sebagai Dosen',
      },
    },
    closing: {
      title: 'Masuk ke dalam percakapan.',
      lead: 'Buat akun Mahasiswa, atau masuk dan lanjutkan layanan dari titik terakhir.',
      primaryCta: 'Mulai dengan akun Mahasiswa',
      secondaryCta: 'Menuju halaman masuk',
      scopeTitle: 'Cakupan penelitian',
      scopeBody:
        'Dibangun untuk penelitian doktoral pada modul bahasa Inggris perhotelan Beyond the Menu: latihan berbicara yang terfokus, bukan chatbot serbaguna atau sistem reservasi restoran.',
      privacyTitle: 'Privasi audio',
      privacyBody:
        'Saat latihan suara aktif, audio mahasiswa diproses sementara untuk sesi dan penilaiannya. Audio tidak pernah disimpan sebagai rekaman suara permanen.',
      footerNote:
        'Aplikasi web penelitian dwibahasa · Beyond the Menu (English for Hospitality)',
      footerLinks: [
        { href: '#scene-conversation', label: 'Latihan' },
        { href: '#scene-journey', label: 'Alur' },
        { href: '#scene-roles', label: 'Untuk siapa' },
      ],
      footerRights: 'Bahasa Inggris perhotelan · Latihan berbicara',
      footerBackToTop: 'Kembali ke atas',
    },
  },
};

export function getLandingCopy(locale: UiLocale): LandingCopy {
  return LANDING_COPY[locale];
}
