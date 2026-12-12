/**
 * Email-safe theme constants mapped from the canonical editorial palette in
 * `src/app/globals.css`.
 *
 * Uses explicit hex colours and system fallback stacks rather than CSS custom
 * properties or remote fonts so transactional emails render reliably across
 * Gmail, Apple Mail, and Outlook.
 */
export const EMAIL_THEME = {
  colors: {
    paper: '#FAF4E9',
    paperWhite: '#FFFDF8',
    paperDeep: '#F2E7D6',
    ink: '#211730',
    inkSoft: '#443A52',
    inkMuted: '#5C5169',
    brandFuchsia: '#A800B7',
    brandFuchsiaDeep: '#8A0194',
    brandFuchsiaWash: '#FBE6F3',
    brandCobalt: '#193CB8',
    brandCobaltWash: '#E5ECFB',
    lavender: '#E9DCFB',
    border: '#E4D9C8',
    borderDeep: '#DDD0BC',
    borderFuchsia: '#EBCBE0',
    white: '#FFFFFF',
  },
  fonts: {
    display: "'Fraunces', Georgia, 'Times New Roman', serif",
    body: "'DM Sans', Arial, Helvetica, sans-serif",
  },
  layout: {
    maxWidthPx: 600,
  },
  radii: {
    card: '20px',
    panel: '16px',
    callout: '14px',
    badge: '8px',
    pill: '999px',
  },
} as const;
