import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { getBannerManagementCopy } from './banner-copy';
import { BannerImageField } from './banner-image-field';

describe('BannerImageField', () => {
  test('renders image preview without nested muted box and structures mobile action buttons cleanly', () => {
    const copy = getBannerManagementCopy('en').imageField;

    const html = renderToStaticMarkup(
      <BannerImageField
        id="banner-image-test"
        image={{
          src: 'https://example.com/banner.webp',
          width: 1200,
          height: 300,
          fileName: 'very-long-hospitality-banner-filename.webp',
          alt: 'Receptionists greeting guest',
        }}
        copy={copy}
        closeLabel="Close"
        onUpload={async () => {}}
        onRemoveImage={async () => {}}
      />,
    );

    expect(html).not.toContain('bg-muted/30 p-3');
    expect(html).toContain('aspect-[4/1]');
    expect(html).toContain('1200 × 300 px (4:1)');
    expect(html).toContain('min-w-0 flex-1 truncate');
    expect(html).toContain('min-[360px]:grid-cols-2');
    expect(html).toContain(copy.adjustCropAction);
    expect(html).toContain(copy.replaceAction);
    expect(html).toContain(copy.removeImageAction);
    expect(html).toContain(copy.removeDialogTitle);
    expect(html).toContain(copy.removeDialogDescription);
    expect(html).toContain('col-span-full w-full justify-center');
    expect(html).toContain('text-destructive');
    expect(html).toContain('hover:bg-destructive-subtle');
  });
});
