import type { UiLocale } from '@/lib/ui/types';
import type { LecturerXlsxFailureKind } from '@/features/results/lecturer-xlsx-download';

export interface LecturerCopy {
  nav: {
    workspaceNavLabel: string;
    dashboard: string;
    learning: string;
    users: string;
    results: string;
    settings: string;
    backToDashboard: string;
    backToLearning: string;
    backToUsers: string;
    backToResults: string;
  };
  common: {
    syntheticNoticeTitle: string;
    syntheticNoticeBody: string;
    academicOpenTitle: string;
    academicOpenBody: string;
    unresolvedValue: string;
    notSet: string;
    unavailableLabel: string;
    saveDraft: string;
    createDraft: string;
    cancel: string;
    deleteDraft: string;
    publishSynthetic: string;
    unpublishSynthetic: string;
    disableSynthetic: string;
    restoreDraftSynthetic: string;
    unsavedTitle: string;
    unsavedDescription: string;
    leaveWithoutSaving: string;
    stayAndEdit: string;
    lockedPublishedTitle: string;
    lockedPublishedBody: string;
    readinessTitle: string;
    readinessReady: string;
    readinessReadyNote: string;
    readinessPublished: string;
    readinessPublishedNote: string;
    publishedInactive: string;
    publishedInactiveNote: string;
    readinessBlocked: string;
    blockingTag: string;
    advisoryTag: string;
    savedFeedback: string;
    deletedFeedback: string;
    statusUpdatedFeedback: string;
    errorPrefix: string;
    noScoreRecorded: string;
    addItem: string;
    removeItem: string;
  };
  readinessIssues: Record<string, string>;
  learning: {
    title: string;
    description: string;
    createUnitCta: string;
    searchPlaceholder: string;
    statusFilterLabel: string;
    allStatuses: string;
    tableCaption: string;
    tableDescription: string;
    unitCountLabel: (count: number) => string;
    draftChangesBadge: string;
    columns: {
      unit: string;
      status: string;
      scenarios: string;
      sessions: string;
      updatedAt: string;
      action: string;
    };
    manageAction: string;
    emptyTitle: string;
    emptyDescription: string;
    filteredEmptyTitle: string;
    filteredEmptyDescription: string;
    statePreviewLabel: string;
    stateReady: string;
    stateLoading: string;
    stateError: string;
    loadingLabel: string;
    errorTitle: string;
    errorDescription: string;
  };
  unitCreate: {
    title: string;
    description: string;
    newUnitBadge: string;
    guidanceTitle: string;
    guidanceBody: string;
    requiredTitle: string;
    requiredItem: string;
    optionalNote: string;
    unitInfoTitle: string;
    titleLabel: string;
    titlePlaceholder: string;
    slugLabel: string;
    slugDescription: string;
    slugPlaceholder: string;
    summaryLabel: string;
    summaryPlaceholder: string;
    objectivesTitle: string;
    objectivesDescription: string;
    objectivesCount: (count: number) => string;
    objectivesEmpty: string;
    objectivePlaceholder: string;
    addObjective: string;
    materialsTitle: string;
    materialsDescription: string;
    materialLabel: string;
    validationTitleRequired: string;
    validationSlugInvalid: string;
    validationSlugInUse: string;
    unsavedChanges: string;
  };
  unitDetail: {
    notFoundTitle: string;
    notFoundDescription: string;
    infoTitle: string;
    scenariosTitle: string;
    scenariosDescription: string;
    createScenarioCta: string;
    noScenariosTitle: string;
    noScenariosDescription: string;
    scenarioColumns: {
      scenario: string;
      status: string;
      activities: string;
      questions: string;
      vocab: string;
      action: string;
    };
    manageScenario: string;
    statsTitle: string;
    statsDescription: string;
    publishConfirmTitle: string;
    publishConfirmDescription: string;
    unpublishConfirmTitle: string;
    unpublishConfirmDescription: string;
    disableConfirmTitle: string;
    disableConfirmDescription: string;
    deleteConfirmTitle: string;
    deleteConfirmDescription: string;
    deleteBlockedWithSessions: string;
  };
  scenarioCreate: {
    title: string;
    description: string;
    parentMissingTitle: string;
    parentMissingDescription: string;
    infoTitle: string;
    titleLabel: string;
    titlePlaceholder: string;
    slugLabel: string;
    slugDescription: string;
    slugPlaceholder: string;
    summaryLabel: string;
    summaryPlaceholder: string;
    contextLabel: string;
    contextDescription: string;
    contextPlaceholder: string;
    objectivesTitle: string;
    objectivePlaceholder: string;
    addObjective: string;
    validationTitleRequired: string;
    validationContextRequired: string;
    validationSlugInvalid: string;
    validationSlugInUse: string;
  };
  scenarioDetail: {
    notFoundTitle: string;
    notFoundDescription: string;
    tabsLabel: string;
    tabs: {
      overview: string;
      conversation: string;
      activity: string;
      vocab: string;
    };
    availabilityTitle: string;
    availabilityDescription: string;
    activityLabels: {
      conversation: string;
      activity: string;
      vocab_focus: string;
    };
    availabilityEnabled: string;
    availabilityDisabled: string;
    availabilityErrors: {
      insufficientQuestions: string;
      noVocab: string;
      noContext: string;
    };
    overview: {
      metadataTitle: string;
      titleLabel: string;
      summaryLabel: string;
      contextLabel: string;
      objectivesTitle: string;
      notesLabel: string;
      statsTitle: string;
      statsDescription: string;
    };
    conversation: {
      title: string;
      description: string;
      initiatorLabel: string;
      initiatorAi: string;
      initiatorStudent: string;
      studentRoleLabel: string;
      guestNameLabel: string;
      guestBriefLabel: string;
      meaningLabel: string;
      dialoguesTitle: string;
      speakerStudent: string;
      speakerGuest: string;
      dialogueLinePlaceholder: string;
      addDialogueLine: string;
      rulesTitle: string;
      rulePlaceholder: string;
      addRule: string;
      factsTitle: string;
      factKeyPlaceholder: string;
      factDescPlaceholder: string;
      factValuePlaceholder: string;
      addFact: string;
      unresolvedLimitsTitle: string;
      inactivityLimitLabel: string;
      maxDurationLabel: string;
      limitsUnresolvedValue: string;
    };
    activity: {
      title: string;
      description: string;
      readinessSummary: string;
      eligibleCountLabel: string;
      minimumRequiredNote: string;
      addQuestionTitle: string;
      questionTextLabel: string;
      questionTextPlaceholder: string;
      referenceAnswerLabel: string;
      referenceAnswerPlaceholder: string;
      expectedPointsLabel: string;
      expectedPointsPlaceholder: string;
      eligibleCheckboxLabel: string;
      categoryLabel: string;
      categoryLabels: {
        true_false: string;
        short_answer: string;
        sentence_completion: string;
        case_study: string;
      };
      unclassifiedCategoryLabel: string;
      sourceKeyLabel: string;
      sourceKeyPlaceholder: string;
      sourceKeyHint: string;
      categoryCountsLabel: string;
      categoryRequiredNote: string;
      categoryReadyLabel: string;
      categoryIncompleteLabel: string;
      legacyCategoryHint: string;
      activityReadinessReadyLabel: string;
      activityReadinessBlockedLabel: string;
      activityReadinessLoadingLabel: string;
      activityReadinessLoading: string;
      activityReadinessError: string;
      activityReadinessBlocked: string;
      categoryInventoryCompleteNotice: string;
      categoryRequiredForNew: string;
      questionTextRequired: string;
      activityIssueLabels: Record<string, string>;
      maxPointsUnit: string;
      addQuestionAction: string;
      bankEmptyTitle: string;
      bankEmptyDescription: string;
      audioPreviewLabel: string;
      audioPreviewNotice: string;
      cycleAudioPreview: string;
      audioStatuses: {
        not_generated: string;
        pending: string;
        ready: string;
        failed: string;
      };
      generateAllTts: string;
      generateAllDisabledNotice: string;
      generateAllMockNotice: string;
      approveAllAudio: string;
      generateAudio: string;
      regenerateAudio: string;
      regenerateApprovedConfirmTitle: string;
      regenerateApprovedConfirmDescription: string;
      approveAudio: string;
      audioCountsLabel: string;
      totalQuestionsLabel: string;
      notGeneratedCountLabel: string;
      awaitingApprovalCountLabel: string;
      approvedCountLabel: string;
      unprocessedCountLabel: string;
      unsavedLabel: string;
      discardChangesAction: string;
      unsavedNotice: string;
      approveAllConfirmTitle: string;
      approveAllConfirmDescription: string;
      loadingAudioStatus: string;
      settingsTitle: string;
      settingsDescription: string;
      saveSettingsAction: string;
      replayLimitFieldLabel: string;
      showQuestionTextFieldLabel: string;
      maxAnswerDurationSecondsLabel: string;
      maxAnswerSubmissionsFieldLabel: string;
      showQuestionTextUnconfiguredOption: string;
      showQuestionTextTrueOption: string;
      showQuestionTextFalseOption: string;
      replayLimitInvalid: string;
      durationInvalid: string;
      submissionsInvalid: string;
      settingsStaleConflict: string;
      settingsUnsavedNotice: string;
      questionsUnsavedNotice: string;
    };
    vocab: {
      title: string;
      description: string;
      addItemTitle: string;
      referenceTextLabel: string;
      referenceTextPlaceholder: string;
      textKindLabel: string;
      kinds: {
        word: string;
        phrase: string;
        sentence: string;
      };
      eligibleCheckboxLabel: string;
      addItemAction: string;
      poolEmptyTitle: string;
      poolEmptyDescription: string;
      trainingConfigTitle: string;
      trainingConfigDescription: string;
      itemCountLabel: string;
      minimumScoreLabel: string;
      maxAttemptsLabel: string;
      audioEnabledLabel: string;
      audioReplayLabel: string;
      scoringFormulaLabel: string;
      scoringFormulaValue: string;
      settingsTitle: string;
      settingsDescription: string;
      saveSettingsAction: string;
      savingSettingsAction: string;
      settingsSavedFeedback: string;
      settingsStaleError: string;
      settingsInvalidError: string;
      settingsUnsavedNotice: string;
      settingsBlockedNotice: string;
      audioUnsetOption: string;
      audioRequiredOption: string;
      audioDisabledOption: string;
      policyPreservedNotice: string;
    };
  };
  users: {
    title: string;
    description: string;
    studentsTitle: string;
    studentsDescription: string;
    lecturersTitle: string;
    lecturersDescription: string;
    searchPlaceholder: string;
    statusFilterLabel: string;
    allStatuses: string;
    roleFilterLabel: string;
    allRoles: string;
    roleStudent: string;
    roleLecturer: string;
    loadingLabel: string;
    errorTitle: string;
    errorDescription: string;
    emptyTitle: string;
    emptyDescription: string;
    columns: {
      name: string;
      email: string;
      role: string;
      locale: string;
      status: string;
      action: string;
    };
    inspectAction: string;
    toggleActiveAction: string;
    toggleInactiveAction: string;
    confirmToggleTitle: string;
    confirmActivateBody: string;
    confirmDeactivateBody: string;
    currentAccountBadge: string;
    lecturerReadOnlyTag: string;
    realAccountNote: string;
  };
  invitations: {
    title: string;
    description: string;
    emailLabel: string;
    emailPlaceholder: string;
    emailHelper: string;
    emailInvalid: string;
    createAction: string;
    creatingAction: string;
    createSuccess: string;
    listCaption: string;
    countLabel: (count: number) => string;
    loadingLabel: string;
    errorTitle: string;
    errorDescription: string;
    emptyTitle: string;
    emptyDescription: string;
    columns: {
      email: string;
      status: string;
      createdAt: string;
      expiresAt: string;
      action: string;
    };
    statuses: {
      pending: string;
      accepted: string;
      revoked: string;
      expired: string;
    };
    revokeAction: string;
    confirmRevokeTitle: string;
    confirmRevokeBody: (email: string) => string;
    revokeSuccess: string;
    genericError: string;
    deliveryFailureError: string;
  };
  userDetail: {
    notFoundTitle: string;
    notFoundDescription: string;
    loadingLabel: string;
    errorTitle: string;
    errorDescription: string;
    profileTitle: string;
    slugLabel: string;
    copySlugAction: string;
    copiedSlugFeedback: string;
    localeLabel: string;
    createdLabel: string;
    updatedLabel: string;
    statusLecturerBlockedNote: string;
    statsTitle: string;
    statsDescription: string;
    statsSummaryLabel: string;
    statsActivityLabel: string;
    historyTitle: string;
    historyDescription: string;
    historyEmptyTitle: string;
    historyEmptyDescription: string;
    inspectResultAction: string;
  };
  xlsxExport: {
    exportDataLabel: string;
    downloadReportLabel: string;
    downloadExcelOption: string;
    preparingLabel: string;
    successTitle: string;
    successMessage: string;
    errors: Record<LecturerXlsxFailureKind, string>;
  };
  results: {
    title: string;
    description: string;
    searchPlaceholder: string;
    studentFilterLabel: string;
    unitFilterLabel: string;
    scenarioFilterLabel: string;
    activityFilterLabel: string;
    interactionFilterLabel: string;
    assessmentFilterLabel: string;
    dateFromLabel: string;
    dateToLabel: string;
    dateRangeNote: string;
    periodFilterLabel: string;
    allOption: string;
    loadMoreLabel: string;
    loadingMoreLabel: string;
    lookupRetryLabel: string;
    interactionStatuses: Record<
      | 'created'
      | 'active'
      | 'interrupted'
      | 'finished'
      | 'failed'
      | 'cancelled',
      string
    >;
    assessmentStatuses: Record<
      | 'pending'
      | 'processing'
      | 'completed'
      | 'withheld'
      | 'failed'
      | 'not_applicable',
      string
    >;
    periods: {
      all: string;
      last_24h: string;
      last_7d: string;
      older: string;
    };
    statsTitle: string;
    statsDescription: string;
    matchingResultsLabel: string;
    allTimeScoredLabel: (activity: string) => string;
    loadingLabel: string;
    resetFiltersLabel: string;
    tableCaption: string;
    columns: {
      student: string;
      activity: string;
      unitScenario: string;
      status: string;
      score: string;
      createdAt: string;
      action: string;
    };
    inspectAction: string;
    emptyTitle: string;
    emptyDescription: string;
  };
  resultDetail: {
    notFoundTitle: string;
    notFoundDescription: string;
    studentCardTitle: string;
    inspectStudentAction: string;
    sessionOverviewTitle: string;
    activityLabel: string;
    interactionLabel: string;
    assessmentLabel: string;
    feedbackStatusLabel: string;
    endReasonLabel: string;
    endReasonPending: string;
    endReasons: Record<
      | 'manual_finish'
      | 'objectives_met'
      | 'inactivity'
      | 'duration_limit'
      | 'all_answers'
      | 'vocab_policy'
      | 'cancelled'
      | 'technical_failure',
      string
    >;
    durationLabel: string;
    startedAtLabel: string;
    endedAtLabel: string;
    assessmentCardTitle: string;
    scoreLabel: string;
    scoreScaleSuffix: string;
    meanLabel: string;
    cefrLabel: string;
    assessedAtLabel: string;
    unresolvedMetric: string;
    feedbackLabel: string;
    noFeedback: string;
    dimensionsTitle: string;
    dimensionsEmpty: string;
    strongestCriterion: string;
    focusCriterion: string;
    radarChartLabel: string;
    versionsTitle: string;
    unitVersionLabel: string;
    scenarioVersionLabel: string;
    configVersionLabel: string;
    provenanceLabel: string;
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
    vocabTextKindLabels: Record<'word' | 'phrase' | 'sentence', string>;
    activityNames: Record<'conversation' | 'activity' | 'vocab_focus', string>;
    speechEvidenceTitle: string;
    speechAverageTitle: string;
    speechSegmentsTitle: string;
    speechSegmentLabel: (index: number) => string;
    showAllSegments: (count: number) => string;
    showFewerSegments: string;
    speechStatusLabels: Record<string, string>;
    accuracyLabel: string;
    fluencyLabel: string;
    completenessLabel: string;
    prosodyLabel: string;
    pronunciationLabel: string;
    statusPreviewTitle: string;
    statusPreviewDescription: string;
    previewWithheldAction: string;
    previewPendingAction: string;
    previewFailedAction: string;
    previewConfirmTitle: string;
    previewConfirmBody: string;
    scoreClearedNote: string;
  };
  settings: {
    title: string;
    description: string;
    accountPreferencesTitle: string;
    accountPreferencesDescription: string;
    nameLabel: string;
    emailLabel: string;
    roleLabel: string;
    statusLabel: string;
    slugLabel: string;
    languageLabel: string;
    languageHelper: string;
    localeSavedFeedback: string;
    localeSaveError: string;
    appearanceLabel: string;
    appearanceDescription: string;
    darkModeOption: string;
    lightModeOption: string;
    appearanceSaved: string;
    securityTitle: string;
    securityDescription: string;
    editProfileTitle: string;
    editProfileDescription: string;
    nameRequired: string;
    nameTooShort: string;
    saveProfileAction: string;
    profileSavedFeedback: string;
    profileSaveError: string;
    staleProfileError: string;
    changePasswordTitle: string;
    changePasswordDescription: string;
    currentPasswordLabel: string;
    newPasswordLabel: string;
    confirmPasswordLabel: string;
    currentPasswordRequired: string;
    newPasswordMinLength: string;
    newPasswordSameAsCurrent: string;
    confirmPasswordMismatch: string;
    showPasswordsLabel: string;
    savePasswordAction: string;
    passwordSavedFeedback: string;
    passwordInvalidCurrent: string;
    passwordSaveError: string;
    signOutNote: string;
  };
}

const COPY: Record<UiLocale, LecturerCopy> = {
  en: {
    nav: {
      workspaceNavLabel: 'Lecturer routes',
      dashboard: 'Dashboard',
      learning: 'Learning',
      users: 'Users',
      results: 'Results',
      settings: 'Settings',
      backToDashboard: 'Back to dashboard',
      backToLearning: 'Back to units',
      backToUsers: 'Back to users',
      backToResults: 'Back to results',
    },
    common: {
      syntheticNoticeTitle: 'Workspace notices',
      syntheticNoticeBody:
        'Changes to drafts and preview status apply to this session in your browser.',
      academicOpenTitle: 'Fields without an approved value',
      academicOpenBody:
        'Fields without an approved value stay empty. No default weights, thresholds, or retry limits are applied.',
      unresolvedValue: 'Not set',
      notSet: 'Not set',
      unavailableLabel: 'Unavailable',
      saveDraft: 'Save draft',
      createDraft: 'Create draft',
      cancel: 'Cancel',
      deleteDraft: 'Delete draft',
      publishSynthetic: 'Publish',
      unpublishSynthetic: 'Move to draft',
      disableSynthetic: 'Disable',
      restoreDraftSynthetic: 'Restore to draft',
      unsavedTitle: 'Discard unsaved changes?',
      unsavedDescription:
        'Leaving this form discards edits that have not been saved.',
      leaveWithoutSaving: 'Discard and leave',
      stayAndEdit: 'Stay on page',
      lockedPublishedTitle: 'Locked outside draft state',
      lockedPublishedBody:
        'Published or disabled entries cannot be edited directly to protect historical versions. Move this item back to draft to edit fields.',
      readinessTitle: 'Publication readiness checks',
      readinessReady: 'Ready to publish',
      readinessReadyNote: 'All publishing requirements are met.',
      readinessPublished: 'Published',
      readinessPublishedNote: 'Published and available to students.',
      publishedInactive: 'Published, but not visible to students',
      publishedInactiveNote:
        'Turn this activity on under Activity availability.',
      readinessBlocked: 'Blocked by readiness requirements',
      blockingTag: 'Required',
      advisoryTag: 'Advisory',
      savedFeedback: 'Changes saved.',
      deletedFeedback: 'Draft deleted.',
      statusUpdatedFeedback: 'Status updated.',
      errorPrefix: 'Action could not be completed',
      noScoreRecorded: 'No score recorded',
      addItem: 'Add',
      removeItem: 'Remove',
    },
    readinessIssues: {
      missing_title: 'Title is required before publishing.',
      missing_material:
        'Add learning material content before publishing this unit.',
      missing_context: 'Scenario context is required before publishing.',
      no_objectives: 'No learning objectives have been added yet.',
      no_scenarios: 'This unit does not contain any scenarios yet.',
      no_published_scenarios:
        'No scenarios in this unit are published for students yet.',
      insufficient_questions:
        'Catch the Point requires at least 5 distinct eligible questions before it can be enabled or published.',
      no_eligible_vocab:
        'Language Boost requires at least 1 eligible reference item before it can be enabled or published.',
      AI_CONFIGURATION_REQUIRED:
        'Ask an administrator to bind an approved AI configuration and matching rubric before publishing this content.',
      AI_CONFIGURATION_INVALID:
        'The bound AI configuration or its rubric is unsealed, mismatched, or incompatible with this activity.',
    },
    learning: {
      title: 'Learning Management',
      description:
        'Manage Beyond the Menu units, draft materials, scenarios, and publication readiness.',
      createUnitCta: 'Create unit',
      searchPlaceholder: 'Search by unit title or slug...',
      statusFilterLabel: 'Status',
      allStatuses: 'All statuses',
      tableCaption: 'Managed learning units',
      tableDescription:
        'Filter units by keyword or publication status and open a unit to edit materials or scenarios.',
      unitCountLabel: (count) => `${count} ${count === 1 ? 'unit' : 'units'}`,
      draftChangesBadge: 'Draft changes',
      columns: {
        unit: 'Unit',
        status: 'Status',
        scenarios: 'Scenarios',
        sessions: 'Sessions',
        updatedAt: 'Last updated',
        action: 'Action',
      },
      manageAction: 'Manage unit',
      emptyTitle: 'No units available',
      emptyDescription: 'Create a draft unit to begin structuring content.',
      filteredEmptyTitle: 'No units match these filters',
      filteredEmptyDescription:
        'Reset your search keyword or status filter to view all managed units.',
      statePreviewLabel: 'View state',
      stateReady: 'Loaded',
      stateLoading: 'Loading',
      stateError: 'Error',
      loadingLabel: 'Loading learning units...',
      errorTitle: 'Unable to load learning units',
      errorDescription:
        'A problem occurred while loading the unit catalog. Try again.',
    },
    unitCreate: {
      title: 'Create Unit',
      description:
        'Author a new draft unit with objectives and rich-text study materials.',
      newUnitBadge: 'New unit',
      guidanceTitle: 'What happens next',
      guidanceBody:
        'The unit is saved as a draft. Continue on the unit page to add scenarios and publish when it is ready.',
      requiredTitle: 'Required to save',
      requiredItem: 'Unit title',
      optionalNote: 'Slug, summary, objectives and materials are optional.',
      unitInfoTitle: 'Unit details',
      titleLabel: 'Unit title',
      titlePlaceholder: 'e.g. Handling Guest Complaints',
      slugLabel: 'Unit slug',
      slugDescription:
        'Lowercase letters, numbers, and hyphens only. Reserved word "create" is not allowed.',
      slugPlaceholder: 'e.g. handling-complaints',
      summaryLabel: 'Summary (optional)',
      summaryPlaceholder:
        'Short overview shown in the unit catalog and lecturer table.',
      objectivesTitle: 'Learning objectives',
      objectivesDescription:
        'Add clear hospitality speaking objectives for this unit.',
      objectivesCount: (count) => `${count} objective${count === 1 ? '' : 's'}`,
      objectivesEmpty:
        'No objectives yet. Objectives are optional but help students see the unit focus.',
      objectivePlaceholder: 'Enter an objective statement...',
      addObjective: 'Add objective',
      materialsTitle: 'Learning materials',
      materialsDescription:
        'Write or paste the unit study material. Use the toolbar to format headings, lists, tables and links.',
      materialLabel: 'Unit study material',
      validationTitleRequired: 'Unit title is required.',
      validationSlugInvalid:
        'Slug must use lowercase letters, numbers, and single hyphens (and cannot be "create").',
      validationSlugInUse: 'Another unit already uses this slug.',
      unsavedChanges: 'Unsaved changes',
    },
    unitDetail: {
      notFoundTitle: 'Unit not found',
      notFoundDescription:
        'No unit matches this slug. It may have been removed.',
      infoTitle: 'Unit content and materials',
      scenariosTitle: 'Scenarios in this unit',
      scenariosDescription:
        'Each scenario independently configures Meet the Guest, Catch the Point, and Language Boost.',
      createScenarioCta: 'Create scenario',
      noScenariosTitle: 'No scenarios in this unit yet',
      noScenariosDescription:
        'Create a scenario inside this unit to configure speaking activities.',
      scenarioColumns: {
        scenario: 'Scenario',
        status: 'Status',
        activities: 'Enabled activities',
        questions: 'Eligible questions',
        vocab: 'Vocab items',
        action: 'Action',
      },
      manageScenario: 'Configure scenario',
      statsTitle: 'Unit statistics',
      statsDescription:
        'Independent session counts recorded for this unit without combining activity scores.',
      publishConfirmTitle: 'Publish this unit?',
      publishConfirmDescription:
        'This marks the unit published and locks draft editing until it is moved back to draft.',
      unpublishConfirmTitle: 'Move unit back to draft?',
      unpublishConfirmDescription:
        'Moving this unit to draft unlocks editing and hides it from Student catalog views.',
      disableConfirmTitle: 'Disable this unit?',
      disableConfirmDescription:
        'Disabled units cannot be started by students.',
      deleteConfirmTitle: 'Delete draft unit?',
      deleteConfirmDescription:
        'This removes the draft unit and its draft scenarios.',
      deleteBlockedWithSessions:
        'Draft units with recorded sessions cannot be deleted.',
    },
    scenarioCreate: {
      title: 'Create Scenario',
      description: 'Add a new draft scenario inside the selected parent unit.',
      parentMissingTitle: 'Parent unit not found',
      parentMissingDescription:
        'Cannot create a scenario because the parent unit slug does not exist.',
      infoTitle: 'Scenario details',
      titleLabel: 'Scenario title',
      titlePlaceholder: 'e.g. Confirming Dietary Allergies',
      slugLabel: 'Scenario slug',
      slugDescription:
        'Lowercase letters, numbers, and hyphens only. Reserved word "create" is not allowed.',
      slugPlaceholder: 'e.g. dietary-allergies',
      summaryLabel: 'Summary (optional)',
      summaryPlaceholder: 'Brief summary visible in scenario lists.',
      contextLabel: 'Scenario context',
      contextDescription:
        'Grounded hospitality setting, guest request, and facts used for practice.',
      contextPlaceholder:
        'Describe the setting, role, and key facts for this scenario...',
      objectivesTitle: 'Scenario objectives',
      objectivePlaceholder: 'Enter a scenario objective...',
      addObjective: 'Add objective',
      validationTitleRequired: 'Scenario title is required.',
      validationContextRequired: 'Scenario context is required.',
      validationSlugInvalid:
        'Slug must use lowercase letters, numbers, and single hyphens (and cannot be "create").',
      validationSlugInUse: 'Another scenario already uses this slug.',
    },
    scenarioDetail: {
      notFoundTitle: 'Scenario not found in this unit',
      notFoundDescription:
        'The requested scenario slug does not exist or does not belong to this parent unit.',
      tabsLabel: 'Scenario configuration sections',
      tabs: {
        overview: 'Overview and availability',
        conversation: 'Meet the Guest',
        activity: 'Catch the Point',
        vocab: 'Language Boost',
      },
      availabilityTitle: 'Activity availability',
      availabilityDescription:
        'Enable or disable each activity independently. Invalid activities are blocked from enabling.',
      activityLabels: {
        conversation: 'Meet the Guest',
        activity: 'Catch the Point',
        vocab_focus: 'Language Boost',
      },
      availabilityEnabled: 'Enabled for published scenario',
      availabilityDisabled: 'Disabled or unconfigured',
      availabilityErrors: {
        insufficientQuestions:
          'At least 5 distinct eligible questions are required before enabling Catch the Point.',
        noVocab:
          'At least 1 eligible vocabulary reference is required before enabling Language Boost.',
        noContext:
          'Scenario context is required before enabling Meet the Guest.',
      },
      overview: {
        metadataTitle: 'Scenario metadata and notes',
        titleLabel: 'Scenario title',
        summaryLabel: 'Summary (optional)',
        contextLabel: 'Scenario context',
        objectivesTitle: 'Scenario objectives',
        notesLabel: 'Lecturer preparation notes (rich text)',
        statsTitle: 'Scenario statistics',
        statsDescription:
          'Independent activity counts for this scenario; no combined score.',
      },
      conversation: {
        title: 'Conversation references and Virtual Guest setup',
        description:
          'Lecturer-only context, role setup, reference dialogues, and rules. Kept separate from Student bundles.',
        initiatorLabel: 'Conversation initiator',
        initiatorAi: 'Virtual Guest initiates (AI)',
        initiatorStudent: 'Student initiates',
        studentRoleLabel: 'Student role',
        guestNameLabel: 'Virtual Guest label',
        guestBriefLabel: 'Guest brief',
        meaningLabel: 'Communicative meaning and purpose',
        dialoguesTitle: 'Reference dialogues',
        speakerStudent: 'Student',
        speakerGuest: 'Guest',
        dialogueLinePlaceholder: 'Add a dialogue turn...',
        addDialogueLine: 'Add dialogue turn',
        rulesTitle: 'Conversation rules',
        rulePlaceholder: 'Enter a grounding or interaction rule...',
        addRule: 'Add rule',
        factsTitle: 'Grounded scenario facts',
        factKeyPlaceholder: 'Fact key',
        factDescPlaceholder: 'Description',
        factValuePlaceholder: 'Value',
        addFact: 'Add fact',
        unresolvedLimitsTitle: 'Session timing policies (O-04)',
        inactivityLimitLabel: 'Inactivity limit',
        maxDurationLabel: 'Maximum duration',
        limitsUnresolvedValue: 'Unresolved (null, O-04)',
      },
      activity: {
        title: 'Catch the Point question bank and answer points',
        description:
          'Maintain bank questions, expected answer points, and question audio status.',
        readinessSummary: 'Catch the Point publishing checklist',
        eligibleCountLabel: 'Distinct eligible questions',
        minimumRequiredNote:
          'Each session uses 5 different questions from this bank. Questions that are not ready are never picked.',
        addQuestionTitle: 'Add bank question',
        questionTextLabel: 'Question prompt',
        questionTextPlaceholder: 'Enter an English spoken-response question...',
        referenceAnswerLabel: 'Reference answer (Lecturer only, optional)',
        referenceAnswerPlaceholder:
          'Expected hospitality reply for evaluation reference...',
        expectedPointsLabel: 'Expected answer points (one per line)',
        expectedPointsPlaceholder:
          'Acknowledge guest request\nConfirm time or item politely',
        eligibleCheckboxLabel: 'Eligible for random session selection',
        categoryLabel: 'Catch the Point category',
        categoryLabels: {
          true_false: 'True/False',
          short_answer: 'Short Answer',
          sentence_completion: 'Sentence Completion',
          case_study: 'Case Study',
        },
        unclassifiedCategoryLabel: 'Unclassified (legacy)',
        sourceKeyLabel: 'Source identifier (optional)',
        sourceKeyPlaceholder: 'U2-C1-01',
        sourceKeyHint:
          'Stable academic identifier from the source question bank. It must stay unique inside this bank draft; the database question key is assigned separately.',
        categoryCountsLabel: 'Eligible questions per category',
        categoryRequiredNote:
          'A five-question package needs 2 Case Study, 1 True/False, 1 Sentence Completion, and 1 Short Answer. Categorized banks stay drafts until category-aware session selection (B04) is implemented.',
        categoryReadyLabel: 'Category composition complete',
        categoryIncompleteLabel: 'Category composition incomplete',
        legacyCategoryHint:
          'This bank was authored before Catch the Point categories existed. Classify its questions here when you revise the draft.',
        activityReadinessReadyLabel: 'Publication ready',
        activityReadinessBlockedLabel: 'Not ready to publish',
        activityReadinessLoadingLabel: 'Checking readiness',
        activityReadinessLoading: 'Checking what is still needed...',
        activityReadinessError:
          'We could not check whether this is ready. Publishing stays off until the check succeeds.',
        activityReadinessBlocked: 'Before you can publish',
        categoryInventoryCompleteNotice:
          'Category inventory is complete. Publication also requires ready, reviewed TTS audio for every required category.',
        categoryRequiredForNew:
          'Select a question category before adding a new question.',
        questionTextRequired: 'Question text is required.',
        activityIssueLabels: {
          INSUFFICIENT_QUESTIONS:
            'At least 5 distinct eligible questions are required.',
          UNREVIEWED_QUESTION_AUDIO:
            'Create and approve audio for at least 5 questions.',
          UNCLASSIFIED_QUESTIONS:
            'Every eligible question must carry an academic category.',
          INSUFFICIENT_QUESTION_CATEGORIES:
            'Add the missing categories needed for one five-question package.',
          INSUFFICIENT_CATEGORY_AUDIO:
            'Each category needs enough questions with approved audio: 2 Case Study, 1 True/False, 1 Sentence Completion, 1 Short Answer.',
          VERSION_MISSING: 'Create a configuration draft first.',
          CONFIG_MISSING: 'Create the activity configuration first.',
          SUBTYPE_MISSING: 'Save the activity configuration first.',
          AI_CONFIGURATION_REQUIRED:
            'Ask an administrator to bind an approved AI configuration and matching rubric before publishing this content.',
          AI_CONFIGURATION_INVALID:
            'The bound AI configuration or its rubric is unsealed, mismatched, or incompatible with this activity.',
        },
        maxPointsUnit: 'points',
        addQuestionAction: 'Add question to bank',
        bankEmptyTitle: 'No questions in this bank yet',
        bankEmptyDescription:
          'Add at least 5 distinct eligible questions to make Catch the Point publishable.',
        audioPreviewLabel: 'Question audio status',
        audioPreviewNotice:
          'Audio files are prepared for each question before a session.',
        cycleAudioPreview: 'Cycle audio status',
        audioStatuses: {
          not_generated: 'Not generated',
          pending: 'Pending review',
          ready: 'Ready',
          failed: 'Failed',
        },
        generateAllTts: 'Generate All TTS',
        generateAllDisabledNotice:
          'Batch audio generation is available only in development. Generate audio for each question individually.',
        generateAllMockNotice:
          'Development only: generate placeholder audio for questions without audio. Existing audio is preserved; review is still required.',
        approveAllAudio: 'Approve All Audio',
        generateAudio: 'Generate Audio',
        regenerateAudio: 'Regenerate',
        regenerateApprovedConfirmTitle: 'Replace approved audio?',
        regenerateApprovedConfirmDescription:
          'Generating new audio replaces the approved asset and requires review again before publishing.',
        approveAudio: 'Approve Audio',
        audioCountsLabel: 'Question audio status',
        totalQuestionsLabel: 'Questions',
        notGeneratedCountLabel: 'No audio',
        awaitingApprovalCountLabel: 'Awaiting approval',
        approvedCountLabel: 'Approved',
        unprocessedCountLabel: 'Needs attention',
        unsavedLabel: 'Unsaved',
        discardChangesAction: 'Discard changes',
        unsavedNotice:
          'Save or discard question edits before generating or approving audio. Add, remove, and publish stay disabled while edits are unsaved.',
        approveAllConfirmTitle: 'Approve all pending audio?',
        approveAllConfirmDescription:
          'This will approve all generated question audio awaiting review in this Question Bank. Confirm that you have reviewed the audio and consider it suitable for publication.',
        loadingAudioStatus: 'Loading audio status',
        settingsTitle: 'Activity settings',
        settingsDescription:
          'Configure replay, question text visibility, answer duration, and re-recording limits. Leave a field empty to keep it unconfigured (null); saving creates or updates a draft without publishing.',
        saveSettingsAction: 'Save Settings',
        replayLimitFieldLabel: 'Audio replay limit',
        showQuestionTextFieldLabel: 'Show question text',
        maxAnswerDurationSecondsLabel: 'Maximum answer duration (seconds)',
        maxAnswerSubmissionsFieldLabel: 'Maximum answer submissions',
        showQuestionTextUnconfiguredOption: 'Unconfigured (null)',
        showQuestionTextTrueOption: 'Show question text',
        showQuestionTextFalseOption: 'Hide question text',
        replayLimitInvalid: 'Enter a non-negative whole number or leave empty.',
        durationInvalid:
          'Enter a positive duration in seconds with up to three decimal places or leave empty.',
        submissionsInvalid: 'Enter a positive whole number or leave empty.',
        settingsStaleConflict:
          'Activity configuration changed on the server. Latest configuration refreshed; review your edits and save again.',
        settingsUnsavedNotice:
          'Save or discard Activity settings before changing Question Bank content.',
        questionsUnsavedNotice:
          'Save or discard Question Bank edits before changing Activity settings.',
      },
      vocab: {
        title: 'Language Boost reference pool',
        description:
          'Manage English reference words, phrases, or sentences for pronunciation practice.',
        addItemTitle: 'Add reference text',
        referenceTextLabel: 'Reference text',
        referenceTextPlaceholder: 'e.g. complimentary appetizer',
        textKindLabel: 'Text kind',
        kinds: {
          word: 'Word',
          phrase: 'Phrase',
          sentence: 'Sentence',
        },
        eligibleCheckboxLabel: 'Eligible for session selection',
        addItemAction: 'Add to vocabulary pool',
        poolEmptyTitle: 'No vocabulary references yet',
        poolEmptyDescription:
          'Add eligible words, phrases, or sentences before enabling Language Boost.',
        trainingConfigTitle:
          'Training parameters and scoring policy (O-06 / FR-504)',
        trainingConfigDescription:
          'Scoring rules remain system-configured and cannot be modified in the Lecturer UI.',
        itemCountLabel: 'Items per session',
        minimumScoreLabel: 'Minimum threshold',
        maxAttemptsLabel: 'Max academic attempts',
        audioEnabledLabel: 'Reference audio playback',
        audioReplayLabel: 'Reference audio replay limit',
        scoringFormulaLabel: 'Scoring formula',
        scoringFormulaValue: 'System-configured / unresolved (O-03, O-06)',
        settingsTitle: 'Activity settings',
        settingsDescription:
          'Save these versioned settings separately from vocabulary content.',
        saveSettingsAction: 'Save settings',
        savingSettingsAction: 'Saving settings...',
        settingsSavedFeedback: 'Language Boost settings saved.',
        settingsStaleError:
          'Settings changed in another session. Reload before saving again.',
        settingsInvalidError: 'Check the highlighted settings before saving.',
        settingsUnsavedNotice:
          'Unsaved settings. Save or discard them before changing vocabulary content.',
        settingsBlockedNotice:
          'Finish the vocabulary content update before editing settings.',
        audioUnsetOption: 'Unconfigured (legacy)',
        audioRequiredOption: 'Required and reviewed',
        audioDisabledOption: 'Disabled',
        policyPreservedNotice:
          'Selection and progression policy values are preserved from the current configuration.',
      },
    },
    users: {
      title: 'User Management',
      description:
        'Inspect Student accounts, view your active Lecturer session, and check invitation status.',
      studentsTitle: 'Accounts',
      studentsDescription:
        'Filter accounts by role or status and manage Student access.',
      lecturersTitle: 'Lecturers and Invitations',
      lecturersDescription:
        'Current Lecturer session and invitation availability.',
      searchPlaceholder: 'Search by name, email, or slug...',
      statusFilterLabel: 'Account status',
      allStatuses: 'All statuses',
      roleFilterLabel: 'Role',
      allRoles: 'All roles',
      roleStudent: 'Student',
      roleLecturer: 'Lecturer',
      loadingLabel: 'Loading accounts...',
      errorTitle: 'Could not load accounts',
      errorDescription: 'Refresh the page or try again in a moment.',
      emptyTitle: 'No accounts match these filters',
      emptyDescription:
        'Adjust your search term or filters to view matching pilot accounts.',
      columns: {
        name: 'User',
        email: 'Email',
        role: 'Role',
        locale: 'Locale',
        status: 'Status',
        action: 'Action',
      },
      inspectAction: 'View detail',
      toggleActiveAction: 'Activate',
      toggleInactiveAction: 'Deactivate',
      confirmToggleTitle: 'Change account status?',
      confirmActivateBody:
        'This reactivates the Student account so they can sign in again.',
      confirmDeactivateBody:
        'This deactivates the Student account and immediately ends their active sessions while preserving all learning records.',
      currentAccountBadge: 'Authenticated session',
      lecturerReadOnlyTag: 'Read-only',
      realAccountNote:
        'Authenticated Lecturer profile. Lecturer status management is not available from this dashboard.',
    },
    invitations: {
      title: 'Lecturer invitations',
      description:
        'Invite a Lecturer by email and manage pending invitation links. Invitation emails expire after seven days.',
      emailLabel: 'Lecturer email',
      emailPlaceholder: 'lecturer@example.com',
      emailHelper:
        'The invitation is locked to this address and delivered through the configured SMTP relay. Sending a new invitation replaces a previous pending link only once the replacement email is delivered; if delivery fails, the previous invitation stays usable.',
      emailInvalid: 'Enter a valid email address.',
      createAction: 'Send invitation',
      creatingAction: 'Sending...',
      createSuccess:
        'Invitation sent. The recipient receives the acceptance link by email.',
      listCaption: 'Invitation history',
      countLabel: (count) =>
        `${count} ${count === 1 ? 'invitation' : 'invitations'}`,
      loadingLabel: 'Loading invitations...',
      errorTitle: 'Could not load invitations',
      errorDescription: 'Refresh the page or try again in a moment.',
      emptyTitle: 'No invitations yet',
      emptyDescription:
        'Send the first invitation to create a Lecturer account.',
      columns: {
        email: 'Email',
        status: 'Status',
        createdAt: 'Created',
        expiresAt: 'Expires',
        action: 'Action',
      },
      statuses: {
        pending: 'Pending',
        accepted: 'Accepted',
        revoked: 'Revoked',
        expired: 'Expired',
      },
      revokeAction: 'Revoke',
      confirmRevokeTitle: 'Revoke this invitation?',
      confirmRevokeBody: (email) =>
        `The pending invitation for ${email} stops working immediately. You can issue a new invitation afterwards.`,
      revokeSuccess: 'Invitation revoked.',
      genericError: 'The request could not be completed. Try again.',
      deliveryFailureError:
        'The invitation email could not be delivered. Any previous pending invitation remains usable.',
    },
    userDetail: {
      notFoundTitle: 'User not found',
      notFoundDescription: 'No user matches this slug.',
      loadingLabel: 'Loading user details...',
      errorTitle: 'Could not load user details',
      errorDescription: 'Refresh the page or return to the user list.',
      profileTitle: 'User profile',
      slugLabel: 'User ID',
      copySlugAction: 'Copy user ID',
      copiedSlugFeedback: 'Copied',
      localeLabel: 'Preferred locale',
      createdLabel: 'Created',
      updatedLabel: 'Updated',
      statusLecturerBlockedNote:
        'Lecturer account status management is not available from this dashboard.',
      statsTitle: 'Independent student statistics',
      statsDescription:
        'Persisted session volume across the three independent speaking activities.',
      statsSummaryLabel: 'Overview',
      statsActivityLabel: 'By activity',
      historyTitle: 'Student session history',
      historyDescription: 'Recent attempts associated with this participant.',
      historyEmptyTitle: 'No sessions recorded for this user',
      historyEmptyDescription:
        'This participant does not have any sessions yet.',
      inspectResultAction: 'Inspect result',
    },
    xlsxExport: {
      exportDataLabel: 'Export Data',
      downloadReportLabel: 'Download Report',
      downloadExcelOption: 'Download Excel (.xlsx)',
      preparingLabel: 'Preparing Excel file...',
      successTitle: 'Excel file downloaded',
      successMessage: 'The .xlsx workbook was saved to your device.',
      errors: {
        unauthorized: 'Your session has expired. Sign in again to export.',
        forbidden:
          'Excel export is unavailable for this account. Ask an administrator to check your access.',
        policy_unavailable:
          'Excel export is not enabled. Ask an administrator to enable the QA export policy.',
        not_found: 'This session is not available for export.',
        payload_too_large:
          'Too many sessions to export (limit {limit}). Narrow the date, unit, activity, or other filters and try again.',
        validation:
          'The current filters are invalid. Check the date range and filter values and try again.',
        empty: 'The export returned no data. Adjust the filters and try again.',
        network: 'Network error. Check your connection and try again.',
        unexpected:
          'The server returned an unexpected response. No file was saved. Try again.',
      },
    },
    results: {
      title: 'Learning Results',
      description:
        'Filter pilot results by participant, unit, activity type, and time period.',
      searchPlaceholder: 'Name, unit, scenario',
      studentFilterLabel: 'Student',
      unitFilterLabel: 'Unit',
      scenarioFilterLabel: 'Scenario',
      activityFilterLabel: 'Activity',
      interactionFilterLabel: 'Interaction status',
      assessmentFilterLabel: 'Assessment status',
      dateFromLabel: 'From date ({zone})',
      dateToLabel: 'To date ({zone}, inclusive)',
      dateRangeNote:
        'Calendar dates convert to {zone} boundaries; the start is inclusive and the end date includes the full {zone} day.',
      periodFilterLabel: 'Period',
      allOption: 'All',
      loadMoreLabel: 'Load more',
      loadingMoreLabel: 'Loading...',
      lookupRetryLabel: 'Retry',
      interactionStatuses: {
        created: 'Created',
        active: 'Active',
        interrupted: 'Interrupted',
        finished: 'Finished',
        failed: 'Failed',
        cancelled: 'Cancelled',
      },
      assessmentStatuses: {
        pending: 'Pending',
        processing: 'Processing',
        completed: 'Completed',
        withheld: 'Withheld (NE)',
        failed: 'Failed',
        not_applicable: 'Not scored',
      },
      periods: {
        all: 'All periods',
        last_24h: 'Last 24 hours',
        last_7d: 'Last 7 days',
        older: 'Older',
      },
      statsTitle: 'Filtered summary',
      statsDescription:
        'Counts reflect matching sessions only. Failed, cancelled, pending, and withheld attempts stay distinct from zero scores.',
      matchingResultsLabel: 'Matching results',
      allTimeScoredLabel: (activity) => `All-time ${activity} scored`,
      loadingLabel: 'Loading results...',
      resetFiltersLabel: 'Reset filters',
      tableCaption: 'Filtered pilot session results',
      columns: {
        student: 'Student',
        activity: 'Activity',
        unitScenario: 'Unit and scenario',
        status: 'Statuses',
        score: 'Score',
        createdAt: 'Created',
        action: 'Action',
      },
      inspectAction: 'Inspect',
      emptyTitle: 'No results match these filters',
      emptyDescription:
        'Adjust or reset your filters to view matching sessions.',
    },
    resultDetail: {
      notFoundTitle: 'Session result not found',
      notFoundDescription: 'No session matches this slug.',
      studentCardTitle: 'Participant context',
      inspectStudentAction: 'Open user detail',
      sessionOverviewTitle: 'Session overview',
      activityLabel: 'Activity',
      interactionLabel: 'Interaction status',
      assessmentLabel: 'Assessment status',
      feedbackStatusLabel: 'Feedback status',
      endReasonLabel: 'End reason',
      endReasonPending: 'Session still open',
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
      durationLabel: 'Duration',
      startedAtLabel: 'Started at',
      endedAtLabel: 'Ended at',
      assessmentCardTitle: 'Independent assessment outcome',
      scoreLabel: 'Final score',
      scoreScaleSuffix: '/ 100',
      meanLabel: 'Weighted mean',
      cefrLabel: 'CEFR estimate',
      assessedAtLabel: 'Assessed at',
      unresolvedMetric: 'Not available',
      feedbackLabel: 'Written feedback',
      noFeedback: 'No written feedback recorded for this session state.',
      dimensionsTitle: 'Rubric criterion breakdown',
      dimensionsEmpty:
        'No criterion-level breakdown is available for this attempt.',
      strongestCriterion: 'Strongest',
      focusCriterion: 'Focus area',
      radarChartLabel: 'Rubric criterion radar chart',
      versionsTitle: 'Pinned assessment versions',
      unitVersionLabel: 'Unit version',
      scenarioVersionLabel: 'Scenario version',
      configVersionLabel: 'Configuration version',
      provenanceLabel: 'Rubric and AI version',
      questionsTitle: 'Activity question evidence',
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
      vocabTextKindLabels: {
        word: 'Word',
        phrase: 'Phrase',
        sentence: 'Sentence',
      },
      activityNames: {
        conversation: 'Meet the Guest',
        activity: 'Catch the Point',
        vocab_focus: 'Language Boost',
      },
      speechEvidenceTitle: 'Authorized speech evidence',
      speechAverageTitle: 'Average across segments',
      speechSegmentsTitle: 'Per-segment breakdown',
      speechSegmentLabel: (index) => `Segment #${index}`,
      showAllSegments: (count) => `Show all ${count} segments`,
      showFewerSegments: 'Show fewer',
      speechStatusLabels: {
        valid: 'Valid',
        insufficient: 'Insufficient',
        technical_failed: 'Technical failure',
      },
      accuracyLabel: 'Accuracy',
      fluencyLabel: 'Fluency',
      completenessLabel: 'Completeness',
      prosodyLabel: 'Prosody',
      pronunciationLabel: 'Pronunciation',
      statusPreviewTitle: 'Assessment status',
      statusPreviewDescription:
        'Update the assessment status for this session.',
      previewWithheldAction: 'Set Withheld (NE)',
      previewPendingAction: 'Set Pending',
      previewFailedAction: 'Set Failed',
      previewConfirmTitle: 'Update assessment status?',
      previewConfirmBody:
        'This updates the session result and clears any numeric score so non-scored states remain distinct from zero.',
      scoreClearedNote:
        'Numeric score is empty because the session is pending, withheld, failed, or cancelled.',
    },
    settings: {
      title: 'Account Settings',
      description:
        'Update your Lecturer display name, interface language preference, and account password.',
      accountPreferencesTitle: 'Account & preferences',
      accountPreferencesDescription:
        'Account details, interface language, and theme preference.',
      nameLabel: 'Display name',
      emailLabel: 'Email address',
      roleLabel: 'Assigned role',
      statusLabel: 'Account status',
      slugLabel: 'Account identifier',
      languageLabel: 'Interface language',
      languageHelper:
        'Switch menus and controls between English and Indonesian. Exercises stay in English.',
      localeSavedFeedback: 'Language saved to your account.',
      localeSaveError: 'Language was not saved. Try again.',
      appearanceLabel: 'Appearance',
      appearanceDescription:
        'Switch between dark and light mode. Your preference syncs across devices.',
      darkModeOption: 'Dark mode',
      lightModeOption: 'Light mode',
      appearanceSaved: 'Appearance saved to your account.',
      securityTitle: 'Profile and password',
      securityDescription:
        'Update your display name or change your current account password.',
      editProfileTitle: 'Display name',
      editProfileDescription: 'Save your display name across the workspace.',
      nameRequired: 'Display name is required.',
      nameTooShort: 'Display name must be at least 2 characters.',
      saveProfileAction: 'Save profile',
      profileSavedFeedback: 'Display name updated.',
      profileSaveError: 'Unable to update your profile right now.',
      staleProfileError:
        'Your profile was updated elsewhere. The latest state has been loaded—please submit again.',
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
      showPasswordsLabel: 'Show passwords',
      savePasswordAction: 'Update password',
      passwordSavedFeedback: 'Password updated successfully.',
      passwordInvalidCurrent: 'Your current password is incorrect.',
      passwordSaveError: 'Unable to update password. Please try again.',
      signOutNote:
        'To sign out, use the Sign out button in the Lecturer sidebar or mobile menu.',
    },
  },
  id: {
    nav: {
      workspaceNavLabel: 'Rute dosen',
      dashboard: 'Dasbor',
      learning: 'Pembelajaran',
      users: 'Pengguna',
      results: 'Hasil',
      settings: 'Pengaturan',
      backToDashboard: 'Kembali ke dasbor',
      backToLearning: 'Kembali ke daftar unit',
      backToUsers: 'Kembali ke pengguna',
      backToResults: 'Kembali ke hasil',
    },
    common: {
      syntheticNoticeTitle: 'Informasi ruang kerja',
      syntheticNoticeBody:
        'Perubahan draf dan status berlaku pada sesi ini di peramban Anda.',
      academicOpenTitle: 'Kolom tanpa nilai yang disetujui',
      academicOpenBody:
        'Kolom tanpa nilai yang disetujui dibiarkan kosong. Tidak ada bobot, ambang batas, atau batas ulang bawaan yang diterapkan.',
      unresolvedValue: 'Belum diisi',
      notSet: 'Belum diisi',
      unavailableLabel: 'Tidak tersedia',
      saveDraft: 'Simpan draf',
      createDraft: 'Buat draf',
      cancel: 'Batal',
      deleteDraft: 'Hapus draf',
      publishSynthetic: 'Publikasikan',
      unpublishSynthetic: 'Kembalikan ke draf',
      disableSynthetic: 'Nonaktifkan',
      restoreDraftSynthetic: 'Pulihkan ke draf',
      unsavedTitle: 'Buang perubahan yang belum disimpan?',
      unsavedDescription:
        'Meninggalkan formulir ini akan membuang perubahan yang belum disimpan.',
      leaveWithoutSaving: 'Buang dan tinggalkan',
      stayAndEdit: 'Tetap di halaman',
      lockedPublishedTitle: 'Terkunci di luar status draf',
      lockedPublishedBody:
        'Konten berstatus terbit atau nonaktif tidak dapat diubah langsung agar versi historis tetap terjaga. Kembalikan ke draf untuk menyunting.',
      readinessTitle: 'Pemeriksaan kesiapan publikasi',
      readinessReady: 'Siap dipublikasikan',
      readinessReadyNote: 'Semua syarat penerbitan telah terpenuhi.',
      readinessPublished: 'Sudah diterbitkan',
      readinessPublishedNote: 'Aktif dan tersedia untuk mahasiswa.',
      publishedInactive: 'Sudah terbit, tetapi belum tampil di mahasiswa',
      publishedInactiveNote:
        'Aktifkan aktivitas ini di Ketersediaan aktivitas.',
      readinessBlocked: 'Terhalang syarat kesiapan',
      blockingTag: 'Wajib',
      advisoryTag: 'Saran',
      savedFeedback: 'Perubahan tersimpan.',
      deletedFeedback: 'Draf dihapus.',
      statusUpdatedFeedback: 'Status diperbarui.',
      errorPrefix: 'Tindakan tidak dapat diselesaikan',
      noScoreRecorded: 'Belum ada skor',
      addItem: 'Tambah',
      removeItem: 'Hapus',
    },
    readinessIssues: {
      missing_title: 'Judul wajib diisi sebelum diterbitkan.',
      missing_material:
        'Tambahkan konten materi pembelajaran sebelum menerbitkan unit ini.',
      missing_context: 'Konteks skenario wajib diisi sebelum diterbitkan.',
      no_objectives: 'Belum ada tujuan pembelajaran yang ditambahkan.',
      no_scenarios: 'Unit ini belum memiliki skenario.',
      no_published_scenarios:
        'Belum ada skenario di unit ini yang diterbitkan untuk mahasiswa.',
      insufficient_questions:
        'Catch the Point memerlukan minimal 5 soal unik yang memenuhi syarat sebelum dapat diaktifkan atau diterbitkan.',
      no_eligible_vocab:
        'Language Boost memerlukan minimal 1 item referensi yang memenuhi syarat sebelum dapat diaktifkan atau diterbitkan.',
      AI_CONFIGURATION_REQUIRED:
        'Minta administrator mengikat konfigurasi AI yang telah disetujui dan rubrik yang sesuai sebelum menerbitkan konten ini.',
      AI_CONFIGURATION_INVALID:
        'Konfigurasi AI atau rubrik yang terikat belum disegel, tidak cocok, atau tidak sesuai dengan aktivitas ini.',
    },
    learning: {
      title: 'Pengelolaan Pembelajaran',
      description:
        'Kelola unit Beyond the Menu, materi draf, skenario, dan kesiapan publikasi.',
      createUnitCta: 'Buat unit',
      searchPlaceholder: 'Cari berdasarkan judul atau slug unit...',
      statusFilterLabel: 'Status',
      allStatuses: 'Semua status',
      tableCaption: 'Daftar unit pembelajaran',
      tableDescription:
        'Saring unit berdasarkan kata kunci atau status publikasi lalu buka unit untuk mengelola materi atau skenario.',
      unitCountLabel: (count) => `${count} unit`,
      draftChangesBadge: 'Ada draf',
      columns: {
        unit: 'Unit',
        status: 'Status',
        scenarios: 'Skenario',
        sessions: 'Sesi',
        updatedAt: 'Terakhir diperbarui',
        action: 'Tindakan',
      },
      manageAction: 'Kelola unit',
      emptyTitle: 'Belum ada unit',
      emptyDescription: 'Buat draf unit untuk mulai menyusun materi.',
      filteredEmptyTitle: 'Tidak ada unit yang cocok',
      filteredEmptyDescription:
        'Atur ulang kata kunci pencarian atau filter status untuk melihat semua unit.',
      statePreviewLabel: 'Lihat status',
      stateReady: 'Termuat',
      stateLoading: 'Memuat',
      stateError: 'Galat',
      loadingLabel: 'Memuat unit pembelajaran...',
      errorTitle: 'Gagal memuat unit pembelajaran',
      errorDescription: 'Terjadi kendala saat memuat katalog unit. Coba lagi.',
    },
    unitCreate: {
      title: 'Buat Unit',
      description:
        'Susun draf unit baru lengkap dengan tujuan pembelajaran dan materi rich text.',
      newUnitBadge: 'Unit baru',
      guidanceTitle: 'Yang terjadi setelah ini',
      guidanceBody:
        'Unit disimpan sebagai draf. Lanjutkan di halaman unit untuk menambah skenario dan menerbitkan saat sudah siap.',
      requiredTitle: 'Wajib diisi',
      requiredItem: 'Judul unit',
      optionalNote: 'Slug, ringkasan, tujuan, dan materi bersifat opsional.',
      unitInfoTitle: 'Informasi unit',
      titleLabel: 'Judul unit',
      titlePlaceholder: 'mis. Menangani Keluhan Tamu',
      slugLabel: 'Slug unit',
      slugDescription:
        'Hanya huruf kecil, angka, dan tanda hubung. Kata khusus "create" tidak diperbolehkan.',
      slugPlaceholder: 'mis. handling-complaints',
      summaryLabel: 'Ringkasan (opsional)',
      summaryPlaceholder:
        'Ringkasan singkat yang tampil di katalog unit dan tabel dosen.',
      objectivesTitle: 'Tujuan pembelajaran',
      objectivesDescription:
        'Tambahkan tujuan berbicara bahasa Inggris perhotelan untuk unit ini.',
      objectivesCount: (count) => `${count} tujuan`,
      objectivesEmpty:
        'Belum ada tujuan. Tujuan opsional, tetapi membantu mahasiswa memahami fokus unit.',
      objectivePlaceholder: 'Masukkan pernyataan tujuan...',
      addObjective: 'Tambah tujuan',
      materialsTitle: 'Materi pembelajaran',
      materialsDescription:
        'Tulis atau tempel materi belajar unit. Gunakan toolbar untuk memformat judul, daftar, tabel, dan tautan.',
      materialLabel: 'Materi belajar unit',
      validationTitleRequired: 'Judul unit wajib diisi.',
      validationSlugInvalid:
        'Slug harus memakai huruf kecil, angka, dan tanda hubung tunggal (dan tidak boleh "create").',
      validationSlugInUse: 'Slug ini sudah digunakan oleh unit lain.',
      unsavedChanges: 'Perubahan belum disimpan',
    },
    unitDetail: {
      notFoundTitle: 'Unit tidak ditemukan',
      notFoundDescription:
        'Tidak ada unit dengan slug ini. Unit mungkin telah dihapus.',
      infoTitle: 'Konten dan materi unit',
      scenariosTitle: 'Skenario dalam unit ini',
      scenariosDescription:
        'Setiap skenario mengatur Meet the Guest, Catch the Point, dan Language Boost secara independen.',
      createScenarioCta: 'Buat skenario',
      noScenariosTitle: 'Belum ada skenario di unit ini',
      noScenariosDescription:
        'Buat skenario di dalam unit ini untuk mengatur aktivitas berbicara.',
      scenarioColumns: {
        scenario: 'Skenario',
        status: 'Status',
        activities: 'Aktivitas aktif',
        questions: 'Soal memenuhi syarat',
        vocab: 'Item kosakata',
        action: 'Tindakan',
      },
      manageScenario: 'Atur skenario',
      statsTitle: 'Statistik unit',
      statsDescription:
        'Jumlah sesi independen untuk unit ini tanpa menggabungkan skor antaraktivitas.',
      publishConfirmTitle: 'Terbitkan unit ini?',
      publishConfirmDescription:
        'Tindakan ini menandai unit terbit dan mengunci penyuntingan draf sampai dikembalikan ke draf.',
      unpublishConfirmTitle: 'Kembalikan unit ke draf?',
      unpublishConfirmDescription:
        'Mengembalikan ke draf membuka penyuntingan dan menyembunyikannya dari katalog Mahasiswa.',
      disableConfirmTitle: 'Nonaktifkan unit ini?',
      disableConfirmDescription:
        'Unit nonaktif tidak dapat dimulai oleh mahasiswa.',
      deleteConfirmTitle: 'Hapus draf unit?',
      deleteConfirmDescription:
        'Tindakan ini menghapus draf unit dan draf skenario di dalamnya.',
      deleteBlockedWithSessions:
        'Draf unit yang sudah memiliki catatan sesi tidak dapat dihapus.',
    },
    scenarioCreate: {
      title: 'Buat Skenario',
      description: 'Tambahkan draf skenario baru di dalam unit induk terpilih.',
      parentMissingTitle: 'Unit induk tidak ditemukan',
      parentMissingDescription:
        'Tidak dapat membuat skenario karena slug unit induk tidak ditemukan.',
      infoTitle: 'Informasi skenario',
      titleLabel: 'Judul skenario',
      titlePlaceholder: 'mis. Konfirmasi Alergi Makanan',
      slugLabel: 'Slug skenario',
      slugDescription:
        'Hanya huruf kecil, angka, dan tanda hubung. Kata khusus "create" tidak diperbolehkan.',
      slugPlaceholder: 'mis. dietary-allergies',
      summaryLabel: 'Ringkasan (opsional)',
      summaryPlaceholder: 'Ringkasan singkat yang tampil di daftar skenario.',
      contextLabel: 'Konteks skenario',
      contextDescription:
        'Latar layanan restoran/hotel, permintaan tamu, dan fakta acuan untuk latihan.',
      contextPlaceholder:
        'Jelaskan situasi, peran, dan fakta utama untuk skenario ini...',
      objectivesTitle: 'Tujuan skenario',
      objectivePlaceholder: 'Masukkan tujuan skenario...',
      addObjective: 'Tambah tujuan',
      validationTitleRequired: 'Judul skenario wajib diisi.',
      validationContextRequired: 'Konteks skenario wajib diisi.',
      validationSlugInvalid:
        'Slug harus memakai huruf kecil, angka, dan tanda hubung tunggal (dan tidak boleh "create").',
      validationSlugInUse: 'Slug ini sudah digunakan oleh skenario lain.',
    },
    scenarioDetail: {
      notFoundTitle: 'Skenario tidak ditemukan pada unit ini',
      notFoundDescription:
        'Slug skenario yang diminta tidak ada atau tidak termasuk dalam unit induk ini.',
      tabsLabel: 'Bagian konfigurasi skenario',
      tabs: {
        overview: 'Ringkasan dan ketersediaan',
        conversation: 'Meet the Guest',
        activity: 'Catch the Point',
        vocab: 'Language Boost',
      },
      availabilityTitle: 'Ketersediaan aktivitas',
      availabilityDescription:
        'Aktifkan atau nonaktifkan setiap aktivitas secara terpisah. Aktivitas yang belum memenuhi syarat ditolak.',
      activityLabels: {
        conversation: 'Meet the Guest',
        activity: 'Catch the Point',
        vocab_focus: 'Language Boost',
      },
      availabilityEnabled: 'Aktif saat skenario diterbitkan',
      availabilityDisabled: 'Nonaktif atau belum dikonfigurasi',
      availabilityErrors: {
        insufficientQuestions:
          'Minimal 5 soal unik yang memenuhi syarat diperlukan sebelum mengaktifkan Catch the Point.',
        noVocab:
          'Minimal 1 referensi kosakata yang memenuhi syarat diperlukan sebelum mengaktifkan Language Boost.',
        noContext:
          'Konteks skenario wajib diisi sebelum mengaktifkan Meet the Guest.',
      },
      overview: {
        metadataTitle: 'Metadata dan catatan skenario',
        titleLabel: 'Judul skenario',
        summaryLabel: 'Ringkasan (opsional)',
        contextLabel: 'Konteks skenario',
        objectivesTitle: 'Tujuan skenario',
        notesLabel: 'Catatan persiapan dosen (rich text)',
        statsTitle: 'Statistik skenario',
        statsDescription:
          'Jumlah sesi per aktivitas untuk skenario ini tanpa skor gabungan.',
      },
      conversation: {
        title: 'Referensi Conversation dan pengaturan Virtual Guest',
        description:
          'Konteks, peran, dialog acuan, dan aturan khusus dosen. Terpisah dari proyeksi Mahasiswa.',
        initiatorLabel: 'Pemulai percakapan',
        initiatorAi: 'Virtual Guest memulai (AI)',
        initiatorStudent: 'Mahasiswa memulai',
        studentRoleLabel: 'Peran mahasiswa',
        guestNameLabel: 'Label Virtual Guest',
        guestBriefLabel: 'Ringkasan tamu',
        meaningLabel: 'Makna dan tujuan komunikatif',
        dialoguesTitle: 'Dialog acuan',
        speakerStudent: 'Mahasiswa',
        speakerGuest: 'Tamu',
        dialogueLinePlaceholder: 'Tambahkan giliran dialog...',
        addDialogueLine: 'Tambah dialog',
        rulesTitle: 'Aturan percakapan',
        rulePlaceholder: 'Masukkan aturan interaksi atau fakta...',
        addRule: 'Tambah aturan',
        factsTitle: 'Fakta acuan skenario',
        factKeyPlaceholder: 'Kunci fakta',
        factDescPlaceholder: 'Deskripsi',
        factValuePlaceholder: 'Nilai',
        addFact: 'Tambah fakta',
        unresolvedLimitsTitle: 'Kebijakan batas sesi (O-04)',
        inactivityLimitLabel: 'Batas ketidakaktifan',
        maxDurationLabel: 'Durasi maksimum',
        limitsUnresolvedValue: 'Belum ditetapkan (null, O-04)',
      },
      activity: {
        title: 'Bank soal Catch the Point dan poin jawaban',
        description:
          'Kelola bank soal, poin jawaban yang diharapkan, dan status audio soal.',
        readinessSummary: 'Kesiapan publikasi Catch the Point',
        eligibleCountLabel: 'Soal unik memenuhi syarat',
        minimumRequiredNote:
          'Setiap sesi memakai 5 soal berbeda dari bank ini. Soal yang belum siap tidak ikut dipilih.',
        addQuestionTitle: 'Tambah soal ke bank',
        questionTextLabel: 'Teks soal',
        questionTextPlaceholder:
          'Masukkan pertanyaan lisan berbahasa Inggris...',
        referenceAnswerLabel: 'Jawaban acuan (khusus dosen, opsional)',
        referenceAnswerPlaceholder:
          'Contoh respons layanan yang diharapkan sebagai acuan penilaian...',
        expectedPointsLabel: 'Poin jawaban yang diharapkan (satu per baris)',
        expectedPointsPlaceholder:
          'Sapa tamu dengan sopan\nKonfirmasi waktu atau pesanan',
        eligibleCheckboxLabel: 'Memenuhi syarat untuk pemilihan acak sesi',
        categoryLabel: 'Kategori Catch the Point',
        categoryLabels: {
          true_false: 'Benar/Salah',
          short_answer: 'Jawaban Singkat',
          sentence_completion: 'Melengkapi Kalimat',
          case_study: 'Studi Kasus',
        },
        unclassifiedCategoryLabel: 'Belum terklasifikasi (legacy)',
        sourceKeyLabel: 'Identitas sumber (opsional)',
        sourceKeyPlaceholder: 'U2-C1-01',
        sourceKeyHint:
          'Identitas akademik tetap dari bank soal sumber. Nilainya harus unik di dalam draf bank ini; kunci soal di basis data dibuat terpisah.',
        categoryCountsLabel: 'Soal memenuhi syarat per kategori',
        categoryRequiredNote:
          'Satu paket lima soal memerlukan 2 Studi Kasus, 1 Benar/Salah, 1 Melengkapi Kalimat, dan 1 Jawaban Singkat. Bank berkategori tetap berstatus draf sampai pemilihan sesi berbasis kategori (B04) tersedia.',
        categoryReadyLabel: 'Komposisi kategori lengkap',
        categoryIncompleteLabel: 'Komposisi kategori belum lengkap',
        legacyCategoryHint:
          'Bank ini dibuat sebelum kategori Catch the Point ada. Klasifikasikan soalnya di sini saat Anda merevisi draf.',
        activityReadinessReadyLabel: 'Siap terbit',
        activityReadinessBlockedLabel: 'Belum siap terbit',
        activityReadinessLoadingLabel: 'Memeriksa kesiapan',
        activityReadinessLoading: 'Memeriksa apa saja yang masih kurang...',
        activityReadinessError:
          'Kesiapan belum bisa diperiksa. Publikasi tetap nonaktif sampai pemeriksaan berhasil.',
        activityReadinessBlocked: 'Lengkapi dulu sebelum publikasi',
        categoryInventoryCompleteNotice:
          'Komposisi kategori sudah lengkap. Publikasi juga memerlukan audio TTS siap dan sudah ditinjau untuk setiap kategori yang wajib.',
        categoryRequiredForNew:
          'Pilih kategori soal sebelum menambahkan soal baru.',
        questionTextRequired: 'Teks soal wajib diisi.',
        activityIssueLabels: {
          INSUFFICIENT_QUESTIONS:
            'Minimal 5 soal unik yang memenuhi syarat diperlukan.',
          UNREVIEWED_QUESTION_AUDIO:
            'Buat dan setujui audio untuk minimal 5 soal.',
          UNCLASSIFIED_QUESTIONS:
            'Setiap soal yang memenuhi syarat harus memiliki kategori akademik.',
          INSUFFICIENT_QUESTION_CATEGORIES:
            'Tambahkan kategori yang kurang untuk satu paket lima soal.',
          INSUFFICIENT_CATEGORY_AUDIO:
            'Setiap kategori perlu cukup soal dengan audio yang disetujui: 2 Studi Kasus, 1 Benar/Salah, 1 Melengkapi Kalimat, 1 Jawaban Singkat.',
          VERSION_MISSING: 'Buat draf konfigurasi terlebih dahulu.',
          CONFIG_MISSING: 'Buat konfigurasi aktivitas terlebih dahulu.',
          SUBTYPE_MISSING: 'Simpan konfigurasi aktivitas terlebih dahulu.',
          AI_CONFIGURATION_REQUIRED:
            'Minta administrator mengikat konfigurasi AI yang telah disetujui dan rubrik yang sesuai sebelum menerbitkan konten ini.',
          AI_CONFIGURATION_INVALID:
            'Konfigurasi AI atau rubrik yang terikat belum disegel, tidak cocok, atau tidak sesuai dengan aktivitas ini.',
        },
        maxPointsUnit: 'poin',
        addQuestionAction: 'Tambah soal ke bank',
        bankEmptyTitle: 'Belum ada soal di bank ini',
        bankEmptyDescription:
          'Tambahkan minimal 5 soal unik yang memenuhi syarat agar Catch the Point dapat diterbitkan.',
        audioPreviewLabel: 'Status audio soal',
        audioPreviewNotice:
          'Berkas audio disiapkan untuk setiap soal sebelum sesi.',
        cycleAudioPreview: 'Ubah status audio',
        audioStatuses: {
          not_generated: 'Belum dibuat',
          pending: 'Menunggu tinjauan',
          ready: 'Siap',
          failed: 'Gagal',
        },
        generateAllTts: 'Buat Semua Audio TTS',
        generateAllDisabledNotice:
          'Pembuatan audio massal hanya tersedia di development. Buat audio untuk setiap soal satu per satu.',
        generateAllMockNotice:
          'Khusus development: buat audio sementara untuk soal tanpa audio. Audio lama dipertahankan dan tetap perlu ditinjau.',
        approveAllAudio: 'Setujui Semua Audio',
        generateAudio: 'Buat Audio',
        regenerateAudio: 'Buat Ulang',
        regenerateApprovedConfirmTitle: 'Ganti audio yang sudah disetujui?',
        regenerateApprovedConfirmDescription:
          'Membuat audio baru akan mengganti asset yang sudah disetujui dan perlu ditinjau ulang sebelum diterbitkan.',
        approveAudio: 'Setujui Audio',
        audioCountsLabel: 'Status audio soal',
        totalQuestionsLabel: 'Soal',
        notGeneratedCountLabel: 'Belum ada audio',
        awaitingApprovalCountLabel: 'Menunggu persetujuan',
        approvedCountLabel: 'Disetujui',
        unprocessedCountLabel: 'Perlu perhatian',
        unsavedLabel: 'Belum disimpan',
        discardChangesAction: 'Buang perubahan',
        unsavedNotice:
          'Simpan atau buang perubahan soal sebelum membuat atau menyetujui audio. Tambah, hapus, dan terbitkan tetap nonaktif selama perubahan belum disimpan.',
        approveAllConfirmTitle: 'Setujui semua audio yang menunggu?',
        approveAllConfirmDescription:
          'Tindakan ini menyetujui semua audio soal hasil pembuatan yang menunggu tinjauan di Bank Soal ini. Pastikan Anda sudah meninjau audio dan menilainya layak untuk diterbitkan.',
        loadingAudioStatus: 'Memuat status audio',
        settingsTitle: 'Pengaturan Activity',
        settingsDescription:
          'Atur batas putar ulang, visibilitas teks soal, durasi jawaban, dan izin kirim ulang. Kosongkan kolom untuk membiarkannya belum ditetapkan (null); menyimpan membuat atau memperbarui draf tanpa menerbitkan.',
        saveSettingsAction: 'Simpan Pengaturan',
        replayLimitFieldLabel: 'Batas putar ulang audio',
        showQuestionTextFieldLabel: 'Tampilkan teks soal',
        maxAnswerDurationSecondsLabel: 'Durasi maksimal jawaban (detik)',
        maxAnswerSubmissionsFieldLabel: 'Batas pengiriman jawaban',
        showQuestionTextUnconfiguredOption: 'Belum ditetapkan (null)',
        showQuestionTextTrueOption: 'Tampilkan teks soal',
        showQuestionTextFalseOption: 'Sembunyikan teks soal',
        replayLimitInvalid:
          'Masukkan bilangan bulat tidak negatif atau kosongkan.',
        durationInvalid:
          'Masukkan durasi positif dalam detik dengan maksimal tiga angka desimal atau kosongkan.',
        submissionsInvalid: 'Masukkan bilangan bulat positif atau kosongkan.',
        settingsStaleConflict:
          'Konfigurasi Activity berubah di server. Konfigurasi terbaru sudah dimuat ulang; tinjau perubahan Anda lalu simpan lagi.',
        settingsUnsavedNotice:
          'Simpan atau buang pengaturan Activity sebelum mengubah isi Bank Soal.',
        questionsUnsavedNotice:
          'Simpan atau buang perubahan Bank Soal sebelum mengubah pengaturan Activity.',
      },
      vocab: {
        title: 'Kumpulan referensi Language Boost',
        description:
          'Kelola kata, frasa, atau kalimat acuan berbahasa Inggris untuk latihan pelafalan.',
        addItemTitle: 'Tambah teks referensi',
        referenceTextLabel: 'Teks referensi',
        referenceTextPlaceholder: 'mis. complimentary appetizer',
        textKindLabel: 'Jenis teks',
        kinds: {
          word: 'Kata',
          phrase: 'Frasa',
          sentence: 'Kalimat',
        },
        eligibleCheckboxLabel: 'Memenuhi syarat untuk pemilihan sesi',
        addItemAction: 'Tambah ke kumpulan kosakata',
        poolEmptyTitle: 'Belum ada referensi kosakata',
        poolEmptyDescription:
          'Tambahkan kata, frasa, atau kalimat yang memenuhi syarat sebelum mengaktifkan Language Boost.',
        trainingConfigTitle:
          'Parameter latihan dan kebijakan skor (O-06 / FR-504)',
        trainingConfigDescription:
          'Rumus penilaian tetap dikonfigurasi sistem dan tidak dapat diubah di antarmuka dosen.',
        itemCountLabel: 'Jumlah item per sesi',
        minimumScoreLabel: 'Ambang batas minimum',
        maxAttemptsLabel: 'Batas percobaan akademik',
        audioEnabledLabel: 'Pemutaran audio referensi',
        audioReplayLabel: 'Batas putar ulang audio referensi',
        scoringFormulaLabel: 'Rumus penilaian',
        scoringFormulaValue:
          'Dikonfigurasi sistem / belum ditetapkan (O-03, O-06)',
        settingsTitle: 'Pengaturan aktivitas',
        settingsDescription:
          'Simpan pengaturan berversi ini secara terpisah dari konten kosakata.',
        saveSettingsAction: 'Simpan pengaturan',
        savingSettingsAction: 'Menyimpan pengaturan...',
        settingsSavedFeedback: 'Pengaturan Language Boost tersimpan.',
        settingsStaleError:
          'Pengaturan berubah di sesi lain. Muat ulang sebelum menyimpan lagi.',
        settingsInvalidError:
          'Periksa pengaturan yang ditandai sebelum menyimpan.',
        settingsUnsavedNotice:
          'Pengaturan belum disimpan. Simpan atau batalkan sebelum mengubah konten kosakata.',
        settingsBlockedNotice:
          'Selesaikan pembaruan konten kosakata sebelum mengedit pengaturan.',
        audioUnsetOption: 'Belum dikonfigurasi (legacy)',
        audioRequiredOption: 'Wajib dan sudah ditinjau',
        audioDisabledOption: 'Dinonaktifkan',
        policyPreservedNotice:
          'Nilai kebijakan pemilihan dan progres dipertahankan dari konfigurasi saat ini.',
      },
    },
    users: {
      title: 'Pengelolaan Pengguna',
      description:
        'Tinjau akun Mahasiswa, lihat sesi Dosen yang sedang aktif, dan periksa status undangan.',
      studentsTitle: 'Daftar Akun',
      studentsDescription:
        'Saring akun berdasarkan peran atau status dan kelola akses Mahasiswa.',
      lecturersTitle: 'Dosen dan Undangan',
      lecturersDescription:
        'Sesi Dosen yang sedang aktif dan ketersediaan undangan.',
      searchPlaceholder: 'Cari nama, email, atau slug...',
      statusFilterLabel: 'Status akun',
      allStatuses: 'Semua status',
      roleFilterLabel: 'Peran',
      allRoles: 'Semua peran',
      roleStudent: 'Mahasiswa',
      roleLecturer: 'Dosen',
      loadingLabel: 'Memuat daftar akun...',
      errorTitle: 'Gagal memuat daftar akun',
      errorDescription: 'Muat ulang halaman atau coba lagi sebentar.',
      emptyTitle: 'Tidak ada akun yang cocok',
      emptyDescription:
        'Ubah kata kunci pencarian atau filter untuk menampilkan akun pilot.',
      columns: {
        name: 'Pengguna',
        email: 'Email',
        role: 'Peran',
        locale: 'Bahasa',
        status: 'Status',
        action: 'Tindakan',
      },
      inspectAction: 'Lihat detail',
      toggleActiveAction: 'Aktifkan',
      toggleInactiveAction: 'Nonaktifkan',
      confirmToggleTitle: 'Ubah status akun?',
      confirmActivateBody:
        'Tindakan ini mengaktifkan kembali akun Mahasiswa agar dapat masuk lagi.',
      confirmDeactivateBody:
        'Tindakan ini menonaktifkan akun Mahasiswa dan langsung mengakhiri seluruh sesi aktifnya tanpa menghapus riwayat belajar.',
      currentAccountBadge: 'Sesi terautentikasi',
      lecturerReadOnlyTag: 'Baca saja',
      realAccountNote:
        'Profil Dosen yang sedang masuk. Pengelolaan status akun Dosen belum tersedia di dasbor ini.',
    },
    invitations: {
      title: 'Undangan Dosen',
      description:
        'Undang dosen melalui email dan kelola tautan undangan yang masih tertunda. Email undangan kedaluwarsa setelah tujuh hari.',
      emailLabel: 'Email dosen',
      emailPlaceholder: 'dosen@contoh.com',
      emailHelper:
        'Undangan terikat pada alamat ini dan dikirim melalui relay SMTP yang dikonfigurasi. Mengirim undangan baru menggantikan tautan tertunda sebelumnya hanya setelah email pengganti terkirim; jika pengiriman gagal, undangan sebelumnya tetap dapat digunakan.',
      emailInvalid: 'Masukkan alamat email yang valid.',
      createAction: 'Kirim undangan',
      creatingAction: 'Mengirim...',
      createSuccess:
        'Undangan terkirim. Penerima akan menerima tautan penerimaan melalui email.',
      listCaption: 'Riwayat undangan',
      countLabel: (count) => `${count} undangan`,
      loadingLabel: 'Memuat undangan...',
      errorTitle: 'Gagal memuat undangan',
      errorDescription: 'Muat ulang halaman atau coba lagi sebentar.',
      emptyTitle: 'Belum ada undangan',
      emptyDescription: 'Kirim undangan pertama untuk membuat akun Dosen.',
      columns: {
        email: 'Email',
        status: 'Status',
        createdAt: 'Dibuat',
        expiresAt: 'Kedaluwarsa',
        action: 'Tindakan',
      },
      statuses: {
        pending: 'Tertunda',
        accepted: 'Diterima',
        revoked: 'Dicabut',
        expired: 'Kedaluwarsa',
      },
      revokeAction: 'Cabut',
      confirmRevokeTitle: 'Cabut undangan ini?',
      confirmRevokeBody: (email) =>
        `Undangan tertunda untuk ${email} langsung tidak berlaku. Anda dapat menerbitkan undangan baru setelahnya.`,
      revokeSuccess: 'Undangan dicabut.',
      genericError: 'Permintaan belum dapat diselesaikan. Coba lagi.',
      deliveryFailureError:
        'Email undangan gagal dikirim. Undangan tertunda sebelumnya (jika ada) tetap dapat digunakan.',
    },
    userDetail: {
      notFoundTitle: 'Pengguna tidak ditemukan',
      notFoundDescription: 'Tidak ada pengguna dengan slug ini.',
      loadingLabel: 'Memuat detail pengguna...',
      errorTitle: 'Gagal memuat detail pengguna',
      errorDescription: 'Muat ulang halaman atau kembali ke daftar pengguna.',
      profileTitle: 'Profil pengguna',
      slugLabel: 'ID Pengguna',
      copySlugAction: 'Salin ID pengguna',
      copiedSlugFeedback: 'Tersalin',
      localeLabel: 'Bahasa pilihan',
      createdLabel: 'Dibuat',
      updatedLabel: 'Diperbarui',
      statusLecturerBlockedNote:
        'Pengelolaan status akun Dosen belum tersedia di dasbor ini.',
      statsTitle: 'Statistik mahasiswa independen',
      statsDescription:
        'Volume sesi tersimpan pada tiga aktivitas berbicara yang berdiri sendiri.',
      statsSummaryLabel: 'Ringkasan',
      statsActivityLabel: 'Per aktivitas',
      historyTitle: 'Riwayat sesi mahasiswa',
      historyDescription: 'Percobaan terbaru yang terkait dengan peserta ini.',
      historyEmptyTitle: 'Belum ada sesi untuk pengguna ini',
      historyEmptyDescription: 'Peserta ini belum memiliki sesi apa pun.',
      inspectResultAction: 'Lihat hasil',
    },
    xlsxExport: {
      exportDataLabel: 'Ekspor Data',
      downloadReportLabel: 'Unduh Laporan',
      downloadExcelOption: 'Unduh Excel (.xlsx)',
      preparingLabel: 'Menyiapkan berkas Excel...',
      successTitle: 'Berkas Excel terunduh',
      successMessage: 'Buku kerja .xlsx telah disimpan ke perangkat Anda.',
      errors: {
        unauthorized:
          'Sesi Anda telah berakhir. Masuk kembali untuk mengekspor.',
        forbidden:
          'Ekspor Excel tidak tersedia untuk akun ini. Minta administrator memeriksa akses Anda.',
        policy_unavailable:
          'Ekspor Excel belum diaktifkan. Minta administrator mengaktifkan kebijakan ekspor QA.',
        not_found: 'Sesi ini tidak tersedia untuk diekspor.',
        payload_too_large:
          'Terlalu banyak sesi untuk diekspor (batas {limit}). Persempit tanggal, unit, aktivitas, atau filter lain lalu coba lagi.',
        validation:
          'Filter saat ini tidak valid. Periksa rentang tanggal dan nilai filter lalu coba lagi.',
        empty:
          'Ekspor tidak mengembalikan data. Sesuaikan filter lalu coba lagi.',
        network: 'Kesalahan jaringan. Periksa koneksi Anda lalu coba lagi.',
        unexpected:
          'Server mengembalikan respons tak terduga. Tidak ada berkas tersimpan. Coba lagi.',
      },
    },
    results: {
      title: 'Hasil Pembelajaran',
      description:
        'Saring hasil pilot berdasarkan peserta, unit, jenis aktivitas, dan periode.',
      searchPlaceholder: 'Nama, unit, skenario',
      studentFilterLabel: 'Mahasiswa',
      unitFilterLabel: 'Unit',
      scenarioFilterLabel: 'Skenario',
      activityFilterLabel: 'Aktivitas',
      interactionFilterLabel: 'Status interaksi',
      assessmentFilterLabel: 'Status penilaian',
      dateFromLabel: 'Dari tanggal ({zone})',
      dateToLabel: 'Sampai tanggal ({zone}, inklusif)',
      dateRangeNote:
        'Tanggal kalender dikonversi ke batas {zone}; awal inklusif dan tanggal akhir mencakup satu hari {zone} penuh.',
      periodFilterLabel: 'Periode',
      allOption: 'Semua',
      loadMoreLabel: 'Muat lebih banyak',
      loadingMoreLabel: 'Memuat...',
      lookupRetryLabel: 'Coba lagi',
      interactionStatuses: {
        created: 'Dibuat',
        active: 'Aktif',
        interrupted: 'Terputus',
        finished: 'Selesai',
        failed: 'Gagal',
        cancelled: 'Dibatalkan',
      },
      assessmentStatuses: {
        pending: 'Menunggu',
        processing: 'Diproses',
        completed: 'Selesai',
        withheld: 'Ditahan (NE)',
        failed: 'Gagal',
        not_applicable: 'Tidak dinilai',
      },
      periods: {
        all: 'Semua periode',
        last_24h: '24 jam terakhir',
        last_7d: '7 hari terakhir',
        older: 'Lebih lama',
      },
      statsTitle: 'Ringkasan tersaring',
      statsDescription:
        'Angka hanya menghitung sesi yang cocok. Status gagal, dibatalkan, menunggu, dan ditahan selalu terpisah dari skor nol.',
      matchingResultsLabel: 'Hasil yang cocok',
      allTimeScoredLabel: (activity) => `${activity} berskor sepanjang waktu`,
      loadingLabel: 'Memuat hasil...',
      resetFiltersLabel: 'Atur ulang filter',
      tableCaption: 'Daftar hasil sesi pilot tersaring',
      columns: {
        student: 'Mahasiswa',
        activity: 'Aktivitas',
        unitScenario: 'Unit dan skenario',
        status: 'Status',
        score: 'Skor',
        createdAt: 'Waktu dibuat',
        action: 'Tindakan',
      },
      inspectAction: 'Detail',
      emptyTitle: 'Tidak ada hasil yang cocok',
      emptyDescription:
        'Ubah atau atur ulang filter untuk menampilkan sesi yang cocok.',
    },
    resultDetail: {
      notFoundTitle: 'Hasil sesi tidak ditemukan',
      notFoundDescription: 'Tidak ada sesi dengan slug ini.',
      studentCardTitle: 'Konteks peserta',
      inspectStudentAction: 'Buka detail pengguna',
      sessionOverviewTitle: 'Ringkasan sesi',
      activityLabel: 'Aktivitas',
      interactionLabel: 'Status interaksi',
      assessmentLabel: 'Status penilaian',
      feedbackStatusLabel: 'Status umpan balik',
      endReasonLabel: 'Alasan berakhir',
      endReasonPending: 'Sesi belum berakhir',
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
      durationLabel: 'Durasi sesi',
      startedAtLabel: 'Dimulai',
      endedAtLabel: 'Berakhir',
      assessmentCardTitle: 'Hasil penilaian independen',
      scoreLabel: 'Skor akhir',
      scoreScaleSuffix: '/ 100',
      meanLabel: 'Rata-rata terbobot',
      cefrLabel: 'Estimasi CEFR',
      assessedAtLabel: 'Dinilai pada',
      unresolvedMetric: 'Tidak tersedia',
      feedbackLabel: 'Umpan balik tertulis',
      noFeedback: 'Tidak ada umpan balik tertulis untuk status sesi ini.',
      dimensionsTitle: 'Rincian kriteria rubrik',
      dimensionsEmpty:
        'Rincian kriteria penilaian belum tersedia untuk sesi ini.',
      strongestCriterion: 'Terkuat',
      focusCriterion: 'Perlu perhatian',
      radarChartLabel: 'Grafik radar kriteria rubrik',
      versionsTitle: 'Versi penilaian tersemat',
      unitVersionLabel: 'Versi unit',
      scenarioVersionLabel: 'Versi skenario',
      configVersionLabel: 'Versi konfigurasi',
      provenanceLabel: 'Versi rubrik dan AI',
      questionsTitle: 'Bukti soal Catch the Point',
      questionSlotLabel: (position) => `Slot ${position}`,
      questionTextHidden: 'Teks soal tidak ditampilkan untuk percobaan ini',
      submissionAccepted: 'Jawaban diterima',
      comprehensionLabels: { correct: 'Benar', incorrect: 'Salah' },
      mixedAnswerNotice:
        'Catch the Point menampilkan hasil per soal. Sesi ini tidak memiliki skor akhir.',
      comprehensionSeparateNote:
        'Soal Benar/Salah hanya menilai pemahaman percakapan secara terpisah dan tidak memengaruhi skor berbicara CEFR.',
      vocabTitle: 'Item referensi Language Boost',
      vocabStatusLabels: {
        pending: 'Menunggu',
        in_progress: 'Berlangsung',
        passed: 'Lulus standar',
        exhausted: 'Batas habis',
        failed: 'Gagal',
        skipped: 'Dilewati',
      },
      vocabTextKindLabels: {
        word: 'Kata',
        phrase: 'Frasa',
        sentence: 'Kalimat',
      },
      activityNames: {
        conversation: 'Meet the Guest',
        activity: 'Catch the Point',
        vocab_focus: 'Language Boost',
      },
      speechEvidenceTitle: 'Bukti ucapan yang diizinkan',
      speechAverageTitle: 'Rata-rata seluruh segmen',
      speechSegmentsTitle: 'Rincian per segmen',
      speechSegmentLabel: (index) => `Segmen #${index}`,
      showAllSegments: (count) => `Tampilkan semua ${count} segmen`,
      showFewerSegments: 'Tampilkan lebih sedikit',
      speechStatusLabels: {
        valid: 'Valid',
        insufficient: 'Tidak memadai',
        technical_failed: 'Kendala teknis',
      },
      accuracyLabel: 'Akurasi',
      fluencyLabel: 'Kelancaran',
      completenessLabel: 'Kelengkapan',
      prosodyLabel: 'Prosodi',
      pronunciationLabel: 'Pelafalan',
      statusPreviewTitle: 'Status penilaian',
      statusPreviewDescription: 'Perbarui status penilaian untuk sesi ini.',
      previewWithheldAction: 'Atur Ditahan (NE)',
      previewPendingAction: 'Atur Menunggu',
      previewFailedAction: 'Atur Gagal',
      previewConfirmTitle: 'Perbarui status penilaian?',
      previewConfirmBody:
        'Tindakan ini memperbarui hasil sesi dan mengosongkan skor numerik agar status tanpa skor tidak disamakan dengan nol.',
      scoreClearedNote:
        'Skor numerik kosong karena sesi masih menunggu, ditahan, gagal, atau dibatalkan.',
    },
    settings: {
      title: 'Pengaturan Akun',
      description:
        'Perbarui nama tampilan Dosen, preferensi bahasa antarmuka, dan kata sandi akun Anda.',
      accountPreferencesTitle: 'Akun & preferensi',
      accountPreferencesDescription:
        'Detail akun, bahasa antarmuka, dan preferensi tema.',
      nameLabel: 'Nama tampilan',
      emailLabel: 'Alamat email',
      roleLabel: 'Peran',
      statusLabel: 'Status akun',
      slugLabel: 'Pengenal akun',
      languageLabel: 'Bahasa antarmuka',
      languageHelper:
        'Ubah bahasa menu dan kontrol antara Inggris dan Indonesia. Materi latihan tetap berbahasa Inggris.',
      localeSavedFeedback: 'Bahasa tersimpan di akun Anda.',
      localeSaveError: 'Bahasa belum tersimpan. Coba lagi.',
      appearanceLabel: 'Tampilan',
      appearanceDescription:
        'Beralih antara mode gelap dan terang. Preferensi Anda tersimpan di semua perangkat.',
      darkModeOption: 'Mode gelap',
      lightModeOption: 'Mode terang',
      appearanceSaved: 'Tampilan tersimpan di akun Anda.',
      securityTitle: 'Profil dan kata sandi',
      securityDescription:
        'Perbarui nama tampilan atau ubah kata sandi akun Anda saat ini.',
      editProfileTitle: 'Nama tampilan',
      editProfileDescription:
        'Simpan nama tampilan yang ditampilkan di ruang kerja.',
      nameRequired: 'Nama tampilan wajib diisi.',
      nameTooShort: 'Nama tampilan minimal 2 karakter.',
      saveProfileAction: 'Simpan profil',
      profileSavedFeedback: 'Nama tampilan diperbarui.',
      profileSaveError: 'Tidak dapat memperbarui profil saat ini.',
      staleProfileError:
        'Profil Anda berubah di tempat lain. Data terbaru telah dimuat—silakan simpan ulang.',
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
      showPasswordsLabel: 'Tampilkan kata sandi',
      savePasswordAction: 'Perbarui kata sandi',
      passwordSavedFeedback: 'Kata sandi berhasil diperbarui.',
      passwordInvalidCurrent: 'Kata sandi saat ini tidak sesuai.',
      passwordSaveError:
        'Tidak dapat memperbarui kata sandi. Silakan coba lagi.',
      signOutNote:
        'Untuk keluar, gunakan tombol Keluar di bilah samping atau menu seluler Dosen.',
    },
  },
};

export function getLecturerCopy(locale: UiLocale): LecturerCopy {
  return COPY[locale];
}
