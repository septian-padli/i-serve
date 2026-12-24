import { expect, type Page } from '@playwright/test';

export interface PracticeEffects {
  microphone: number;
  mediaStream: number;
  audioContext: number;
  websocket: number;
  storageWrites: number;
}

declare global {
  interface Window {
    __qaEffects: PracticeEffects;
  }
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(fits).toBe(true);
}

export async function assertPageStructure(
  page: Page,
  expectedHeading: string | RegExp,
): Promise<void> {
  await expect(page.locator('main')).toHaveCount(1);
  await expect(page.locator('main')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    expectedHeading,
  );
  await expect(page.locator('body')).not.toContainText(
    /\[SYNTHETIC\]|Synthetic series|Seri sintetis/,
  );
}

export interface NavLink {
  name: string;
  href: string;
}

export async function captureNavLinks(
  page: Page,
  navName: string | RegExp,
): Promise<NavLink[]> {
  const nav = page.getByRole('navigation', { name: navName });
  await expect(nav).toBeVisible();
  return nav.locator('a').evaluateAll((anchors) =>
    anchors.map((anchor) => ({
      name: (anchor.textContent ?? '').trim(),
      href: anchor.getAttribute('href') ?? '',
    })),
  );
}

export function localeSwitchHref(page: Page, locale: 'en' | 'id') {
  return page.getByRole('link', {
    name: locale === 'en' ? 'English' : 'Bahasa Indonesia',
    exact: true,
  });
}

export async function collectPracticeEffects(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__qaEffects = {
      microphone: 0,
      mediaStream: 0,
      audioContext: 0,
      websocket: 0,
      storageWrites: 0,
    };
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = async () => {
        window.__qaEffects.microphone += 1;
        throw new Error('Microphone access is not allowed in this test');
      };
      navigator.mediaDevices.enumerateDevices = async () => {
        window.__qaEffects.mediaStream += 1;
        return [];
      };
    }
    const NativeAudioContext = window.AudioContext;
    if (NativeAudioContext) {
      window.AudioContext = class QaAudioContext extends NativeAudioContext {
        constructor(...args: ConstructorParameters<typeof AudioContext>) {
          super(...args);
          window.__qaEffects.audioContext += 1;
        }
      };
    }
    const NativeWebSocket = window.WebSocket;
    window.WebSocket = class QaWebSocket extends NativeWebSocket {
      constructor(...args: ConstructorParameters<typeof WebSocket>) {
        super(...args);
        window.__qaEffects.websocket += 1;
      }
    };
    const nativeSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(key, value) {
      window.__qaEffects.storageWrites += 1;
      return nativeSetItem.call(this, key, value);
    };
  });
}

export function readPracticeEffects(page: Page): Promise<PracticeEffects> {
  return page.evaluate(() => window.__qaEffects);
}
