import type { UiLocale } from '@/lib/ui/types';
import type {
  ActivityType,
  AssessmentStatus,
  InteractionStatus,
  SessionStatus,
} from '@/contracts/dto';

type StudentActionFailure =
  | 'account_required'
  | 'scenario_not_found'
  | 'scenario_not_published'
  | 'activity_unavailable'
  | 'insufficient_questions'
  | 'session_not_found'
  | 'result_not_found'
  | 'unit_not_found'
  | 'user_not_found'
  | 'slug_in_use'
  | 'invalid_slug'
  | 'invalid_transition';
type StudentEndReason = NonNullable<SessionStatus['endReason']>;

export interface StudentUiCopy {
  nav: {
    home: string;
    learning: string;
    history: string;
    settings: string;
  };
  common: {
    backToHome: string;
    backToLearning: string;
    backToHistory: string;
    backToUnit: string;
    simulationBadge: string;
    noScore: string;
    openUnit: string;
    viewResult: string;
    unavailableActivity: string;
    notFoundTitle: string;
    notFoundAction: string;
    academicOpenShort: string;
    noCombinedScore: string;
    activityNames: Record<ActivityType, string>;
    interactionStatuses: Record<InteractionStatus, string>;
    assessmentStatuses: Record<AssessmentStatus, string>;
    endReasons: Record<StudentEndReason, string>;
    actionErrors: Record<StudentActionFailure, string>;
  };
  learning: {
    title: string;
    description: string;
    freeSelectionNote: string;
    statsTitle: string;
    statsDescription: string;
    publishedUnitsLabel: string;
    publishedScenariosLabel: string;
    ownAttemptsLabel: string;
    scoredAttemptsLabel: string;
    searchLabel: string;
    searchPlaceholder: string;
    clearSearchLabel: string;
    resetFiltersLabel: string;
    activityFilterLabel: string;
    allActivitiesOption: string;
    unitsHeading: string;
    unitVersionPrefix: string;
    unitIndexLabel: (index: number) => string;
    unitCompletedLabel: string;
    unitInProgressLabel: string;
    unitProgressLabel: (completed: number, total: number) => string;
    continueUnitAction: string;
    reviewUnitAction: string;
    objectivesCount: (count: number) => string;
    moreObjectivesCount: (count: number) => string;
    scenariosCount: (count: number) => string;
    unitScenariosCount: (count: number) => string;
    attemptsSummary: (total: number, scored: number) => string;
    noPublishedScenarios: string;
    emptyTitle: string;
    emptyFilteredDescription: string;
    emptyNoUnitsDescription: string;
    errorTitle: string;
    errorDescription: string;
    loadingLabel: string;
  };
  unitDetail: {
    notFoundTitle: string;
    notFoundDescription: string;
    overviewTitle: string;
    guideTitle: string;
    objectivesTitle: string;
    noObjectives: string;
    materialsTitle: string;
    materialsDescription: string;
    statsTitle: string;
    statsDescription: string;
    attemptsInUnit: string;
    scoredInUnit: string;
    pendingOrWithheld: string;
    failedOrCancelled: string;
    viewHistoryAction: string;
    progressTitle: string;
    progressSummary: (completed: number, total: number) => string;
    progressEmpty: string;
    progressUnavailable: string;
    progressLoading: string;
    latestAttemptLabel: string;
    latestAttemptLoading: string;
    latestAttemptUnavailable: string;
    latestAttemptIncomplete: string;
    latestAttemptStatuses: {
      scored: (score: string) => string;
      assessed: string;
      pending: string;
      processing: string;
      withheld: string;
      assessmentFailed: string;
      finishedNotApplicable: string;
      inProgress: string;
      interrupted: string;
      cancelled: string;
      failed: string;
    };
    latestAttemptHints: {
      pending: string;
      withheld: string;
      assessmentFailed: string;
    };
    viewLatestResultAction: string;
    noAttemptsYet: string;
    historyLoadError: string;
    historyTruncatedNotice: string;
    scenariosTitle: string;
    scenariosDescription: string;
    scenarioBriefLabel: string;
    noScenariosTitle: string;
    noScenariosDescription: string;
    noAvailableModes: string;
    practiceHeading: string;
    activityHints: Record<ActivityType, string>;
    startActivity: Record<ActivityType, string>;
    unavailableDefault: string;
  };
  practice: {
    unavailableTitle: string;
    unavailableScenario: string;
    unavailableActivity: string;
    insufficientQuestions: string;
    returnToUnit: string;
    returnToCatalog: string;
    simulationNoticeTitle: string;
    simulationNoticeBody: string;
    sessionCompletedTitle: string;
    sessionCancelledTitle: string;
    viewSessionRecord: string;
    startNewAttempt: string;
    cancelSessionAction: string;
    cancelConfirmTitle: string;
    cancelConfirmDescription: string;
    cancelConfirmAction: string;
    stayAction: string;
    stateErrorTitle: string;
  };
  conversation: {
    title: string;
    contextTitle: string;
    contextSummaryLabel: string;
    studentRoleLabel: string;
    studentRoleFallback: string;
    initiatorLabel: string;
    initiatorStudent: string;
    initiatorStudentShort: string;
    initiatorGuest: string;
    initiatorGuestShort: string;
    stageTitle: string;
    stageReadyHint: string;
    policyNoteTitle: string;
    policyNoteBody: string;
    objectiveProgressLabels: {
      met: string;
      pending: string;
      unknown: string;
    };
    turnsLabel: string;
    interruptionsLabel: string;
    startAction: string;
    simulateStudentTurn: string;
    simulateGuestTurn: string;
    bargeInAction: string;
    resumeListeningAction: string;
    completeGuestTurnAction: string;
    finishAction: string;
    statusLabels: {
      ready: string;
      listening: string;
      guestSpeaking: string;
      interrupted: string;
      finished: string;
      assessmentPending: string;
      cancelled: string;
    };
    statusDetails: {
      ready: string;
      listening: string;
      guestSpeaking: string;
      interrupted: string;
      finished: string;
      assessmentPending: string;
      cancelled: string;
    };
    pendingResultTitle: string;
    pendingResultBody: string;
    cancelledResultBody: string;
    replay: {
      modeLabel: string;
      guidedLabel: string;
      label: string;
      fileLabel: string;
      missingFile: string;
      playbackError: string;
      listening: string;
      finishedTitle: string;
      complete: string;
      cancelDescription: string;
    };
    detail: {
      subtitle: string;
      objectivesSubtitle: string;
      micCheckTitle: string;
      micCheckAction: string;
      micChecking: string;
      micReady: string;
      micPrompt: string;
      micDenied: string;
      micUnsupported: string;
      latestAttemptTitle: string;
    };
    live: {
      exitLabel: string;
      objectivesButton: (met: number, total: number) => string;
      objectivesListedLabel: string;
      objectivesAwaitingClosingNote: string;
      objectivesSheetTitle: string;
      objectivesSheetDescription: string;
      transcriptLabel: string;
      captionsOn: string;
      captionsOff: string;
      captionsToggleLabel: string;
      captionsEphemeralNote: string;
      captionsWaiting: string;
      speakerYou: string;
      speakerGuest: string;
      muteMic: string;
      unmuteMic: string;
      mutedBadge: string;
      bargeInCompact: string;
      simulateTurnCompact: string;
      endCallAction: string;
      endCallCompact: string;
      connectAudioTitle: string;
      connectAudioAction: string;
      endCallDialogTitle: string;
      endCallDialogDescription: string;
      endCallFinishAction: string;
      endCallCancelAction: string;
      endCallContinueAction: string;
      exitDialogDescription: string;
      reloadDialogTitle: string;
      reloadDialogDescription: string;
      reloadDialogConfirm: string;
      leaveDialogTitle: string;
      leaveDialogDescription: string;
      leaveDialogConfirm: string;
      micUnavailableGuidance: string;
      reconnecting: string;
      connectionLost: string;
    };
    summary: {
      title: string;
      cancelledTitle: string;
      subtitlePending: string;
      subtitleReady: string;
      subtitleCancelled: string;
      durationLabel: string;
      assessmentLabel: string;
      scoreValue: (score: number) => string;
      objectivesLabel: string;
      noObjectivesRecorded: string;
      viewHistoryCta: string;
      practiceAgainAction: string;
      backToUnitAction: string;
    };
  };
  activity: {
    title: string;
    progressLabel: (answered: number) => string;
    policyNoticeTitle: string;
    policyNoticeBody: string;
    startAction: string;
    slotHeading: (position: number) => string;
    slotIdentifierLabel: string;
    audioPromptTitle: string;
    audioPromptDescription: string;
    playAudioAction: string;
    replayAudioAction: string;
    audioPlayedBadge: string;
    audioNotPlayedBadge: string;
    submitAnswerAction: string;
    answerRecordedBadge: string;
    answerPendingBadge: string;
    previousSlot: string;
    nextSlot: string;
    finishAllAction: string;
    finishEarlyAction: string;
    finishEarlyConfirmTitle: string;
    finishEarlyConfirmDescription: (answered: number) => string;
    finishEarlyConfirmAction: string;
    completedAllTitle: string;
    completedAllBody: string;
    completedEarlyTitle: string;
    completedEarlyBody: (answered: number) => string;
    cancelledBody: string;
    summarySteps: {
      submittedTitle: string;
      submittedDetail: (answered: number) => string;
      evaluatingTitle: string;
      evaluatingDetail: string;
      resultTitle: string;
      resultDetail: string;
    };
    introTitle: string;
    introBody: string;
    referenceSentence: string;
    structureTitle: string;
    structureBody: string;
    constraintsTitle: string;
    replayLimitLabel: (limit: number) => string;
    maxDurationLabel: (seconds: number) => string;
    maxSubmissionsLabel: (count: number) => string;
    showQuestionTextLabel: string;
    prerequisiteTitle: string;
    prerequisiteBody: string;
    prerequisiteAction: string;
    questionCategoryLabels: {
      true_false: string;
      short_answer: string;
      sentence_completion: string;
      case_study: string;
    };
    unclassifiedCategoryLabel: string;
    answerTypeLabels: { boolean: string; audio: string };
    playedCountLabel: (count: number) => string;
    trueLabel: string;
    falseLabel: string;
    booleanChoiceLabel: string;
    booleanSubmitAction: string;
    booleanAcceptedBody: string;
    audioAcceptedBody: string;
    startRecordingAction: string;
    stopRecordingAction: string;
    recordedPreviewLabel: string;
    recordAgainAction: string;
    submitAudioAction: string;
    playbackErrorTitle: string;
    playbackErrorBody: string;
    playbackRetryAction: string;
    micErrorTitle: string;
    micErrorBody: string;
    unsupportedFormatBody: string;
    emptyRecordingBody: string;
    uploadErrorBody: string;
    duplicateSubmitBody: string;
    resumeNoticeTitle: string;
    resumeNoticeBody: string;
    recoveryCheckingLabel: string;
    recoveryErrorTitle: string;
    recoveryErrorBody: string;
    recoveryRetryAction: string;
    staleSessionBody: string;
    retryNotAllowedBody: string;
  };
  vocab: {
    title: string;
    progressLabel: (completed: number, total: number) => string;
    policyNoticeTitle: string;
    policyNoticeBody: string;
    startAction: string;
    itemHeading: (position: number, total: number) => string;
    textKindLabels: Record<'word' | 'phrase' | 'sentence', string>;
    referenceLabel: string;
    attemptCounter: (count: number) => string;
    audioPlayAction: string;
    audioPlayedCount: (count: number) => string;
    audioLimitReached: string;
    recordAction: string;
    stopRecordingAction: string;
    submitRecordingAction: string;
    recordAgainAction: string;
    previewLabel: string;
    recordingUnavailable: string;
    recordingFailed: string;
    recordingEmpty: string;
    submissionRetryAction: string;
    technicalFailureTitle: string;
    technicalFailureBody: string;
    insufficientTitle: string;
    insufficientBody: string;
    exhaustedTitle: string;
    exhaustedBody: string;
    retryAvailableTitle: string;
    retryAvailableBody: string;
    retryPromptTitle: string;
    retryPromptBody: string;
    passMarkerTitle: string;
    passMarkerBody: string;
    nextItemAction: string;
    previousItemAction: string;
    finishAction: string;
    completedTitle: string;
    completedBody: string;
    cancelledBody: string;
    structureTitle: string;
    structureItems: readonly [string, string, string];
    rulesSheetTitle: string;
    rulesReplayLimit: (plays: number) => string;
    rulesNoReplayLimit: string;
    itemStatusLabels: {
      passed: string;
      exhausted: string;
      failed: string;
      skipped: string;
      in_progress: string;
      pending: string;
    };
    scoreLabel: string;
    recordingLabel: string;
    sessionSavedTitle: string;
    sessionSavedBody: string;
    exitLabel: string;
    cancelCompactLabel: string;
    summarySteps: {
      submittedTitle: string;
      submittedDetail: (resolved: number, total: number) => string;
      evaluatingTitle: string;
      evaluatingDetail: string;
      resultTitle: string;
      resultDetail: string;
    };
    completedAllBody: string;
    completedEarlyBody: (resolved: number, total: number) => string;
  };
  history: {
    title: string;
    description: string;
    summaryTitle: string;
    summaryDescription: string;
    searchLabel: string;
    searchPlaceholder: string;
    activityFilterLabel: string;
    statusFilterLabel: string;
    unitFilterLabel: string;
    allOption: string;
    statusOptions: {
      all: string;
      completed: string;
      pending: string;
      withheld: string;
      failed: string;
      cancelled: string;
    };
    tableCaption: string;
    columns: {
      activity: string;
      scenario: string;
      date: string;
      interaction: string;
      assessment: string;
      score: string;
      action: string;
    };
    emptyTitle: string;
    emptyFilteredDescription: string;
    emptyNoSessionsDescription: string;
    browseUnitsAction: string;
    totalLabel: string;
    scoredLabel: string;
    pendingLabel: string;
    failedOrCancelledLabel: string;
    inProgressLabel: string;
    compositionTitle: string;
    compositionAriaLabel: string;
    viewAction: string;
  };
  resultDetail: {
    notFoundTitle: string;
    notFoundDescription: string;
    titleFallback: string;
    contextTitle: string;
    activityLabel: string;
    unitLabel: string;
    scenarioLabel: string;
    interactionLabel: string;
    assessmentLabel: string;
    endReasonLabel: string;
    endReasonPending: string;
    startedAtLabel: string;
    endedAtLabel: string;
    sessionRefLabel: string;
    versionsTitle: string;
    unitVersionLabel: string;
    scenarioVersionLabel: string;
    configVersionLabel: string;
    provenanceLabel: string;
    assessmentTitle: string;
    scoreLabel: string;
    zeroScoreNote: string;
    meanLabel: string;
    cefrLabel: string;
    assessedAtLabel: string;
    feedbackTitle: string;
    feedbackUnavailable: string;
    assessmentUnavailableHint: string;
    unresolvedMetric: string;
    createdNotice: string;
    inProgressNotice: string;
    continuePracticeAction: string;
    withheldNotice: string;
    pendingNotice: string;
    failedNotice: string;
    failedNextStep: string;
    cancelledNotice: string;
    notApplicableNotice: string;
    dimensionsTitle: string;
    dimensionsEmpty: string;
    questionsTitle: string;
    questionSlotLabel: (position: number) => string;
    questionTextHidden: string;
    submissionAccepted: string;
    comprehensionLabels: Record<'correct' | 'incorrect', string>;
    mixedAnswerNotice: string;
    comprehensionSeparateNote: string;
    vocabTitle: string;
    vocabStatusLabels: Record<
      'pending' | 'in_progress' | 'passed' | 'exhausted' | 'failed' | 'skipped',
      string
    >;
    speechEvidenceTitle: string;
    speechStatusLabels: Record<string, string>;
    openUnitAction: string;
    durationLabel: string;
    scoreScaleSuffix: string;
    strongestCriterion: string;
    focusCriterion: string;
    radarChartLabel: string;
    speechAverageTitle: string;
    speechSegmentsTitle: string;
    speechSegmentLabel: (index: number) => string;
    showAllSegments: (count: number) => string;
    showFewerSegments: string;
    accuracyLabel: string;
    fluencyLabel: string;
    completenessLabel: string;
    pronunciationLabel: string;
    prosodyLabel: string;
  };
  settings: {
    title: string;
    description: string;
    profileTitle: string;
    profileDescription: string;
    nameLabel: string;
    emailLabel: string;
    roleLabel: string;
    createdLabel: string;
    displayNameField: string;
    displayNameRequired: string;
    displayNameTooShort: string;
    saveProfileAction: string;
    resetProfileAction: string;
    profileSavedFeedback: string;
    profileSaveError: string;
    staleProfileError: string;
    languageTitle: string;
    languageDescription: string;
    currentLocaleLabel: string;
    englishOption: string;
    indonesianOption: string;
    localePolicyNote: string;
    localeSavedFeedback: string;
    localeSaveError: string;
    audioPrivacyTitle: string;
    audioPrivacyDescription: string;
    audioPrivacyBody: string;
    audioPrivacyDetail: string;
    securityTitle: string;
    securityDescription: string;
    authMethodLabel: string;
    changePasswordTitle: string;
    changePasswordDescription: string;
    currentPasswordLabel: string;
    newPasswordLabel: string;
    confirmPasswordLabel: string;
    currentPasswordRequired: string;
    newPasswordMinLength: string;
    newPasswordSameAsCurrent: string;
    confirmPasswordMismatch: string;
    changePasswordAction: string;
    passwordChangedFeedback: string;
    passwordChangeInvalidCurrent: string;
    passwordChangeError: string;
    passwordResetLabel: string;
    passwordResetDescription: string;
    passwordResetAction: string;
    signOutTitle: string;
    signOutDescription: string;
    signOutAction: string;
    signOutError: string;
  };
}

const STUDENT_UI_COPY: Record<UiLocale, StudentUiCopy> = {
  en: {
    nav: {
      home: 'Home',
      learning: 'Learning',
      history: 'History',
      settings: 'Settings',
    },
    common: {
      backToHome: 'Back to home',
      backToLearning: 'Back to learning catalog',
      backToHistory: 'Back to history',
      backToUnit: 'Back to unit',
      simulationBadge: 'Practice',
      noScore: 'No score recorded',
      openUnit: 'Open unit',
      viewResult: 'View result',
      unavailableActivity: 'Unavailable',
      notFoundTitle: 'Content not found',
      notFoundAction: 'Return to learning catalog',
      academicOpenShort: 'Not available',
      noCombinedScore:
        'Meet the Guest, Catch the Point, and Language Boost remain independent. No combined score is computed.',
      activityNames: {
        conversation: 'Meet the Guest',
        activity: 'Catch the Point',
        vocab_focus: 'Language Boost',
      },
      interactionStatuses: {
        created: 'Created',
        active: 'Active',
        interrupted: 'Interrupted',
        finished: 'Finished',
        failed: 'Failed',
        cancelled: 'Cancelled',
      },
      assessmentStatuses: {
        pending: 'Assessment pending',
        processing: 'Assessing',
        completed: 'Assessed',
        withheld: 'Withheld (NE)',
        failed: 'Assessment failed',
        not_applicable: 'Not scored',
      },
      endReasons: {
        manual_finish: 'Ended manually',
        objectives_met: 'Objectives met',
        inactivity: 'Inactivity',
        duration_limit: 'Duration limit',
        all_answers: 'All 5 answers submitted',
        vocab_policy: 'Vocab session finished',
        cancelled: 'Cancelled by student',
        technical_failure: 'Technical failure',
      },
      actionErrors: {
        account_required: 'An active student session is required.',
        scenario_not_found: 'The requested scenario could not be found.',
        scenario_not_published:
          'This scenario is not published for student practice.',
        activity_unavailable:
          'This activity is not enabled for the selected scenario.',
        insufficient_questions:
          'Catch the Point does not have five eligible bank questions.',
        session_not_found: 'The requested practice session was not found.',
        result_not_found: 'No assessment record exists for this session.',
        unit_not_found: 'The requested learning unit was not found.',
        user_not_found: 'Student profile was not found.',
        slug_in_use: 'Identifier already exists.',
        invalid_slug: 'Invalid identifier.',
        invalid_transition:
          'This practice transition is not allowed in the current state.',
      },
    },
    learning: {
      title: 'Learning Catalog',
      description:
        'Browse published Beyond the Menu hospitality units and select any available speaking activity.',
      freeSelectionNote:
        'All published units and available activities can be opened in any order without prerequisites.',
      statsTitle: 'Your learning overview',
      statsDescription:
        'Session counts across published units in this browser session.',
      publishedUnitsLabel: 'Published units',
      publishedScenariosLabel: 'Available scenarios',
      ownAttemptsLabel: 'Your attempts',
      scoredAttemptsLabel: 'Scored attempts',
      searchLabel: 'Search units',
      searchPlaceholder: 'Search units or objectives...',
      clearSearchLabel: 'Clear search',
      resetFiltersLabel: 'Reset filters',
      activityFilterLabel: 'Available activity',
      allActivitiesOption: 'All activities',
      unitsHeading: 'Available units',
      unitVersionPrefix: 'Version',
      unitIndexLabel: (index) => `Unit ${String(index).padStart(2, '0')}`,
      unitCompletedLabel: 'Completed',
      unitInProgressLabel: 'In progress',
      unitProgressLabel: (completed, total) =>
        `${completed} / ${total} ${total === 1 ? 'activity' : 'activities'} completed`,
      continueUnitAction: 'Continue',
      reviewUnitAction: 'Review',
      objectivesCount: (count) =>
        `${count} ${count === 1 ? 'objective' : 'objectives'}`,
      moreObjectivesCount: (count) => `+${count} more`,
      scenariosCount: (count) =>
        `${count} published ${count === 1 ? 'scenario' : 'scenarios'}`,
      unitScenariosCount: (count) =>
        `${count} ${count === 1 ? 'scenario' : 'scenarios'}`,
      attemptsSummary: (total, scored) => {
        if (total === 0) return 'Not practiced yet';
        const attemptsText = `${total} ${total === 1 ? 'attempt' : 'attempts'}`;
        return scored > 0 ? `${attemptsText} (${scored} scored)` : attemptsText;
      },
      noPublishedScenarios: 'No published scenarios yet',
      emptyTitle: 'No matching learning units',
      emptyFilteredDescription:
        'No published units matched your current search or activity filter. Reset filters to view all published units.',
      emptyNoUnitsDescription:
        'No units are currently published for student access.',
      errorTitle: 'Unable to load learning catalog',
      errorDescription:
        'Your learning data is currently unavailable. Try reloading the page.',
      loadingLabel: 'Loading learning units...',
    },
    unitDetail: {
      notFoundTitle: 'Unit not found or unavailable',
      notFoundDescription:
        'This learning unit does not exist or is not published for student access.',
      overviewTitle: 'Unit overview',
      guideTitle: 'Unit briefing & study notes',
      objectivesTitle: 'Learning objectives',
      noObjectives: 'No learning objectives have been listed for this unit.',
      materialsTitle: 'Study materials',
      materialsDescription:
        'Read the hospitality reference material before starting a scenario practice.',
      statsTitle: 'Your progress in this unit',
      statsDescription:
        'Counts of your own attempts for this unit. Non-scored attempts stay separate from numeric zero.',
      attemptsInUnit: 'Attempts in unit',
      scoredInUnit: 'Scored attempts',
      pendingOrWithheld: 'Pending / withheld',
      failedOrCancelled: 'Failed / cancelled',
      viewHistoryAction: 'View attempt history',
      progressTitle: 'Available activity progress',
      progressSummary: (completed, total) =>
        `${completed} of ${total} available ${total === 1 ? 'activity' : 'activities'} completed`,
      progressEmpty: 'No available activities in this unit',
      progressUnavailable: 'Progress unavailable',
      progressLoading: 'Loading progress...',
      latestAttemptLabel: 'Latest attempt',
      latestAttemptLoading: 'Loading latest attempt...',
      latestAttemptUnavailable: 'Latest attempt unavailable',
      latestAttemptIncomplete: 'Attempt history limited',
      latestAttemptStatuses: {
        scored: (score) => `Scored · ${score}`,
        assessed: 'Assessed',
        pending: 'Pending score',
        processing: 'Scoring...',
        withheld: 'Not evaluated',
        assessmentFailed: 'Evaluation failed',
        finishedNotApplicable: 'Completed (ungraded)',
        inProgress: 'In progress',
        interrupted: 'Interrupted',
        cancelled: 'Cancelled',
        failed: 'Failed',
      },
      latestAttemptHints: {
        pending: 'Practice finished; score is being prepared.',
        withheld: 'Not enough response evidence to calculate a score.',
        assessmentFailed: 'Could not complete evaluation for this attempt.',
      },
      viewLatestResultAction: 'View result',
      noAttemptsYet: 'No attempts yet',
      historyLoadError: 'Your attempt history could not be loaded.',
      historyTruncatedNotice:
        'Your attempt history summary is limited. Some latest-attempt details may be unavailable.',
      scenariosTitle: 'Scenarios and practice activities',
      scenariosDescription:
        'Choose a scenario below and open any available practice mode in any order.',
      scenarioBriefLabel: 'Scenario brief',
      noScenariosTitle: 'No published scenarios in this unit yet',
      noScenariosDescription:
        'Published scenarios will appear here once your lecturer enables and publishes them.',
      noAvailableModes:
        'No practice modes are currently available in this scenario.',
      practiceHeading: 'Practice modes',
      activityHints: {
        conversation: 'Practice a guided roleplay dialogue with the AI guest.',
        activity: 'Complete 5 structured hospitality response questions.',
        vocab_focus: 'Practice key hospitality phrases and pronunciation.',
      },
      startActivity: {
        conversation: 'Open Meet the Guest',
        activity: 'Open Catch the Point',
        vocab_focus: 'Open Language Boost',
      },
      unavailableDefault:
        'This activity is not configured or is currently disabled.',
    },
    practice: {
      unavailableTitle: 'Practice unavailable',
      unavailableScenario:
        'This scenario does not exist, does not belong to the selected unit, or is not published for students.',
      unavailableActivity:
        'This activity is disabled or has no configured content for this scenario.',
      insufficientQuestions:
        'Catch the Point requires exactly five distinct eligible questions. No replacement questions are generated.',
      returnToUnit: 'Return to unit',
      returnToCatalog: 'Browse learning catalog',
      simulationNoticeTitle: 'Practice session',
      simulationNoticeBody:
        'Your responses are recorded for this session and used to prepare the assessment.',
      sessionCompletedTitle: 'Practice session recorded',
      sessionCancelledTitle: 'Practice session cancelled',
      viewSessionRecord: 'View session in history',
      startNewAttempt: 'Start another attempt',
      cancelSessionAction: 'Cancel session',
      cancelConfirmTitle: 'Cancel active practice session?',
      cancelConfirmDescription:
        'Cancelling ends this attempt immediately with Cancelled status and no academic score.',
      cancelConfirmAction: 'Confirm cancel',
      stayAction: 'Keep practicing',
      stateErrorTitle: 'Unable to update session state',
    },
    conversation: {
      title: 'Meet the Guest',
      contextTitle: 'Scenario brief and open rules',
      contextSummaryLabel: 'Scenario context',
      studentRoleLabel: 'Your role',
      studentRoleFallback: 'Hospitality staff (per scenario context)',
      initiatorLabel: 'Turn starter',
      initiatorStudent: 'Student initiates or responds first',
      initiatorStudentShort: 'I speak first',
      initiatorGuest: 'Virtual Guest initiates turn',
      initiatorGuestShort: 'Guest speaks first',
      stageTitle: 'Conversation stage',
      stageReadyHint: 'Choose who opens the dialogue, then start when ready.',
      policyNoteTitle: 'Session guidelines',
      policyNoteBody:
        'Answer the guest naturally and stay within the scenario details.',
      objectiveProgressLabels: {
        met: 'Met',
        pending: 'In progress',
        unknown: 'Unverified',
      },
      turnsLabel: 'Turns',
      interruptionsLabel: 'Barge-in events',
      startAction: 'Start conversation',
      simulateStudentTurn: 'Student turn',
      simulateGuestTurn: 'Guest reply',
      bargeInAction: 'Interrupt Guest (barge-in)',
      resumeListeningAction: 'Resume listening',
      completeGuestTurnAction: 'Finish Guest turn',
      finishAction: 'Finish conversation',
      statusLabels: {
        ready: 'Ready to start',
        listening: 'Listening for student',
        guestSpeaking: 'Virtual Guest speaking',
        interrupted: 'Guest interrupted (barge-in)',
        finished: 'Session finished',
        assessmentPending: 'Assessment pending',
        cancelled: 'Session cancelled',
      },
      statusDetails: {
        ready:
          'Start the conversation to step through student turns, guest replies, barge-in, and session completion.',
        listening:
          'Your microphone is active. Speak your turn, wait for the guest reply, or finish the conversation.',
        guestSpeaking:
          'The Virtual Guest is speaking. You may interrupt (barge-in) or complete the turn.',
        interrupted:
          'Barge-in stopped the previous guest playback immediately. Resume speaking or finish the session.',
        finished: 'The conversation session ended.',
        assessmentPending:
          'Your session has been saved. The assessment is being prepared and will appear in your history.',
        cancelled:
          'Session ended as Cancelled. Cancelled sessions are never scored as zero.',
      },
      pendingResultTitle: 'Post-session assessment pending',
      pendingResultBody:
        'Assessment runs after the session ends. The score will appear in your history once evaluation is complete.',
      cancelledResultBody:
        'This attempt was cancelled before completion. It appears in your history with Not scored status.',
      replay: {
        modeLabel: 'Conversation mode',
        guidedLabel: 'Guided practice',
        label: 'Audio clip',
        fileLabel: 'Guest audio clip (WAV)',
        missingFile: 'Choose a WAV clip to start the audio preview.',
        playbackError:
          'This clip could not be played. Choose a valid WAV file.',
        listening: 'Use the Student turn to play the guest clip.',
        finishedTitle: 'Audio preview finished',
        complete: 'The clip plays locally without assessment or history.',
        cancelDescription: 'Stop this playback and end the preview?',
      },
      detail: {
        subtitle: 'Prepare your role and audio before entering the live call.',
        objectivesSubtitle:
          'Cover these points naturally during your conversation.',
        micCheckTitle: 'Audio readiness',
        micCheckAction: 'Test microphone',
        micChecking: 'Checking microphone...',
        micReady: 'Microphone is ready for live conversation.',
        micPrompt:
          'Browser permission will be requested when you start, or test now.',
        micDenied:
          'Microphone permission is blocked. Allow microphone access in your browser settings, then check again.',
        micUnsupported:
          'Microphone capture is unavailable here. Use a supported browser and a device with a microphone.',
        latestAttemptTitle: 'Previous attempt',
      },
      live: {
        exitLabel: 'Exit',
        objectivesButton: (met, total) => `${met}/${total} Objectives`,
        objectivesListedLabel: 'Listed objectives',
        objectivesAwaitingClosingNote:
          'All listed objectives are met. Session completion is still pending.',
        objectivesSheetTitle: 'Scenario brief & objectives',
        objectivesSheetDescription:
          'Review your role and target points without leaving the call.',
        transcriptLabel: 'Transcript',
        captionsOn: 'Captions on',
        captionsOff: 'Captions',
        captionsToggleLabel: 'Toggle live captions',
        captionsEphemeralNote: 'Temporary on-screen captions only (not saved).',
        captionsWaiting: 'Spoken lines will appear here temporarily...',
        speakerYou: 'You',
        speakerGuest: 'Guest',
        muteMic: 'Mute',
        unmuteMic: 'Unmute',
        mutedBadge: 'Mic muted',
        bargeInCompact: 'Interrupt',
        simulateTurnCompact: 'Your turn',
        endCallAction: 'End call',
        endCallCompact: 'End',
        connectAudioTitle: 'Ready to connect audio',
        connectAudioAction: 'Connect live session',
        endCallDialogTitle: 'End this conversation?',
        endCallDialogDescription:
          'Finish to save and score this session, or cancel without scoring.',
        endCallFinishAction: 'Finish conversation',
        endCallCancelAction: 'Cancel session',
        endCallContinueAction: 'Continue talking',
        exitDialogDescription:
          'Leaving now ends this active session without scoring.',
        reloadDialogTitle: 'Reload this page?',
        reloadDialogDescription:
          'Reloading will end this active conversation session without scoring.',
        reloadDialogConfirm: 'Reload page',
        leaveDialogTitle: 'Leave this page?',
        leaveDialogDescription:
          'Leaving will end this active conversation session without scoring.',
        leaveDialogConfirm: 'Leave page',
        micUnavailableGuidance:
          'Your microphone is unavailable. Allow microphone access for this site in your browser, then try again.',
        reconnecting: 'Reconnecting…',
        connectionLost: 'Connection lost',
      },
      summary: {
        title: 'Session summary',
        cancelledTitle: 'Session cancelled',
        subtitlePending:
          'Your conversation has ended. Final assessment is being prepared.',
        subtitleReady:
          'Review your session outcome below before opening full details in History.',
        subtitleCancelled:
          'This attempt was cancelled before completion and will not be scored.',
        durationLabel: 'Duration',
        assessmentLabel: 'Assessment',
        scoreValue: (score) => `${score} / 100`,
        objectivesLabel: 'Objectives progress',
        noObjectivesRecorded:
          'Objective tracking updates appear after real-time evaluation.',
        viewHistoryCta: 'View session in history',
        practiceAgainAction: 'Practice again',
        backToUnitAction: 'Back to unit',
      },
    },
    activity: {
      title: 'Catch the Point',
      progressLabel: (answered) => `${answered} / 5 answered`,
      policyNoticeTitle: 'Session guidelines',
      policyNoticeBody:
        'Each session contains exactly five unique bank questions. Listen to the audio prompt and respond clearly.',
      startAction: 'Start Catch the Point',
      slotHeading: (position) => `Question ${position} of 5`,
      slotIdentifierLabel: 'Selected question ID',
      audioPromptTitle: 'Question audio',
      audioPromptDescription:
        'Listen to the question audio, then respond when you are ready.',
      playAudioAction: 'Play question audio',
      replayAudioAction: 'Replay',
      audioPlayedBadge: 'Audio played',
      audioNotPlayedBadge: 'Audio not played',
      submitAnswerAction: 'Record answer',
      answerRecordedBadge: 'Response recorded',
      answerPendingBadge: 'Awaiting response',
      previousSlot: 'Previous question',
      nextSlot: 'Next question',
      finishAllAction: 'Submit all 5 answers',
      finishEarlyAction: 'End session early',
      finishEarlyConfirmTitle: 'End Catch the Point before all 5 answers?',
      finishEarlyConfirmDescription: (answered) =>
        `You have recorded ${answered} of 5 answers. Ending now records an early manual finish instead of a complete 5-question submission.`,
      finishEarlyConfirmAction: 'End session early',
      completedAllTitle: 'All 5 responses recorded',
      completedAllBody:
        'Your responses were submitted. The final assessment will appear once evaluation is complete.',
      completedEarlyTitle: 'Activity ended early (manual finish)',
      completedEarlyBody: (answered) =>
        `Session ended manually with ${answered} of 5 responses recorded. It is kept distinct from a complete 5-answer attempt.`,
      cancelledBody:
        'Activity cancelled by student. No responses are evaluated.',
      summarySteps: {
        submittedTitle: 'Answers submitted',
        submittedDetail: (answered) =>
          `${answered} of 5 responses saved for this attempt.`,
        evaluatingTitle: 'Post-session evaluation',
        evaluatingDetail: 'Scoring runs after the session ends.',
        resultTitle: 'Score in history',
        resultDetail: 'View the final result once evaluation finishes.',
      },
      introTitle: 'Catch the Point',
      introBody:
        'Answer five questions based on the reference scenario. Read the scenario details before you start.',
      referenceSentence:
        'Answer the following questions based on the reference scenario.',
      structureTitle: 'Five-question structure',
      structureBody:
        'This session selects exactly five unique eligible questions. Each question has its own category and answer mode.',
      constraintsTitle: 'Session constraints',
      replayLimitLabel: (limit) => `Question replays allowed: ${limit}`,
      maxDurationLabel: (seconds) => `Maximum answer duration: ${seconds} s`,
      maxSubmissionsLabel: (count) => `Answer submissions allowed: ${count}`,
      showQuestionTextLabel: 'Question text is shown for this session',
      prerequisiteTitle: 'Meet the Guest required first',
      prerequisiteBody:
        'This categorized Catch the Point session requires a completed Meet the Guest session for this scenario. Complete it, then return here to start.',
      prerequisiteAction: 'Open Meet the Guest',
      questionCategoryLabels: {
        true_false: 'True/False',
        short_answer: 'Short Answer',
        sentence_completion: 'Sentence Completion',
        case_study: 'Case Study',
      },
      unclassifiedCategoryLabel: 'Unclassified',
      answerTypeLabels: {
        boolean: 'True/False choice',
        audio: 'Spoken response',
      },
      playedCountLabel: (count) => `Plays: ${count}`,
      trueLabel: 'True',
      falseLabel: 'False',
      booleanChoiceLabel: 'Select your answer',
      booleanSubmitAction: 'Submit answer',
      booleanAcceptedBody: 'Your choice was recorded for this question.',
      audioAcceptedBody: 'Your spoken response was recorded for this question.',
      startRecordingAction: 'Start recording',
      stopRecordingAction: 'Stop recording',
      recordedPreviewLabel: 'Recorded answer preview',
      recordAgainAction: 'Record again',
      submitAudioAction: 'Submit answer',
      playbackErrorTitle: 'Audio playback failed',
      playbackErrorBody:
        'The question audio could not play. Try playing it again using the replay button.',
      playbackRetryAction: 'Retry playback',
      micErrorTitle: 'Microphone unavailable',
      micErrorBody:
        'Microphone permission was denied or no recording device is available. Check your browser permissions and try again.',
      unsupportedFormatBody:
        'The recorded audio format is not supported. Record again with an available microphone.',
      emptyRecordingBody:
        'No audio was recorded. Start recording and speak before stopping.',
      uploadErrorBody:
        'The answer could not be uploaded. Check your connection and submit again.',
      duplicateSubmitBody:
        'A submission is already in progress. Wait for it to finish.',
      resumeNoticeTitle: 'Session resumed',
      resumeNoticeBody:
        'Your existing practice session was restored. Continue from the current question.',
      recoveryCheckingLabel: 'Checking for an existing activity attempt...',
      recoveryErrorTitle: 'Unable to restore your session',
      recoveryErrorBody:
        'An existing attempt could not be checked because of a network problem. Your session reference was kept. Retry before starting a new attempt.',
      recoveryRetryAction: 'Retry recovery',
      staleSessionBody:
        'Session state changed. Latest progress was loaded; review it before submitting again.',
      retryNotAllowedBody:
        'Maximum answer submissions reached for this question.',
    },
    vocab: {
      title: 'Language Boost',
      progressLabel: (completed, total) => `${completed} / ${total} items`,
      policyNoticeTitle: 'Session guidelines',
      policyNoticeBody:
        'Read each reference item clearly and follow the prompt to continue.',
      startAction: 'Start Language Boost',
      itemHeading: (position, total) => `Item ${position} of ${total}`,
      textKindLabels: {
        word: 'Word',
        phrase: 'Phrase',
        sentence: 'Sentence',
      },
      referenceLabel: 'Reference text',
      attemptCounter: (count) => `Academic attempts used: ${count}`,
      audioPlayAction: 'Play reference pronunciation',
      audioPlayedCount: (count) => `Reference plays: ${count}`,
      audioLimitReached:
        'The configured reference playback allowance for this item is exhausted.',
      recordAction: 'Record pronunciation',
      stopRecordingAction: 'Stop recording',
      submitRecordingAction: 'Submit pronunciation',
      recordAgainAction: 'Record again',
      previewLabel: 'Recording preview',
      recordingUnavailable:
        'Microphone access is unavailable or was denied. Allow microphone access and try again.',
      recordingFailed:
        'The recording could not be prepared as supported audio. Please record again.',
      recordingEmpty: 'No audio was captured. Please record again.',
      submissionRetryAction: 'Retry pronunciation submission',
      technicalFailureTitle: 'Temporary assessment failure',
      technicalFailureBody:
        'The pronunciation service failed technically. This did not consume an academic attempt; you can submit again.',
      insufficientTitle: 'Additional speech evidence needed',
      insufficientBody:
        'The recording did not contain enough clear speech to assess pronunciation. Please record again.',
      exhaustedTitle: 'Academic attempts exhausted',
      exhaustedBody:
        'The final valid attempt was below the configured threshold. This item is exhausted and is not marked as passed.',
      retryAvailableTitle: 'Another attempt is available',
      retryAvailableBody:
        'This attempt did not meet the configured threshold. Record another pronunciation attempt if attempts remain.',
      retryPromptTitle: 'Retry needed',
      retryPromptBody: 'This reading needs another attempt before you move on.',
      passMarkerTitle: 'Reading passed',
      passMarkerBody:
        'This reading met the configured threshold and the item is resolved.',
      nextItemAction: 'Next item',
      previousItemAction: 'Previous item',
      finishAction: 'Finish Language Boost',
      completedTitle: 'Language Boost finished',
      completedBody:
        'Your session has been saved. The assessment will appear once scoring is complete.',
      cancelledBody:
        'Language Boost cancelled by student. No score is recorded.',
      structureTitle: 'How it works',
      structureItems: [
        'Listen to the reference audio when available, then read the English phrase clearly.',
        'Record your pronunciation, preview it, and submit for assessment.',
        'Retry items when attempts remain, then finish once every item is resolved.',
      ],
      rulesSheetTitle: 'Context & rules',
      rulesReplayLimit: (plays) => `Reference plays allowed per item: ${plays}`,
      rulesNoReplayLimit:
        'Reference audio can be replayed without a fixed limit.',
      itemStatusLabels: {
        passed: 'Passed',
        exhausted: 'Attempts exhausted',
        failed: 'Failed',
        skipped: 'Skipped',
        in_progress: 'In progress',
        pending: 'Not attempted',
      },
      scoreLabel: 'Score',
      recordingLabel: 'Recording',
      sessionSavedTitle: 'Progress saved',
      sessionSavedBody:
        'Your Language Boost session is saved. You can resume where you left off.',
      exitLabel: 'Leave',
      cancelCompactLabel: 'Cancel',
      summarySteps: {
        submittedTitle: 'Pronunciation submitted',
        submittedDetail: (resolved, total) =>
          `${resolved} of ${total} items resolved.`,
        evaluatingTitle: 'Evaluating assessment',
        evaluatingDetail: 'Your pronunciation results are being finalized.',
        resultTitle: 'Results ready',
        resultDetail: 'Open Learning History to review your detailed feedback.',
      },
      completedAllBody:
        'All items have been resolved and saved. Your assessment will appear once scoring is complete.',
      completedEarlyBody: (resolved, total) =>
        `${resolved} of ${total} items were resolved before this session ended.`,
    },
    history: {
      title: 'Learning History',
      description:
        'Review your practice attempts across Meet the Guest, Catch the Point, and Language Boost.',
      summaryTitle: 'Session summary',
      summaryDescription: 'Each activity type is counted separately.',
      searchLabel: 'Search sessions',
      searchPlaceholder: 'Search by scenario or unit...',
      activityFilterLabel: 'Activity type',
      statusFilterLabel: 'Outcome status',
      unitFilterLabel: 'Learning unit',
      allOption: 'All',
      statusOptions: {
        all: 'All statuses',
        completed: 'Assessed (completed)',
        pending: 'Pending / processing',
        withheld: 'Withheld (NE)',
        failed: 'Failed',
        cancelled: 'Cancelled / not scored',
      },
      tableCaption: 'Student practice session history',
      columns: {
        activity: 'Activity',
        scenario: 'Scenario & Unit',
        date: 'Date',
        interaction: 'Interaction',
        assessment: 'Assessment',
        score: 'Score',
        action: 'Action',
      },
      emptyTitle: 'No matching practice sessions',
      emptyFilteredDescription:
        'No sessions matched your active filters. Reset filters to view your full history.',
      emptyNoSessionsDescription:
        'No practice attempts exist yet. Open the learning catalog to start practicing.',
      browseUnitsAction: 'Browse learning catalog',
      totalLabel: 'Matching sessions',
      scoredLabel: 'Scored',
      pendingLabel: 'Pending / withheld',
      failedOrCancelledLabel: 'Failed / cancelled',
      inProgressLabel: 'In progress',
      compositionTitle: 'Outcome breakdown',
      compositionAriaLabel: 'Session outcome breakdown chart',
      viewAction: 'View',
    },
    resultDetail: {
      notFoundTitle: 'Session or result not found',
      notFoundDescription:
        'This session record does not exist or does not belong to your student profile.',
      titleFallback: 'Practice Session Result',
      contextTitle: 'Session details',
      activityLabel: 'Activity type',
      unitLabel: 'Unit',
      scenarioLabel: 'Scenario',
      interactionLabel: 'Interaction status',
      assessmentLabel: 'Assessment status',
      endReasonLabel: 'End reason',
      endReasonPending: 'Not ended yet',
      startedAtLabel: 'Started at',
      endedAtLabel: 'Ended at',
      sessionRefLabel: 'Canonical reference',
      versionsTitle: 'Session version info',
      unitVersionLabel: 'Unit version',
      scenarioVersionLabel: 'Scenario version',
      configVersionLabel: 'Config version',
      provenanceLabel: 'Rubric and AI version',
      assessmentTitle: 'Assessment outcome',
      scoreLabel: 'Activity score',
      zeroScoreNote:
        'Numeric 0 is an assessed result and remains distinct from withheld, pending, or failed outcomes.',
      meanLabel: 'Weighted mean',
      cefrLabel: 'CEFR estimate',
      assessedAtLabel: 'Assessed at',
      feedbackTitle: 'Written feedback',
      feedbackUnavailable: 'No written feedback is available for this attempt.',
      assessmentUnavailableHint:
        'Feedback and rubric details will appear here once this session is completed and assessed.',
      unresolvedMetric: 'Not available',
      createdNotice:
        'This session has been created and has not been completed yet. Open the practice activity to continue.',
      inProgressNotice:
        'This practice session is still in progress. Your results will be prepared after you finish.',
      continuePracticeAction: 'Continue practice',
      withheldNotice:
        'Assessment is withheld because there is not enough evidence for a reliable score.',
      pendingNotice:
        'Assessment is pending or still processing. No score has been computed.',
      failedNotice:
        'This attempt encountered a technical or assessment failure. Technical failures are kept separate from numeric zero scores.',
      failedNextStep:
        'You can start a new practice attempt. Existing assessment rules are unchanged.',
      cancelledNotice:
        'This session was cancelled before completion and is not academically scored.',
      notApplicableNotice:
        'This activity does not apply an academic score to this session. No numeric score is assigned.',
      dimensionsTitle: 'Rubric criterion breakdown',
      dimensionsEmpty:
        'No criterion-level breakdown is available for this attempt.',
      questionsTitle: 'Catch the Point question slots',
      questionSlotLabel: (position) => `Slot ${position}`,
      questionTextHidden: 'Question text is not displayed for this attempt',
      submissionAccepted: 'Accepted response',
      comprehensionLabels: { correct: 'Correct', incorrect: 'Incorrect' },
      mixedAnswerNotice:
        'Catch the Point shows results per question. This session has no final score.',
      comprehensionSeparateNote:
        'True/False checks conversation comprehension separately and does not affect the CEFR speaking score.',
      vocabTitle: 'Language Boost reference items',
      vocabStatusLabels: {
        pending: 'Pending',
        in_progress: 'In progress',
        passed: 'Passed',
        exhausted: 'Exhausted',
        failed: 'Failed',
        skipped: 'Skipped',
      },
      speechEvidenceTitle: 'Speech analysis',
      speechStatusLabels: {
        completed: 'Completed',
        pending: 'Pending',
        processing: 'Processing',
        failed: 'Failed',
        unavailable: 'Unavailable',
        skipped: 'Skipped',
      },
      openUnitAction: 'Open unit',
      durationLabel: 'Duration',
      scoreScaleSuffix: '/ 100',
      strongestCriterion: 'Strongest',
      focusCriterion: 'Focus area',
      radarChartLabel: 'Rubric criterion radar chart',
      speechAverageTitle: 'Average across segments',
      speechSegmentsTitle: 'Per-segment breakdown',
      speechSegmentLabel: (index) => `Segment #${index}`,
      showAllSegments: (count) => `Show all ${count} segments`,
      showFewerSegments: 'Show fewer',
      accuracyLabel: 'Accuracy',
      fluencyLabel: 'Fluency',
      completenessLabel: 'Completeness',
      pronunciationLabel: 'Pronunciation',
      prosodyLabel: 'Prosody',
    },
    settings: {
      title: 'Account Settings',
      description:
        'Manage your profile, interface language, and account security.',
      profileTitle: 'My profile',
      profileDescription: 'Your student account details and display name.',
      nameLabel: 'Full name',
      emailLabel: 'Email address',
      roleLabel: 'Account role',
      createdLabel: 'Member since',
      displayNameField: 'Display name',
      displayNameRequired: 'Display name is required.',
      displayNameTooShort: 'Display name must be at least 2 characters.',
      saveProfileAction: 'Save name',
      resetProfileAction: 'Reset',
      profileSavedFeedback: 'Display name updated.',
      profileSaveError: 'Unable to update your profile right now.',
      staleProfileError:
        'Your profile was updated elsewhere. The latest state has been loaded, please submit again.',
      languageTitle: 'Interface language',
      languageDescription:
        'Choose your preferred language for menus and labels. Hospitality practice content stays in English.',
      currentLocaleLabel: 'Current interface language',
      englishOption: 'English (EN)',
      indonesianOption: 'Bahasa Indonesia (ID)',
      localePolicyNote:
        'Your language preference is saved to your profile for future sessions.',
      localeSavedFeedback: 'Language preference saved.',
      localeSaveError: 'Unable to save language preference.',
      audioPrivacyTitle: 'Practice audio and privacy',
      audioPrivacyDescription:
        'How voice audio is handled during speaking practice.',
      audioPrivacyBody:
        'Your voice is processed only to run speaking practice and session feedback.',
      audioPrivacyDetail:
        'Voice recordings are not stored permanently on your student account.',
      securityTitle: 'Security and password',
      securityDescription:
        'Update your password or sign out from your current session.',
      authMethodLabel: 'Sign-in method',
      changePasswordTitle: 'Change password',
      changePasswordDescription:
        'Enter your current password to set a new password (minimum 8 characters).',
      currentPasswordLabel: 'Current password',
      newPasswordLabel: 'New password',
      confirmPasswordLabel: 'Confirm new password',
      currentPasswordRequired: 'Current password is required.',
      newPasswordMinLength: 'New password must be at least 8 characters.',
      newPasswordSameAsCurrent:
        'New password must differ from your current password.',
      confirmPasswordMismatch: 'Password confirmation does not match.',
      changePasswordAction: 'Update password',
      passwordChangedFeedback: 'Password updated successfully.',
      passwordChangeInvalidCurrent: 'Your current password is incorrect.',
      passwordChangeError: 'Unable to update password. Please try again.',
      passwordResetLabel: 'Forgot password',
      passwordResetDescription:
        'Send a reset link to your email address. The link expires after 30 minutes.',
      passwordResetAction: 'Send reset link',
      signOutTitle: 'Active session',
      signOutDescription:
        'Signing out ends your current authentication session.',
      signOutAction: 'Sign out',
      signOutError: 'Unable to sign out right now. Try again.',
    },
  },
  id: {
    nav: {
      home: 'Beranda',
      learning: 'Pembelajaran',
      history: 'Riwayat',
      settings: 'Pengaturan',
    },
    common: {
      backToHome: 'Kembali ke beranda',
      backToLearning: 'Kembali ke katalog pembelajaran',
      backToHistory: 'Kembali ke riwayat',
      backToUnit: 'Kembali ke unit',
      simulationBadge: 'Latihan',
      noScore: 'Belum ada skor',
      openUnit: 'Buka unit',
      viewResult: 'Lihat hasil',
      unavailableActivity: 'Tidak tersedia',
      notFoundTitle: 'Konten tidak ditemukan',
      notFoundAction: 'Kembali ke katalog pembelajaran',
      academicOpenShort: 'Belum tersedia',
      noCombinedScore:
        'Meet the Guest, Catch the Point, dan Language Boost dinilai terpisah. Tidak ada skor gabungan.',
      activityNames: {
        conversation: 'Meet the Guest',
        activity: 'Catch the Point',
        vocab_focus: 'Language Boost',
      },
      interactionStatuses: {
        created: 'Dibuat',
        active: 'Aktif',
        interrupted: 'Terputus',
        finished: 'Selesai',
        failed: 'Gagal',
        cancelled: 'Dibatalkan',
      },
      assessmentStatuses: {
        pending: 'Menunggu penilaian',
        processing: 'Sedang dinilai',
        completed: 'Ternilai',
        withheld: 'Ditahan (NE)',
        failed: 'Penilaian gagal',
        not_applicable: 'Tidak dinilai',
      },
      endReasons: {
        manual_finish: 'Diakhiri manual',
        objectives_met: 'Tujuan tercapai',
        inactivity: 'Tidak ada aktivitas',
        duration_limit: 'Batas durasi',
        all_answers: '5 jawaban terkirim',
        vocab_policy: 'Sesi kosakata selesai',
        cancelled: 'Dibatalkan mahasiswa',
        technical_failure: 'Kendala teknis',
      },
      actionErrors: {
        account_required: 'Sesi mahasiswa aktif diperlukan.',
        scenario_not_found: 'Skenario yang diminta tidak ditemukan.',
        scenario_not_published:
          'Skenario ini belum diterbitkan untuk latihan mahasiswa.',
        activity_unavailable:
          'Aktivitas ini tidak diaktifkan pada skenario yang dipilih.',
        insufficient_questions:
          'Catch the Point belum memiliki lima soal bank yang memenuhi syarat.',
        session_not_found: 'Sesi latihan yang diminta tidak ditemukan.',
        result_not_found: 'Belum ada catatan penilaian untuk sesi ini.',
        unit_not_found: 'Unit pembelajaran yang diminta tidak ditemukan.',
        user_not_found: 'Profil mahasiswa tidak ditemukan.',
        slug_in_use: 'Pengidentifikasi sudah digunakan.',
        invalid_slug: 'Pengidentifikasi tidak valid.',
        invalid_transition:
          'Perpindahan status latihan tidak diizinkan pada kondisi saat ini.',
      },
    },
    learning: {
      title: 'Katalog Pembelajaran',
      description:
        'Jelajahi unit perhotelan Beyond the Menu yang telah terbit dan pilih aktivitas latihan berbicara yang tersedia.',
      freeSelectionNote:
        'Semua unit terbit dan aktivitas yang tersedia dapat dipilih bebas tanpa urutan prasyarat.',
      statsTitle: 'Ringkasan pembelajaran Anda',
      statsDescription:
        'Jumlah sesi pada unit terbit selama sesi peramban ini.',
      publishedUnitsLabel: 'Unit terbit',
      publishedScenariosLabel: 'Skenario tersedia',
      ownAttemptsLabel: 'Percobaan Anda',
      scoredAttemptsLabel: 'Percobaan berskor',
      searchLabel: 'Cari unit',
      searchPlaceholder: 'Cari unit atau tujuan...',
      clearSearchLabel: 'Hapus pencarian',
      resetFiltersLabel: 'Atur ulang filter',
      activityFilterLabel: 'Aktivitas tersedia',
      allActivitiesOption: 'Semua aktivitas',
      unitsHeading: 'Unit tersedia',
      unitVersionPrefix: 'Versi',
      unitIndexLabel: (index) => `Unit ${String(index).padStart(2, '0')}`,
      unitCompletedLabel: 'Selesai',
      unitInProgressLabel: 'Sedang berjalan',
      unitProgressLabel: (completed, total) =>
        `${completed} / ${total} aktivitas selesai`,
      continueUnitAction: 'Lanjutkan',
      reviewUnitAction: 'Tinjau ulang',
      objectivesCount: (count) => `${count} tujuan`,
      moreObjectivesCount: (count) => `+${count} lainnya`,
      scenariosCount: (count) => `${count} skenario terbit`,
      unitScenariosCount: (count) => `${count} skenario`,
      attemptsSummary: (total, scored) => {
        if (total === 0) return 'Belum dicoba';
        return scored > 0
          ? `${total} percobaan (${scored} berskor)`
          : `${total} percobaan`;
      },
      noPublishedScenarios: 'Belum ada skenario terbit',
      emptyTitle: 'Tidak ada unit yang cocok',
      emptyFilteredDescription:
        'Tidak ada unit terbit yang sesuai dengan kata kunci atau filter aktivitas saat ini. Atur ulang filter untuk melihat semua unit terbit.',
      emptyNoUnitsDescription:
        'Belum ada unit yang diterbitkan untuk diakses mahasiswa.',
      errorTitle: 'Gagal memuat katalog pembelajaran',
      errorDescription:
        'Data pembelajaran Anda sedang tidak tersedia. Coba muat ulang halaman.',
      loadingLabel: 'Memuat daftar unit...',
    },
    unitDetail: {
      notFoundTitle: 'Unit tidak ditemukan atau belum tersedia',
      notFoundDescription:
        'Unit pembelajaran ini tidak ada atau belum diterbitkan untuk mahasiswa.',
      overviewTitle: 'Ringkasan unit',
      guideTitle: 'Panduan unit & materi belajar',
      objectivesTitle: 'Tujuan pembelajaran',
      noObjectives:
        'Belum ada tujuan pembelajaran yang dicantumkan untuk unit ini.',
      materialsTitle: 'Materi belajar',
      materialsDescription:
        'Pelajari materi referensi perhotelan berikut sebelum memulai latihan skenario.',
      statsTitle: 'Progres Anda di unit ini',
      statsDescription:
        'Jumlah percobaan Anda pada unit ini. Sesi tanpa skor tetap dipisahkan dari nilai nol.',
      attemptsInUnit: 'Percobaan di unit',
      scoredInUnit: 'Percobaan berskor',
      pendingOrWithheld: 'Menunggu / ditahan',
      failedOrCancelled: 'Gagal / dibatalkan',
      viewHistoryAction: 'Lihat riwayat latihan',
      progressTitle: 'Progres aktivitas tersedia',
      progressSummary: (completed, total) =>
        `${completed} dari ${total} aktivitas tersedia selesai`,
      progressEmpty: 'Belum ada aktivitas tersedia di unit ini',
      progressUnavailable: 'Progres tidak tersedia',
      progressLoading: 'Memuat progres...',
      latestAttemptLabel: 'Percobaan terbaru',
      latestAttemptLoading: 'Memuat percobaan terbaru...',
      latestAttemptUnavailable: 'Percobaan terbaru tidak tersedia',
      latestAttemptIncomplete: 'Riwayat percobaan dibatasi',
      latestAttemptStatuses: {
        scored: (score) => `Ternilai · ${score}`,
        assessed: 'Ternilai',
        pending: 'Menunggu nilai',
        processing: 'Sedang dinilai',
        withheld: 'Tidak dapat dinilai',
        assessmentFailed: 'Penilaian gagal',
        finishedNotApplicable: 'Selesai (tanpa nilai)',
        inProgress: 'Sedang berlangsung',
        interrupted: 'Terputus',
        cancelled: 'Dibatalkan',
        failed: 'Gagal',
      },
      latestAttemptHints: {
        pending: 'Latihan selesai, nilai sedang disiapkan.',
        withheld: 'Bukti respons belum cukup untuk memberi skor.',
        assessmentFailed: 'Penilaian gagal diselesaikan untuk percobaan ini.',
      },
      viewLatestResultAction: 'Lihat hasil',
      noAttemptsYet: 'Belum ada percobaan',
      historyLoadError: 'Riwayat percobaan Anda tidak dapat dimuat.',
      historyTruncatedNotice:
        'Ringkasan riwayat percobaan Anda dibatasi. Sebagian detail percobaan terbaru mungkin tidak tersedia.',
      scenariosTitle: 'Skenario dan mode latihan',
      scenariosDescription:
        'Pilih skenario di bawah ini dan buka mode latihan yang tersedia secara bebas.',
      scenarioBriefLabel: 'Situasi skenario',
      noScenariosTitle: 'Belum ada skenario terbit di unit ini',
      noScenariosDescription:
        'Skenario terbit akan tampil di sini setelah dosen mengaktifkan dan menerbitkannya.',
      noAvailableModes:
        'Belum ada mode latihan yang tersedia pada skenario ini.',
      practiceHeading: 'Mode latihan',
      activityHints: {
        conversation: 'Latihan dialog roleplay bersama tamu AI.',
        activity: 'Kerjakan 5 pertanyaan respons perhotelan terstruktur.',
        vocab_focus: 'Latih kosakata kunci dan pelafalan perhotelan.',
      },
      startActivity: {
        conversation: 'Buka Meet the Guest',
        activity: 'Buka Catch the Point',
        vocab_focus: 'Buka Language Boost',
      },
      unavailableDefault:
        'Aktivitas ini belum dikonfigurasi atau sedang dinonaktifkan.',
    },
    practice: {
      unavailableTitle: 'Latihan tidak tersedia',
      unavailableScenario:
        'Skenario ini tidak ditemukan, bukan bagian dari unit ini, atau belum diterbitkan untuk mahasiswa.',
      unavailableActivity:
        'Aktivitas ini dinonaktifkan atau belum memiliki konten pada skenario ini.',
      insufficientQuestions:
        'Catch the Point membutuhkan tepat lima soal unik yang memenuhi syarat. Soal pengganti tidak dibuat otomatis.',
      returnToUnit: 'Kembali ke unit',
      returnToCatalog: 'Buka katalog pembelajaran',
      simulationNoticeTitle: 'Sesi latihan',
      simulationNoticeBody:
        'Respons Anda dicatat untuk sesi ini dan digunakan untuk menyiapkan penilaian.',
      sessionCompletedTitle: 'Sesi latihan tercatat',
      sessionCancelledTitle: 'Sesi latihan dibatalkan',
      viewSessionRecord: 'Lihat sesi di riwayat',
      startNewAttempt: 'Mulai percobaan baru',
      cancelSessionAction: 'Batalkan sesi',
      cancelConfirmTitle: 'Batalkan sesi latihan aktif?',
      cancelConfirmDescription:
        'Pembatalan langsung mengakhiri percobaan ini dengan status Dibatalkan dan tanpa skor akademik.',
      cancelConfirmAction: 'Konfirmasi batal',
      stayAction: 'Lanjutkan latihan',
      stateErrorTitle: 'Gagal memperbarui status sesi',
    },
    conversation: {
      title: 'Meet the Guest',
      contextTitle: 'Ringkasan skenario dan aturan sesi',
      contextSummaryLabel: 'Konteks skenario',
      studentRoleLabel: 'Peran Anda',
      studentRoleFallback: 'Staf perhotelan (sesuai konteks skenario)',
      initiatorLabel: 'Pemulai giliran',
      initiatorStudent: 'Mahasiswa memulai atau merespons lebih dulu',
      initiatorStudentShort: 'Saya mulai dulu',
      initiatorGuest: 'Virtual Guest memulai percakapan',
      initiatorGuestShort: 'Tamu AI mulai dulu',
      stageTitle: 'Panggung percakapan',
      stageReadyHint:
        'Pilih siapa yang membuka dialog, lalu mulai saat Anda siap.',
      policyNoteTitle: 'Panduan sesi',
      policyNoteBody:
        'Jawab tamu secara alami dan tetap mengacu pada detail skenario.',
      objectiveProgressLabels: {
        met: 'Tercapai',
        pending: 'Sedang berjalan',
        unknown: 'Belum pasti',
      },
      turnsLabel: 'Giliran',
      interruptionsLabel: 'Interupsi (barge-in)',
      startAction: 'Mulai percakapan',
      simulateStudentTurn: 'Giliran mahasiswa',
      simulateGuestTurn: 'Balasan tamu',
      bargeInAction: 'Potong Guest (barge-in)',
      resumeListeningAction: 'Lanjut mendengarkan',
      completeGuestTurnAction: 'Selesaikan giliran Guest',
      finishAction: 'Akhiri percakapan',
      statusLabels: {
        ready: 'Siap dimulai',
        listening: 'Mendengarkan mahasiswa',
        guestSpeaking: 'Virtual Guest berbicara',
        interrupted: 'Guest dipotong (barge-in)',
        finished: 'Sesi selesai',
        assessmentPending: 'Menunggu penilaian',
        cancelled: 'Sesi dibatalkan',
      },
      statusDetails: {
        ready:
          'Mulai percakapan untuk menjalani giliran mahasiswa, balasan tamu, barge-in, dan penyelesaian sesi.',
        listening:
          'Mikrofon Anda aktif. Sampaikan giliran bicara, tunggu balasan tamu, atau akhiri percakapan.',
        guestSpeaking:
          'Virtual Guest sedang berbicara. Anda dapat memotong (barge-in) atau menyelesaikan giliran.',
        interrupted:
          'Barge-in langsung menghentikan pemutaran tamu sebelumnya. Lanjut berbicara atau akhiri sesi.',
        finished: 'Sesi percakapan telah berakhir.',
        assessmentPending:
          'Sesi Anda telah disimpan. Penilaian sedang disiapkan dan akan tampil di riwayat.',
        cancelled:
          'Sesi berakhir dengan status Dibatalkan. Sesi batal tidak pernah dinilai nol.',
      },
      pendingResultTitle: 'Penilaian pasca-sesi menunggu',
      pendingResultBody:
        'Penilaian berjalan setelah sesi berakhir. Skor akan tampil di riwayat Anda setelah evaluasi selesai.',
      cancelledResultBody:
        'Percobaan ini dibatalkan sebelum selesai dan tercatat di riwayat dengan status Tidak dinilai.',
      replay: {
        modeLabel: 'Mode percakapan',
        guidedLabel: 'Latihan terpandu',
        label: 'Klip audio',
        fileLabel: 'Klip suara tamu (WAV)',
        missingFile: 'Pilih klip WAV untuk memulai pratinjau audio.',
        playbackError:
          'Klip ini tidak bisa diputar. Pilih file WAV yang valid.',
        listening: 'Gunakan Giliran mahasiswa untuk memutar klip suara tamu.',
        finishedTitle: 'Pratinjau audio selesai',
        complete: 'Klip diputar secara lokal tanpa penilaian atau riwayat.',
        cancelDescription: 'Hentikan pemutaran dan akhiri pratinjau ini?',
      },
      detail: {
        subtitle:
          'Siapkan peran dan audio Anda sebelum masuk ke sesi panggilan langsung.',
        objectivesSubtitle:
          'Sampaikan poin-poin berikut secara alami selama percakapan.',
        micCheckTitle: 'Kesiapan audio',
        micCheckAction: 'Uji mikrofon',
        micChecking: 'Memeriksa mikrofon...',
        micReady: 'Mikrofon siap untuk percakapan langsung.',
        micPrompt: 'Izin browser akan diminta saat memulai, atau uji sekarang.',
        micDenied:
          'Izin mikrofon diblokir. Izinkan akses mikrofon di pengaturan browser, lalu periksa lagi.',
        micUnsupported:
          'Mikrofon tidak tersedia di sini. Gunakan browser yang didukung dan perangkat dengan mikrofon.',
        latestAttemptTitle: 'Percobaan sebelumnya',
      },
      live: {
        exitLabel: 'Keluar',
        objectivesButton: (met, total) => `${met}/${total} Target`,
        objectivesListedLabel: 'Target terdaftar',
        objectivesAwaitingClosingNote:
          'Semua target terdaftar tercapai. Penyelesaian sesi masih menunggu.',
        objectivesSheetTitle: 'Ringkasan skenario & target',
        objectivesSheetDescription:
          'Lihat peran dan poin target Anda tanpa meninggalkan sesi.',
        transcriptLabel: 'Transkrip',
        captionsOn: 'Teks aktif',
        captionsOff: 'Teks',
        captionsToggleLabel: 'Aktifkan/nonaktifkan teks langsung',
        captionsEphemeralNote:
          'Teks sementara hanya di layar (tidak disimpan).',
        captionsWaiting: 'Ucapan akan tampil sementara di sini...',
        speakerYou: 'Anda',
        speakerGuest: 'Tamu',
        muteMic: 'Bisukan',
        unmuteMic: 'Suarakan',
        mutedBadge: 'Mikrofon dibisukan',
        bargeInCompact: 'Potong',
        simulateTurnCompact: 'Giliran Anda',
        endCallAction: 'Akhiri panggilan',
        endCallCompact: 'Akhiri',
        connectAudioTitle: 'Siap menghubungkan audio',
        connectAudioAction: 'Hubungkan sesi langsung',
        endCallDialogTitle: 'Akhiri percakapan ini?',
        endCallDialogDescription:
          'Selesaikan untuk menyimpan dan menilai sesi, atau Batalkan tanpa penilaian.',
        endCallFinishAction: 'Selesaikan percakapan',
        endCallCancelAction: 'Batalkan sesi',
        endCallContinueAction: 'Lanjut berbicara',
        exitDialogDescription:
          'Keluar sekarang akan menghentikan sesi aktif tanpa penilaian.',
        reloadDialogTitle: 'Muat ulang halaman?',
        reloadDialogDescription:
          'Memuat ulang akan mengakhiri sesi percakapan aktif ini tanpa penilaian.',
        reloadDialogConfirm: 'Muat ulang halaman',
        leaveDialogTitle: 'Tinggalkan halaman?',
        leaveDialogDescription:
          'Meninggalkan halaman akan mengakhiri sesi percakapan aktif ini tanpa penilaian.',
        leaveDialogConfirm: 'Tinggalkan halaman',
        micUnavailableGuidance:
          'Mikrofon tidak tersedia. Izinkan akses mikrofon untuk situs ini di browser Anda, lalu coba lagi.',
        reconnecting: 'Menyambung ulang…',
        connectionLost: 'Koneksi terputus',
      },
      summary: {
        title: 'Ringkasan sesi',
        cancelledTitle: 'Sesi dibatalkan',
        subtitlePending:
          'Percakapan telah berakhir. Penilaian akhir sedang disiapkan.',
        subtitleReady:
          'Tinjau hasil singkat sesi di bawah sebelum membuka detail lengkap di Riwayat.',
        subtitleCancelled:
          'Percobaan ini dibatalkan sebelum selesai dan tidak dinilai.',
        durationLabel: 'Durasi',
        assessmentLabel: 'Penilaian',
        scoreValue: (score) => `${score} / 100`,
        objectivesLabel: 'Progres target',
        noObjectivesRecorded:
          'Progres target akan diperbarui sesuai evaluasi percakapan.',
        viewHistoryCta: 'Lihat sesi di riwayat',
        practiceAgainAction: 'Latihan lagi',
        backToUnitAction: 'Kembali ke unit',
      },
    },
    activity: {
      title: 'Catch the Point',
      progressLabel: (answered) => `${answered} / 5 terjawab`,
      policyNoticeTitle: 'Panduan sesi',
      policyNoticeBody:
        'Setiap sesi berisi tepat lima soal bank yang unik. Dengarkan audio soal lalu jawab dengan jelas.',
      startAction: 'Mulai Catch the Point (5 soal)',
      slotHeading: (position) => `Soal ${position} dari 5`,
      slotIdentifierLabel: 'ID soal terpilih',
      audioPromptTitle: 'Audio soal',
      audioPromptDescription:
        'Dengarkan audio soal, lalu jawab saat Anda siap.',
      playAudioAction: 'Putar audio soal',
      replayAudioAction: 'Putar ulang',
      audioPlayedBadge: 'Audio diputar',
      audioNotPlayedBadge: 'Belum diputar',
      submitAnswerAction: 'Rekam jawaban',
      answerRecordedBadge: 'Jawaban tercatat',
      answerPendingBadge: 'Menunggu jawaban',
      previousSlot: 'Soal sebelumnya',
      nextSlot: 'Soal berikutnya',
      finishAllAction: 'Kirim seluruh 5 jawaban',
      finishEarlyAction: 'Akhiri sesi lebih awal',
      finishEarlyConfirmTitle:
        'Akhiri Catch the Point sebelum 5 jawaban selesai?',
      finishEarlyConfirmDescription: (answered) =>
        `Anda baru mencatat ${answered} dari 5 jawaban. Mengakhiri sekarang akan mencatat penyelesaian manual lebih awal, bukan pengiriman lengkap 5 soal.`,
      finishEarlyConfirmAction: 'Akhiri lebih awal',
      completedAllTitle: 'Seluruh 5 respons tercatat',
      completedAllBody:
        'Jawaban Anda telah dikirim. Penilaian akhir akan tampil setelah evaluasi selesai.',
      completedEarlyTitle: 'Activity diakhiri lebih awal (manual)',
      completedEarlyBody: (answered) =>
        `Sesi diakhiri manual dengan ${answered} dari 5 respons tercatat. Status ini dipisahkan dari penyelesaian penuh 5 soal.`,
      cancelledBody:
        'Activity dibatalkan oleh mahasiswa. Tidak ada jawaban yang dinilai.',
      summarySteps: {
        submittedTitle: 'Jawaban terkirim',
        submittedDetail: (answered) =>
          `${answered} dari 5 respons tersimpan untuk percobaan ini.`,
        evaluatingTitle: 'Evaluasi pasca-sesi',
        evaluatingDetail: 'Penilaian berjalan setelah sesi berakhir.',
        resultTitle: 'Skor di riwayat',
        resultDetail: 'Lihat hasil akhir setelah evaluasi selesai.',
      },
      introTitle: 'Catch the Point',
      introBody:
        'Jawab lima pertanyaan berdasarkan skenario referensi. Bacalah detail skenario sebelum memulai.',
      referenceSentence:
        'Answer the following questions based on the reference scenario.',
      structureTitle: 'Struktur lima soal',
      structureBody:
        'Sesi ini memilih tepat lima soal unik yang memenuhi syarat. Setiap soal memiliki kategori dan mode jawaban sendiri.',
      constraintsTitle: 'Batasan sesi',
      replayLimitLabel: (limit) => `Putar ulang soal diizinkan: ${limit}`,
      maxDurationLabel: (seconds) => `Durasi maksimal jawaban: ${seconds} dtk`,
      maxSubmissionsLabel: (count) => `Pengiriman jawaban diizinkan: ${count}`,
      showQuestionTextLabel: 'Teks soal ditampilkan pada sesi ini',
      prerequisiteTitle: 'Meet the Guest harus diselesaikan dulu',
      prerequisiteBody:
        'Sesi Catch the Point terkategori ini memerlukan sesi Meet the Guest yang selesai untuk skenario ini. Selesaikan sesi tersebut, lalu kembali ke sini untuk memulai.',
      prerequisiteAction: 'Buka Meet the Guest',
      questionCategoryLabels: {
        true_false: 'Benar/Salah',
        short_answer: 'Jawaban Singkat',
        sentence_completion: 'Melengkapi Kalimat',
        case_study: 'Studi Kasus',
      },
      unclassifiedCategoryLabel: 'Belum terklasifikasi',
      answerTypeLabels: {
        boolean: 'Pilihan Benar/Salah',
        audio: 'Jawaban lisan',
      },
      playedCountLabel: (count) => `Pemutaran: ${count}`,
      trueLabel: 'Benar',
      falseLabel: 'Salah',
      booleanChoiceLabel: 'Pilih jawaban Anda',
      booleanSubmitAction: 'Kirim jawaban',
      booleanAcceptedBody: 'Pilihan Anda tercatat untuk soal ini.',
      audioAcceptedBody: 'Jawaban lisan Anda tercatat untuk soal ini.',
      startRecordingAction: 'Mulai merekam',
      stopRecordingAction: 'Hentikan rekaman',
      recordedPreviewLabel: 'Pratinjau jawaban terekam',
      recordAgainAction: 'Rekam ulang',
      submitAudioAction: 'Kirim jawaban',
      playbackErrorTitle: 'Pemutaran audio gagal',
      playbackErrorBody:
        'Audio soal tidak dapat diputar. Coba putar lagi melalui tombol putar ulang.',
      playbackRetryAction: 'Coba putar lagi',
      micErrorTitle: 'Mikrofon tidak tersedia',
      micErrorBody:
        'Izin mikrofon ditolak atau tidak ada perangkat perekam. Periksa izin peramban lalu coba lagi.',
      unsupportedFormatBody:
        'Format audio rekaman tidak didukung. Rekam ulang dengan mikrofon yang tersedia.',
      emptyRecordingBody:
        'Tidak ada audio terekam. Mulai rekaman dan bicaralah sebelum menghentikan.',
      uploadErrorBody:
        'Jawaban gagal diunggah. Periksa koneksi lalu kirim lagi.',
      duplicateSubmitBody:
        'Pengiriman masih berlangsung. Tunggu hingga selesai.',
      resumeNoticeTitle: 'Sesi dilanjutkan',
      resumeNoticeBody:
        'Sesi latihan Anda dipulihkan. Lanjutkan dari soal saat ini.',
      recoveryCheckingLabel: 'Memeriksa sesi Activity yang masih berjalan...',
      recoveryErrorTitle: 'Sesi tidak dapat dipulihkan',
      recoveryErrorBody:
        'Sesi yang ada tidak dapat diperiksa karena masalah jaringan. Referensi sesi Anda tetap disimpan. Coba lagi sebelum memulai percobaan baru.',
      recoveryRetryAction: 'Coba pulihkan lagi',
      staleSessionBody:
        'Status sesi berubah. Progres terbaru sudah dimuat; tinjau sebelum mengirim lagi.',
      retryNotAllowedBody:
        'Batas pengiriman jawaban untuk soal ini sudah tercapai.',
    },
    vocab: {
      title: 'Language Boost',
      progressLabel: (completed, total) => `${completed} / ${total} item`,
      policyNoticeTitle: 'Panduan sesi',
      policyNoticeBody:
        'Baca setiap item referensi dengan jelas dan ikuti petunjuk untuk melanjutkan.',
      startAction: 'Mulai Language Boost',
      itemHeading: (position, total) => `Item ${position} dari ${total}`,
      textKindLabels: {
        word: 'Kata',
        phrase: 'Frasa',
        sentence: 'Kalimat',
      },
      referenceLabel: 'Teks referensi',
      attemptCounter: (count) => `Percobaan akademik terpakai: ${count}`,
      audioPlayAction: 'Putar pelafalan referensi',
      audioPlayedCount: (count) => `Pemutaran referensi: ${count}`,
      audioLimitReached:
        'Batas pemutaran audio referensi untuk item ini sudah tercapai.',
      recordAction: 'Rekam pelafalan',
      stopRecordingAction: 'Hentikan rekaman',
      submitRecordingAction: 'Kirim pelafalan',
      recordAgainAction: 'Rekam ulang',
      previewLabel: 'Pratinjau rekaman',
      recordingUnavailable:
        'Akses mikrofon tidak tersedia atau ditolak. Izinkan akses mikrofon lalu coba lagi.',
      recordingFailed:
        'Rekaman tidak dapat disiapkan sebagai audio yang didukung. Silakan rekam ulang.',
      recordingEmpty: 'Tidak ada audio yang direkam. Silakan rekam ulang.',
      submissionRetryAction: 'Coba kirim pelafalan lagi',
      technicalFailureTitle: 'Kegagalan penilaian sementara',
      technicalFailureBody:
        'Layanan pelafalan mengalami kegagalan teknis. Percobaan akademik tidak terpakai; Anda dapat mengirim lagi.',
      insufficientTitle: 'Bukti suara belum cukup',
      insufficientBody:
        'Rekaman tidak memuat suara yang cukup jelas untuk menilai pelafalan. Silakan rekam ulang.',
      exhaustedTitle: 'Percobaan akademik habis',
      exhaustedBody:
        'Percobaan valid terakhir berada di bawah ambang yang dikonfigurasi. Item ini habis dan tidak ditandai lulus.',
      retryAvailableTitle: 'Masih ada percobaan',
      retryAvailableBody:
        'Percobaan ini belum memenuhi ambang yang dikonfigurasi. Rekam pelafalan lagi jika percobaan masih tersedia.',
      retryPromptTitle: 'Perlu percobaan ulang',
      retryPromptBody: 'Bacaan ini perlu diulang sebelum melanjutkan.',
      passMarkerTitle: 'Bacaan lulus',
      passMarkerBody:
        'Bacaan ini memenuhi ambang yang dikonfigurasi dan item telah diselesaikan.',
      nextItemAction: 'Item berikutnya',
      previousItemAction: 'Item sebelumnya',
      finishAction: 'Selesaikan Language Boost',
      completedTitle: 'Language Boost selesai',
      completedBody:
        'Sesi Anda telah disimpan. Penilaian akan tampil setelah penilaian selesai.',
      cancelledBody:
        'Language Boost dibatalkan oleh mahasiswa. Tidak ada skor yang dicatat.',
      structureTitle: 'Cara kerja sesi',
      structureItems: [
        'Dengarkan audio referensi jika tersedia, lalu baca teks bahasa Inggris dengan jelas.',
        'Rekam pelafalan Anda, dengarkan pratinjau, lalu kirim untuk dinilai.',
        'Ulangi item selama percobaan masih tersedia, lalu selesaikan setelah semua item tuntas.',
      ],
      rulesSheetTitle: 'Konteks & aturan',
      rulesReplayLimit: (plays) =>
        `Batas putar audio referensi per item: ${plays} kali`,
      rulesNoReplayLimit:
        'Audio referensi dapat diputar ulang tanpa batas tetap.',
      itemStatusLabels: {
        passed: 'Lulus',
        exhausted: 'Percobaan habis',
        failed: 'Gagal',
        skipped: 'Dilewati',
        in_progress: 'Berlangsung',
        pending: 'Belum dicoba',
      },
      scoreLabel: 'Skor pengucapan',
      recordingLabel: 'Merekam',
      sessionSavedTitle: 'Progres tersimpan',
      sessionSavedBody:
        'Sesi Language Boost Anda tersimpan. Anda dapat melanjutkannya kembali nanti.',
      exitLabel: 'Keluar',
      cancelCompactLabel: 'Batal',
      summarySteps: {
        submittedTitle: 'Pelafalan terkirim',
        submittedDetail: (resolved, total) =>
          `${resolved} dari ${total} item telah tuntas.`,
        evaluatingTitle: 'Menilai hasil',
        evaluatingDetail: 'Hasil pelafalan Anda sedang difinalisasi.',
        resultTitle: 'Hasil tersedia',
        resultDetail:
          'Buka Riwayat Pembelajaran untuk meninjau umpan balik lengkap.',
      },
      completedAllBody:
        'Seluruh item telah diselesaikan dan disimpan. Penilaian akan tampil setelah proses selesai.',
      completedEarlyBody: (resolved, total) =>
        `${resolved} dari ${total} item selesai sebelum sesi ini diakhiri.`,
    },
    history: {
      title: 'Riwayat Pembelajaran',
      description:
        'Tinjau percobaan latihan Anda pada Meet the Guest, Catch the Point, dan Language Boost.',
      summaryTitle: 'Ringkasan sesi',
      summaryDescription: 'Setiap jenis aktivitas dihitung secara terpisah.',
      searchLabel: 'Cari sesi',
      searchPlaceholder: 'Cari skenario atau unit...',
      activityFilterLabel: 'Jenis aktivitas',
      statusFilterLabel: 'Status hasil',
      unitFilterLabel: 'Unit pembelajaran',
      allOption: 'Semua',
      statusOptions: {
        all: 'Semua status',
        completed: 'Ternilai (selesai)',
        pending: 'Menunggu / diproses',
        withheld: 'Ditahan (NE)',
        failed: 'Gagal',
        cancelled: 'Dibatalkan / tidak dinilai',
      },
      tableCaption: 'Riwayat sesi latihan mahasiswa',
      columns: {
        activity: 'Aktivitas',
        scenario: 'Skenario & Unit',
        date: 'Waktu',
        interaction: 'Interaksi',
        assessment: 'Penilaian',
        score: 'Skor',
        action: 'Aksi',
      },
      emptyTitle: 'Tidak ada sesi yang cocok',
      emptyFilteredDescription:
        'Tidak ada sesi yang sesuai dengan filter aktif Anda. Atur ulang filter untuk melihat semua riwayat.',
      emptyNoSessionsDescription:
        'Belum ada percobaan latihan. Buka katalog pembelajaran untuk mulai berlatih.',
      browseUnitsAction: 'Buka katalog pembelajaran',
      totalLabel: 'Sesi sesuai filter',
      scoredLabel: 'Berskor',
      pendingLabel: 'Menunggu / ditahan',
      failedOrCancelledLabel: 'Gagal / dibatalkan',
      inProgressLabel: 'Sedang berjalan',
      compositionTitle: 'Proporsi status sesi',
      compositionAriaLabel: 'Diagram proporsi status sesi',
      viewAction: 'Lihat',
    },
    resultDetail: {
      notFoundTitle: 'Sesi atau hasil tidak ditemukan',
      notFoundDescription:
        'Catatan sesi ini tidak ada atau bukan milik profil mahasiswa Anda.',
      titleFallback: 'Hasil Sesi Latihan',
      contextTitle: 'Detail sesi',
      activityLabel: 'Jenis aktivitas',
      unitLabel: 'Unit',
      scenarioLabel: 'Skenario',
      interactionLabel: 'Status interaksi',
      assessmentLabel: 'Status penilaian',
      endReasonLabel: 'Alasan berakhir',
      endReasonPending: 'Belum berakhir',
      startedAtLabel: 'Waktu mulai',
      endedAtLabel: 'Waktu selesai',
      sessionRefLabel: 'Referensi kanonis',
      versionsTitle: 'Info versi sesi',
      unitVersionLabel: 'Versi unit',
      scenarioVersionLabel: 'Versi skenario',
      configVersionLabel: 'Versi konfigurasi',
      provenanceLabel: 'Versi rubrik dan AI',
      assessmentTitle: 'Hasil penilaian',
      scoreLabel: 'Skor aktivitas',
      zeroScoreNote:
        'Angka 0 merupakan hasil penilaian nyata dan tetap dibedakan dari status ditahan, menunggu, atau gagal.',
      meanLabel: 'Rata-rata terbobot',
      cefrLabel: 'Estimasi CEFR',
      assessedAtLabel: 'Dinilai pada',
      feedbackTitle: 'Umpan balik tertulis',
      feedbackUnavailable:
        'Belum ada umpan balik tertulis untuk percobaan ini.',
      assessmentUnavailableHint:
        'Umpan balik dan rincian kriteria akan tampil di sini setelah sesi diselesaikan dan dinilai.',
      unresolvedMetric: 'Belum tersedia',
      createdNotice:
        'Sesi ini baru dibuat dan belum diselesaikan. Buka aktivitas latihan untuk melanjutkan.',
      inProgressNotice:
        'Sesi latihan ini masih berlangsung. Hasil akan disiapkan setelah Anda menyelesaikannya.',
      continuePracticeAction: 'Lanjutkan latihan',
      withheldNotice:
        'Penilaian ditahan karena bukti belum cukup untuk menghasilkan skor yang andal.',
      pendingNotice:
        'Penilaian sedang menunggu atau diproses. Belum ada skor yang dihitung.',
      failedNotice:
        'Percobaan ini mengalami kendala teknis atau kegagalan penilaian. Kegagalan teknis dipisahkan dari skor nol.',
      failedNextStep:
        'Anda dapat memulai percobaan latihan baru. Aturan penilaian yang berlaku tidak berubah.',
      cancelledNotice:
        'Sesi ini dibatalkan sebelum selesai dan tidak dinilai secara akademik.',
      notApplicableNotice:
        'Aktivitas ini tidak memberikan skor akademik untuk sesi ini. Tidak ada skor numerik yang ditetapkan.',
      dimensionsTitle: 'Rincian kriteria rubrik',
      dimensionsEmpty:
        'Rincian per kriteria belum tersedia untuk percobaan ini.',
      questionsTitle: 'Slot soal Catch the Point',
      questionSlotLabel: (position) => `Slot ${position}`,
      questionTextHidden: 'Teks soal tidak ditampilkan untuk percobaan ini',
      submissionAccepted: 'Jawaban diterima',
      comprehensionLabels: { correct: 'Benar', incorrect: 'Salah' },
      mixedAnswerNotice:
        'Catch the Point menampilkan hasil per soal. Sesi ini tidak memiliki skor akhir.',
      comprehensionSeparateNote:
        'Soal Benar/Salah hanya menilai pemahaman percakapan secara terpisah dan tidak memengaruhi skor berbicara CEFR.',
      vocabTitle: 'Daftar referensi Language Boost',
      vocabStatusLabels: {
        pending: 'Menunggu',
        in_progress: 'Berlangsung',
        passed: 'Lulus standar',
        exhausted: 'Batas habis',
        failed: 'Gagal',
        skipped: 'Dilewati',
      },
      speechEvidenceTitle: 'Analisis ucapan',
      speechStatusLabels: {
        completed: 'Selesai',
        pending: 'Menunggu',
        processing: 'Diproses',
        failed: 'Gagal',
        unavailable: 'Tidak tersedia',
        skipped: 'Dilewati',
      },
      openUnitAction: 'Buka unit',
      durationLabel: 'Durasi sesi',
      scoreScaleSuffix: '/ 100',
      strongestCriterion: 'Terkuat',
      focusCriterion: 'Perlu dilatih',
      radarChartLabel: 'Grafik radar kriteria rubrik',
      speechAverageTitle: 'Rata-rata seluruh segmen',
      speechSegmentsTitle: 'Rincian per segmen',
      speechSegmentLabel: (index) => `Segmen #${index}`,
      showAllSegments: (count) => `Tampilkan semua ${count} segmen`,
      showFewerSegments: 'Tampilkan lebih sedikit',
      accuracyLabel: 'Akurasi',
      fluencyLabel: 'Kelancaran',
      completenessLabel: 'Kelengkapan',
      pronunciationLabel: 'Pelafalan',
      prosodyLabel: 'Prosodi',
    },
    settings: {
      title: 'Pengaturan Akun',
      description: 'Kelola profil, bahasa antarmuka, dan keamanan akun Anda.',
      profileTitle: 'Profil saya',
      profileDescription: 'Detail akun mahasiswa dan nama tampilan Anda.',
      nameLabel: 'Nama lengkap',
      emailLabel: 'Alamat email',
      roleLabel: 'Peran akun',
      createdLabel: 'Bergabung sejak',
      displayNameField: 'Nama tampilan',
      displayNameRequired: 'Nama tampilan wajib diisi.',
      displayNameTooShort: 'Nama tampilan minimal 2 karakter.',
      saveProfileAction: 'Simpan nama',
      resetProfileAction: 'Atur ulang',
      profileSavedFeedback: 'Nama tampilan diperbarui.',
      profileSaveError: 'Tidak dapat memperbarui profil saat ini.',
      staleProfileError:
        'Profil Anda berubah di tempat lain. Data terbaru telah dimuat, silakan simpan ulang.',
      languageTitle: 'Bahasa antarmuka',
      languageDescription:
        'Pilih bahasa untuk menu dan label aplikasi. Konten latihan perhotelan tetap berbahasa Inggris.',
      currentLocaleLabel: 'Bahasa antarmuka aktif',
      englishOption: 'English (EN)',
      indonesianOption: 'Bahasa Indonesia (ID)',
      localePolicyNote:
        'Pilihan bahasa disimpan di profil Anda untuk sesi berikutnya.',
      localeSavedFeedback: 'Preferensi bahasa disimpan.',
      localeSaveError: 'Tidak dapat menyimpan preferensi bahasa.',
      audioPrivacyTitle: 'Audio latihan dan privasi',
      audioPrivacyDescription:
        'Cara penanganan suara Anda saat mengikuti latihan berbicara.',
      audioPrivacyBody:
        'Suara Anda hanya diproses untuk menjalankan latihan berbicara dan umpan balik sesi.',
      audioPrivacyDetail:
        'Rekaman suara tidak disimpan secara permanen di akun mahasiswa Anda.',
      securityTitle: 'Keamanan dan kata sandi',
      securityDescription:
        'Perbarui kata sandi atau akhiri sesi masuk Anda saat ini.',
      authMethodLabel: 'Metode masuk',
      changePasswordTitle: 'Ubah kata sandi',
      changePasswordDescription:
        'Masukkan kata sandi saat ini untuk mengatur kata sandi baru (minimal 8 karakter).',
      currentPasswordLabel: 'Kata sandi saat ini',
      newPasswordLabel: 'Kata sandi baru',
      confirmPasswordLabel: 'Konfirmasi kata sandi baru',
      currentPasswordRequired: 'Kata sandi saat ini wajib diisi.',
      newPasswordMinLength: 'Kata sandi baru minimal 8 karakter.',
      newPasswordSameAsCurrent:
        'Kata sandi baru harus berbeda dari kata sandi saat ini.',
      confirmPasswordMismatch: 'Konfirmasi kata sandi tidak cocok.',
      changePasswordAction: 'Perbarui kata sandi',
      passwordChangedFeedback: 'Kata sandi berhasil diperbarui.',
      passwordChangeInvalidCurrent: 'Kata sandi saat ini tidak sesuai.',
      passwordChangeError:
        'Tidak dapat memperbarui kata sandi. Silakan coba lagi.',
      passwordResetLabel: 'Lupa kata sandi',
      passwordResetDescription:
        'Kirim tautan reset ke alamat email Anda. Tautan berlaku 30 menit.',
      passwordResetAction: 'Kirim tautan reset',
      signOutTitle: 'Sesi aktif',
      signOutDescription:
        'Keluar akan mengakhiri sesi autentikasi Anda saat ini.',
      signOutAction: 'Keluar',
      signOutError: 'Tidak dapat keluar saat ini. Silakan coba lagi.',
    },
  },
};

export function getStudentUiCopy(locale: UiLocale): StudentUiCopy {
  return STUDENT_UI_COPY[locale];
}
