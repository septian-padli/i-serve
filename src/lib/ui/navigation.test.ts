import { describe, expect, test } from 'bun:test';
import { buildStudentNavItems } from './navigation';

describe('buildStudentNavItems', () => {
  test('returns exactly Home, Learning and History in EN and ID without Settings', () => {
    const enItems = buildStudentNavItems('en');
    expect(enItems.map((item) => [item.id, item.label, item.href])).toEqual([
      ['student_home', 'Home', '/app'],
      ['student_learning', 'Learning', '/app/learning'],
      ['student_history', 'History', '/app/history'],
    ]);

    const idItems = buildStudentNavItems('id');
    expect(idItems.map((item) => [item.id, item.label, item.href])).toEqual([
      ['student_home', 'Beranda', '/app'],
      ['student_learning', 'Pembelajaran', '/app/learning'],
      ['student_history', 'Riwayat', '/app/history'],
    ]);
  });

  test('filters by availableRoutes while keeping the three navbar routes intact', () => {
    const items = buildStudentNavItems('en', {
      availableRoutes: [
        '/app',
        '/app/learning',
        '/app/history',
        '/app/settings',
      ],
    });
    expect(items).toHaveLength(3);
    expect(items.some((item) => item.href === '/app/settings')).toBe(false);
  });
});
