import type { PrototypeReadinessIssue } from '@/features/prototype';
import type { UiLocale } from '@/lib/ui/types';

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
    syntheticBadge: string;
    syntheticNoticeTitle: string;
    syntheticNoticeBody: string;
    academicOpenTitle: string;
    academicOpenBody: string;
    unresolvedValue: string;
    notSet: string;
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
  readinessIssues: Record<PrototypeReadinessIssue['code'], string>;
  learning: {
    title: string;
    description: string;
    createUnitCta: string;
    searchPlaceholder: string;
    statusFilterLabel: string;
    allStatuses: string;
    tableCaption: string;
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
    objectivePlaceholder: string;
    addObjective: string;
    materialsTitle: string;
    materialsDescription: string;
    materialLabel: string;
    validationTitleRequired: string;
    validationSlugInvalid: string;
    validationSlugInUse: string;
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
      unresolvedPolicyTitle: string;
      replayLimitLabel: string;
      showQuestionTextLabel: string;
      maxAnswerDurationLabel: string;
      maxSubmissionsLabel: string;
      policyUnresolvedValue: string;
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
    columns: {
      name: string;
      email: string;
      locale: string;
      status: string;
      sessions: string;
      action: string;
    };
    inspectAction: string;
    toggleActiveAction: string;
    toggleInactiveAction: string;
    confirmToggleTitle: string;
    confirmActivateBody: string;
    confirmDeactivateBody: string;
    currentAccountBadge: string;
    realAccountNote: string;
    inviteUnavailableTitle: string;
    inviteUnavailableBody: string;
    inviteEmailLabel: string;
    inviteEmailPlaceholder: string;
    inviteDisabledButton: string;
  };
  userDetail: {
    notFoundTitle: string;
    notFoundDescription: string;
    profileTitle: string;
    roleLabel: string;
    emailLabel: string;
    localeLabel: string;
    statusLabel: string;
    createdLabel: string;
    updatedLabel: string;
    statusPreviewTitle: string;
    statusPreviewDescription: string;
    statsTitle: string;
    statsDescription: string;
    historyTitle: string;
    historyDescription: string;
    historyEmptyTitle: string;
    historyEmptyDescription: string;
    inspectResultAction: string;
  };
  results: {
    title: string;
    description: string;
    searchPlaceholder: string;
    studentFilterLabel: string;
    unitFilterLabel: string;
    activityFilterLabel: string;
    periodFilterLabel: string;
    allOption: string;
    periods: {
      all: string;
      last_24h: string;
      last_7d: string;
      older: string;
    };
    statsTitle: string;
    statsDescription: string;
    csvExportTitle: string;
    csvExportDescription: string;
    csvExportButton: string;
    csvUnavailableBadge: string;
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
    interactionLabel: string;
    assessmentLabel: string;
    feedbackStatusLabel: string;
    endReasonLabel: string;
    startedAtLabel: string;
    endedAtLabel: string;
    assessmentCardTitle: string;
    scoreLabel: string;
    feedbackLabel: string;
    noFeedback: string;
    versionsTitle: string;
    unitVersionLabel: string;
    scenarioVersionLabel: string;
    configVersionLabel: string;
    rubricVersionLabel: string;
    aiConfigVersionLabel: string;
    questionsTitle: string;
    questionTextHidden: string;
    vocabTitle: string;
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
    profileTitle: string;
    profileDescription: string;
    nameLabel: string;
    emailLabel: string;
    roleLabel: string;
    statusLabel: string;
    slugLabel: string;
    preferencesTitle: string;
    preferencesDescription: string;
    languageLabel: string;
    languageHelper: string;
    securityTitle: string;
    securityDescription: string;
    passwordNoticeTitle: string;
    passwordNoticeBody: string;
    newPasswordLabel: string;
    saveProfileDisabled: string;
    savePasswordDisabled: string;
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
      syntheticBadge: 'Synthetic in-memory',
      syntheticNoticeTitle: 'Synthetic prototype workspace (in-memory only)',
      syntheticNoticeBody:
        'Edits, drafts, and preview status toggles stay in memory and reset on browser reload. No real database, storage, AI provider, or auth account is modified.',
      academicOpenTitle: 'Unresolved academic or operational policy',
      academicOpenBody:
        'Fields marked unresolved remain null until approved by the researcher. No default weights, thresholds, or retry limits are invented.',
      unresolvedValue: 'Unresolved (null)',
      notSet: 'Not set',
      saveDraft: 'Save draft',
      createDraft: 'Create draft',
      cancel: 'Cancel',
      deleteDraft: 'Delete draft',
      publishSynthetic: 'Publish (synthetic)',
      unpublishSynthetic: 'Move to draft (synthetic)',
      disableSynthetic: 'Disable (synthetic)',
      restoreDraftSynthetic: 'Restore to draft (synthetic)',
      unsavedTitle: 'Discard unsaved changes?',
      unsavedDescription:
        'Leaving this form discards edits that have not been saved to the in-memory prototype provider.',
      leaveWithoutSaving: 'Discard and leave',
      stayAndEdit: 'Stay on page',
      lockedPublishedTitle: 'Locked outside draft state',
      lockedPublishedBody:
        'Published or disabled entries cannot be edited directly to protect historical versions. Move this item to draft in synthetic preview to edit fields.',
      readinessTitle: 'Publication readiness checks',
      readinessReady: 'Ready for synthetic publication',
      readinessBlocked: 'Blocked by readiness requirements',
      blockingTag: 'Required',
      advisoryTag: 'Advisory',
      savedFeedback: 'Saved to in-memory prototype state.',
      deletedFeedback: 'Draft removed from in-memory prototype state.',
      statusUpdatedFeedback: 'Synthetic status updated.',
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
        'AI Activity requires at least 5 distinct eligible questions before it can be enabled or published.',
      no_eligible_vocab:
        'Vocab Focus requires at least 1 eligible reference item before it can be enabled or published.',
    },
    learning: {
      title: 'Learning Management',
      description:
        'Manage Beyond the Menu units, draft materials, scenarios, and synthetic publication readiness.',
      createUnitCta: 'Create unit',
      searchPlaceholder: 'Search by unit title or slug...',
      statusFilterLabel: 'Status',
      allStatuses: 'All statuses',
      tableCaption: 'Managed learning units',
      columns: {
        unit: 'Unit',
        status: 'Status',
        scenarios: 'Scenarios',
        sessions: 'Pilot sessions',
        updatedAt: 'Last updated',
        action: 'Action',
      },
      manageAction: 'Manage unit',
      emptyTitle: 'No units available',
      emptyDescription: 'Create a draft unit to begin structuring content.',
      filteredEmptyTitle: 'No units match these filters',
      filteredEmptyDescription:
        'Reset your search keyword or status filter to view all managed units.',
      statePreviewLabel: 'View state preview',
      stateReady: 'Loaded',
      stateLoading: 'Loading state',
      stateError: 'Error state',
      loadingLabel: 'Loading learning units...',
      errorTitle: 'Unable to load learning units',
      errorDescription:
        'Simulated error state for unit catalog verification. Reset to return to the loaded view.',
    },
    unitCreate: {
      title: 'Create Unit',
      description:
        'Author a new synthetic draft unit with objectives and rich-text study materials.',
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
      objectivePlaceholder: 'Enter an objective statement...',
      addObjective: 'Add objective',
      materialsTitle: 'Learning materials',
      materialsDescription:
        'Compose rich-text study materials. Output uses canonical JSON and safe HTTPS links only.',
      materialLabel: 'Unit study material',
      validationTitleRequired: 'Unit title is required.',
      validationSlugInvalid:
        'Slug must use lowercase letters, numbers, and single hyphens (and cannot be "create").',
      validationSlugInUse: 'Another unit already uses this slug.',
    },
    unitDetail: {
      notFoundTitle: 'Unit not found',
      notFoundDescription:
        'No synthetic unit matches this slug. It may have been removed or reset on reload.',
      infoTitle: 'Unit content and materials',
      scenariosTitle: 'Scenarios in this unit',
      scenariosDescription:
        'Each scenario independently configures Conversation, AI Activity, and Vocab Focus.',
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
      statsTitle: 'Unit pilot statistics (synthetic)',
      statsDescription:
        'Independent session counts recorded for this unit without combining activity scores.',
      publishConfirmTitle: 'Publish unit in synthetic preview?',
      publishConfirmDescription:
        'This marks the unit published in memory and locks draft editing until moved back to draft.',
      unpublishConfirmTitle: 'Move unit back to draft?',
      unpublishConfirmDescription:
        'Moving this unit to draft unlocks editing in memory and hides it from Student catalog views.',
      disableConfirmTitle: 'Disable unit in synthetic preview?',
      disableConfirmDescription:
        'Disabled units cannot be started by students in the prototype.',
      deleteConfirmTitle: 'Delete draft unit?',
      deleteConfirmDescription:
        'This removes the draft unit and its draft scenarios from in-memory prototype state.',
      deleteBlockedWithSessions:
        'Draft units with recorded pilot sessions cannot be deleted.',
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
        conversation: 'AI Conversation',
        activity: 'AI Activity',
        vocab: 'Vocab Focus',
      },
      availabilityTitle: 'Independent activity availability (FR-205 / BR-001)',
      availabilityDescription:
        'Enable or disable each activity independently. Invalid activities are blocked from enabling.',
      activityLabels: {
        conversation: 'AI Conversation',
        activity: 'AI Activity',
        vocab_focus: 'Vocab Focus',
      },
      availabilityEnabled: 'Enabled for published scenario',
      availabilityDisabled: 'Disabled or unconfigured',
      availabilityErrors: {
        insufficientQuestions:
          'At least 5 distinct eligible questions are required before enabling AI Activity.',
        noVocab:
          'At least 1 eligible vocabulary reference is required before enabling Vocab Focus.',
        noContext:
          'Scenario context is required before enabling AI Conversation.',
      },
      overview: {
        metadataTitle: 'Scenario metadata and notes',
        titleLabel: 'Scenario title',
        summaryLabel: 'Summary (optional)',
        contextLabel: 'Scenario context',
        objectivesTitle: 'Scenario objectives',
        notesLabel: 'Lecturer preparation notes (rich text)',
        statsTitle: 'Scenario pilot statistics (synthetic)',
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
        dialogueLinePlaceholder: 'Add a sample dialogue turn...',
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
        title: 'AI Activity question bank and answer points',
        description:
          'Maintain bank questions, expected answer points, and synthetic audio preview status.',
        readinessSummary: 'Activity eligibility readiness (FR-207)',
        eligibleCountLabel: 'Distinct eligible questions',
        minimumRequiredNote:
          'Exactly 5 unique eligible questions are selected per practice session; replacements are never fabricated.',
        addQuestionTitle: 'Add bank question',
        questionTextLabel: 'Question prompt',
        questionTextPlaceholder: 'Enter an English spoken-response question...',
        referenceAnswerLabel: 'Reference answer (Lecturer only, optional)',
        referenceAnswerPlaceholder:
          'Sample expected hospitality reply for evaluation reference...',
        expectedPointsLabel: 'Expected answer points (one per line)',
        expectedPointsPlaceholder:
          'Acknowledge guest request\nConfirm time or item politely',
        eligibleCheckboxLabel: 'Eligible for random session selection',
        addQuestionAction: 'Add question to bank',
        bankEmptyTitle: 'No questions in this bank yet',
        bankEmptyDescription:
          'Add at least 5 distinct eligible questions to make AI Activity publishable.',
        audioPreviewLabel: 'Question audio status (synthetic)',
        audioPreviewNotice:
          'Audio preview state is simulated locally. No real TTS provider is connected.',
        cycleAudioPreview: 'Cycle preview status',
        audioStatuses: {
          not_generated: 'Not generated',
          pending: 'Pending review',
          ready: 'Ready (preview)',
          failed: 'Failed',
        },
        unresolvedPolicyTitle: 'Activity interaction policies (O-05)',
        replayLimitLabel: 'Question replay limit',
        showQuestionTextLabel: 'Question text visibility',
        maxAnswerDurationLabel: 'Maximum answer duration',
        maxSubmissionsLabel: 'Re-recording allowance',
        policyUnresolvedValue: 'Unresolved (null, O-05)',
      },
      vocab: {
        title: 'Vocab Focus reference pool',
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
          'Add eligible words, phrases, or sentences before enabling Vocab Focus.',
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
      },
    },
    users: {
      title: 'User Management',
      description:
        'Inspect synthetic Student accounts, view the current authenticated Lecturer, and check invitation status.',
      studentsTitle: 'Synthetic Students',
      studentsDescription:
        'Filter synthetic pilot student accounts and preview account status changes in memory only.',
      lecturersTitle: 'Lecturers and Invitations',
      lecturersDescription:
        'Real Lecturer account display and invitation onboarding gate.',
      searchPlaceholder: 'Search by name, email, or slug...',
      statusFilterLabel: 'Account status',
      allStatuses: 'All statuses',
      columns: {
        name: 'User',
        email: 'Email',
        locale: 'Locale',
        status: 'Status',
        sessions: 'Pilot sessions',
        action: 'Action',
      },
      inspectAction: 'View detail',
      toggleActiveAction: 'Activate (synthetic)',
      toggleInactiveAction: 'Deactivate (synthetic)',
      confirmToggleTitle: 'Change synthetic account status?',
      confirmActivateBody:
        'This updates the synthetic fixture user to active in memory only. Real authentication records are never altered.',
      confirmDeactivateBody:
        'This updates the synthetic fixture user to inactive in memory only. Real authentication records are never altered.',
      currentAccountBadge: 'Authenticated session',
      realAccountNote:
        'Authenticated Lecturer profile from Better Auth. Status and role cannot be edited from prototype controls.',
      inviteUnavailableTitle: 'Lecturer invitations unavailable (O-09)',
      inviteUnavailableBody:
        'Email delivery and invitation token endpoints are not enabled in this prototype. No invitation email is sent and no Lecturer role is granted.',
      inviteEmailLabel: 'Colleague email address',
      inviteEmailPlaceholder: 'lecturer@institution.example',
      inviteDisabledButton: 'Send invitation (unavailable)',
    },
    userDetail: {
      notFoundTitle: 'User not found',
      notFoundDescription: 'No synthetic user matches this slug.',
      profileTitle: 'Synthetic user profile',
      roleLabel: 'Role',
      emailLabel: 'Email',
      localeLabel: 'Preferred locale',
      statusLabel: 'Account status',
      createdLabel: 'Created',
      updatedLabel: 'Updated',
      statusPreviewTitle: 'Synthetic account status preview',
      statusPreviewDescription:
        'Toggle synthetic status in memory without modifying real database auth accounts.',
      statsTitle: 'Independent student statistics (synthetic)',
      statsDescription:
        'Session volume across the three independent speaking activities.',
      historyTitle: 'Student session history (synthetic)',
      historyDescription:
        'All synthetic attempts associated with this participant.',
      historyEmptyTitle: 'No sessions recorded for this user',
      historyEmptyDescription:
        'This synthetic participant does not have any pilot sessions in the fixture set.',
      inspectResultAction: 'Inspect result',
    },
    results: {
      title: 'Learning Results',
      description:
        'Filter synthetic pilot results by participant, unit, activity type, and time period.',
      searchPlaceholder: 'Search student, unit, or scenario...',
      studentFilterLabel: 'Student',
      unitFilterLabel: 'Unit',
      activityFilterLabel: 'Activity',
      periodFilterLabel: 'Period',
      allOption: 'All',
      periods: {
        all: 'All periods',
        last_24h: 'Last 24 hours (from Dec 9)',
        last_7d: 'Last 7 days',
        older: 'Older',
      },
      statsTitle: 'Filtered sample summary (FR-609)',
      statsDescription:
        'Counts reflect matching synthetic sessions only. Failed, cancelled, pending, and withheld attempts stay distinct from zero scores.',
      csvExportTitle: 'Research CSV export (FR-607 / O-08)',
      csvExportDescription:
        'Export column definitions, consent rules, and backend export endpoints remain open. No synthetic or fabricated CSV file is downloaded.',
      csvExportButton: 'Export CSV (unavailable)',
      csvUnavailableBadge: 'Unavailable (O-08)',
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
        'Adjust or reset your filters to view matching synthetic pilot sessions.',
    },
    resultDetail: {
      notFoundTitle: 'Session result not found',
      notFoundDescription: 'No synthetic session matches this slug.',
      studentCardTitle: 'Synthetic participant context',
      inspectStudentAction: 'Open user detail',
      sessionOverviewTitle: 'Session overview',
      interactionLabel: 'Interaction status',
      assessmentLabel: 'Assessment status',
      feedbackStatusLabel: 'Feedback status',
      endReasonLabel: 'End reason',
      startedAtLabel: 'Started at',
      endedAtLabel: 'Ended at',
      assessmentCardTitle: 'Independent assessment outcome',
      scoreLabel: 'Final score',
      feedbackLabel: 'Written feedback',
      noFeedback: 'No written feedback recorded for this session state.',
      versionsTitle: 'Pinned assessment versions (FR-608)',
      unitVersionLabel: 'Unit version',
      scenarioVersionLabel: 'Scenario version',
      configVersionLabel: 'Configuration version',
      rubricVersionLabel: 'Rubric version ID',
      aiConfigVersionLabel: 'AI configuration ID',
      questionsTitle: 'Activity question evidence',
      questionTextHidden: 'Question text hidden per O-05 visibility policy',
      vocabTitle: 'Vocab Focus reference items',
      statusPreviewTitle: 'Synthetic assessment status preview',
      statusPreviewDescription:
        'Preview non-scored assessment states (withheld, pending, failed) in memory. Moving away from completed clears the synthetic score.',
      previewWithheldAction: 'Preview Withheld (NE)',
      previewPendingAction: 'Preview Pending',
      previewFailedAction: 'Preview Failed',
      previewConfirmTitle: 'Preview non-scored assessment state?',
      previewConfirmBody:
        'This updates only the in-memory prototype result and clears any synthetic numeric score so non-scored states remain distinct from zero.',
      scoreClearedNote:
        'Numeric score is null because the session is pending, withheld, failed, or cancelled.',
    },
    settings: {
      title: 'Account Settings',
      description:
        'Review your real Lecturer profile, switch interface language, and view gated security controls.',
      profileTitle: 'Authenticated profile',
      profileDescription:
        'Real identity attributes returned by the Better Auth session guard.',
      nameLabel: 'Display name',
      emailLabel: 'Email address',
      roleLabel: 'Assigned role',
      statusLabel: 'Account status',
      slugLabel: 'Account identifier',
      preferencesTitle: 'Interface preferences',
      preferencesDescription:
        'Switch between English and Indonesian interface labels without altering English exercise content.',
      languageLabel: 'Interface language',
      languageHelper:
        'Preference persistence across reloads remains open (O-09); switching updates the current URL locale.',
      securityTitle: 'Profile and password updates (unavailable)',
      securityDescription:
        'Account mutation and password change endpoints are not enabled in this prototype.',
      passwordNoticeTitle: 'Profile and password edits are disabled',
      passwordNoticeBody:
        'Your authenticated session is real, while profile/password mutation endpoints remain gated. Use the Sign out control in the sidebar or menu to end your session.',
      newPasswordLabel: 'New password (disabled)',
      saveProfileDisabled: 'Save profile (unavailable)',
      savePasswordDisabled: 'Update password (unavailable)',
      signOutNote:
        'To sign out of your real Lecturer session, use the Sign out button in the Lecturer sidebar or mobile menu.',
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
      syntheticBadge: 'Sintetis di memori',
      syntheticNoticeTitle: 'Ruang kerja prototipe sintetis (hanya di memori)',
      syntheticNoticeBody:
        'Perubahan, draf, dan pratinjau status hanya tersimpan di memori sesi ini dan diatur ulang saat halaman dimuat ulang. Tidak ada basis data, penyimpanan, penyedia AI, atau akun autentikasi nyata yang diubah.',
      academicOpenTitle: 'Kebijakan akademik atau operasional belum ditetapkan',
      academicOpenBody:
        'Kolom berstatus belum ditetapkan tetap bernilai null sampai disetujui peneliti. Tidak ada bobot, ambang batas, atau batas ulang bawaan yang dibuat-buat.',
      unresolvedValue: 'Belum ditetapkan (null)',
      notSet: 'Belum diisi',
      saveDraft: 'Simpan draf',
      createDraft: 'Buat draf',
      cancel: 'Batal',
      deleteDraft: 'Hapus draf',
      publishSynthetic: 'Terbitkan (sintetis)',
      unpublishSynthetic: 'Kembalikan ke draf (sintetis)',
      disableSynthetic: 'Nonaktifkan (sintetis)',
      restoreDraftSynthetic: 'Pulihkan ke draf (sintetis)',
      unsavedTitle: 'Buang perubahan yang belum disimpan?',
      unsavedDescription:
        'Meninggalkan formulir ini akan membuang perubahan yang belum disimpan ke penyedia prototipe di memori.',
      leaveWithoutSaving: 'Buang dan tinggalkan',
      stayAndEdit: 'Tetap di halaman',
      lockedPublishedTitle: 'Terkunci di luar status draf',
      lockedPublishedBody:
        'Konten berstatus terbit atau nonaktif tidak dapat diubah langsung agar versi historis tetap terjaga. Kembalikan ke draf pada pratinjau sintetis untuk menyunting.',
      readinessTitle: 'Pemeriksaan kesiapan publikasi',
      readinessReady: 'Siap untuk publikasi sintetis',
      readinessBlocked: 'Terhalang syarat kesiapan',
      blockingTag: 'Wajib',
      advisoryTag: 'Saran',
      savedFeedback: 'Tersimpan di status prototipe dalam memori.',
      deletedFeedback: 'Draf dihapus dari status prototipe dalam memori.',
      statusUpdatedFeedback: 'Status sintetis diperbarui.',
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
        'AI Activity memerlukan minimal 5 soal unik yang memenuhi syarat sebelum dapat diaktifkan atau diterbitkan.',
      no_eligible_vocab:
        'Vocab Focus memerlukan minimal 1 item referensi yang memenuhi syarat sebelum dapat diaktifkan atau diterbitkan.',
    },
    learning: {
      title: 'Pengelolaan Pembelajaran',
      description:
        'Kelola unit Beyond the Menu, materi draf, skenario, dan kesiapan publikasi sintetis.',
      createUnitCta: 'Buat unit',
      searchPlaceholder: 'Cari berdasarkan judul atau slug unit...',
      statusFilterLabel: 'Status',
      allStatuses: 'Semua status',
      tableCaption: 'Daftar unit pembelajaran',
      columns: {
        unit: 'Unit',
        status: 'Status',
        scenarios: 'Skenario',
        sessions: 'Sesi pilot',
        updatedAt: 'Terakhir diperbarui',
        action: 'Tindakan',
      },
      manageAction: 'Kelola unit',
      emptyTitle: 'Belum ada unit',
      emptyDescription: 'Buat draf unit untuk mulai menyusun materi.',
      filteredEmptyTitle: 'Tidak ada unit yang cocok',
      filteredEmptyDescription:
        'Atur ulang kata kunci pencarian atau filter status untuk melihat semua unit.',
      statePreviewLabel: 'Pratinjau status tampilan',
      stateReady: 'Termuat',
      stateLoading: 'Status memuat',
      stateError: 'Status galat',
      loadingLabel: 'Memuat unit pembelajaran...',
      errorTitle: 'Gagal memuat unit pembelajaran',
      errorDescription:
        'Simulasi status galat untuk verifikasi katalog unit. Atur ulang untuk kembali ke tampilan termuat.',
    },
    unitCreate: {
      title: 'Buat Unit',
      description:
        'Susun draf unit sintetis baru lengkap dengan tujuan pembelajaran dan materi rich text.',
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
      objectivePlaceholder: 'Masukkan pernyataan tujuan...',
      addObjective: 'Tambah tujuan',
      materialsTitle: 'Materi pembelajaran',
      materialsDescription:
        'Susun materi rich text. Keluaran menggunakan JSON kanonis dan hanya mengizinkan tautan HTTPS aman.',
      materialLabel: 'Materi belajar unit',
      validationTitleRequired: 'Judul unit wajib diisi.',
      validationSlugInvalid:
        'Slug harus memakai huruf kecil, angka, dan tanda hubung tunggal (dan tidak boleh "create").',
      validationSlugInUse: 'Slug ini sudah digunakan oleh unit lain.',
    },
    unitDetail: {
      notFoundTitle: 'Unit tidak ditemukan',
      notFoundDescription:
        'Tidak ada unit sintetis dengan slug ini. Draf mungkin telah dihapus atau diatur ulang saat muat ulang.',
      infoTitle: 'Konten dan materi unit',
      scenariosTitle: 'Skenario dalam unit ini',
      scenariosDescription:
        'Setiap skenario mengatur Conversation, AI Activity, dan Vocab Focus secara independen.',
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
      statsTitle: 'Statistik pilot unit (sintetis)',
      statsDescription:
        'Jumlah sesi independen untuk unit ini tanpa menggabungkan skor antaraktivitas.',
      publishConfirmTitle: 'Terbitkan unit di pratinjau sintetis?',
      publishConfirmDescription:
        'Tindakan ini menandai unit terbit di memori dan mengunci penyuntingan draf sampai dikembalikan ke draf.',
      unpublishConfirmTitle: 'Kembalikan unit ke draf?',
      unpublishConfirmDescription:
        'Mengembalikan ke draf membuka penyuntingan di memori dan menyembunyikannya dari katalog Mahasiswa.',
      disableConfirmTitle: 'Nonaktifkan unit di pratinjau sintetis?',
      disableConfirmDescription:
        'Unit nonaktif tidak dapat dimulai oleh mahasiswa pada prototipe ini.',
      deleteConfirmTitle: 'Hapus draf unit?',
      deleteConfirmDescription:
        'Tindakan ini menghapus draf unit dan draf skenario di dalamnya dari memori prototipe.',
      deleteBlockedWithSessions:
        'Draf unit yang sudah memiliki catatan sesi pilot tidak dapat dihapus.',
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
        conversation: 'AI Conversation',
        activity: 'AI Activity',
        vocab: 'Vocab Focus',
      },
      availabilityTitle: 'Ketersediaan aktivitas independen (FR-205 / BR-001)',
      availabilityDescription:
        'Aktifkan atau nonaktifkan setiap aktivitas secara terpisah. Aktivitas yang belum memenuhi syarat ditolak.',
      activityLabels: {
        conversation: 'AI Conversation',
        activity: 'AI Activity',
        vocab_focus: 'Vocab Focus',
      },
      availabilityEnabled: 'Aktif saat skenario diterbitkan',
      availabilityDisabled: 'Nonaktif atau belum dikonfigurasi',
      availabilityErrors: {
        insufficientQuestions:
          'Minimal 5 soal unik yang memenuhi syarat diperlukan sebelum mengaktifkan AI Activity.',
        noVocab:
          'Minimal 1 referensi kosakata yang memenuhi syarat diperlukan sebelum mengaktifkan Vocab Focus.',
        noContext:
          'Konteks skenario wajib diisi sebelum mengaktifkan AI Conversation.',
      },
      overview: {
        metadataTitle: 'Metadata dan catatan skenario',
        titleLabel: 'Judul skenario',
        summaryLabel: 'Ringkasan (opsional)',
        contextLabel: 'Konteks skenario',
        objectivesTitle: 'Tujuan skenario',
        notesLabel: 'Catatan persiapan dosen (rich text)',
        statsTitle: 'Statistik pilot skenario (sintetis)',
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
        dialogueLinePlaceholder: 'Tambahkan giliran dialog contoh...',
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
        title: 'Bank soal AI Activity dan poin jawaban',
        description:
          'Kelola bank soal, poin jawaban yang diharapkan, dan status pratinjau audio sintetis.',
        readinessSummary: 'Kesiapan kelayakan AI Activity (FR-207)',
        eligibleCountLabel: 'Soal unik memenuhi syarat',
        minimumRequiredNote:
          'Setiap sesi memilih tepat 5 soal unik yang memenuhi syarat; pengganti tidak pernah dibuat secara otomatis.',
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
        addQuestionAction: 'Tambah soal ke bank',
        bankEmptyTitle: 'Belum ada soal di bank ini',
        bankEmptyDescription:
          'Tambahkan minimal 5 soal unik yang memenuhi syarat agar AI Activity dapat diterbitkan.',
        audioPreviewLabel: 'Status audio soal (sintetis)',
        audioPreviewNotice:
          'Status pratinjau audio hanya disimulasikan secara lokal. Tidak ada layanan TTS nyata yang terhubung.',
        cycleAudioPreview: 'Ubah status pratinjau',
        audioStatuses: {
          not_generated: 'Belum dibuat',
          pending: 'Menunggu tinjauan',
          ready: 'Siap (pratinjau)',
          failed: 'Gagal',
        },
        unresolvedPolicyTitle: 'Kebijakan interaksi Activity (O-05)',
        replayLimitLabel: 'Batas putar ulang soal',
        showQuestionTextLabel: 'Visibilitas teks soal',
        maxAnswerDurationLabel: 'Durasi maksimal jawaban',
        maxSubmissionsLabel: 'Izin rekam ulang',
        policyUnresolvedValue: 'Belum ditetapkan (null, O-05)',
      },
      vocab: {
        title: 'Kumpulan referensi Vocab Focus',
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
          'Tambahkan kata, frasa, atau kalimat yang memenuhi syarat sebelum mengaktifkan Vocab Focus.',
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
      },
    },
    users: {
      title: 'Pengelolaan Pengguna',
      description:
        'Tinjau akun Mahasiswa sintetis, lihat akun Dosen yang sedang masuk, dan periksa status undangan.',
      studentsTitle: 'Mahasiswa Sintetis',
      studentsDescription:
        'Saring akun mahasiswa contoh dan pratinjau perubahan status akun hanya di memori.',
      lecturersTitle: 'Dosen dan Undangan',
      lecturersDescription:
        'Tampilan akun Dosen yang sedang masuk dan gerbang undangan dosen.',
      searchPlaceholder: 'Cari nama, email, atau slug...',
      statusFilterLabel: 'Status akun',
      allStatuses: 'Semua status',
      columns: {
        name: 'Pengguna',
        email: 'Email',
        locale: 'Bahasa',
        status: 'Status',
        sessions: 'Sesi pilot',
        action: 'Tindakan',
      },
      inspectAction: 'Lihat detail',
      toggleActiveAction: 'Aktifkan (sintetis)',
      toggleInactiveAction: 'Nonaktifkan (sintetis)',
      confirmToggleTitle: 'Ubah status akun sintetis?',
      confirmActivateBody:
        'Tindakan ini hanya mengubah status pengguna contoh di memori menjadi aktif. Data autentikasi nyata tidak diubah.',
      confirmDeactivateBody:
        'Tindakan ini hanya mengubah status pengguna contoh di memori menjadi nonaktif. Data autentikasi nyata tidak diubah.',
      currentAccountBadge: 'Sesi terautentikasi',
      realAccountNote:
        'Profil Dosen terautentikasi dari Better Auth. Status dan peran tidak dapat diubah melalui kontrol prototipe.',
      inviteUnavailableTitle: 'Undangan dosen belum tersedia (O-09)',
      inviteUnavailableBody:
        'Pengiriman email dan endpoint token undangan belum diaktifkan pada prototipe ini. Tidak ada email undangan yang dikirim dan tidak ada peran Dosen yang diberikan.',
      inviteEmailLabel: 'Alamat email rekan dosen',
      inviteEmailPlaceholder: 'dosen@institusi.example',
      inviteDisabledButton: 'Kirim undangan (tidak tersedia)',
    },
    userDetail: {
      notFoundTitle: 'Pengguna tidak ditemukan',
      notFoundDescription: 'Tidak ada pengguna sintetis dengan slug ini.',
      profileTitle: 'Profil pengguna sintetis',
      roleLabel: 'Peran',
      emailLabel: 'Email',
      localeLabel: 'Bahasa pilihan',
      statusLabel: 'Status akun',
      createdLabel: 'Dibuat',
      updatedLabel: 'Diperbarui',
      statusPreviewTitle: 'Pratinjau status akun sintetis',
      statusPreviewDescription:
        'Ubah status sintetis di memori tanpa mengubah akun autentikasi pada basis data nyata.',
      statsTitle: 'Statistik mahasiswa independen (sintetis)',
      statsDescription:
        'Volume sesi pada tiga aktivitas berbicara yang berdiri sendiri.',
      historyTitle: 'Riwayat sesi mahasiswa (sintetis)',
      historyDescription:
        'Seluruh percobaan sintetis yang terkait dengan peserta ini.',
      historyEmptyTitle: 'Belum ada sesi untuk pengguna ini',
      historyEmptyDescription:
        'Peserta sintetis ini belum memiliki sesi pilot pada data contoh.',
      inspectResultAction: 'Lihat hasil',
    },
    results: {
      title: 'Hasil Pembelajaran',
      description:
        'Saring hasil pilot sintetis berdasarkan peserta, unit, jenis aktivitas, dan periode.',
      searchPlaceholder: 'Cari mahasiswa, unit, atau skenario...',
      studentFilterLabel: 'Mahasiswa',
      unitFilterLabel: 'Unit',
      activityFilterLabel: 'Aktivitas',
      periodFilterLabel: 'Periode',
      allOption: 'Semua',
      periods: {
        all: 'Semua periode',
        last_24h: '24 jam terakhir (dari 9 Des)',
        last_7d: '7 hari terakhir',
        older: 'Lebih lama',
      },
      statsTitle: 'Ringkasan sampel tersaring (FR-609)',
      statsDescription:
        'Angka hanya menghitung sesi sintetis yang cocok. Status gagal, dibatalkan, menunggu, dan ditahan selalu terpisah dari skor nol.',
      csvExportTitle: 'Ekspor CSV riset (FR-607 / O-08)',
      csvExportDescription:
        'Definisi kolom ekspor, aturan persetujuan, dan endpoint ekspor backend masih terbuka. Tidak ada file CSV buatan yang diunduh.',
      csvExportButton: 'Ekspor CSV (tidak tersedia)',
      csvUnavailableBadge: 'Tidak tersedia (O-08)',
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
        'Ubah atau atur ulang filter untuk menampilkan sesi pilot sintetis.',
    },
    resultDetail: {
      notFoundTitle: 'Hasil sesi tidak ditemukan',
      notFoundDescription:
        'Tidak ada sesi sintetis yang cocok dengan slug ini.',
      studentCardTitle: 'Konteks peserta sintetis',
      inspectStudentAction: 'Buka detail pengguna',
      sessionOverviewTitle: 'Ringkasan sesi',
      interactionLabel: 'Status interaksi',
      assessmentLabel: 'Status penilaian',
      feedbackStatusLabel: 'Status umpan balik',
      endReasonLabel: 'Alasan berakhir',
      startedAtLabel: 'Dimulai',
      endedAtLabel: 'Berakhir',
      assessmentCardTitle: 'Hasil penilaian independen',
      scoreLabel: 'Skor akhir',
      feedbackLabel: 'Umpan balik tertulis',
      noFeedback: 'Tidak ada umpan balik tertulis untuk status sesi ini.',
      versionsTitle: 'Versi penilaian tersemat (FR-608)',
      unitVersionLabel: 'Versi unit',
      scenarioVersionLabel: 'Versi skenario',
      configVersionLabel: 'Versi konfigurasi',
      rubricVersionLabel: 'ID versi rubrik',
      aiConfigVersionLabel: 'ID konfigurasi AI',
      questionsTitle: 'Bukti soal AI Activity',
      questionTextHidden:
        'Teks soal disembunyikan sesuai kebijakan visibilitas O-05',
      vocabTitle: 'Item referensi Vocab Focus',
      statusPreviewTitle: 'Pratinjau status penilaian sintetis',
      statusPreviewDescription:
        'Pratinjau status tanpa skor (ditahan, menunggu, gagal) di memori. Beralih dari status selesai akan menghapus skor numerik sintetis.',
      previewWithheldAction: 'Pratinjau Ditahan (NE)',
      previewPendingAction: 'Pratinjau Menunggu',
      previewFailedAction: 'Pratinjau Gagal',
      previewConfirmTitle: 'Pratinjau status penilaian tanpa skor?',
      previewConfirmBody:
        'Tindakan ini hanya memperbarui hasil prototipe di memori dan mengosongkan skor numerik sintetis agar status tanpa skor tidak disamakan dengan nol.',
      scoreClearedNote:
        'Skor numerik bernilai null karena sesi masih menunggu, ditahan, gagal, atau dibatalkan.',
    },
    settings: {
      title: 'Pengaturan Akun',
      description:
        'Tinjau profil Dosen nyata Anda, ubah bahasa antarmuka, dan lihat kontrol keamanan yang dibatasi.',
      profileTitle: 'Profil terautentikasi',
      profileDescription:
        'Atribut identitas nyata yang dikembalikan oleh pemeriksaan sesi Better Auth.',
      nameLabel: 'Nama tampilan',
      emailLabel: 'Alamat email',
      roleLabel: 'Peran',
      statusLabel: 'Status akun',
      slugLabel: 'Pengenal akun',
      preferencesTitle: 'Preferensi antarmuka',
      preferencesDescription:
        'Ubah label antarmuka antara bahasa Inggris dan Indonesia tanpa mengubah konten latihan bahasa Inggris.',
      languageLabel: 'Bahasa antarmuka',
      languageHelper:
        'Penyimpanan preferensi lintas muat ulang masih terbuka (O-09); tombol ini memperbarui parameter locale pada URL saat ini.',
      securityTitle: 'Pembaruan profil dan kata sandi (tidak tersedia)',
      securityDescription:
        'Endpoint pembaruan akun dan ganti kata sandi belum diaktifkan pada prototipe ini.',
      passwordNoticeTitle: 'Penyuntingan profil dan kata sandi dinonaktifkan',
      passwordNoticeBody:
        'Sesi autentikasi Anda nyata, sedangkan endpoint perubahan profil atau kata sandi masih dibatasi. Gunakan tombol Keluar pada bilah samping atau menu seluler untuk mengakhiri sesi.',
      newPasswordLabel: 'Kata sandi baru (dinonaktifkan)',
      saveProfileDisabled: 'Simpan profil (tidak tersedia)',
      savePasswordDisabled: 'Perbarui kata sandi (tidak tersedia)',
      signOutNote:
        'Untuk keluar dari sesi Dosen nyata Anda, gunakan tombol Keluar di bilah samping atau menu seluler Dosen.',
    },
  },
};

export function getLecturerCopy(locale: UiLocale): LecturerCopy {
  return COPY[locale];
}
