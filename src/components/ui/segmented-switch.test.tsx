import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { RichTextEditor } from '@/components/patterns/rich-text-editor';
import { createEmptyMaterialDocument } from '@/components/patterns/rich-text-types';
import { SegmentedSwitch } from './segmented-switch';

describe('SegmentedSwitch', () => {
  test('renders fit-content pill switch with active sliding highlight', () => {
    const html = renderToStaticMarkup(
      <SegmentedSwitch
        value="id"
        onValueChange={() => {}}
        ariaLabelledBy="settings-language-label"
        busy
        options={[
          { value: 'en', label: 'EN', title: 'English (EN)' },
          { value: 'id', label: 'ID', title: 'Bahasa Indonesia (ID)' },
        ]}
      />,
    );

    expect(html).toContain('role="group"');
    expect(html).toContain('aria-labelledby="settings-language-label"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('inline-grid w-fit');
    expect(html).toContain('bg-[var(--activity-conversation)]');
    expect(html).toContain('translate-x-[calc(100%+0.25rem)]');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-pressed="true"');
  });

  test('supports full-width mobile and fit-content wider viewports', () => {
    const html = renderToStaticMarkup(
      <SegmentedSwitch
        value="edit"
        onValueChange={() => {}}
        ariaLabel="Editor mode"
        fullWidthOnMobile
        options={[
          { value: 'edit', label: 'Edit blocks' },
          { value: 'preview', label: 'Preview' },
        ]}
      />,
    );

    expect(html).toContain('grid w-full sm:inline-grid sm:w-fit');
    expect(html).toContain('translate-x-0');
  });

  test('RichTextEditor uses SegmentedSwitch for Edit blocks and Preview', () => {
    const html = renderToStaticMarkup(
      <RichTextEditor
        id="test-editor"
        label="Material"
        value={createEmptyMaterialDocument()}
        onChange={() => {}}
        locale="en"
      />,
    );

    expect(html).toContain('Edit blocks');
    expect(html).toContain('Preview');
    expect(html).toContain('grid w-full sm:inline-grid sm:w-fit');
    expect(html).toContain('bg-[var(--activity-conversation)]');
  });
});
