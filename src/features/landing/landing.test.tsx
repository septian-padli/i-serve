import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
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

    expect(en.hero.titleLead + ' ' + en.hero.titleAccent).toBe(
      'Go beyond the menu.',
    );
    expect(id.hero.titleLead + ' ' + id.hero.titleAccent).toBe(
      'Melampaui sekadar menu.',
    );
    expect(en.activity.questions).toHaveLength(5);
    expect(id.activity.questions).toHaveLength(5);
    expect(en.vocab.tiers).toHaveLength(3);
    expect(id.vocab.tiers).toHaveLength(3);
    expect(en.conversation.interactiveStates).toHaveLength(4);

    // Practice examples remain in English regardless of UI locale.
    expect(id.conversation.guestTurn).toBe(en.conversation.guestTurn);
    expect(id.conversation.studentTurn).toBe(en.conversation.studentTurn);
    expect(id.activity.questions.map((q) => q.prompt)).toEqual(
      en.activity.questions.map((q) => q.prompt),
    );
    expect(id.vocab.tiers.map((t) => t.referenceText)).toEqual(
      en.vocab.tiers.map((t) => t.referenceText),
    );

    // Honest availability: previews are labelled, live AI is never claimed.
    expect(en.conversation.previewTag).toBe('Illustrative preview');
    expect(en.hero.availabilityNote).toContain('illustrative');
    expect(id.hero.availabilityNote).toContain('ilustratif');
    expect(en.roles.roleSeparationNote).toContain('two roles');
  });

  test('renders semantic English and Indonesian landing HTML without blocking on WebGL', () => {
    const routerStub = {
      push: () => {},
      replace: () => {},
      refresh: () => {},
      back: () => {},
      forward: () => {},
      prefetch: () => {},
    } as never;
    const enMarkup = renderToStaticMarkup(
      <AppRouterContext.Provider value={routerStub}>
        <LandingPage
          locale="en"
          loginHref="/login?locale=en"
          registerHref="/register?locale=en"
          enHref="/?locale=en"
          idHref="/?locale=id"
        />
      </AppRouterContext.Provider>,
    );
    expect(enMarkup).toContain('Go beyond');
    expect(enMarkup).toContain('the menu.');
    expect(enMarkup).toContain('Register as Student');
    expect(enMarkup).toContain('href="/register?locale=en"');
    expect(enMarkup).toContain('href="/login?locale=en"');
    expect(enMarkup).toContain('landing-fallback__body');
    expect(enMarkup).toContain('id="main-content"');

    // The orb is section-local: exactly two placements, owned by the enter
    // and closing chapters, never a root-level persistent stage.
    expect(enMarkup).not.toContain('landing-orb-stage');
    expect(enMarkup).not.toContain('data-orb-anchor');
    const orbSections = [
      ...enMarkup.matchAll(/data-orb-section="([a-z]+)"/g),
    ].map((match) => match[1]);
    expect(orbSections).toEqual(['enter', 'closing']);
    expect(enMarkup.match(/class="landing-fallback__body"/g)).toHaveLength(2);
    // Only the Enter orb accepts local pointer interaction; Closing is ambient.
    expect(enMarkup.match(/data-orb-interactive="true"/g)).toHaveLength(1);
    expect(enMarkup.match(/data-orb-interactive="false"/g)).toHaveLength(1);
    // Section landmarks for the redesigned narrative.
    for (const scene of [
      'arrival',
      'enter',
      'conversation',
      'activity',
      'vocab',
      'journey',
      'roles',
      'closing',
    ]) {
      expect(enMarkup).toContain(`data-scene="${scene}"`);
    }

    const idMarkup = renderToStaticMarkup(
      <AppRouterContext.Provider value={routerStub}>
        <LandingPage
          locale="id"
          loginHref="/login?locale=id"
          registerHref="/register?locale=id"
          enHref="/?locale=en"
          idHref="/?locale=id"
        />
      </AppRouterContext.Provider>,
    );
    expect(idMarkup).toContain('lang="id"');
    expect(idMarkup).toContain('Melampaui');
    expect(idMarkup).toContain('sekadar menu.');
    expect(idMarkup).toContain('Daftar sebagai Mahasiswa');
    expect(idMarkup).toContain('href="/register?locale=id"');
    expect(idMarkup).toContain('href="/login?locale=id"');
    expect(idMarkup).toContain('Pratinjau ilustratif');
  });
});

describe('orb director and adaptive quality', () => {
  test('scales geometry and DPR across mobile, tablet, and desktop widths', () => {
    const mobile = resolveQualityProfile(390);
    const tablet = resolveQualityProfile(768);
    const desktop = resolveQualityProfile(1440);

    expect(mobile.isMobile).toBe(true);
    expect(mobile.particleCount).toBeLessThan(tablet.particleCount);
    expect(tablet.particleCount).toBeLessThan(desktop.particleCount);
    expect(mobile.coreSegments).toBeLessThan(desktop.coreSegments);
    expect(mobile.maxDpr).toBeLessThanOrEqual(desktop.maxDpr);
  });

  test('initializes calm default director state and orthogonal voice state weights', () => {
    const director = createOrbDirector();
    expect(director.voiceState).toBe('idle');
    expect(director.darkMix).toBe(0);
    expect(director.focusDim).toBe(1);
    expect(director.isPaused).toBe(false);
    expect(director.pointerX).toBe(0);
    expect(director.pointerY).toBe(0);
    expect(director.pointerStrength).toBe(0);
    expect(director.clickSerial).toBe(0);
    expect(director).not.toHaveProperty('targetX');
    expect(director).not.toHaveProperty('scrollProgress');

    for (const weights of Object.values(VOICE_STATE_WEIGHTS)) {
      const sum = weights.reduce((acc, value) => acc + value, 0);
      expect(sum).toBe(1);
    }
  });
});
