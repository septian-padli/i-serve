import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { Sheet, clampSheetSwipeOffset, shouldDismissSheetSwipe } from './sheet';

describe('Sheet touch slide-to-close', () => {
  test('clamps drag offsets only toward the closing direction for each side', () => {
    expect(clampSheetSwipeOffset('right', 48, 12)).toBe(48);
    expect(clampSheetSwipeOffset('right', -48, 12)).toBe(0);

    expect(clampSheetSwipeOffset('left', -64, 10)).toBe(-64);
    expect(clampSheetSwipeOffset('left', 64, 10)).toBe(0);

    expect(clampSheetSwipeOffset('top', 8, -55)).toBe(-55);
    expect(clampSheetSwipeOffset('top', 8, 55)).toBe(0);
  });

  test('dismisses on distance threshold or fast flick and snaps back on short slow drag', () => {
    expect(
      shouldDismissSheetSwipe({
        side: 'right',
        deltaX: 120,
        deltaY: 5,
        panelSizePx: 320,
        velocityPxPerMs: 0.2,
      }),
    ).toEqual({ dismiss: true, offsetPx: 120 });

    expect(
      shouldDismissSheetSwipe({
        side: 'left',
        deltaX: -36,
        deltaY: 0,
        panelSizePx: 320,
        velocityPxPerMs: 0.6,
      }),
    ).toEqual({ dismiss: true, offsetPx: -36 });

    expect(
      shouldDismissSheetSwipe({
        side: 'top',
        deltaX: 0,
        deltaY: -40,
        panelSizePx: 300,
        velocityPxPerMs: 0.15,
      }),
    ).toEqual({ dismiss: false, offsetPx: -40 });

    expect(
      shouldDismissSheetSwipe({
        side: 'right',
        deltaX: -140,
        deltaY: 0,
        panelSizePx: 320,
        velocityPxPerMs: 1.2,
      }),
    ).toEqual({ dismiss: false, offsetPx: 0 });
  });

  test('renders accessible sheet dialog with touch-pan-y for horizontal drawers', () => {
    const rightHtml = renderToStaticMarkup(
      <Sheet open={false} onOpenChange={() => {}} side="right" title="Tasks">
        <p>Checklist</p>
      </Sheet>,
    );
    expect(rightHtml).toContain('data-slot="sheet"');
    expect(rightHtml).toContain('data-side="right"');
    expect(rightHtml).toContain('touch-pan-y');

    const topHtml = renderToStaticMarkup(
      <Sheet open={false} onOpenChange={() => {}} side="top" title="Menu">
        <p>Links</p>
      </Sheet>,
    );
    expect(topHtml).toContain('data-side="top"');
    expect(topHtml).not.toContain('touch-pan-y');
  });

  test('defines symmetric slide-in and slide-out CSS animations for all sides and backdrop', () => {
    const globalsCss = readFileSync(
      join(process.cwd(), 'src', 'app', 'globals.css'),
      'utf8',
    );

    for (const side of ['top', 'left', 'right'] as const) {
      expect(globalsCss).toContain(`@keyframes sheet-${side}-in`);
      expect(globalsCss).toContain(`@keyframes sheet-${side}-out`);
      expect(globalsCss).toContain(
        `dialog[data-slot='sheet'][data-side='${side}'][open][data-state='closing']`,
      );
    }

    expect(globalsCss).toContain('@keyframes sheet-backdrop-in');
    expect(globalsCss).toContain('@keyframes sheet-backdrop-out');
    expect(globalsCss).toContain(
      "dialog[data-slot='sheet'][open][data-state='closing']::backdrop",
    );
    expect(globalsCss).toContain(
      "dialog[data-slot='sheet'][open][data-state='closing-swipe']::backdrop",
    );
  });
});
