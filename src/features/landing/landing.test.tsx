import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { getLandingCopy } from './landing-copy';
import { LandingPage } from './landing-page';
import {
  createOrbDirector,
  resolveQualityProfile,
  VOICE_STATE_WEIGHTS,
} from './orb-director';

describe('landing copy and localization invariants', () => {
  test('provides complete EN and ID copy while keeping hospitality practice prompts in English', () => {
    const en = getLandingCopy('en');
    const id = getLandingCopy('id');

    expect(en.scene01.title).toBe('Go beyond the menu.');
    expect(id.scene01.title).toBe('Melampaui sekadar menu.');
    expect(en.scene04.questions).toHaveLength(5);
    expect(id.scene04.questions).toHaveLength(5);
    expect(en.scene05.tiers).toHaveLength(3);
    expect(id.scene05.tiers).toHaveLength(3);

    // Practice examples remain in English regardless of UI locale
    expect(id.scene03.guestTurn).toBe(en.scene03.guestTurn);
    expect(id.scene03.studentTurn).toBe(en.scene03.studentTurn);
    expect(id.scene04.questions.map((q) => q.prompt)).toEqual(
      en.scene04.questions.map((q) => q.prompt),
    );
    expect(id.scene05.tiers.map((t) => t.referenceText)).toEqual(
      en.scene05.tiers.map((t) => t.referenceText),
    );
  });

  test('renders semantic English and Indonesian landing HTML without blocking on WebGL', () => {
    const enMarkup = renderToStaticMarkup(
      <LandingPage
        locale="en"
        loginHref="/login?locale=en"
        registerHref="/register?locale=en"
        enHref="/?locale=en"
        idHref="/?locale=id"
      />,
    );
    expect(enMarkup).toContain('Go beyond the menu.');
    expect(enMarkup).toContain('Register as Student');
    expect(enMarkup).toContain('href="/register?locale=en"');
    expect(enMarkup).toContain('href="/login?locale=en"');
    expect(enMarkup).toContain('landing-fallback-orb');

    const idMarkup = renderToStaticMarkup(
      <LandingPage
        locale="id"
        loginHref="/login?locale=id"
        registerHref="/register?locale=id"
        enHref="/?locale=en"
        idHref="/?locale=id"
      />,
    );
    expect(idMarkup).toContain('lang="id"');
    expect(idMarkup).toContain('Melampaui sekadar menu.');
    expect(idMarkup).toContain('Daftar sebagai Mahasiswa');
    expect(idMarkup).toContain('href="/register?locale=id"');
    expect(idMarkup).toContain('href="/login?locale=id"');
  });
});

describe('orb director and adaptive quality', () => {
  test('scales particle count and DPR across mobile, tablet, and desktop widths', () => {
    const mobile = resolveQualityProfile(390);
    const tablet = resolveQualityProfile(768);
    const desktop = resolveQualityProfile(1440);

    expect(mobile.isMobile).toBe(true);
    expect(mobile.particleCount).toBeLessThan(tablet.particleCount);
    expect(tablet.particleCount).toBeLessThan(desktop.particleCount);
    expect(mobile.maxDpr).toBeLessThanOrEqual(desktop.maxDpr);
  });

  test('initializes calm default director state and orthogonal voice state weights', () => {
    const director = createOrbDirector();
    expect(director.voiceState).toBe('idle');
    expect(director.darkMix).toBe(0);
    expect(director.isPaused).toBe(false);

    for (const weights of Object.values(VOICE_STATE_WEIGHTS)) {
      const sum = weights.reduce((acc, value) => acc + value, 0);
      expect(sum).toBe(1);
    }
  });
});
