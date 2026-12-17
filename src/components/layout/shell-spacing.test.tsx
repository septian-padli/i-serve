import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { LecturerShell } from './lecturer-shell';
import { PageHeader } from './page-header';
import { StudentShell } from './student-shell';
import { PracticeFrame } from '@/components/patterns/practice-frame';

function extractMainClass(html: string): string {
  const match = html.match(/<main[^>]*class="([^"]+)"/);
  return match?.[1] ?? '';
}

function renderInNextRouter(node: React.ReactNode, pathname: string): string {
  return renderToStaticMarkup(
    <PathnameContext.Provider value={pathname}>
      <SearchParamsContext.Provider value={new URLSearchParams()}>
        {node}
      </SearchParamsContext.Provider>
    </PathnameContext.Provider>,
  );
}

describe('shell and page header top spacing', () => {
  test('student, lecturer, and practice shells share the same responsive block-start token', () => {
    const globalsCss = readFileSync(
      join(process.cwd(), 'src', 'app', 'globals.css'),
      'utf8',
    );
    expect(globalsCss).toContain('--gutter-block-start:');

    const studentHtml = renderInNextRouter(
      <StudentShell locale="en" currentPath="/app/learning">
        <div>Content</div>
      </StudentShell>,
      '/app/learning',
    );
    const lecturerHtml = renderInNextRouter(
      <LecturerShell locale="en" currentPath="/admin/learning">
        <div>Content</div>
      </LecturerShell>,
      '/admin/learning',
    );
    const practiceHtml = renderToStaticMarkup(
      <PracticeFrame title="Practice" locale="en" onExit={() => {}}>
        <div>Content</div>
      </PracticeFrame>,
    );

    const studentMainClass = extractMainClass(studentHtml);
    const lecturerMainClass = extractMainClass(lecturerHtml);
    const practiceMainClass = extractMainClass(practiceHtml);

    expect(studentMainClass).toContain('pt-[var(--gutter-block-start)]');
    expect(lecturerMainClass).toContain('pt-[var(--gutter-block-start)]');
    expect(practiceMainClass).toContain('pt-[var(--gutter-block-start)]');
    expect(studentMainClass).toContain('pb-28');
    expect(studentMainClass).not.toContain('sr-only');
  });

  test('student shell keeps optional sr-only pageTitle out of vertical sibling spacing', () => {
    const html = renderInNextRouter(
      <StudentShell locale="en" currentPath="/app" pageTitle="Home">
        <div>Content</div>
      </StudentShell>,
      '/app',
    );
    expect(html).toContain('class="sr-only !mb-0"');
  });

  test('PageHeader preserves 44px mobile targets while cancelling internal top offsets across breakpoints', () => {
    const breadcrumbOnlyHtml = renderToStaticMarkup(
      <PageHeader
        title="Learning Catalog"
        breadcrumbs={[{ label: 'Home', href: '/app' }, { label: 'Learning' }]}
      />,
    );
    expect(breadcrumbOnlyHtml).toContain('min-h-11');
    expect(breadcrumbOnlyHtml).toContain('-mt-3 sm:-mt-2');
    expect(breadcrumbOnlyHtml).toContain('-mb-2.5 sm:-mb-1.5');

    const withBackLinkHtml = renderToStaticMarkup(
      <PageHeader
        title="Unit Detail"
        backLink={{ label: 'Back to Learning', href: '/app/learning' }}
        breadcrumbs={[
          { label: 'Home', href: '/app' },
          { label: 'Learning', href: '/app/learning' },
          { label: 'Unit Detail' },
        ]}
      />,
    );
    expect(withBackLinkHtml).toContain('min-h-11');
    expect(withBackLinkHtml).toContain('class="-mt-3 sm:-mt-2"');
    expect(withBackLinkHtml).not.toContain('mb-2"');
  });
});
