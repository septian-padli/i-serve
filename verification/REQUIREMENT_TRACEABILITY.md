# Requirement Traceability

All 44 functional requirements, six business rules and seven non-functional requirements from current i-serve REQUIREMENTS.md are mapped below. A mapping is a design association, not an implementation pass. Academic requirements remain OPEN/BLOCKED as specified in the source register.

| ID | HTTP operation IDs | Other contract / non-API responsibility |
|---|---|---|
| FR-101 | — | DESIGN.md / TEST_STRATEGY.md: responsive UI and visual acceptance, not an API resource |
| FR-102 | `getMe` | auth-managed.yaml: email/Google registration/login/logout |
| FR-103 | — | auth-managed.yaml: Student self-registration and activation |
| FR-104 | `listInvitations`, `createInvitation`, `previewInvitation`, `acceptInvitation`, `revokeInvitation` | auth-managed.yaml: restricted bootstrap and invite-assisted onboarding |
| FR-105 | `getMe`, `updateMe`, `listUsers`, `getUser`, `setUserStatus` | See operation guards and applicable OPEN dependencies |
| FR-106 | — | auth-managed.yaml: recovery and secure sessions |
| FR-107 | `getMe`, `updateMe` | README.md: locale and error localization; UI labels in DESIGN.md |
| FR-201 | `listLearningUnits`, `getLearningUnit`, `getLearningScenario`, `listUnits`, `createUnit`, `getManagedUnit`, `editUnitDraft`, `deleteUnit`, `getUnitVersion`, `publishUnit`, `discardUnitDraft`, `listScenarios`, `createScenario`, `getManagedScenario`, `editScenarioDraft`, `deleteScenario`, `getScenarioVersion`, `publishScenario`, `discardScenarioDraft`, `listUnitVersions`, `listScenarioVersions`, `listConfigVersions`, `listAssets`, `createAssetUpload`, `completeAssetUpload`, `getAsset`, `deleteAsset`, `accessAsset` | See operation guards and applicable OPEN dependencies |
| FR-202 | `getLearningScenario`, `getActivityConfig`, `putActivityConfig`, `listActivityConfigs` | See operation guards and applicable OPEN dependencies |
| FR-203 | `getActivityConfig`, `putActivityConfig`, `listQuestions`, `createQuestion`, `updateQuestion`, `deleteQuestion`, `listActivityConfigs`, `generateQuestionAudio` | See operation guards and applicable OPEN dependencies |
| FR-204 | `getActivityConfig`, `putActivityConfig`, `listVocabReferences`, `createVocabReference`, `updateVocabReference`, `deleteVocabReference`, `listActivityConfigs`, `generateVocabReferenceAudio` | See operation guards and applicable OPEN dependencies |
| FR-205 | `listLearningUnits`, `getLearningUnit`, `getLearningScenario`, `checkUnitReadiness`, `unpublishUnit`, `checkScenarioReadiness`, `unpublishScenario`, `getActivityConfig`, `putActivityConfig`, `deleteActivityConfig`, `checkActivityReadiness`, `publishActivityConfig`, `unpublishActivityConfig`, `setActivityAvailability`, `discardActivityDraft`, `listActivityConfigs` | See operation guards and applicable OPEN dependencies |
| FR-206 | `listLearningUnits`, `createUnit`, `getManagedUnit`, `editUnitDraft`, `checkUnitReadiness`, `publishUnit`, `unpublishUnit`, `discardUnitDraft`, `createScenario`, `getManagedScenario`, `editScenarioDraft`, `checkScenarioReadiness`, `publishScenario`, `unpublishScenario`, `discardScenarioDraft`, `checkActivityReadiness`, `publishActivityConfig`, `unpublishActivityConfig`, `setActivityAvailability` | See operation guards and applicable OPEN dependencies |
| FR-207 | `checkUnitReadiness`, `publishUnit`, `checkScenarioReadiness`, `publishScenario`, `checkActivityReadiness`, `publishActivityConfig`, `unpublishActivityConfig`, `listQuestions`, `createQuestion`, `updateQuestion`, `deleteQuestion`, `generateQuestionAudio` | See operation guards and applicable OPEN dependencies |
| FR-208 | `listLearningUnits`, `getLearningUnit`, `getLearningScenario`, `createSession` | See operation guards and applicable OPEN dependencies |
| FR-209 | `listLearningUnits`, `listUnits`, `createUnit`, `listScenarios`, `createScenario` | See operation guards and applicable OPEN dependencies |
| FR-210 | `listBanners`, `createBanner`, `updateBanner`, `deleteBanner`, `reorderBanners`, `replaceBannerImage`, `removeBannerImage` | Persisted global dashboard banners; proposed scope, not client-CONTRACTUAL |
| FR-301 | `createSession`, `issueConversationTicket` | realtime/conversation.yaml: binary audio and negotiation |
| FR-302 | — | realtime/conversation.yaml: versioned scenario grounding and simulated events |
| FR-303 | `getOwnSession`, `issueConversationTicket` | realtime/conversation.yaml: objective validation and context |
| FR-304 | `createSession`, `getSessionStatus`, `issueConversationTicket` | realtime/conversation.yaml: initiator, status |
| FR-305 | `finishSession`, `cancelSession` | realtime/conversation.yaml: objective/timeout/manual end |
| FR-306 | `getSessionStatus`, `finishSession` | README.md: provider DTOs and deterministic scoring |
| FR-307 | `getSessionStatus`, `cancelSession`, `resumeSession`, `issueConversationTicket`, `lookupAnswer` | realtime/conversation.yaml: recovery/close codes |
| FR-401 | `createSession` | See operation guards and applicable OPEN dependencies |
| FR-402 | `listQuestions`, `createQuestion`, `updateQuestion`, `deleteQuestion`, `generateQuestionAudio`, `listAssets`, `getAsset`, `reviewAsset`, `accessAsset`, `playQuestionAudio`, `submitAnswer`, `getAnswer` | See operation guards and applicable OPEN dependencies |
| FR-403 | `getOwnSession`, `resumeSession`, `playQuestionAudio`, `submitAnswer`, `getAnswer`, `lookupAnswer` | See operation guards and applicable OPEN dependencies |
| FR-404 | `getSessionStatus`, `finishSession`, `submitAnswer` | See operation guards and applicable OPEN dependencies |
| FR-405 | `createSession` | See operation guards and applicable OPEN dependencies |
| FR-501 | `listVocabReferences`, `createVocabReference`, `updateVocabReference`, `deleteVocabReference`, `generateVocabReferenceAudio`, `createSession`, `getOwnSession`, `playReferenceAudio`, `submitVocabAttempt`, `getVocabAttempt` | See operation guards and applicable OPEN dependencies |
| FR-502 | `reviewAsset`, `accessAsset`, `playReferenceAudio`, `submitVocabAttempt`, `getVocabAttempt` | See operation guards and applicable OPEN dependencies |
| FR-503 | `playReferenceAudio`, `submitVocabAttempt`, `getVocabAttempt`, `lookupVocabAttempt` | See operation guards and applicable OPEN dependencies |
| FR-504 | `putActivityConfig`, `checkActivityReadiness`, `listVocabReferences`, `createVocabReference`, `updateVocabReference`, `deleteVocabReference`, `generateVocabReferenceAudio`, `submitVocabAttempt` | See operation guards and applicable OPEN dependencies |
| FR-505 | `getSessionStatus`, `finishSession`, `submitVocabAttempt` | See operation guards and applicable OPEN dependencies |
| FR-506 | `createSession`, `resumeSession`, `lookupVocabAttempt` | See operation guards and applicable OPEN dependencies |
| FR-601 | `listOwnHistory`, `getSessionStatus`, `cancelSession`, `getOwnResult`, `listResults` | See operation guards and applicable OPEN dependencies |
| FR-602 | `createSession`, `listOwnHistory`, `listResults` | See operation guards and applicable OPEN dependencies |
| FR-603 | `getOwnResult`, `listResults`, `getLecturerResult` | See operation guards and applicable OPEN dependencies |
| FR-604 | `listOwnHistory`, `getOwnSession`, `getOwnResult` | See operation guards and applicable OPEN dependencies |
| FR-605 | `listUsers`, `getUser`, `listResults`, `getLecturerResult` | See operation guards and applicable OPEN dependencies |
| FR-606 | `listResults`, `exportResults` | See operation guards and applicable OPEN dependencies |
| FR-607 | `exportResults` | See operation guards and applicable OPEN dependencies |
| FR-608 | `editUnitDraft`, `getUnitVersion`, `editScenarioDraft`, `getScenarioVersion`, `listUnitVersions`, `listScenarioVersions`, `getConfigVersion`, `listConfigVersions`, `createSession`, `getOwnSession`, `getOwnResult`, `getLecturerResult` | See operation guards and applicable OPEN dependencies |
| FR-609 | `getMyStatistics`, `getMyUnitStatistics`, `getMyActivityStatistics`, `getStudentStatistics`, `getStudentUnitStatistics`, `getStudentActivityStatistics`, `getUnitStatistics`, `getScenarioStatistics`, `getActivityStatistics`, `getPilotStatistics` | See operation guards and applicable OPEN dependencies |
| BR-001 | `publishActivityConfig`, `unpublishActivityConfig`, `setActivityAvailability`, `createSession` | See operation guards and applicable OPEN dependencies |
| BR-002 | — | README.md: approved rubric and formula gates; AI_EVALUATION.md pending |
| BR-003 | `finishSession` | README.md: evaluation timing per type |
| BR-004 | `editUnitDraft`, `deleteUnit`, `getUnitVersion`, `publishUnit`, `unpublishUnit`, `discardUnitDraft`, `editScenarioDraft`, `deleteScenario`, `getScenarioVersion`, `publishScenario`, `unpublishScenario`, `discardScenarioDraft`, `listUnitVersions`, `listScenarioVersions`, `deleteActivityConfig`, `getConfigVersion`, `publishActivityConfig`, `unpublishActivityConfig`, `discardActivityDraft`, `deleteQuestion`, `deleteVocabReference`, `listConfigVersions`, `deleteAsset`, `createSession` | DATABASE.md immutable version closure; README publication |
| BR-005 | `finishSession`, `submitVocabAttempt`, `getOwnResult` | ProviderJudgment, DimensionResult, Assessment and VocabFeedbackOnly schemas; semantic scoring gates |
| BR-006 | `getOwnResult`, `exportResults` | README and realtime protocol: temporary only, cleanup/retention gates |
| NFR-001 | — | DESIGN.md / TEST_STRATEGY.md: browser and responsive tests |
| NFR-002 | — | README.md and DESIGN.md: UI locale, exercise content unchanged |
| NFR-003 | — | README authorization, auth-managed.yaml, realtime origin/session validation |
| NFR-004 | — | Problem schema, lifecycle and recovery rules, realtime protocol |
| NFR-005 | — | README temporary media, no raw audio in logs/jobs/backups, O-07 gate |
| NFR-006 | `getHealth`, `getReadiness` | Health/readiness and polling/backpressure; target benchmarks and backup tests OPEN |
| NFR-007 | — | VersionPins, provenance and normalized evidence contracts; AI_EVALUATION.md pending |
