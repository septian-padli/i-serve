import type { UiLocale } from '@/lib/ui/types';
import type { OrbVoiceState } from './orb-director';

export interface LandingCopy {
  nav: {
    skipToContent: string;
    primaryNavLabel: string;
    pauseMotion: string;
    resumeMotion: string;
    motionPausedNotice: string;
    scenesJumpLabel: string;
    sceneLinks: {
      conversation: string;
      journey: string;
      roles: string;
    };
  };
  orb: {
    stageLabel: string;
    fallbackBadge: string;
    stateNames: Record<OrbVoiceState, string>;
  };
  scene01: {
    title: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    bilingualNote: string;
    availabilityNote: string;
    scrollCue: string;
  };
  scene02: {
    title: string;
    body: string;
    orbActionLabel: string;
    orbCue: string;
    orbStates: readonly {
      id: Exclude<OrbVoiceState, 'transition'>;
      label: string;
    }[];
  };
  scene03: {
    title: string;
    description: string;
    previewBadge: string;
    scenarioTitle: string;
    scenarioRole: string;
    dialogueLabel: string;
    guestTurn: string;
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
  };
  scene04: {
    title: string;
    description: string;
    previewBadge: string;
    progressLabel: string;
    stepPrefix: string;
    questions: readonly {
      stage: string;
      focus: string;
      prompt: string;
    }[];
    assessmentRule: string;
  };
  scene05: {
    title: string;
    description: string;
    previewBadge: string;
    tiers: readonly {
      id: 'word' | 'phrase' | 'sentence';
      label: string;
      referenceText: string;
      contextNote: string;
    }[];
    assessmentRule: string;
  };
  scene06: {
    title: string;
    description: string;
    steps: readonly {
      step: string;
      title: string;
      detail: string;
      example: string;
    }[];
    freedomNote: string;
  };
  scene07: {
    title: string;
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
  scene08: {
    title: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    scopeTitle: string;
    scopeBody: string;
    privacyTitle: string;
    privacyBody: string;
    footerNote: string;
  };
}

const LANDING_COPY: Record<UiLocale, LandingCopy> = {
  en: {
    nav: {
      skipToContent: 'Skip to main content',
      primaryNavLabel: 'Primary navigation',
      pauseMotion: 'Pause motion',
      resumeMotion: 'Resume motion',
      motionPausedNotice: 'Ambient 3D motion paused',
      scenesJumpLabel: 'Page sections',
      sceneLinks: {
        conversation: 'Practice',
        journey: 'Structure',
        roles: 'Roles',
      },
    },
    orb: {
      stageLabel: 'Interactive visual representation of voice states',
      fallbackBadge: 'Ambient light visual mode',
      stateNames: {
        idle: 'Ready',
        listening: 'Listening',
        processing: 'Processing',
        speaking: 'Speaking',
        transition: 'Transitioning',
      },
    },
    scene01: {
      title: 'Go beyond the menu.',
      lead: 'Practice the English that real hospitality conversations demand.',
      primaryCta: 'Register as Student',
      secondaryCta: 'Sign in',
      bilingualNote:
        'Bilingual interface in English and Indonesian. All speaking exercises stay in English.',
      availabilityNote:
        'Student and Lecturer accounts are ready. Sign in to begin your hospitality English practice.',
      scrollCue: 'Scroll to enter the learning space',
    },
    scene02: {
      title: 'From hospitality knowledge to spoken confidence.',
      body: 'Hospitality English is never silent textbook lines. Enter a space built around Beyond the Menu to respond aloud to real restaurant moments.',
      orbActionLabel: 'Trigger the voice wave on the 3D Voice Orb',
      orbCue: 'Hover or press the orb to pulse a voice state',
      orbStates: [
        { id: 'listening', label: 'Listening' },
        { id: 'speaking', label: 'Speaking' },
        { id: 'processing', label: 'Processing' },
        { id: 'idle', label: 'Ready' },
      ],
    },
    scene03: {
      title: 'AI Conversation with a Virtual Guest',
      description:
        'Step into realistic restaurant service dialogues grounded in approved scenario context, guest profiles, and communication objectives.',
      previewBadge: '',
      scenarioTitle: 'Menu Talk · Table 4 Dietary Inquiry',
      scenarioRole: 'Role: Restaurant Server ↔ Virtual Guest',
      dialogueLabel: 'Hospitality exchange (English practice content)',
      guestTurn:
        '“Could you tell me if the mushroom risotto can be prepared without dairy, or suggest another warm starter?”',
      studentTurn:
        '“Certainly—our risotto uses parmesan and butter, so let me recommend the roasted tomato soup or grilled seasonal vegetables instead.”',
      objectivesTitle: 'Scenario objectives',
      objectives: [
        'Acknowledge the dietary restriction politely',
        'Give accurate dish ingredient information',
        'Offer a relevant menu alternative',
      ],
      statePrompt: 'Explore voice orb states',
      interactiveStates: [
        {
          id: 'idle',
          label: 'Ready',
          caption: 'Calm harmonic breathing before the turn begins.',
        },
        {
          id: 'listening',
          label: 'Listening',
          caption: 'Receptive wave motion while capturing the learner’s reply.',
        },
        {
          id: 'processing',
          label: 'Processing',
          caption: 'Orbital particle focus between turns and context checks.',
        },
        {
          id: 'speaking',
          label: 'Speaking',
          caption: 'Expressive spectral waves as the Virtual Guest responds.',
        },
      ],
      timingNote:
        'Assessment takes place only after the conversation session is completed.',
    },
    scene04: {
      title: 'AI Activity: Five spoken questions, one complete session',
      description:
        'Each session draws five unique eligible questions from the scenario bank and guides the learner through sequential audio prompts and spoken replies.',
      previewBadge: '',
      progressLabel: 'Five-question session progression',
      stepPrefix: 'Question',
      questions: [
        {
          stage: '01',
          focus: 'Telephone Courtesy',
          prompt:
            '“Good evening, thank you for calling. A guest asks for a quiet corner table for four at seven—how do you confirm availability?”',
        },
        {
          stage: '02',
          focus: 'Allergen Clarification',
          prompt:
            '“The guest mentions a shellfish allergy before ordering starters. How do you reassure them and check kitchen preparation?”',
        },
        {
          stage: '03',
          focus: 'Order Confirmation',
          prompt:
            '“Two guests ordered the grilled salmon with different side dishes. Repeat the order back accurately before leaving the table.”',
        },
        {
          stage: '04',
          focus: 'Service Delay Update',
          prompt:
            '“Main courses are delayed by ten minutes during peak service. Inform the table politely and offer bread or water.”',
        },
        {
          stage: '05',
          focus: 'Bill Settlement',
          prompt:
            '“A table asks to split the bill between two cards. Explain the next step clearly and thank them for dining.”',
        },
      ],
      assessmentRule:
        'Final evaluation runs only after all five spoken responses are submitted—never partial or fabricated mid-session.',
    },
    scene05: {
      title: 'Vocab Focus: Clarity from single words to full service lines',
      description:
        'Practice pronunciation against curated reference words, hospitality phrases, and complete service sentences from each scenario.',
      previewBadge: '',
      tiers: [
        {
          id: 'word',
          label: 'Word',
          referenceText: 'Allergen',
          contextNote: 'Stress placement and clear consonant articulation.',
        },
        {
          id: 'phrase',
          label: 'Phrase',
          referenceText: 'Complimentary appetizer',
          contextNote:
            'Connected phrasing and natural rhythm in guest service.',
        },
        {
          id: 'sentence',
          label: 'Sentence',
          referenceText:
            'May I confirm your dietary preferences before I place the order?',
          contextNote: 'Polite rising cadence and full-clause fluency.',
        },
      ],
      assessmentRule:
        'Evaluates readings against the reference pool and records an independent session outcome without mixing scores across activities.',
    },
    scene06: {
      title: 'A flexible learning path, never a rigid lockstep.',
      description:
        'Lecturers publish units, scenarios, and activity availability. Students choose any published scenario freely and receive separate results per activity.',
      steps: [
        {
          step: '01',
          title: 'Published Unit',
          detail:
            'Structured hospitality themes with objectives and reading references.',
          example: 'e.g. Telephone Courtesy · Menu Talk',
        },
        {
          step: '02',
          title: 'Hospitality Scenario',
          detail:
            'Specific restaurant or F&B service contexts, roles, and communication goals.',
          example: 'e.g. Reservation Call · Table Dietary Inquiry',
        },
        {
          step: '03',
          title: 'Available Practice Activity',
          detail:
            'Optional Conversation, AI Activity, or Vocab Focus configured independently.',
          example: 'Independent results · No mandatory sequence',
        },
      ],
      freedomNote:
        'No forced linear prerequisites: complete the activities enabled for your scenario in the order that fits your practice.',
    },
    scene07: {
      title: 'Two clear roles for practice and research.',
      description:
        'Public registration creates Student accounts only. Lecturers sign in through provisioned or invited accounts.',
      roleSeparationNote:
        'Only Student and Lecturer roles exist—no third administrator role.',
      student: {
        badge: 'Student',
        title: 'For Students',
        description:
          'Explore published hospitality content, practice spoken English, and inspect your own feedback and attempt history.',
        points: [
          'Self-register for immediate active Student access',
          'Choose published units and scenarios in any order',
          'Review individual activity feedback and session history',
        ],
        ctaLabel: 'Create Student account',
      },
      lecturer: {
        badge: 'Lecturer',
        title: 'For Lecturers',
        description:
          'Author units and scenarios, configure which speaking activities are offered, and monitor structured research results.',
        points: [
          'Sign in using your authorized Lecturer credentials',
          'Manage unit publication, scenarios, and activity readiness',
          'Monitor participant progress and export structured research records',
        ],
        ctaLabel: 'Lecturer sign in',
      },
    },
    scene08: {
      title: 'Step into the conversation.',
      lead: 'Create a Student account or sign in to explore the current workspace.',
      primaryCta: 'Start with a Student account',
      secondaryCta: 'Go to sign in',
      scopeTitle: 'Research scope',
      scopeBody:
        'Designed specifically for doctoral research around the Beyond the Menu hospitality English module—focused speaking practice, not a general-purpose chatbot or restaurant booking platform.',
      privacyTitle: 'Audio privacy',
      privacyBody:
        'When voice practice is active, student audio is processed temporarily for session handling and assessment, never permanently archived as voice recordings.',
      footerNote:
        'Bilingual research web application · Beyond the Menu (English for Hospitality)',
    },
  },
  id: {
    nav: {
      skipToContent: 'Langsung ke konten utama',
      primaryNavLabel: 'Navigasi utama',
      pauseMotion: 'Jeda animasi',
      resumeMotion: 'Lanjutkan animasi',
      motionPausedNotice: 'Animasi 3D dijeda',
      scenesJumpLabel: 'Bagian halaman',
      sceneLinks: {
        conversation: 'Latihan',
        journey: 'Struktur',
        roles: 'Peran',
      },
    },
    orb: {
      stageLabel: 'Representasi visual interaktif status suara',
      fallbackBadge: 'Mode visual ringan aktif',
      stateNames: {
        idle: 'Siap',
        listening: 'Mendengarkan',
        processing: 'Memproses',
        speaking: 'Berbicara',
        transition: 'Bertransisi',
      },
    },
    scene01: {
      title: 'Melampaui sekadar menu.',
      lead: 'Latih bahasa Inggris yang dibutuhkan dalam percakapan layanan perhotelan dan restoran yang sesungguhnya.',
      primaryCta: 'Daftar sebagai Mahasiswa',
      secondaryCta: 'Masuk',
      bilingualNote:
        'Antarmuka dwibahasa Inggris dan Indonesia. Seluruh materi latihan berbicara tetap berbahasa Inggris.',
      availabilityNote:
        'Akses akun Mahasiswa dan Dosen sudah siap. Masuk untuk memulai latihan bahasa Inggris perhotelan Anda.',
      scrollCue: 'Gulir untuk memasuki ruang latihan',
    },
    scene02: {
      title: 'Dari pemahaman materi menuju percakapan yang percaya diri.',
      body: 'Bahasa Inggris perhotelan tidak berhenti pada catatan teks. Masuki ruang latihan berbasis modul Beyond the Menu untuk merespons situasi restoran secara lisan.',
      orbActionLabel: 'Picu gelombang suara pada Orb 3D',
      orbCue: 'Arahkan kursor atau tekan orb untuk memicu gelombang suara',
      orbStates: [
        { id: 'listening', label: 'Mendengarkan' },
        { id: 'speaking', label: 'Berbicara' },
        { id: 'processing', label: 'Memproses' },
        { id: 'idle', label: 'Siap' },
      ],
    },
    scene03: {
      title: 'AI Conversation bersama Virtual Guest',
      description:
        'Masuki dialog layanan restoran yang mengacu pada konteks skenario, profil tamu, dan tujuan komunikasi.',
      previewBadge: '',
      scenarioTitle: 'Menu Talk · Pertanyaan Diet Meja 4',
      scenarioRole: 'Peran: Pramusaji ↔ Virtual Guest',
      dialogueLabel: 'Dialog layanan (materi latihan berbahasa Inggris)',
      guestTurn:
        '“Could you tell me if the mushroom risotto can be prepared without dairy, or suggest another warm starter?”',
      studentTurn:
        '“Certainly—our risotto uses parmesan and butter, so let me recommend the roasted tomato soup or grilled seasonal vegetables instead.”',
      objectivesTitle: 'Tujuan komunikasi skenario',
      objectives: [
        'Menanggapi pantangan makanan tamu dengan sopan',
        'Menyampaikan informasi bahan hidangan secara akurat',
        'Menawarkan alternatif menu yang relevan',
      ],
      statePrompt: 'Lihat status orb suara',
      interactiveStates: [
        {
          id: 'idle',
          label: 'Siap',
          caption: 'Ritme harmonis yang tenang sebelum giliran bicara dimulai.',
        },
        {
          id: 'listening',
          label: 'Mendengarkan',
          caption:
            'Gelombang responsif saat menangkap respons lisan mahasiswa.',
        },
        {
          id: 'processing',
          label: 'Memproses',
          caption:
            'Pergerakan partikel terfokus di antara giliran dan konteks skenario.',
        },
        {
          id: 'speaking',
          label: 'Berbicara',
          caption: 'Gelombang spektral ekspresif saat Virtual Guest merespons.',
        },
      ],
      timingNote:
        'Penilaian dilakukan setelah seluruh sesi percakapan selesai.',
    },
    scene04: {
      title: 'AI Activity: Lima pertanyaan lisan dalam satu sesi utuh',
      description:
        'Setiap sesi memilih lima pertanyaan unik yang memenuhi syarat dari bank soal skenario, lalu memandu mahasiswa menjawabnya secara lisan satu per satu.',
      previewBadge: '',
      progressLabel: 'Alur lima pertanyaan dalam satu sesi',
      stepPrefix: 'Pertanyaan',
      questions: [
        {
          stage: '01',
          focus: 'Telephone Courtesy',
          prompt:
            '“Good evening, thank you for calling. A guest asks for a quiet corner table for four at seven—how do you confirm availability?”',
        },
        {
          stage: '02',
          focus: 'Allergen Clarification',
          prompt:
            '“The guest mentions a shellfish allergy before ordering starters. How do you reassure them and check kitchen preparation?”',
        },
        {
          stage: '03',
          focus: 'Order Confirmation',
          prompt:
            '“Two guests ordered the grilled salmon with different side dishes. Repeat the order back accurately before leaving the table.”',
        },
        {
          stage: '04',
          focus: 'Service Delay Update',
          prompt:
            '“Main courses are delayed by ten minutes during peak service. Inform the table politely and offer bread or water.”',
        },
        {
          stage: '05',
          focus: 'Bill Settlement',
          prompt:
            '“A table asks to split the bill between two cards. Explain the next step clearly and thank them for dining.”',
        },
      ],
      assessmentRule:
        'Evaluasi akhir baru dijalankan setelah kelima jawaban lisan dikirimkan—tidak ada skor parsial atau rekayasa di tengah sesi.',
    },
    scene05: {
      title:
        'Vocab Focus: Kejelasan pelafalan dari kata hingga kalimat layanan',
      description:
        'Latih pelafalan menggunakan kata rujukan, frasa layanan, dan kalimat lengkap perhotelan yang dipilih dari koleksi skenario.',
      previewBadge: '',
      tiers: [
        {
          id: 'word',
          label: 'Kata',
          referenceText: 'Allergen',
          contextNote: 'Ketepatan tekanan suku kata dan artikulasi konsonan.',
        },
        {
          id: 'phrase',
          label: 'Frasa',
          referenceText: 'Complimentary appetizer',
          contextNote: 'Kelancaran sambungan kata dan ritme natural layanan.',
        },
        {
          id: 'sentence',
          label: 'Kalimat',
          referenceText:
            'May I confirm your dietary preferences before I place the order?',
          contextNote: 'Intonasi sopan dan kelancaran satu kalimat utuh.',
        },
      ],
      assessmentRule:
        'Menilai bacaan terhadap teks rujukan dan mencatat hasil sesi secara terpisah tanpa mencampur skor antaraktivitas.',
    },
    scene06: {
      title: 'Alur belajar yang lentur, bukan urutan wajib yang kaku.',
      description:
        'Dosen menerbitkan unit, skenario, serta ketersediaan aktivitas. Mahasiswa bebas memilih skenario yang tersedia dan memperoleh hasil terpisah untuk tiap mode.',
      steps: [
        {
          step: '01',
          title: 'Unit Terbit',
          detail:
            'Topik layanan perhotelan terstruktur beserta tujuan dan materi bacaan.',
          example: 'mis. Telephone Courtesy · Menu Talk',
        },
        {
          step: '02',
          title: 'Skenario Layanan',
          detail:
            'Konteks layanan restoran atau F&B lengkap dengan peran dan tujuan komunikasi.',
          example: 'mis. Reservation Call · Table Dietary Inquiry',
        },
        {
          step: '03',
          title: 'Aktivitas Latihan Tersedia',
          detail:
            'Conversation, AI Activity, atau Vocab Focus yang dikonfigurasi secara terpisah.',
          example: 'Hasil berdiri sendiri · Tanpa urutan prasyarat wajib',
        },
      ],
      freedomNote:
        'Tidak ada prasyarat berurutan: jalankan aktivitas yang aktif pada skenario sesuai kebutuhan latihan Anda.',
    },
    scene07: {
      title: 'Dua peran yang jelas untuk latihan dan penelitian.',
      description:
        'Pendaftaran publik hanya membuat akun Mahasiswa. Dosen masuk melalui akun yang telah disiapkan atau diundang.',
      roleSeparationNote:
        'Hanya tersedia peran Mahasiswa dan Dosen—tanpa peran administrator ketiga.',
      student: {
        badge: 'Mahasiswa',
        title: 'Untuk Mahasiswa',
        description:
          'Jelajahi materi perhotelan yang terbit, latih kemampuan berbicara bahasa Inggris, dan tinjau umpan balik serta riwayat latihan pribadi.',
        points: [
          'Daftar mandiri untuk langsung mengaktifkan akun Mahasiswa',
          'Pilih unit dan skenario terbit secara bebas tanpa urutan wajib',
          'Tinjau umpan balik dan riwayat per aktivitas',
        ],
        ctaLabel: 'Buat akun Mahasiswa',
      },
      lecturer: {
        badge: 'Dosen',
        title: 'Untuk Dosen',
        description:
          'Susun unit dan skenario, atur ketersediaan aktivitas latihan, serta pantau hasil pembelajaran penelitian.',
        points: [
          'Masuk menggunakan kredensial Dosen yang telah diotorisasi',
          'Kelola penerbitan unit, skenario, dan kesiapan tiap aktivitas',
          'Pantau progres peserta dan ekspor data terstruktur',
        ],
        ctaLabel: 'Masuk sebagai Dosen',
      },
    },
    scene08: {
      title: 'Mulai percakapan yang lebih terarah.',
      lead: 'Buat akun Mahasiswa atau masuk untuk menjelajahi ruang kerja yang tersedia saat ini.',
      primaryCta: 'Mulai dengan akun Mahasiswa',
      secondaryCta: 'Menuju halaman masuk',
      scopeTitle: 'Cakupan penelitian',
      scopeBody:
        'Dirancang khusus sebagai media latihan berbicara untuk penelitian doktoral berbasis modul Beyond the Menu—bukan chatbot serbaguna atau sistem reservasi restoran.',
      privacyTitle: 'Privasi audio',
      privacyBody:
        'Saat latihan suara aktif, audio mahasiswa diproses sementara untuk kebutuhan sesi dan penilaian, dan tidak diarsipkan secara permanen sebagai rekaman suara.',
      footerNote:
        'Aplikasi web penelitian dwibahasa · Beyond the Menu (English for Hospitality)',
    },
  },
};

export function getLandingCopy(locale: UiLocale): LandingCopy {
  return LANDING_COPY[locale];
}
