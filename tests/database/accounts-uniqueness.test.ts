import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import { createSql, resetAndMigrate } from './helpers';

type DatabaseError = Error & { errno?: string; constraint?: string };

let sql: SQL;

async function rejected(promise: Promise<unknown>): Promise<DatabaseError> {
  try {
    await promise;
  } catch (error) {
    return error as DatabaseError;
  }
  throw new Error('expected the statement to be rejected');
}

function newUserId(): string {
  return `auth_${crypto.randomUUID().replaceAll('-', '')}`;
}

function newEmail(): string {
  return `accounts.${crypto.randomUUID()}@example.test`;
}

async function createUser(
  id = newUserId(),
  email = newEmail(),
): Promise<string> {
  await sql`
    INSERT INTO app.users ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
    VALUES (${id}, 'Accounts Fixture', ${email}, true, now(), now())
  `;
  return id;
}

function insertAccount(input: {
  userId: string;
  providerId: string;
  accountId: string;
  password?: string | null;
}): Promise<unknown> {
  const id = `acc_${crypto.randomUUID().replaceAll('-', '')}`;
  return sql`
    INSERT INTO app.accounts
      ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
    VALUES (
      ${id}, ${input.accountId}, ${input.providerId}, ${input.userId},
      ${input.password ?? null}, now(), now()
    )
  `;
}

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
});

afterAll(async () => {
  await sql.close({ timeout: 1 });
});

describe('accounts provider/account uniqueness', () => {
  test('a duplicate (providerId, accountId) pair is rejected with 23505', async () => {
    const firstUser = await createUser();
    const secondUser = await createUser();
    await insertAccount({
      userId: firstUser,
      providerId: 'google',
      accountId: 'google-subject-dup',
    });

    const error = await rejected(
      insertAccount({
        userId: secondUser,
        providerId: 'google',
        accountId: 'google-subject-dup',
      }),
    );
    expect(error.errno).toBe('23505');
    expect(error.constraint).toBe('accounts_provider_account_key');
  });

  test('the same account id under a different provider is accepted', async () => {
    const user = await createUser();
    await insertAccount({
      userId: user,
      providerId: 'google',
      accountId: 'shared-identifier',
    });
    await insertAccount({
      userId: user,
      providerId: 'github',
      accountId: 'shared-identifier',
    });
    const rows = await sql`
      SELECT "providerId" FROM app.accounts WHERE "userId" = ${user}
    `;
    expect(rows).toHaveLength(2);
  });

  test('one credential and one google account can belong to the same user', async () => {
    const user = await createUser();
    await insertAccount({
      userId: user,
      providerId: 'credential',
      accountId: user,
      password: 'synthetic-hash-value',
    });
    await insertAccount({
      userId: user,
      providerId: 'google',
      accountId: 'google-subject-single',
    });

    const rows = (await sql`
      SELECT "providerId", "password" FROM app.accounts
      WHERE "userId" = ${user}
      ORDER BY "providerId"
    `) as { providerId: string; password: string | null }[];
    expect(rows.map((row) => row.providerId)).toEqual(['credential', 'google']);
    expect(rows[1]?.password).toBeNull();
  });

  test('the same google identity cannot attach to a second user', async () => {
    const firstUser = await createUser();
    const secondUser = await createUser();
    await insertAccount({
      userId: firstUser,
      providerId: 'google',
      accountId: 'google-subject-shared',
    });

    const error = await rejected(
      insertAccount({
        userId: secondUser,
        providerId: 'google',
        accountId: 'google-subject-shared',
      }),
    );
    expect(error.errno).toBe('23505');
    expect(error.constraint).toBe('accounts_provider_account_key');
  });
  test('a second google identity for the same user is rejected', async () => {
    const user = await createUser();
    await insertAccount({
      userId: user,
      providerId: 'google',
      accountId: 'google-subject-first',
    });
    const error = await rejected(
      insertAccount({
        userId: user,
        providerId: 'google',
        accountId: 'google-subject-second',
      }),
    );
    expect(error.errno).toBe('23505');
    expect(error.constraint).toBe('accounts_user_provider_key');
  });
  test('a second credential account for the same user is rejected', async () => {
    const user = await createUser();
    await insertAccount({
      userId: user,
      providerId: 'credential',
      accountId: user,
      password: 'synthetic-hash-value',
    });
    const error = await rejected(
      insertAccount({
        userId: user,
        providerId: 'credential',
        accountId: `${user}-second`,
        password: 'another-hash-value',
      }),
    );
    expect(error.errno).toBe('23505');
    expect(error.constraint).toBe('accounts_user_provider_key');
  });
});
