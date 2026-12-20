import { describe, expect, test } from 'bun:test';
import { captureLeaveDestination } from './conversation-leave-guard';

describe('conversation leave guard', () => {
  test('restores guard entry and returns the real destination URL', () => {
    const pushes: Array<{ data: unknown; url?: string | URL | null }> = [];
    const guardState = { __conversationLeaveGuard: true };
    const destination = captureLeaveDestination(
      {
        pushState(data, _unused, url) {
          pushes.push({ data, url });
        },
      },
      'http://localhost/app/units/unit-1/scenarios/scenario-1',
      guardState,
      'http://localhost/app/units/unit-1/scenarios/scenario-1/conversation',
    );
    expect(destination).toBe(
      'http://localhost/app/units/unit-1/scenarios/scenario-1',
    );
    expect(pushes).toEqual([
      {
        data: guardState,
        url: 'http://localhost/app/units/unit-1/scenarios/scenario-1/conversation',
      },
    ]);
  });

  test('does not report a leave when the URL did not change', () => {
    const url = 'http://localhost/conversation';
    expect(
      captureLeaveDestination(
        { pushState() {} },
        url,
        { __conversationLeaveGuard: true },
        url,
      ),
    ).toBeNull();
  });
});
