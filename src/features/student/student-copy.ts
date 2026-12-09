import type { UiLocale } from '@/lib/ui/types';
import type {
  PrototypeResult,
  PrototypeSession,
  usePrototypeActions,
} from '@/features/prototype';

type PrototypeActions = ReturnType<typeof usePrototypeActions>;
type PrototypeActionFailure = NonNullable<
  ReturnType<PrototypeActions['startPractice']>['reason']
>;
type PrototypeActivityType = PrototypeSession['activityType'];
type PrototypeAssessmentStatus = NonNullable<
  PrototypeResult['assessment']
>['status'];
type PrototypeSessionStatus = PrototypeResult['summary']['status'];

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
    syntheticBadge: string;
    simulationBadge: string;
    noScore: string;
    openUnit: string;
    viewResult: string;
    unavailableActivity: string;
    notFoundTitle: string;
    notFoundAction: string;
    academicOpenShort: string;
    noCombinedScore: string;
    activityNames: Record<PrototypeActivityType, string>;
    interactionStatuses: Record<
      PrototypeSessionStatus['interactionStatus'],
      string
    >;
    assessmentStatuses: Record<PrototypeAssessmentStatus, string>;
    endReasons: Record<
      NonNullable<PrototypeSessionStatus['endReason']>,
      string
    >;
    actionErrors: Record<PrototypeActionFailure, string>;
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
    activityFilterLabel: string;
    allActivitiesOption: string;
    unitVersionPrefix: string;
    objectivesCount: (count: number) => string;
    scenariosCount: (count: number) => string;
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
    scenariosTitle: string;
    scenariosDescription: string;
    noScenariosTitle: string;
    noScenariosDescription: string;
    practiceHeading: string;
    startActivity: Record<PrototypeActivityType, string>;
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
    initiatorGuest: string;
    policyNoteTitle: string;
    policyNoteBody: string;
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
    simulatePassAction: string;
    simulateRetryAction: string;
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
    startedAtLabel: string;
    endedAtLabel: string;
    sessionRefLabel: string;
    versionsTitle: string;
    unitVersionLabel: string;
    scenarioVersionLabel: string;
    configVersionLabel: string;
    rubricPinLabel: string;
    aiPinLabel: string;
    assessmentTitle: string;
    scoreLabel: string;
    zeroScoreNote: string;
    meanLabel: string;
    cefrLabel: string;
    assessedAtLabel: string;
    feedbackTitle: string;
    feedbackUnavailable: string;
    unresolvedMetric: string;
    withheldNotice: string;
    pendingNotice: string;
    failedNotice: string;
    cancelledNotice: string;
    dimensionsTitle: string;
    dimensionsEmpty: string;
    questionsTitle: string;
    questionSlotLabel: (position: number) => string;
    questionTextHidden: string;
    submissionAccepted: string;
    vocabTitle: string;
    vocabStatusLabels: Record<
      'pending' | 'in_progress' | 'passed' | 'exhausted' | 'failed' | 'skipped',
      string
    >;
    openUnitAction: string;
  };
  settings: {
    title: string;
    description: string;
    noticeTitle: string;
    noticeBody: string;
    profileTitle: string;
    profileDescription: string;
    nameLabel: string;
    emailLabel: string;
    roleLabel: string;
    statusLabel: string;
    createdLabel: string;
    updatedLabel: string;
    editPreviewTitle: string;
    editPreviewDescription: string;
    displayNameField: string;
    displayNameRequired: string;
    displayNameTooShort: string;
    savePreviewAction: string;
    resetPreviewAction: string;
    saveUnavailableFeedback: string;
    languageTitle: string;
    languageDescription: string;
    currentLocaleLabel: string;
    englishOption: string;
    indonesianOption: string;
    localePolicyNote: string;
    securityTitle: string;
    securityDescription: string;
    authMethodLabel: string;
    authMethodValue: string;
    passwordResetLabel: string;
    passwordResetUnavailable: string;
    googleLinkLabel: string;
    googleLinkUnavailable: string;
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
      syntheticBadge: 'Synthetic fixture',
      simulationBadge: 'Simulation only',
      noScore: 'No score recorded',
      openUnit: 'Open unit',
      viewResult: 'View result',
      unavailableActivity: 'Unavailable',
      notFoundTitle: 'Content not found',
      notFoundAction: 'Return to learning catalog',
      academicOpenShort: 'Pending researcher confirmation',
      noCombinedScore:
        'Conversation, AI Activity, and Vocab Focus remain independent. No combined score is computed.',
      activityNames: {
        conversation: 'AI Conversation',
        activity: 'AI Activity',
        vocab_focus: 'Vocab Focus',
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
          'This AI Activity does not have five eligible bank questions.',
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
        'Synthetic session counts across published units in this browser session.',
      publishedUnitsLabel: 'Published units',
      publishedScenariosLabel: 'Available scenarios',
      ownAttemptsLabel: 'Your attempts',
      scoredAttemptsLabel: 'Scored attempts',
      searchLabel: 'Search units',
      searchPlaceholder: 'Search by unit title, summary, or objective...',
      activityFilterLabel: 'Available activity',
      allActivitiesOption: 'All activities',
      unitVersionPrefix: 'Version',
      objectivesCount: (count) =>
        `${count} ${count === 1 ? 'objective' : 'objectives'}`,
      scenariosCount: (count) =>
        `${count} published ${count === 1 ? 'scenario' : 'scenarios'}`,
      noPublishedScenarios: 'No published scenarios yet',
      emptyTitle: 'No matching learning units',
      emptyFilteredDescription:
        'No published units matched your current search or activity filter. Reset filters to view all published units.',
      emptyNoUnitsDescription:
        'No units are currently published for student access.',
      errorTitle: 'Unable to load learning catalog',
      errorDescription:
        'The student fixture state is currently unavailable. Try resetting the prototype session.',
      loadingLabel: 'Loading learning units...',
    },
    unitDetail: {
      notFoundTitle: 'Unit not found or unavailable',
      notFoundDescription:
        'This learning unit does not exist or is not published for student access.',
      overviewTitle: 'Unit overview',
      objectivesTitle: 'Learning objectives',
      noObjectives: 'No learning objectives have been listed for this unit.',
      materialsTitle: 'Study materials',
      materialsDescription:
        'Read the hospitality reference material before starting a scenario practice.',
      statsTitle: 'Your progress in this unit',
      statsDescription:
        'Counts of your own synthetic attempts for this unit. Non-scored attempts stay separate from numeric zero.',
      attemptsInUnit: 'Attempts in unit',
      scoredInUnit: 'Scored attempts',
      pendingOrWithheld: 'Pending / withheld',
      failedOrCancelled: 'Failed / cancelled',
      scenariosTitle: 'Scenarios and practice activities',
      scenariosDescription:
        'Choose an available practice mode inside a published scenario. Disabled or unconfigured modes stay locked.',
      noScenariosTitle: 'No published scenarios in this unit yet',
      noScenariosDescription:
        'Published scenarios will appear here once your lecturer enables and publishes them.',
      practiceHeading: 'Practice modes',
      startActivity: {
        conversation: 'Open AI Conversation',
        activity: 'Open AI Activity',
        vocab_focus: 'Open Vocab Focus',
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
        'AI Activity requires exactly five distinct eligible questions. No replacement questions are generated.',
      returnToUnit: 'Return to unit',
      returnToCatalog: 'Browse learning catalog',
      simulationNoticeTitle: 'Simulation mode: no microphone or AI connected',
      simulationNoticeBody:
        'Controls below transition local in-memory session state only. No audio is recorded, no WebSocket is opened, and no academic score is calculated.',
      sessionCompletedTitle: 'Practice session recorded locally',
      sessionCancelledTitle: 'Practice session cancelled',
      viewSessionRecord: 'View session in history',
      startNewAttempt: 'Start another attempt',
      cancelSessionAction: 'Cancel session',
      cancelConfirmTitle: 'Cancel active practice session?',
      cancelConfirmDescription:
        'Cancelling ends this attempt immediately with Cancelled status and no academic score.',
      cancelConfirmAction: 'Confirm cancel',
      stayAction: 'Keep practicing',
      stateErrorTitle: 'Unable to update simulation state',
    },
    conversation: {
      title: 'AI Conversation Simulation',
      contextTitle: 'Scenario brief and open rules',
      contextSummaryLabel: 'Scenario context',
      studentRoleLabel: 'Your role',
      studentRoleFallback: 'Hospitality staff (per scenario context)',
      initiatorLabel: 'Simulated turn starter',
      initiatorStudent: 'Student initiates or responds first',
      initiatorGuest: 'Virtual Guest initiates turn',
      policyNoteTitle: 'Open academic policies (O-04)',
      policyNoteBody:
        'Transcript display, inactivity timers, maximum duration, and incomplete-session evaluation rules are not hardcoded because researcher decisions remain open.',
      turnsLabel: 'Simulated turns',
      interruptionsLabel: 'Barge-in events',
      startAction: 'Start Conversation simulation',
      simulateStudentTurn: 'Simulate student speech',
      simulateGuestTurn: 'Simulate Virtual Guest reply',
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
          'Start the simulation to step through student turns, guest replies, barge-in, and session completion.',
        listening:
          'Simulated microphone state is active. Trigger a student turn, guest reply, or finish the conversation.',
        guestSpeaking:
          'Simulated Virtual Guest audio is playing. You may interrupt (barge-in) or complete the turn.',
        interrupted:
          'Simulated barge-in stopped stale guest playback immediately. Resume speaking or finish the session.',
        finished: 'The conversation session ended.',
        assessmentPending:
          'Session saved in local memory with assessment status Pending. No real rubric scoring runs in this prototype.',
        cancelled:
          'Session ended as Cancelled. Cancelled sessions are never scored as zero.',
      },
      pendingResultTitle: 'Post-session assessment pending',
      pendingResultBody:
        'In production, rubric evaluation runs asynchronously after the call ends. This local simulation keeps the score unset (null) and records the attempt in your session history.',
      cancelledResultBody:
        'This attempt was cancelled before completion. It appears in your history with Not scored status.',
    },
    activity: {
      title: 'AI Activity Simulation',
      progressLabel: (answered) => `${answered} / 5 answered`,
      policyNoticeTitle: 'Five-question rule and open policies (O-05)',
      policyNoticeBody:
        'Exactly five unique eligible bank questions are selected per session without fabrication. Question text display, replay caps, and re-recording limits remain open for researcher approval.',
      startAction: 'Start 5-question Activity',
      slotHeading: (position) => `Question ${position} of 5`,
      slotIdentifierLabel: 'Selected question ID',
      audioPromptTitle: 'Simulated question audio',
      audioPromptDescription:
        'Question text is withheld by default until O-05 visibility rules are finalized. Use the audio playback simulation control below to mark this prompt as heard.',
      playAudioAction: 'Simulate question playback',
      replayAudioAction: 'Simulate replay',
      audioPlayedBadge: 'Audio played',
      audioNotPlayedBadge: 'Audio not played',
      submitAnswerAction: 'Simulate spoken answer',
      answerRecordedBadge: 'Response recorded',
      answerPendingBadge: 'Awaiting response',
      previousSlot: 'Previous question',
      nextSlot: 'Next question',
      finishAllAction: 'Submit all 5 answers',
      finishEarlyAction: 'End session early',
      finishEarlyConfirmTitle: 'End AI Activity before all 5 answers?',
      finishEarlyConfirmDescription: (answered) =>
        `You have recorded ${answered} of 5 answers. Ending now records an early manual finish instead of a complete 5-question submission.`,
      finishEarlyConfirmAction: 'End session early',
      completedAllTitle: 'All 5 simulated responses recorded',
      completedAllBody:
        'Final assessment runs only after all five responses in production. This local attempt is recorded with Assessment pending status and no fabricated score.',
      completedEarlyTitle: 'Activity ended early (manual finish)',
      completedEarlyBody: (answered) =>
        `Session ended manually with ${answered} of 5 responses recorded. It is kept distinct from a complete 5-answer attempt.`,
      cancelledBody:
        'Activity cancelled by student. No responses are evaluated.',
    },
    vocab: {
      title: 'Vocab Focus Simulation',
      progressLabel: (completed, total) => `${completed} / ${total} items`,
      policyNoticeTitle: 'Academic parameters unresolved (O-03 / O-06)',
      policyNoticeBody:
        'Pronunciation thresholds, item counts, retry caps, exhaustion behavior, and session score aggregation are not approved yet. This prototype provides simulation markers only without numeric scoring.',
      startAction: 'Start Vocab Focus simulation',
      itemHeading: (position, total) => `Item ${position} of ${total}`,
      textKindLabels: {
        word: 'Word',
        phrase: 'Phrase',
        sentence: 'Sentence',
      },
      referenceLabel: 'Reference text',
      attemptCounter: (count) => `Simulated readings: ${count}`,
      simulatePassAction: 'Simulate reading (standard met)',
      simulateRetryAction: 'Simulate reading (retry needed)',
      retryPromptTitle: 'Retry preview state',
      retryPromptBody:
        'Simulated reading marked as needing another attempt. Maximum retry count and exhaustion rules remain open (O-06).',
      passMarkerTitle: 'Item reading marked',
      passMarkerBody:
        'Simulated reading marker recorded locally. No numeric pronunciation score or threshold is invented.',
      nextItemAction: 'Next item',
      previousItemAction: 'Previous item',
      finishAction: 'Finish Vocab Focus',
      completedTitle: 'Vocab Focus simulation finished',
      completedBody:
        'Session saved locally with Assessment pending status and null score until academic scoring formulas (O-03/O-06) are approved.',
      cancelledBody: 'Vocab Focus cancelled by student. No score is recorded.',
    },
    history: {
      title: 'Learning History',
      description:
        'Review your own synthetic practice attempts across AI Conversation, AI Activity, and Vocab Focus.',
      summaryTitle: 'Filtered attempt breakdown',
      summaryDescription:
        'Independent counts across your sessions. Failed, cancelled, pending, and withheld attempts are never converted to zero.',
      searchLabel: 'Search sessions',
      searchPlaceholder: 'Search by scenario, unit, or session slug...',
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
        date: 'Started / Created',
        interaction: 'Interaction',
        assessment: 'Assessment',
        score: 'Score',
        action: 'Detail',
      },
      emptyTitle: 'No matching practice sessions',
      emptyFilteredDescription:
        'No sessions matched your active filters. Reset filters to view your full history.',
      emptyNoSessionsDescription:
        'No practice attempts exist in this browser session yet. Open the learning catalog to start a simulation.',
      browseUnitsAction: 'Browse learning catalog',
      totalLabel: 'Matching sessions',
      scoredLabel: 'Scored',
      pendingLabel: 'Pending / withheld',
      failedOrCancelledLabel: 'Failed / cancelled',
    },
    resultDetail: {
      notFoundTitle: 'Session or result not found',
      notFoundDescription:
        'This session record does not exist or does not belong to your student profile.',
      titleFallback: 'Practice Session Result',
      contextTitle: 'Session context',
      activityLabel: 'Activity type',
      unitLabel: 'Unit',
      scenarioLabel: 'Scenario',
      interactionLabel: 'Interaction status',
      assessmentLabel: 'Assessment status',
      endReasonLabel: 'End reason',
      startedAtLabel: 'Started at',
      endedAtLabel: 'Ended at',
      sessionRefLabel: 'Canonical reference',
      versionsTitle: 'Traceability version pins',
      unitVersionLabel: 'Unit version',
      scenarioVersionLabel: 'Scenario version',
      configVersionLabel: 'Config version',
      rubricPinLabel: 'Rubric version ID',
      aiPinLabel: 'AI config version ID',
      assessmentTitle: 'Independent assessment outcome',
      scoreLabel: 'Activity score',
      zeroScoreNote:
        'Numeric 0 is an assessed result and remains distinct from withheld, pending, or failed outcomes.',
      meanLabel: 'Weighted mean',
      cefrLabel: 'CEFR estimate',
      assessedAtLabel: 'Assessed at',
      feedbackTitle: 'Written feedback',
      feedbackUnavailable: 'No written feedback is available for this attempt.',
      unresolvedMetric: 'Unresolved (O-03)',
      withheldNotice:
        'Assessment is withheld (NE). Score and CEFR remain null when evidence is insufficient or academic rules are pending.',
      pendingNotice:
        'Assessment is pending or still processing. No score has been computed.',
      failedNotice:
        'This attempt encountered a technical or assessment failure. Technical failures are kept separate from numeric zero scores.',
      cancelledNotice:
        'This session was cancelled before completion and is not academically scored.',
      dimensionsTitle: 'Rubric criterion breakdown',
      dimensionsEmpty:
        'Criterion-level rows are empty until researcher-approved rubrics (O-03) are configured.',
      questionsTitle: 'AI Activity question slots',
      questionSlotLabel: (position) => `Slot ${position}`,
      questionTextHidden: 'Question text hidden per O-05 visibility policy',
      submissionAccepted: 'Accepted response',
      vocabTitle: 'Vocab Focus reference items',
      vocabStatusLabels: {
        pending: 'Pending',
        in_progress: 'In progress',
        passed: 'Passed',
        exhausted: 'Exhausted',
        failed: 'Failed',
        skipped: 'Skipped',
      },
      openUnitAction: 'Open unit',
    },
    settings: {
      title: 'Account Settings',
      description:
        'Inspect your authenticated student profile, switch interface language, and manage your session.',
      noticeTitle: 'Profile updates unavailable in prototype',
      noticeBody:
        'Your account profile below comes from the live database session, while profile edits, password changes, and OAuth linking remain disabled until backend endpoints are wired.',
      profileTitle: 'Authenticated student profile',
      profileDescription:
        'Authoritative identity fields loaded from your server session.',
      nameLabel: 'Full name',
      emailLabel: 'Email address',
      roleLabel: 'Account role',
      statusLabel: 'Account status',
      createdLabel: 'Created at',
      updatedLabel: 'Last updated',
      editPreviewTitle: 'Profile edit preview (not persisted)',
      editPreviewDescription:
        'Test accessible form validation locally. Submitting never modifies your real database record.',
      displayNameField: 'Display name preview',
      displayNameRequired: 'Display name is required.',
      displayNameTooShort: 'Display name must be at least 2 characters.',
      savePreviewAction: 'Test profile update',
      resetPreviewAction: 'Restore real name',
      saveUnavailableFeedback:
        'Profile persistence endpoint is not enabled in this prototype. Your real database name remains unchanged.',
      languageTitle: 'Interface language',
      languageDescription:
        'Switch UI chrome between English and Indonesian. Hospitality practice content stays in English.',
      currentLocaleLabel: 'Current interface language',
      englishOption: 'English (EN)',
      indonesianOption: 'Bahasa Indonesia (ID)',
      localePolicyNote:
        'Persistent locale storage in your user profile remains open (O-09). Language switches apply via URL query state.',
      securityTitle: 'Security and sign-in methods',
      securityDescription:
        'Review available authentication capabilities for your student account.',
      authMethodLabel: 'Email and password',
      authMethodValue: 'Active (database-backed Better Auth)',
      passwordResetLabel: 'Password change / recovery',
      passwordResetUnavailable:
        'Unavailable in this prototype (no email delivery configured)',
      googleLinkLabel: 'Google account linking',
      googleLinkUnavailable: 'Unavailable in this prototype (O-09 / ADR-031)',
      signOutTitle: 'Active session',
      signOutDescription:
        'Signing out invalidates your real authentication session and clears all in-memory prototype practice state.',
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
      syntheticBadge: 'Data sintetis',
      simulationBadge: 'Hanya simulasi',
      noScore: 'Belum ada skor',
      openUnit: 'Buka unit',
      viewResult: 'Lihat hasil',
      unavailableActivity: 'Tidak tersedia',
      notFoundTitle: 'Konten tidak ditemukan',
      notFoundAction: 'Kembali ke katalog pembelajaran',
      academicOpenShort: 'Menunggu konfirmasi peneliti',
      noCombinedScore:
        'AI Conversation, AI Activity, dan Vocab Focus dinilai terpisah. Tidak ada skor gabungan.',
      activityNames: {
        conversation: 'AI Conversation',
        activity: 'AI Activity',
        vocab_focus: 'Vocab Focus',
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
          'AI Activity belum memiliki lima soal bank yang memenuhi syarat.',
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
        'Jumlah sesi sintetis pada unit terbit selama sesi peramban ini.',
      publishedUnitsLabel: 'Unit terbit',
      publishedScenariosLabel: 'Skenario tersedia',
      ownAttemptsLabel: 'Percobaan Anda',
      scoredAttemptsLabel: 'Percobaan berskor',
      searchLabel: 'Cari unit',
      searchPlaceholder:
        'Cari berdasarkan judul unit, ringkasan, atau tujuan...',
      activityFilterLabel: 'Aktivitas tersedia',
      allActivitiesOption: 'Semua aktivitas',
      unitVersionPrefix: 'Versi',
      objectivesCount: (count) => `${count} tujuan`,
      scenariosCount: (count) => `${count} skenario terbit`,
      noPublishedScenarios: 'Belum ada skenario terbit',
      emptyTitle: 'Tidak ada unit yang cocok',
      emptyFilteredDescription:
        'Tidak ada unit terbit yang sesuai dengan kata kunci atau filter aktivitas saat ini. Atur ulang filter untuk melihat semua unit terbit.',
      emptyNoUnitsDescription:
        'Belum ada unit yang diterbitkan untuk diakses mahasiswa.',
      errorTitle: 'Gagal memuat katalog pembelajaran',
      errorDescription:
        'Data contoh mahasiswa sedang tidak tersedia. Coba atur ulang sesi prototipe.',
      loadingLabel: 'Memuat daftar unit...',
    },
    unitDetail: {
      notFoundTitle: 'Unit tidak ditemukan atau belum tersedia',
      notFoundDescription:
        'Unit pembelajaran ini tidak ada atau belum diterbitkan untuk mahasiswa.',
      overviewTitle: 'Ringkasan unit',
      objectivesTitle: 'Tujuan pembelajaran',
      noObjectives:
        'Belum ada tujuan pembelajaran yang dicantumkan untuk unit ini.',
      materialsTitle: 'Materi belajar',
      materialsDescription:
        'Pelajari materi referensi perhotelan berikut sebelum memulai simulasi skenario.',
      statsTitle: 'Progres Anda di unit ini',
      statsDescription:
        'Jumlah percobaan sintetis Anda pada unit ini. Sesi tanpa skor tetap dipisahkan dari nilai nol.',
      attemptsInUnit: 'Percobaan di unit',
      scoredInUnit: 'Percobaan berskor',
      pendingOrWithheld: 'Menunggu / ditahan',
      failedOrCancelled: 'Gagal / dibatalkan',
      scenariosTitle: 'Skenario dan mode latihan',
      scenariosDescription:
        'Pilih mode latihan yang tersedia dalam skenario terbit. Mode yang nonaktif atau belum dikonfigurasi tidak dapat dimulai.',
      noScenariosTitle: 'Belum ada skenario terbit di unit ini',
      noScenariosDescription:
        'Skenario terbit akan tampil di sini setelah dosen mengaktifkan dan menerbitkannya.',
      practiceHeading: 'Mode latihan',
      startActivity: {
        conversation: 'Buka AI Conversation',
        activity: 'Buka AI Activity',
        vocab_focus: 'Buka Vocab Focus',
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
        'AI Activity membutuhkan tepat lima soal unik yang memenuhi syarat. Soal pengganti tidak dibuat otomatis.',
      returnToUnit: 'Kembali ke unit',
      returnToCatalog: 'Buka katalog pembelajaran',
      simulationNoticeTitle: 'Mode simulasi: tanpa mikrofon atau AI terhubung',
      simulationNoticeBody:
        'Kontrol di bawah ini hanya memindahkan status simulasi di memori lokal. Tidak ada audio yang direkam, tidak ada WebSocket, dan tidak ada skor akademik yang dihitung.',
      sessionCompletedTitle: 'Sesi latihan tercatat secara lokal',
      sessionCancelledTitle: 'Sesi latihan dibatalkan',
      viewSessionRecord: 'Lihat sesi di riwayat',
      startNewAttempt: 'Mulai percobaan baru',
      cancelSessionAction: 'Batalkan sesi',
      cancelConfirmTitle: 'Batalkan sesi latihan aktif?',
      cancelConfirmDescription:
        'Pembatalan langsung mengakhiri percobaan ini dengan status Dibatalkan dan tanpa skor akademik.',
      cancelConfirmAction: 'Konfirmasi batal',
      stayAction: 'Lanjutkan latihan',
      stateErrorTitle: 'Gagal memperbarui status simulasi',
    },
    conversation: {
      title: 'Simulasi AI Conversation',
      contextTitle: 'Ringkasan skenario dan aturan terbuka',
      contextSummaryLabel: 'Konteks skenario',
      studentRoleLabel: 'Peran Anda',
      studentRoleFallback: 'Staf perhotelan (sesuai konteks skenario)',
      initiatorLabel: 'Pemulai giliran simulasi',
      initiatorStudent: 'Mahasiswa memulai atau merespons lebih dulu',
      initiatorGuest: 'Virtual Guest memulai percakapan',
      policyNoteTitle: 'Kebijakan akademik terbuka (O-04)',
      policyNoteBody:
        'Tampilan transkrip, batas waktu diam, durasi maksimum, dan penilaian sesi tidak lengkap belum ditetapkan karena keputusan peneliti masih terbuka.',
      turnsLabel: 'Giliran simulasi',
      interruptionsLabel: 'Interupsi (barge-in)',
      startAction: 'Mulai simulasi Conversation',
      simulateStudentTurn: 'Simulasikan ucapan mahasiswa',
      simulateGuestTurn: 'Simulasikan balasan Virtual Guest',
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
          'Mulai simulasi untuk mencoba giliran berbicara mahasiswa, balasan tamu virtual, barge-in, dan penyelesaian sesi.',
        listening:
          'Status mikrofon simulasi aktif. Picu ucapan mahasiswa, balasan tamu, atau akhiri percakapan.',
        guestSpeaking:
          'Audio simulasi Virtual Guest sedang diputar. Anda dapat memotong (barge-in) atau menyelesaikan giliran.',
        interrupted:
          'Barge-in simulasi langsung menghentikan pemutaran tamu sebelumnya. Lanjut berbicara atau akhiri sesi.',
        finished: 'Sesi percakapan telah berakhir.',
        assessmentPending:
          'Sesi tersimpan di memori lokal dengan status Menunggu penilaian. Belum ada penilaian rubrik nyata di prototipe ini.',
        cancelled:
          'Sesi berakhir dengan status Dibatalkan. Sesi batal tidak pernah dinilai nol.',
      },
      pendingResultTitle: 'Penilaian pasca-sesi menunggu',
      pendingResultBody:
        'Pada sistem produksi, evaluasi rubrik berjalan asinkron setelah panggilan selesai. Simulasi lokal ini menjaga skor tetap kosong (null) dan mencatat percobaan ke riwayat.',
      cancelledResultBody:
        'Percobaan ini dibatalkan sebelum selesai dan tercatat di riwayat dengan status Tidak dinilai.',
    },
    activity: {
      title: 'Simulasi AI Activity',
      progressLabel: (answered) => `${answered} / 5 terjawab`,
      policyNoticeTitle: 'Aturan lima soal dan kebijakan terbuka (O-05)',
      policyNoticeBody:
        'Tepat lima soal bank yang memenuhi syarat dipilih per sesi tanpa pembuatan soal palsu. Visibilitas teks soal, batas putar ulang, dan rekam ulang masih menunggu persetujuan peneliti.',
      startAction: 'Mulai Activity 5 soal',
      slotHeading: (position) => `Soal ${position} dari 5`,
      slotIdentifierLabel: 'ID soal terpilih',
      audioPromptTitle: 'Audio soal simulasi',
      audioPromptDescription:
        'Teks soal disembunyikan secara default hingga kebijakan visibilitas O-05 ditetapkan. Gunakan kontrol simulasi pemutaran audio di bawah ini untuk menandai soal sudah didengar.',
      playAudioAction: 'Simulasikan putar audio soal',
      replayAudioAction: 'Simulasikan putar ulang',
      audioPlayedBadge: 'Audio diputar',
      audioNotPlayedBadge: 'Belum diputar',
      submitAnswerAction: 'Simulasikan jawaban lisan',
      answerRecordedBadge: 'Jawaban tercatat',
      answerPendingBadge: 'Menunggu jawaban',
      previousSlot: 'Soal sebelumnya',
      nextSlot: 'Soal berikutnya',
      finishAllAction: 'Kirim seluruh 5 jawaban',
      finishEarlyAction: 'Akhiri sesi lebih awal',
      finishEarlyConfirmTitle: 'Akhiri AI Activity sebelum 5 jawaban selesai?',
      finishEarlyConfirmDescription: (answered) =>
        `Anda baru mencatat ${answered} dari 5 jawaban. Mengakhiri sekarang akan mencatat penyelesaian manual lebih awal, bukan pengiriman lengkap 5 soal.`,
      finishEarlyConfirmAction: 'Akhiri lebih awal',
      completedAllTitle: 'Seluruh 5 respons simulasi tercatat',
      completedAllBody:
        'Penilaian akhir hanya berjalan setelah lima jawaban selesai di produksi. Percobaan lokal ini dicatat dengan status Menunggu penilaian tanpa skor buatan.',
      completedEarlyTitle: 'Activity diakhiri lebih awal (manual)',
      completedEarlyBody: (answered) =>
        `Sesi diakhiri manual dengan ${answered} dari 5 respons tercatat. Status ini dipisahkan dari penyelesaian penuh 5 soal.`,
      cancelledBody:
        'Activity dibatalkan oleh mahasiswa. Tidak ada jawaban yang dinilai.',
    },
    vocab: {
      title: 'Simulasi Vocab Focus',
      progressLabel: (completed, total) => `${completed} / ${total} item`,
      policyNoticeTitle: 'Parameter akademik belum ditetapkan (O-03 / O-06)',
      policyNoticeBody:
        'Ambang pelafalan, jumlah item, batas ulang, status exhausted, dan rumus agregasi skor sesi belum disetujui. Prototipe ini hanya menyediakan penanda simulasi tanpa skor numerik.',
      startAction: 'Mulai simulasi Vocab Focus',
      itemHeading: (position, total) => `Item ${position} dari ${total}`,
      textKindLabels: {
        word: 'Kata',
        phrase: 'Frasa',
        sentence: 'Kalimat',
      },
      referenceLabel: 'Teks referensi',
      attemptCounter: (count) => `Bacaan simulasi: ${count}`,
      simulatePassAction: 'Simulasikan bacaan (memenuhi standar)',
      simulateRetryAction: 'Simulasikan bacaan (perlu ulang)',
      retryPromptTitle: 'Pratinjau status ulang',
      retryPromptBody:
        'Bacaan simulasi ditandai perlu percobaan ulang. Batas percobaan ulang dan aturan exhaustion masih terbuka (O-06).',
      passMarkerTitle: 'Bacaan item ditandai',
      passMarkerBody:
        'Penanda bacaan simulasi tercatat secara lokal. Tidak ada skor numerik atau ambang pelafalan yang dibuat-buat.',
      nextItemAction: 'Item berikutnya',
      previousItemAction: 'Item sebelumnya',
      finishAction: 'Selesaikan Vocab Focus',
      completedTitle: 'Simulasi Vocab Focus selesai',
      completedBody:
        'Sesi tersimpan lokal dengan status Menunggu penilaian dan skor null hingga rumus skor akademik (O-03/O-06) disetujui.',
      cancelledBody:
        'Vocab Focus dibatalkan oleh mahasiswa. Tidak ada skor yang dicatat.',
    },
    history: {
      title: 'Riwayat Pembelajaran',
      description:
        'Tinjau percobaan latihan sintetis Anda sendiri pada AI Conversation, AI Activity, dan Vocab Focus.',
      summaryTitle: 'Rincian percobaan sesuai filter',
      summaryDescription:
        'Jumlah independen per status sesi. Sesi gagal, batal, menunggu, dan ditahan tidak pernah diubah menjadi nilai nol.',
      searchLabel: 'Cari sesi',
      searchPlaceholder: 'Cari skenario, unit, atau slug sesi...',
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
        date: 'Waktu mulai / dibuat',
        interaction: 'Interaksi',
        assessment: 'Penilaian',
        score: 'Skor',
        action: 'Detail',
      },
      emptyTitle: 'Tidak ada sesi yang cocok',
      emptyFilteredDescription:
        'Tidak ada sesi yang sesuai dengan filter aktif Anda. Atur ulang filter untuk melihat semua riwayat.',
      emptyNoSessionsDescription:
        'Belum ada percobaan latihan pada sesi peramban ini. Buka katalog pembelajaran untuk memulai simulasi.',
      browseUnitsAction: 'Buka katalog pembelajaran',
      totalLabel: 'Sesi sesuai filter',
      scoredLabel: 'Berskor',
      pendingLabel: 'Menunggu / ditahan',
      failedOrCancelledLabel: 'Gagal / dibatalkan',
    },
    resultDetail: {
      notFoundTitle: 'Sesi atau hasil tidak ditemukan',
      notFoundDescription:
        'Catatan sesi ini tidak ada atau bukan milik profil mahasiswa Anda.',
      titleFallback: 'Hasil Sesi Latihan',
      contextTitle: 'Konteks sesi',
      activityLabel: 'Jenis aktivitas',
      unitLabel: 'Unit',
      scenarioLabel: 'Skenario',
      interactionLabel: 'Status interaksi',
      assessmentLabel: 'Status penilaian',
      endReasonLabel: 'Alasan berakhir',
      startedAtLabel: 'Waktu mulai',
      endedAtLabel: 'Waktu selesai',
      sessionRefLabel: 'Referensi kanonis',
      versionsTitle: 'Pin versi keterlacakan',
      unitVersionLabel: 'Versi unit',
      scenarioVersionLabel: 'Versi skenario',
      configVersionLabel: 'Versi konfigurasi',
      rubricPinLabel: 'ID versi rubrik',
      aiPinLabel: 'ID versi konfigurasi AI',
      assessmentTitle: 'Hasil penilaian independen',
      scoreLabel: 'Skor aktivitas',
      zeroScoreNote:
        'Angka 0 merupakan hasil penilaian nyata dan tetap dibedakan dari status ditahan, menunggu, atau gagal.',
      meanLabel: 'Rata-rata terbobot',
      cefrLabel: 'Estimasi CEFR',
      assessedAtLabel: 'Dinilai pada',
      feedbackTitle: 'Umpan balik tertulis',
      feedbackUnavailable:
        'Belum ada umpan balik tertulis untuk percobaan ini.',
      unresolvedMetric: 'Belum ditetapkan (O-03)',
      withheldNotice:
        'Penilaian ditahan (NE). Skor dan CEFR tetap bernilai null bila bukti tidak memadai atau aturan akademik masih tertunda.',
      pendingNotice:
        'Penilaian sedang menunggu atau diproses. Belum ada skor yang dihitung.',
      failedNotice:
        'Percobaan ini mengalami kendala teknis atau kegagalan penilaian. Kegagalan teknis dipisahkan dari skor nol.',
      cancelledNotice:
        'Sesi ini dibatalkan sebelum selesai dan tidak dinilai secara akademik.',
      dimensionsTitle: 'Rincian kriteria rubrik',
      dimensionsEmpty:
        'Baris per kriteria masih kosong hingga rubrik resmi peneliti (O-03) dikonfigurasi.',
      questionsTitle: 'Slot soal AI Activity',
      questionSlotLabel: (position) => `Slot ${position}`,
      questionTextHidden:
        'Teks soal disembunyikan sesuai kebijakan visibilitas O-05',
      submissionAccepted: 'Jawaban diterima',
      vocabTitle: 'Daftar referensi Vocab Focus',
      vocabStatusLabels: {
        pending: 'Menunggu',
        in_progress: 'Berlangsung',
        passed: 'Lulus standar',
        exhausted: 'Batas habis',
        failed: 'Gagal',
        skipped: 'Dilewati',
      },
      openUnitAction: 'Buka unit',
    },
    settings: {
      title: 'Pengaturan Akun',
      description:
        'Lihat profil mahasiswa terautentikasi Anda, ganti bahasa antarmuka, dan kelola sesi.',
      noticeTitle: 'Pembaruan profil belum aktif pada prototipe ini',
      noticeBody:
        'Profil akun di bawah berasal dari sesi basis data nyata, sedangkan perubahan profil, kata sandi, dan tautan OAuth masih nonaktif hingga endpoint backend tersedia.',
      profileTitle: 'Profil mahasiswa terautentikasi',
      profileDescription:
        'Identitas otoritatif yang dimuat dari sesi server Anda.',
      nameLabel: 'Nama lengkap',
      emailLabel: 'Alamat email',
      roleLabel: 'Peran akun',
      statusLabel: 'Status akun',
      createdLabel: 'Dibuat pada',
      updatedLabel: 'Terakhir diperbarui',
      editPreviewTitle: 'Pratinjau ubah profil (tidak disimpan)',
      editPreviewDescription:
        'Uji validasi formulir secara lokal. Pengiriman tidak mengubah catatan basis data nyata Anda.',
      displayNameField: 'Pratinjau nama tampilan',
      displayNameRequired: 'Nama tampilan wajib diisi.',
      displayNameTooShort: 'Nama tampilan minimal 2 karakter.',
      savePreviewAction: 'Uji pembaruan profil',
      resetPreviewAction: 'Pulihkan nama asli',
      saveUnavailableFeedback:
        'Endpoint penyimpanan profil belum diaktifkan pada prototipe ini. Nama asli di basis data tetap tidak berubah.',
      languageTitle: 'Bahasa antarmuka',
      languageDescription:
        'Ubah tampilan antarmuka antara Bahasa Inggris dan Bahasa Indonesia. Konten latihan perhotelan tetap berbahasa Inggris.',
      currentLocaleLabel: 'Bahasa antarmuka aktif',
      englishOption: 'English (EN)',
      indonesianOption: 'Bahasa Indonesia (ID)',
      localePolicyNote:
        'Penyimpanan preferensi bahasa secara permanen di profil pengguna masih terbuka (O-09). Pergantian bahasa diterapkan melalui parameter URL.',
      securityTitle: 'Keamanan dan metode masuk',
      securityDescription:
        'Tinjau kapabilitas autentikasi yang tersedia untuk akun mahasiswa Anda.',
      authMethodLabel: 'Email dan kata sandi',
      authMethodValue: 'Aktif (Better Auth berbasis basis data)',
      passwordResetLabel: 'Ubah / pulihkan kata sandi',
      passwordResetUnavailable:
        'Belum tersedia di prototipe ini (pengiriman email belum aktif)',
      googleLinkLabel: 'Tautan akun Google',
      googleLinkUnavailable: 'Belum tersedia di prototipe ini (O-09 / ADR-031)',
      signOutTitle: 'Sesi aktif',
      signOutDescription:
        'Keluar akan mengakhiri sesi autentikasi nyata Anda dan membersihkan seluruh status simulasi prototipe di memori.',
      signOutAction: 'Keluar',
      signOutError: 'Tidak dapat keluar saat ini. Silakan coba lagi.',
    },
  },
};

export function getStudentUiCopy(locale: UiLocale): StudentUiCopy {
  return STUDENT_UI_COPY[locale];
}
