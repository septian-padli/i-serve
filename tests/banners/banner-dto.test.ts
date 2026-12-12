import { describe, expect, test } from 'bun:test';
import { bannerWriteSchema } from '../../src/contracts/dto';

function writeWithHref(href: string) {
  return {
    isActive: false,
    tone: 'fuchsia',
    action: { kind: 'custom', href, openInNewTab: false },
    locales: {
      en: {
        badgeLabel: '',
        title: 'Title',
        description: '',
        actionLabel: 'Open',
        imageAlt: '',
      },
      id: {
        badgeLabel: '',
        title: 'Judul',
        description: '',
        actionLabel: 'Buka',
        imageAlt: '',
      },
    },
  };
}

describe('banner DTO validation', () => {
  test('rejects unsafe or unparseable custom links without throwing', () => {
    for (const href of [
      '//evil.test/x',
      'not a url',
      '',
      'javascript:alert(1)',
      'https://user:pass@example.test/x',
    ]) {
      const result = bannerWriteSchema.safeParse(writeWithHref(href));
      expect(result.success).toBe(false);
    }
  });

  test('accepts safe HTTP(S) links', () => {
    for (const href of [
      'https://example.test/guide',
      'http://example.test:8080/path?query=1',
    ]) {
      const result = bannerWriteSchema.safeParse(writeWithHref(href));
      expect(result.success).toBe(true);
    }
  });
});
