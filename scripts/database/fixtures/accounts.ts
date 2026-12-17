export interface LocalFixtureAccount {
  email: string;
  name: string;
  role: 'student' | 'lecturer';
  status: 'active' | 'inactive';
  emailVerified: boolean;
  hasHistory: boolean;
  preferredLocale: 'en' | 'id';
  preferredTheme: 'dark' | 'light';
}

const studentNames = [
  'Alya Putri',
  'Bima Pratama',
  'Citra Maharani',
  'Daffa Ramadhan',
  'Eka Wulandari',
  'Farhan Nugraha',
  'Gita Permata',
  'Hana Safitri',
  'Iqbal Maulana',
  'Jasmine Lestari',
  'Kevin Saputra',
  'Laras Anggraini',
  'Miko Setiawan',
  'Nadia Kusuma',
  'Oki Firmansyah',
  'Putri Amelia',
  'Rafi Hidayat',
  'Salsa Nabila',
  'Tegar Wijaya',
  'Utami Puspita',
  'Vino Kurniawan',
  'Wulan Aprilia',
  'Yoga Prakoso',
  'Zahra Fauziah',
  'Aditya Hermawan',
] as const;

export const LOCAL_FIXTURE_ACCOUNTS: readonly LocalFixtureAccount[] = [
  {
    email: 'dosen@example.com',
    name: 'Dewi Lestari',
    role: 'lecturer',
    status: 'active',
    emailVerified: true,
    hasHistory: false,
    preferredLocale: 'id',
    preferredTheme: 'dark',
  },
  {
    email: 'dosen2@example.com',
    name: 'Arif Rahman',
    role: 'lecturer',
    status: 'active',
    emailVerified: true,
    hasHistory: false,
    preferredLocale: 'en',
    preferredTheme: 'light',
  },
  {
    email: 'dosen3@example.com',
    name: 'Maya Kusuma',
    role: 'lecturer',
    status: 'inactive',
    emailVerified: true,
    hasHistory: false,
    preferredLocale: 'id',
    preferredTheme: 'light',
  },
  ...studentNames.map((name, index) => {
    const number = index + 1;
    return {
      email:
        number === 1
          ? 'mahasiswa@example.com'
          : `mahasiswa${number}@example.com`,
      name,
      role: 'student' as const,
      status: number <= 23 ? ('active' as const) : ('inactive' as const),
      emailVerified: number !== 23,
      hasHistory: number <= 18,
      preferredLocale: number % 2 === 0 ? ('en' as const) : ('id' as const),
      preferredTheme: number % 3 === 0 ? ('light' as const) : ('dark' as const),
    };
  }),
];
