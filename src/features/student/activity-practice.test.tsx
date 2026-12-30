import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import Link from 'next/link';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { StudentProtectedDashboard } from '@/features/application/student-protected-dashboard';
import {
  PROTOTYPE_FIXTURES,
  PROTOTYPE_SLUGS,
  toUnitPublic,
} from '@/features/prototype';
import type {
  ActivitySession,
  QuestionSlot,
  ScenarioPublic,
  SessionStatus,
} from '@/contracts/dto';
import type { Profile } from '@/contracts/dto/profile';
import type { UiLocale } from '@/lib/ui/types';
import { ActivityPractice } from './index';
import { ActivityQuestionPanel } from './activity-question-panel';
import { getStudentUiCopy } from './student-copy';

const sourceDir = dirname(fileURLToPath(import.meta.url));

const SYNTHETIC_PROFILE: Profile = {
  slug: 'usr-demo-student-synthetic-1',
  name: 'Student Test',
  email: 'student-test@example.test',
  image: null,
  role: 'student',
  status: 'active',
  preferredLocale: 'en',
  preferredTheme: 'dark',
  preferredTimeZone: 'Asia/Jakarta',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-09T00:00:00Z',
};

const MOCK_APP_ROUTER = {
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
  bfcacheId: 'test-bfcache',
};

function renderWithStudentShell(
  node: React.ReactNode,
  locale: 'en' | 'id' = 'en',
) {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
      <PathnameContext.Provider value="/app">
        <SearchParamsContext.Provider value={new URLSearchParams()}>
          <StudentProtectedDashboard
            profile={SYNTHETIC_PROFILE}
            preferredLocale={locale}
          >
            {node}
          </StudentProtectedDashboard>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
}

const publishedUnits = PROTOTYPE_FIXTURES.units
  .filter((u) => u.status === 'published')
  .map((u) => toUnitPublic(u, PROTOTYPE_FIXTURES.scenarios));
const reservationUnit = publishedUnits.find(
  (u) => u.slug === PROTOTYPE_SLUGS.units.telephoneCourtesy,
)!;
const reservationScenarioFixture = PROTOTYPE_FIXTURES.scenarios.find(
  (s) => s.slug === PROTOTYPE_SLUGS.scenarios.reservationCall,
)!;
const reservationScenario: ScenarioPublic = {
  slug: reservationScenarioFixture.slug,
  unitSlug: reservationUnit.slug,
  title: reservationScenarioFixture.title,
  summary: null,
  objectives: reservationUnit.objectives,
  context: { brief: reservationScenarioFixture.context },
  materials: null,
  version: 1,
  activities: reservationScenarioFixture.activities.map((a) => ({
    activityType: a.activityType,
    available: a.available,
  })),
};

function sessionStatus(overrides: Partial<SessionStatus> = {}): SessionStatus {
  return {
    sessionSlug: 'ses-activity-fixture-0001',
    activityType: 'activity',
    interactionStatus: 'active',
    endReason: null,
    assessmentStatus: null,
    feedbackStatus: null,
    stateRevision: '1',
    startedAt: '2026-12-10T00:00:00Z',
    endedAt: null,
    createdAt: '2026-12-10T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
    pollAfterMs: 1000,
    ...overrides,
  };
}

function questionSlot(overrides: Partial<QuestionSlot> = {}): QuestionSlot {
  return {
    position: 1,
    questionType: 'short_answer',
    answerType: 'audio',
    questionText: 'What is the guest name?',
    playedCount: 0,
    accepted: false,
    acceptedValue: null,
    ...overrides,
  };
}

function activitySession(
  slots: QuestionSlot[],
  overrides: Partial<SessionStatus> = {},
): ActivitySession {
  return {
    activityType: 'activity',
    summary: {
      status: sessionStatus(overrides),
      unitSlug: reservationUnit.slug,
      scenarioSlug: reservationScenario.slug,
      unitTitle: reservationUnit.title,
      scenarioTitle: reservationScenario.title,
      finalScore: null,
    },
    versions: {
      unitVersion: 1,
      scenarioVersion: 1,
      configurationVersion: 1,
      aiConfigurationVersionId: '00000000-0000-7000-8000-000000000000',
      rubricVersionId: '00000000-0000-7000-8000-000000000000',
    },
    limits: {
      replayLimit: null,
      maxAnswerDurationMs: null,
      maxAnswerSubmissions: null,
      showQuestionText: null,
    },
    progress: {
      questions: slots,
      acceptedCount: slots.filter((slot) => slot.accepted).length,
      currentPosition: slots.find((slot) => !slot.accepted)?.position ?? null,
    },
  };
}

function fiveSlots(): QuestionSlot[] {
  return [
    questionSlot({
      position: 1,
      questionType: 'true_false',
      answerType: 'boolean',
      questionText: 'Is the reservation confirmed?',
    }),
    questionSlot({ position: 2, questionType: 'short_answer' }),
    questionSlot({
      position: 3,
      questionType: 'case_study',
      answerType: 'audio',
    }),
    questionSlot({
      position: 4,
      questionType: 'sentence_completion',
      answerType: 'audio',
    }),
    questionSlot({ position: 5, questionType: null, answerType: 'audio' }),
  ];
}

const storage = new Map<string, string>();
const m04 = {
  getActivitySession: mock(async () => ({
    data: activitySession(fiveSlots()),
    etag: '"1"',
  })),
  createActivitySession: mock(async () => ({
    data: activitySession(fiveSlots()),
    etag: '"1"',
  })),
  getActivityConfig: mock(async () => {
    throw new Error('lecturer only');
  }),
};

beforeEach(() => {
  storage.clear();
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'sessionStorage');
});

describe('B04 Catch the Point student UI', () => {
  test('intro renders reference sentence, structure, and start action in EN and ID', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = getStudentUiCopy(locale);
      const html = renderWithStudentShell(
        <ActivityPractice
          unitSlug={reservationUnit.slug}
          scenarioSlug={reservationScenario.slug}
          initialUnit={reservationUnit}
          initialScenario={reservationScenario}
        />,
        locale,
      );
      expect(html).toContain(copy.activity.introTitle);
      expect(html).toContain(copy.activity.referenceSentence);
      expect(html).toContain(copy.activity.structureTitle);
      expect(html).toContain(copy.activity.startAction);
    }
  });

  test('prerequisite alert copy supplies the conversation route link format', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = getStudentUiCopy(locale);
      const href = `/app/learning/${reservationUnit.slug}/${reservationScenario.slug}/conversation?locale=${locale}`;
      const html = renderWithStudentShell(
        <Alert variant="warning" title={copy.activity.prerequisiteTitle}>
          <p>{copy.activity.prerequisiteBody}</p>
          <Button asChild variant="outline" size="sm">
            <Link href={href}>{copy.activity.prerequisiteAction}</Link>
          </Button>
        </Alert>,
        locale,
      );
      expect(html).toContain(copy.activity.prerequisiteTitle);
      expect(html).toContain(`href="${href}"`);
    }
  });

  test('boolean and audio panels render their own controls and category labels', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = getStudentUiCopy(locale);
      const baseProps = {
        activeSlot: 1,
        copy,
        locale: locale as UiLocale,
        isBusy: false,
        isRecording: false,
        isStartingRecording: false,
        allowResubmit: false,
        audioUrl: null,
        previewUrl: null,
        selectedBoolean: null as boolean | null,
        playbackError: null,
        inlineError: null,
        onSelectBoolean: () => {},
        onSubmitBoolean: () => {},
        onPlayAudio: () => {},
        onPlaybackError: () => {},
        onRetryPlayback: () => {},
        onStartRecording: () => {},
        onStopRecording: () => {},
        onRecordAgain: () => {},
        onSubmitAudio: () => {},
        audioRef: { current: null },
      };
      const booleanHtml = renderWithStudentShell(
        <ActivityQuestionPanel {...baseProps} slot={fiveSlots()[0]!} />,
        locale,
      );
      expect(booleanHtml).toContain(copy.activity.slotHeading(1));
      expect(booleanHtml).toContain('role="progressbar"');
      expect(booleanHtml).toContain(copy.activity.trueLabel);
      expect(booleanHtml).toContain(copy.activity.falseLabel);
      expect(booleanHtml).toContain(copy.activity.booleanSubmitAction);
      expect(booleanHtml).toContain('aria-pressed="false"');

      const audioHtml = renderWithStudentShell(
        <ActivityQuestionPanel {...baseProps} slot={fiveSlots()[1]!} />,
        locale,
      );
      expect(audioHtml).toContain('role="progressbar"');
      expect(audioHtml).toContain(copy.activity.startRecordingAction);
      expect(audioHtml).toContain(copy.activity.playAudioAction);
      expect(audioHtml).toContain(copy.activity.playedCountLabel(0));
    }
  });

  test('false selection uses aria-pressed and shows no correctness result', () => {
    const copy = getStudentUiCopy('en');
    const html = renderWithStudentShell(
      <ActivityQuestionPanel
        slot={fiveSlots()[0]!}
        activeSlot={1}
        copy={copy}
        locale="en"
        isBusy={false}
        isRecording={false}
        isStartingRecording={false}
        allowResubmit={false}
        audioUrl={null}
        previewUrl={null}
        selectedBoolean={false}
        playbackError={null}
        inlineError={null}
        onSelectBoolean={() => {}}
        onSubmitBoolean={() => {}}
        onPlayAudio={() => {}}
        onPlaybackError={() => {}}
        onRetryPlayback={() => {}}
        onStartRecording={() => {}}
        onStopRecording={() => {}}
        onRecordAgain={() => {}}
        onSubmitAudio={() => {}}
        audioRef={{ current: null }}
      />,
    );
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain(copy.common.assessmentStatuses.completed);
    expect(html).not.toContain('Correct');
  });

  test('accepted boolean slot restores the student own acceptedValue', () => {
    const copy = getStudentUiCopy('en');
    const slot = questionSlot({
      questionType: 'true_false',
      answerType: 'boolean',
      accepted: true,
      acceptedValue: false,
    });
    const html = renderWithStudentShell(
      <ActivityQuestionPanel
        slot={slot}
        activeSlot={1}
        copy={copy}
        locale="en"
        isBusy={false}
        isRecording={false}
        isStartingRecording={false}
        allowResubmit={false}
        audioUrl={null}
        previewUrl={null}
        selectedBoolean={slot.acceptedValue}
        playbackError={null}
        inlineError={null}
        onSelectBoolean={() => {}}
        onSubmitBoolean={() => {}}
        onPlayAudio={() => {}}
        onPlaybackError={() => {}}
        onRetryPlayback={() => {}}
        onStartRecording={() => {}}
        onStopRecording={() => {}}
        onRecordAgain={() => {}}
        onSubmitAudio={() => {}}
        audioRef={{ current: null }}
      />,
    );
    expect(html.split('aria-pressed="true"')).toHaveLength(2);
    expect(html).toContain('disabled=""');
  });

  test('question audio enforces replay seeking restriction while recorded preview allows seeking', () => {
    const copy = getStudentUiCopy('en');
    const html = renderWithStudentShell(
      <ActivityQuestionPanel
        slot={questionSlot({ position: 2, playedCount: 1 })}
        activeSlot={2}
        copy={copy}
        locale="en"
        isBusy={false}
        isRecording={false}
        isStartingRecording={false}
        allowResubmit={false}
        audioUrl="https://example.test/api/v1/assets/question-1/mock-content"
        previewUrl="blob:https://example.test/recorded-preview"
        replayLimit={1}
        selectedBoolean={null}
        playbackError={null}
        inlineError={null}
        onSelectBoolean={() => {}}
        onSubmitBoolean={() => {}}
        onPlayAudio={() => {}}
        onPlaybackError={() => {}}
        onRetryPlayback={() => {}}
        onStartRecording={() => {}}
        onStopRecording={() => {}}
        onRecordAgain={() => {}}
        onSubmitAudio={() => {}}
        audioRef={{ current: null }}
      />,
    );

    expect(html).toContain('data-audio-player-type="standard"');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('<media-time-range');
    expect(html).not.toContain('<audio controls');
  });

  test('question audio allows the configured replays after the first play', () => {
    const copy = getStudentUiCopy('en');
    const renderPanel = (playedCount: number) => {
      const html = renderWithStudentShell(
        <ActivityQuestionPanel
          slot={questionSlot({ position: 2, playedCount })}
          activeSlot={2}
          copy={copy}
          locale="en"
          isBusy={false}
          isRecording={false}
          isStartingRecording={false}
          allowResubmit={false}
          audioUrl={null}
          previewUrl={null}
          replayLimit={1}
          selectedBoolean={null}
          playbackError={null}
          inlineError={null}
          onSelectBoolean={() => {}}
          onSubmitBoolean={() => {}}
          onPlayAudio={() => {}}
          onPlaybackError={() => {}}
          onRetryPlayback={() => {}}
          onStartRecording={() => {}}
          onStopRecording={() => {}}
          onRecordAgain={() => {}}
          onSubmitAudio={() => {}}
          audioRef={{ current: null }}
        />,
      );
      const replayButton =
        html.match(/<button[^>]*aria-label="Replay"[^>]*>/)?.[0] ?? '';
      return { html, replayButton };
    };

    const firstReplay = renderPanel(1);
    expect(firstReplay.html).toContain('Plays: 1 / 2');
    expect(firstReplay.replayButton).toContain('aria-label="Replay"');
    expect(firstReplay.replayButton).not.toContain('disabled=""');

    const exhausted = renderPanel(2);
    expect(exhausted.html).toContain('Plays: 2 / 2');
    expect(exhausted.replayButton).toContain('aria-label="Replay"');
    expect(exhausted.replayButton).toContain('disabled=""');
  });

  test('copy adds bilingual strings for every new student-facing activity label', () => {
    const en = getStudentUiCopy('en').activity;
    const id = getStudentUiCopy('id').activity;
    const textKeys = [
      'introTitle',
      'introBody',
      'structureTitle',
      'prerequisiteTitle',
      'prerequisiteAction',
      'trueLabel',
      'falseLabel',
      'booleanSubmitAction',
      'startRecordingAction',
      'stopRecordingAction',
      'submitAudioAction',
      'micErrorBody',
      'emptyRecordingBody',
      'uploadErrorBody',
      'resumeNoticeTitle',
      'recoveryErrorTitle',
      'recoveryRetryAction',
      'staleSessionBody',
      'retryNotAllowedBody',
    ] as const;
    for (const key of textKeys) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(id[key].length).toBeGreaterThan(0);
    }
    expect(en.referenceSentence).toBe(
      'Answer the following questions based on the reference scenario.',
    );
    expect(id.referenceSentence).toBe(en.referenceSentence);
  });

  test('source wires storage-backed resume, terminal cleanup, and real recorder path', () => {
    const source = readFileSync(
      join(sourceDir, 'activity-practice.tsx'),
      'utf8',
    );
    expect(source).toContain('m04Client.getActivitySession');
    expect(source).toContain('m04Client.submitBooleanAnswer');
    expect(source).toContain('m04Client.submitAnswer');
    expect(source).toContain('m04Client.lookupAnswer');
    expect(source).toContain('m04Client.listOwnHistory');
    expect(source).toContain('new BrowserAudioRecorder()');
    expect(source).toContain('recorder.lastDurationMs');
    expect(source).toContain('CONVERSATION_PREREQUISITE_REQUIRED');
    expect(source).toContain('writeStoredValue(storageKey, null)');
    expect(source).toContain('RESUMABLE_INTERACTION_STATUSES');
    expect(source).toContain('makeIdempotencyKey');
    expect(source).not.toContain('createSyntheticWavBlob');
    expect(source).not.toContain('Simulate spoken answer');
  });

  test('allows temporary skipping across slots while keeping finish gated at 5 accepted', () => {
    const source = readFileSync(
      join(sourceDir, 'activity-practice.tsx'),
      'utf8',
    );
    expect(source).toContain(
      'return slots.some((entry) => entry.position === position);',
    );
    expect(source).toContain('{activeSlot < 5 ? (');
    expect(source).toContain('{acceptedCount === 5 ? (');
    expect(source).not.toContain('{isSlotAccepted && activeSlot < 5 ? (');
  });

  test('mocked client fixtures expose the B04 API shape', async () => {
    const session = await m04.getActivitySession();
    expect(session.data.progress.questions).toHaveLength(5);
    expect(session.data.progress.questions[0]?.answerType).toBe('boolean');
    expect(session.data.progress.questions[1]?.answerType).toBe('audio');
    expect((await m04.createActivitySession()).etag).toBe('"1"');
    await expect(m04.getActivityConfig()).rejects.toThrow('lecturer only');
  });
});
