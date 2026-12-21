import { describe, expect, test } from 'bun:test';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { renderToStaticMarkup } from 'react-dom/server';
import { getBannerManagementCopy } from './banner-copy';
import { createEmptyBannerDraft } from './banner-helpers';
import { BannerRepeaterItem } from './banner-repeater-item';

describe('BannerRepeaterItem', () => {
  test('renders identity row separate from status and secondary actions on small/medium screens without overlap', () => {
    const copy = getBannerManagementCopy('en');
    const draft = createEmptyBannerDraft(1);

    const html = renderToStaticMarkup(
      <DndProvider backend={HTML5Backend}>
        <BannerRepeaterItem
          draft={draft}
          index={0}
          totalCount={2}
          expanded={false}
          locale="en"
          copy={copy}
          closeLabel="Close"
          dirty
          onToggleExpand={() => {}}
          onMove={() => {}}
          onChange={() => {}}
          onUploadImage={async () => {}}
          onRemoveImage={async () => {}}
          onDuplicate={() => {}}
          onRemove={() => {}}
        />
      </DndProvider>,
    );

    expect(html).toContain(
      'grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-2.5 lg:flex',
    );
    expect(html).toContain('New banner #1');
    expect(html).toContain(copy.item.activeLabel);
    expect(html).toContain(copy.item.unsavedLabel);
    expect(html).toContain(
      'col-span-2 flex flex-wrap items-center justify-between',
    );
    expect(html).toContain('size-10 lg:size-9');
    expect(html).toContain(`aria-label="${copy.item.dragHandleLabel(0)}"`);
    expect(html).toContain('hidden size-10');
    expect(html).toContain('sm:inline-flex');
    expect(html).toContain(`aria-label="${copy.item.expandLabel}"`);
    expect(html).toContain('lucide-chevrons-up-down');
    expect(html).toContain(`aria-label="${copy.item.moveUpLabel}"`);
    expect(html).toContain(`aria-label="${copy.item.moveDownLabel}"`);
    expect(html).toContain(`aria-label="${copy.item.duplicateAction}"`);
    expect(html).toContain(`aria-label="${copy.item.removeAction}"`);
  });

  test('uses tighter sub-panel padding on small viewports when expanded', () => {
    const copy = getBannerManagementCopy('en');
    const draft = createEmptyBannerDraft(1);

    const html = renderToStaticMarkup(
      <DndProvider backend={HTML5Backend}>
        <BannerRepeaterItem
          draft={draft}
          index={0}
          totalCount={1}
          expanded
          locale="en"
          copy={copy}
          closeLabel="Close"
          dirty={false}
          onToggleExpand={() => {}}
          onMove={() => {}}
          onChange={() => {}}
          onUploadImage={async () => {}}
          onRemoveImage={async () => {}}
          onDuplicate={() => {}}
          onRemove={() => {}}
        />
      </DndProvider>,
    );

    expect(html).toContain(`aria-label="${copy.item.collapseLabel}"`);
    expect(html).toContain('lucide-chevrons-down-up');
    expect(html).toContain('p-3 sm:p-4');
    expect(html).toContain('divide-y divide-border');
    expect(html).toContain('sm:w-64 md:w-72');
    expect(html).toContain('w-fit max-w-full');
    expect(html).toContain(`aria-label="${copy.item.contentTabsLabel}"`);
    expect(html).toContain('>EN<');
    expect(html).toContain('>ID<');
  });
});
