import { describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { keyPrefixesForTarget } from '@/lib/query/invalidation';
import { keys } from '@/lib/query/keys';
import { invalidateAfterMutation } from './query-helpers';

const scope = { profileSlug: 'lecturer-a', role: 'lecturer' as const };

describe('invalidateAfterMutation', () => {
  test('marks dependents stale only after the mutation succeeds', async () => {
    const client = new QueryClient();
    const userKey = keys.lecturerUser('lecturer-a', 'usr-1');
    const usersKey = keys.lecturerUsers('lecturer-a', {
      page: 1,
      pageSize: 20,
      sort: 'createdAt',
      direction: 'desc',
    });
    client.setQueryData(userKey, { profile: 'cached' });
    client.setQueryData(usersKey, { items: [] });

    await expect(
      invalidateAfterMutation(
        client,
        scope,
        [
          { resource: 'lecturer-user', userSlug: 'usr-1' },
          { resource: 'lecturer-users', userSlug: 'usr-1' },
        ],
        async () => {
          throw new Error('mutation failed');
        },
      ),
    ).rejects.toThrow('mutation failed');
    expect(client.getQueryState(userKey)?.isInvalidated).toBe(false);
    expect(client.getQueryState(usersKey)?.isInvalidated).toBe(false);

    await invalidateAfterMutation(
      client,
      scope,
      [
        { resource: 'lecturer-user', userSlug: 'usr-1' },
        { resource: 'lecturer-users', userSlug: 'usr-1' },
      ],
      async () => {},
    );
    expect(client.getQueryState(userKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(usersKey)?.isInvalidated).toBe(true);
  });

  test('user targets cover detail, list, lookups and statistics', () => {
    const prefixes = keyPrefixesForTarget(scope, {
      resource: 'lecturer-user',
      userSlug: 'usr-1',
    }).map((key) => JSON.stringify(key));
    expect(prefixes).toContain(
      JSON.stringify(keys.lecturerUser('lecturer-a', 'usr-1')),
    );
    expect(prefixes).toContain(
      JSON.stringify(keys.byResource('lecturer-a', 'lecturer', 'users')),
    );
    expect(prefixes).toContain(
      JSON.stringify(keys.lecturerLookupStudents('lecturer-a')),
    );
    expect(prefixes).toContain(
      JSON.stringify(keys.lecturerPilotStatistics('lecturer-a')),
    );
  });
});
