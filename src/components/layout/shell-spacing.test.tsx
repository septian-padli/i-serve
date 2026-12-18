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
      <PracticeFrame
        title="Practice"
        activityType="conversation"
        locale="en"
        onExit={() => {}}
        layout="split"
        headerSlot={<h1>Scenario Heading</h1>}
        contextPanel={<div>Context</div>}
        controls={<button type="button">Action</button>}
      >
        <div>Content</div>
      </PracticeFrame>,
    );

    const studentMainClass = extractMainClass(studentHtml);
    const lecturerMainClass = extractMainClass(lecturerHtml);
    const practiceMainClass = extractMainClass(practiceHtml);

    expect(studentMainClass).toContain('pt-[var(--gutter-block-start)]');
    expect(lecturerMainClass).toContain('pt-[var(--gutter-block-start)]');
    expect(practiceMainClass).toContain('pt-[var(--gutter-block-start)]');
    expect(practiceHtml.indexOf('<h1>Scenario Heading</h1>')).toBeLessThan(
      practiceHtml.indexOf('<div>Context</div>'),
    );
    expect(practiceHtml).not.toContain('mt-auto rounded-[var(--radius-card)]');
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
        description="Explore all published hospitality scenarios and speaking activities."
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
    expect(withBackLinkHtml).toContain('sm:hidden');
    expect(withBackLinkHtml).toContain('hidden sm:block');
    expect(withBackLinkHtml).not.toContain('mb-2"');
    expect(withBackLinkHtml).not.toContain('max-w-2xl');
  });

  test('PracticeFrame keeps mobile header single-row compact and discloses simulation once in main', () => {
    const html = renderToStaticMarkup(
      <PracticeFrame
        title="Meet the Guest"
        subtitle="Menu Talk and Order Taking"
        progressLabel="2 / 5"
        activityType="conversation"
        locale="id"
        onExit={() => {}}
      >
        <div>Body</div>
      </PracticeFrame>,
    );

    const headerEnd = html.indexOf('</header>');
    const headerHtml = html.slice(0, headerEnd);
    const mainHtml = html.slice(headerEnd);

    expect(headerHtml).toContain('min-h-14');
    expect(headerHtml).not.toContain('flex-wrap');
    expect(headerHtml).toContain('hidden sm:inline-flex');
    expect(headerHtml).toContain('aria-label="Keluar latihan"');
    expect(headerHtml).toContain('>Keluar<');
    expect(headerHtml).not.toContain('Simulasi: tanpa rekaman audio');

    expect(mainHtml.match(/Simulasi: tanpa rekaman audio/g)?.length).toBe(1);
    expect(mainHtml).toContain('Menu Talk and Order Taking');
  });
});
