import { describe, expect, test } from 'bun:test';
import { processAssessActivityJob } from '../../../src/worker/handlers/assess-activity';
import { processAssessConversationJob } from '../../../src/worker/handlers/assess-conversation';
import { processAssessVocabJob } from '../../../src/worker/handlers/assess-vocab';

function untouchableDb(): { db: never; touched: () => boolean } {
  let touched = false;
  const db = new Proxy(
    {},
    {
      get() {
        touched = true;
        throw new Error('database touched before abort guard');
      },
    },
  ) as never;
  return { db, touched: () => touched };
}

function abortedSignal(): AbortSignal {
  const controller = new AbortController();
  controller.abort();
  return controller.signal;
}

describe('worker assessment abort contract', () => {
  test('pre-aborted conversation job stops before claim or database write', async () => {
    const { db, touched } = untouchableDb();
    await expect(
      processAssessConversationJob(
        {
          db,
          evidenceStore: {} as never,
          speechAdapter: {
            async assessSegment(): Promise<never> {
              throw new Error('speech provider called');
            },
          },
          evaluatorAdapter: {
            async evaluate(): Promise<never> {
              throw new Error('evaluator called');
            },
          },
          signal: abortedSignal(),
        },
        { sessionId: '01950000-0000-7000-8000-000000000101' },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(touched()).toBe(false);
  });

  test('pre-aborted activity job stops before claim or database write', async () => {
    const { db, touched } = untouchableDb();
    await expect(
      processAssessActivityJob(
        {
          db,
          evidenceStore: {} as never,
          speechAdapter: {
            async assessSegment(): Promise<never> {
              throw new Error('speech provider called');
            },
          },
          evaluatorAdapter: {
            async evaluate(): Promise<never> {
              throw new Error('evaluator called');
            },
          },
          signal: abortedSignal(),
        },
        { sessionId: '01950000-0000-7000-8000-000000000101' },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(touched()).toBe(false);
  });
  test('pre-aborted vocab job stops before claim or database write', async () => {
    const { db, touched } = untouchableDb();
    await expect(
      processAssessVocabJob(
        {
          db,
          feedbackGenerator: (async (): Promise<never> => {
            throw new Error('feedback provider called');
          }) as never,
          signal: abortedSignal(),
        },
        { sessionId: '01950000-0000-7000-8000-000000000101' },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(touched()).toBe(false);
  });
});
