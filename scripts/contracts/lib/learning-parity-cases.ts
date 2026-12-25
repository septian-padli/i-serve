import {
  ACTIVITY_AVAILABILITY_SOURCE_ID,
  ACTIVITY_CONFIG_SOURCE_ID,
  ACTIVITY_CONFIG_WRITE_SOURCE_ID,
  ASSET_ACCESS_SOURCE_ID,
  ASSET_PAGE_SOURCE_ID,
  ASSET_SOURCE_ID,
  ASSET_UPLOAD_REQUEST_SOURCE_ID,
  ASSET_UPLOAD_SOURCE_ID,
  AVAILABILITY_PATCH_SOURCE_ID,
  CONFIG_LIST_SOURCE_ID,
  CONFIG_MANAGEMENT_SOURCE_ID,
  CONFIG_VERSION_PAGE_SOURCE_ID,
  CONFIG_VERSION_SOURCE_ID,
  CONFIG_WRITE_SOURCE_ID,
  CONVERSATION_CONFIG_SOURCE_ID,
  CONVERSATION_CONFIG_WRITE_SOURCE_ID,
  FACT_SOURCE_ID,
  MATERIAL_SOURCE_ID,
  OBJECTIVE_SOURCE_ID,
  OFFSET_META_SOURCE_ID,
  PUBLIC_CONTEXT_SOURCE_ID,
  PUBLIC_UNIT_PAGE_SOURCE_ID,
  QUESTION_AUDIO_BATCH_RESULT_SOURCE_ID,
  QUESTION_AUDIO_SUMMARY_SOURCE_ID,
  QUESTION_BATCH_UPDATE_SOURCE_ID,
  QUESTION_BATCH_WRITE_SOURCE_ID,
  QUESTION_PAGE_SOURCE_ID,
  QUESTION_SOURCE_ID,
  QUESTION_WRITE_SOURCE_ID,
  READINESS_SOURCE_ID,
  RICH_TEXT_NODE_SOURCE_ID,
  SCENARIO_CONTENT_SOURCE_ID,
  SCENARIO_CONTEXT_SOURCE_ID,
  SCENARIO_CREATE_SOURCE_ID,
  SCENARIO_MANAGEMENT_PAGE_SOURCE_ID,
  SCENARIO_MANAGEMENT_SOURCE_ID,
  SCENARIO_PATCH_SOURCE_ID,
  SCENARIO_PUBLIC_SOURCE_ID,
  SCENARIO_PUBLIC_SUMMARY_SOURCE_ID,
  SCENARIO_VERSION_PAGE_SOURCE_ID,
  SCENARIO_VERSION_SOURCE_ID,
  SIMULATION_EVENT_SOURCE_ID,
  TTS_REQUEST_SOURCE_ID,
  UNIT_CONTENT_SOURCE_ID,
  UNIT_CREATE_SOURCE_ID,
  UNIT_MANAGEMENT_PAGE_SOURCE_ID,
  UNIT_MANAGEMENT_SOURCE_ID,
  UNIT_PATCH_SOURCE_ID,
  UNIT_PUBLIC_SOURCE_ID,
  UNIT_PUBLIC_SUMMARY_SOURCE_ID,
  UNIT_VERSION_PAGE_SOURCE_ID,
  UNIT_VERSION_SOURCE_ID,
  VOCAB_CONFIG_SOURCE_ID,
  VOCAB_CONFIG_WRITE_SOURCE_ID,
  VOCAB_REFERENCE_PAGE_SOURCE_ID,
  VOCAB_REFERENCE_SOURCE_ID,
  VOCAB_REFERENCE_WRITE_SOURCE_ID,
} from '../../../src/contracts/dto';
import type { DtoName } from '../../../src/contracts/dto';
import type { DtoParityCase } from './parity-cases';

const UUID_1 = '019b0000-0000-7000-8000-000000000001';
const UUID_2 = '019b0000-0000-7000-8000-000000000002';
const SHA_1 =
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const TS_1 = '2026-12-11T00:00:00Z';

const offsetMeta = { page: 1, pageSize: 20, total: '1' };
const richTextNode = {
  type: 'paragraph',
  content: [{ type: 'text', text: 'Welcome guest' }],
};
const material = { type: 'doc', content: [richTextNode] };
const objective = { key: 'greet', text: 'Greet the guest warmly' };
const publicContext = {
  setting: 'Dining room',
  studentRole: 'Waiter',
  brief: 'Take drink order',
};
const fact = { key: 'soup', description: 'Soup of the day', value: 'Tomato' };
const scenarioContext = {
  publicContext,
  facts: [fact],
  notes: null,
};
const availability = { activityType: 'conversation', available: true };
const unitPublicSummary = {
  slug: 'unit-1',
  title: 'Unit 1',
  summary: null,
};
const scenarioPublicSummary = {
  slug: 'scenario-1',
  title: 'Scenario 1',
  summary: null,
  activities: [availability],
};
const unitPublic = {
  slug: 'unit-1',
  title: 'Unit 1',
  summary: null,
  objectives: [objective],
  materials: material,
  version: 1,
  scenarios: [scenarioPublicSummary],
};
const scenarioPublic = {
  slug: 'scenario-1',
  unitSlug: 'unit-1',
  title: 'Scenario 1',
  summary: null,
  objectives: [objective],
  context: publicContext,
  materials: material,
  version: 1,
  activities: [availability],
};
const readiness = {
  ready: true,
  issues: [],
  activities: [
    {
      activityType: 'conversation',
      ready: true,
      issues: [],
      questionBankMode: null,
    },
  ],
};
const unitContent = {
  title: 'Unit 1',
  summary: null,
  objectives: [objective],
  materials: material,
};
const unitVersion = {
  version: 1,
  sealedAt: null,
  content: unitContent,
  updatedAt: TS_1,
};
const unitManagement = {
  slug: 'unit-1',
  status: 'draft',
  slugLocked: false,
  published: null,
  draft: unitVersion,
  updatedAt: TS_1,
};
const scenarioContent = {
  title: 'Scenario 1',
  summary: null,
  objectives: [objective],
  context: scenarioContext,
  materials: null,
};
const scenarioVersion = {
  version: 1,
  sealedAt: null,
  content: scenarioContent,
  updatedAt: TS_1,
};
const scenarioManagement = {
  slug: 'scenario-1',
  unitSlug: 'unit-1',
  status: 'draft',
  slugLocked: false,
  published: null,
  draft: scenarioVersion,
  updatedAt: TS_1,
};
const simulationEvent = {
  key: 'out-of-stock',
  trigger: 'guest_orders_soup',
  requiresEventKeys: [],
  requiresFactKeys: ['soup'],
  outcomes: [
    {
      key: 'suggest-alt',
      description: 'Suggest salad',
      factKeys: ['soup'],
      invalidatesFactKeys: ['soup'],
      requiresFactKeys: [],
    },
  ],
};
const conversationConfig = {
  initiator: 'ai',
  referenceDialogues: [{ speaker: 'guest', text: 'Hello' }],
  guestProfile: {
    name: 'Guest',
    personality: ['polite'],
    preferences: ['window seat'],
    requirements: ['vegetarian'],
    brief: null,
  },
  studentRole: 'waiter',
  meaning: 'Seat and greet',
  rules: [{ key: 'r1', text: 'Be polite' }],
  simulationFacts: [fact],
  simulationEvents: [simulationEvent],
  adaptivePrompts: [
    {
      triggerKey: 'hesitation',
      utterance: 'Take your time.',
      competence: 'A2',
    },
  ],
  objectiveRules: [
    {
      objectiveKey: 'greet',
      rule: 'Say hello',
      required: true,
      closing: true,
      verifiedFactKeys: ['soup'],
    },
  ],
  expectedOutcome: { kind: 'order_confirmed', requirements: ['drink'] },
  inactivityLimitMs: '30000',
  maxDurationMs: '180000',
};
const conversationConfigWrite = {
  activityType: 'conversation',
  configuration: conversationConfig,
};
const activityConfig = {
  replayLimit: 2,
  showQuestionText: true,
  maxAnswerDurationMs: '30000',
  maxAnswerSubmissions: 2,
};
const activityConfigWrite = {
  activityType: 'activity',
  configuration: activityConfig,
};
const vocabConfig = {
  itemCount: 5,
  minimumScore: '70',
  maxAcademicAttempts: 3,
  selectionPolicy: { policyKey: 'random' },
  progressionPolicy: { policyKey: 'linear' },
  referenceAudioEnabled: true,
  referenceAudioReplayLimit: 2,
};
const vocabConfigWrite = {
  activityType: 'vocab_focus',
  configuration: vocabConfig,
};
const configVersion = {
  version: 1,
  sealedAt: null,
  content: activityConfigWrite,
  aiConfigurationVersionId: null,
  updatedAt: TS_1,
};
const configManagement = {
  activityType: 'activity',
  enabled: false,
  published: null,
  draft: configVersion,
};
const questionWrite = {
  questionText: 'May I take your order?',
  questionType: 'short_answer',
  sourceKey: 'U2-C1-07',
  referenceAnswer: 'Yes, please.',
  expectedPoints: ['offer menu'],
  eligible: true,
  position: 1,
  audioAssetId: null,
};
const question = {
  questionKey: UUID_1,
  ...questionWrite,
  maxPoints: 1,
};
const vocabReferenceWrite = {
  referenceText: 'reservation',
  textKind: 'word',
  eligible: true,
  position: 1,
  audioAssetId: null,
};
const vocabReference = { referenceKey: UUID_2, ...vocabReferenceWrite };
const asset = {
  assetId: UUID_1,
  kind: 'image',
  contentType: 'image/png',
  byteSize: '1024',
  sha256: SHA_1,
  state: 'ready',
  reviewedAt: null,
  createdAt: TS_1,
  updatedAt: TS_1,
};

function pair(
  dto: DtoName,
  schemaId: string,
  valid: unknown,
  invalid: unknown,
  label: string,
): DtoParityCase[] {
  return [
    {
      dto,
      schemaId,
      data: valid,
      expectedValid: true,
      note: `${label} valid`,
      origin: 'tests/contracts learning authored case',
    },
    {
      dto,
      schemaId,
      data: invalid,
      expectedValid: false,
      note: `${label} invalid`,
      origin: 'tests/contracts learning authored case',
    },
  ];
}

export const learningAuthoredCases: DtoParityCase[] = [
  ...pair(
    'offsetMeta',
    OFFSET_META_SOURCE_ID,
    offsetMeta,
    { ...offsetMeta, page: 0 },
    'OffsetMeta',
  ),
  ...pair(
    'richTextNode',
    RICH_TEXT_NODE_SOURCE_ID,
    richTextNode,
    { type: 'unknown' },
    'RichTextNode',
  ),
  ...pair(
    'material',
    MATERIAL_SOURCE_ID,
    material,
    { type: 'paragraph', content: [] },
    'Material',
  ),
  ...pair(
    'objective',
    OBJECTIVE_SOURCE_ID,
    objective,
    { key: '', text: 'x' },
    'Objective',
  ),
  ...pair(
    'publicContext',
    PUBLIC_CONTEXT_SOURCE_ID,
    publicContext,
    { setting: 'x', extra: 1 },
    'PublicContext',
  ),
  ...pair(
    'fact',
    FACT_SOURCE_ID,
    fact,
    { key: 'k', description: 'd', value: { nested: true } },
    'Fact',
  ),
  ...pair(
    'scenarioContext',
    SCENARIO_CONTEXT_SOURCE_ID,
    scenarioContext,
    { publicContext, facts: [] },
    'ScenarioContext',
  ),
  ...pair(
    'activityAvailability',
    ACTIVITY_AVAILABILITY_SOURCE_ID,
    availability,
    { activityType: 'invalid', available: true },
    'ActivityAvailability',
  ),
  ...pair(
    'unitPublicSummary',
    UNIT_PUBLIC_SUMMARY_SOURCE_ID,
    unitPublicSummary,
    { slug: 'create', title: 'x', summary: null },
    'UnitPublicSummary',
  ),
  ...pair(
    'unitPublic',
    UNIT_PUBLIC_SOURCE_ID,
    unitPublic,
    { ...unitPublic, version: 0 },
    'UnitPublic',
  ),
  ...pair(
    'publicUnitPage',
    PUBLIC_UNIT_PAGE_SOURCE_ID,
    { items: [unitPublicSummary], pagination: offsetMeta },
    { items: [] },
    'PublicUnitPage',
  ),
  ...pair(
    'scenarioPublicSummary',
    SCENARIO_PUBLIC_SUMMARY_SOURCE_ID,
    scenarioPublicSummary,
    {
      ...scenarioPublicSummary,
      activities: [availability, availability, availability, availability],
    },
    'ScenarioPublicSummary',
  ),
  ...pair(
    'scenarioPublic',
    SCENARIO_PUBLIC_SOURCE_ID,
    scenarioPublic,
    { ...scenarioPublic, version: 0 },
    'ScenarioPublic',
  ),
  ...pair(
    'readiness',
    READINESS_SOURCE_ID,
    readiness,
    {
      ready: true,
      issues: [{ code: '', path: 'a', message: 'b' }],
      activities: [],
    },
    'Readiness',
  ),
  ...pair(
    'unitContent',
    UNIT_CONTENT_SOURCE_ID,
    unitContent,
    { ...unitContent, title: '' },
    'UnitContent',
  ),
  ...pair(
    'unitCreate',
    UNIT_CREATE_SOURCE_ID,
    { slug: 'unit-1', ...unitContent },
    { slug: 'create', ...unitContent },
    'UnitCreate',
  ),
  ...pair(
    'unitPatch',
    UNIT_PATCH_SOURCE_ID,
    { title: 'Updated' },
    {},
    'UnitPatch',
  ),
  ...pair(
    'unitVersion',
    UNIT_VERSION_SOURCE_ID,
    unitVersion,
    { ...unitVersion, version: 0 },
    'UnitVersion',
  ),
  ...pair(
    'unitVersionPage',
    UNIT_VERSION_PAGE_SOURCE_ID,
    { items: [unitVersion], pagination: offsetMeta },
    { items: [unitVersion] },
    'UnitVersionPage',
  ),
  ...pair(
    'unitManagement',
    UNIT_MANAGEMENT_SOURCE_ID,
    unitManagement,
    { ...unitManagement, status: 'archived' },
    'UnitManagement',
  ),
  ...pair(
    'unitManagementPage',
    UNIT_MANAGEMENT_PAGE_SOURCE_ID,
    { items: [unitManagement], pagination: offsetMeta },
    { pagination: offsetMeta },
    'UnitManagementPage',
  ),
  ...pair(
    'scenarioContent',
    SCENARIO_CONTENT_SOURCE_ID,
    scenarioContent,
    { ...scenarioContent, title: '' },
    'ScenarioContent',
  ),
  ...pair(
    'scenarioCreate',
    SCENARIO_CREATE_SOURCE_ID,
    { slug: 'sc-1', ...scenarioContent },
    { slug: 'BAD', ...scenarioContent },
    'ScenarioCreate',
  ),
  ...pair(
    'scenarioPatch',
    SCENARIO_PATCH_SOURCE_ID,
    { summary: 'New' },
    {},
    'ScenarioPatch',
  ),
  ...pair(
    'scenarioVersion',
    SCENARIO_VERSION_SOURCE_ID,
    scenarioVersion,
    { ...scenarioVersion, sealedAt: 'bad-date' },
    'ScenarioVersion',
  ),
  ...pair(
    'scenarioVersionPage',
    SCENARIO_VERSION_PAGE_SOURCE_ID,
    { items: [scenarioVersion], pagination: offsetMeta },
    { items: [] },
    'ScenarioVersionPage',
  ),
  ...pair(
    'scenarioManagement',
    SCENARIO_MANAGEMENT_SOURCE_ID,
    scenarioManagement,
    { ...scenarioManagement, slugLocked: 'yes' },
    'ScenarioManagement',
  ),
  ...pair(
    'scenarioManagementPage',
    SCENARIO_MANAGEMENT_PAGE_SOURCE_ID,
    { items: [scenarioManagement], pagination: offsetMeta },
    { items: [] },
    'ScenarioManagementPage',
  ),
  ...pair(
    'simulationEvent',
    SIMULATION_EVENT_SOURCE_ID,
    simulationEvent,
    {
      ...simulationEvent,
      outcomes: [{ key: 'k', description: 'd', factKeys: ['a', 'a'] }],
    },
    'SimulationEvent',
  ),
  ...pair(
    'conversationConfig',
    CONVERSATION_CONFIG_SOURCE_ID,
    conversationConfig,
    { ...conversationConfig, initiator: 'system' },
    'ConversationConfig',
  ),
  ...pair(
    'conversationConfigWrite',
    CONVERSATION_CONFIG_WRITE_SOURCE_ID,
    conversationConfigWrite,
    { activityType: 'activity', configuration: conversationConfig },
    'ConversationConfigWrite',
  ),
  ...pair(
    'activityConfig',
    ACTIVITY_CONFIG_SOURCE_ID,
    activityConfig,
    { ...activityConfig, maxAnswerDurationMs: '0' },
    'ActivityConfig',
  ),
  ...pair(
    'activityConfigWrite',
    ACTIVITY_CONFIG_WRITE_SOURCE_ID,
    activityConfigWrite,
    { activityType: 'vocab_focus', configuration: activityConfig },
    'ActivityConfigWrite',
  ),
  ...pair(
    'vocabConfig',
    VOCAB_CONFIG_SOURCE_ID,
    vocabConfig,
    { ...vocabConfig, itemCount: 0 },
    'VocabConfig',
  ),
  ...pair(
    'vocabConfigWrite',
    VOCAB_CONFIG_WRITE_SOURCE_ID,
    vocabConfigWrite,
    { activityType: 'conversation', configuration: vocabConfig },
    'VocabConfigWrite',
  ),
  ...pair(
    'configWrite',
    CONFIG_WRITE_SOURCE_ID,
    conversationConfigWrite,
    { activityType: 'conversation', configuration: activityConfig },
    'ConfigWrite',
  ),
  ...pair(
    'configVersion',
    CONFIG_VERSION_SOURCE_ID,
    configVersion,
    { ...configVersion, aiConfigurationVersionId: 'not-a-uuid' },
    'ConfigVersion',
  ),
  ...pair(
    'configVersionPage',
    CONFIG_VERSION_PAGE_SOURCE_ID,
    { items: [configVersion], pagination: offsetMeta },
    { items: [] },
    'ConfigVersionPage',
  ),
  ...pair(
    'configManagement',
    CONFIG_MANAGEMENT_SOURCE_ID,
    configManagement,
    { ...configManagement, extra: true },
    'ConfigManagement',
  ),
  ...pair(
    'configList',
    CONFIG_LIST_SOURCE_ID,
    { items: [configManagement] },
    {
      items: [
        configManagement,
        configManagement,
        configManagement,
        configManagement,
      ],
    },
    'ConfigList',
  ),
  ...pair(
    'availabilityPatch',
    AVAILABILITY_PATCH_SOURCE_ID,
    { enabled: true },
    { enabled: 'yes' },
    'AvailabilityPatch',
  ),
  ...pair(
    'question',
    QUESTION_SOURCE_ID,
    question,
    { ...question, position: 0 },
    'Question',
  ),
  ...pair(
    'questionWrite',
    QUESTION_WRITE_SOURCE_ID,
    questionWrite,
    { ...questionWrite, questionText: '' },
    'QuestionWrite',
  ),
  ...pair(
    'questionPage',
    QUESTION_PAGE_SOURCE_ID,
    { items: [question], pagination: offsetMeta },
    { items: [] },
    'QuestionPage',
  ),
  ...pair(
    'questionBatchWrite',
    QUESTION_BATCH_WRITE_SOURCE_ID,
    {
      updates: [
        {
          questionKey: UUID_1,
          questionText: questionWrite.questionText,
          questionType: questionWrite.questionType,
          sourceKey: questionWrite.sourceKey,
          referenceAnswer: questionWrite.referenceAnswer,
          expectedPoints: questionWrite.expectedPoints,
          eligible: questionWrite.eligible,
          position: questionWrite.position,
        },
      ],
    },
    { updates: [] },
    'QuestionBatchWrite',
  ),
  ...pair(
    'questionBatchUpdate',
    QUESTION_BATCH_UPDATE_SOURCE_ID,
    { items: [question] },
    { items: [{ ...question, questionKey: 'not-a-uuid' }] },
    'QuestionBatchUpdate',
  ),
  ...pair(
    'questionAudioSummary',
    QUESTION_AUDIO_SUMMARY_SOURCE_ID,
    {
      total: 20,
      notGenerated: 12,
      awaitingApproval: 5,
      approved: 3,
      unprocessed: 0,
    },
    {
      total: 20,
      notGenerated: -1,
      awaitingApproval: 5,
      approved: 3,
      unprocessed: 0,
    },
    'QuestionAudioSummary',
  ),
  ...pair(
    'questionAudioBatchResult',
    QUESTION_AUDIO_BATCH_RESULT_SOURCE_ID,
    {
      results: [
        {
          questionKey: UUID_1,
          status: 'generated',
          assetId: UUID_2,
          detail: null,
        },
      ],
      summary: {
        total: 1,
        notGenerated: 0,
        awaitingApproval: 1,
        approved: 0,
        unprocessed: 0,
      },
    },
    {
      results: [
        {
          questionKey: UUID_1,
          status: 'queued',
          assetId: null,
          detail: null,
        },
      ],
      summary: {
        total: 1,
        notGenerated: 1,
        awaitingApproval: 0,
        approved: 0,
        unprocessed: 0,
      },
    },
    'QuestionAudioBatchResult',
  ),
  ...pair(
    'vocabReference',
    VOCAB_REFERENCE_SOURCE_ID,
    vocabReference,
    { ...vocabReference, textKind: 'paragraph' },
    'VocabReference',
  ),
  ...pair(
    'vocabReferenceWrite',
    VOCAB_REFERENCE_WRITE_SOURCE_ID,
    vocabReferenceWrite,
    { ...vocabReferenceWrite, referenceText: '' },
    'VocabReferenceWrite',
  ),
  ...pair(
    'vocabReferencePage',
    VOCAB_REFERENCE_PAGE_SOURCE_ID,
    { items: [vocabReference], pagination: offsetMeta },
    { items: [] },
    'VocabReferencePage',
  ),
  ...pair(
    'ttsRequest',
    TTS_REQUEST_SOURCE_ID,
    {},
    { extra: true },
    'TtsRequest',
  ),
  ...pair(
    'asset',
    ASSET_SOURCE_ID,
    asset,
    { ...asset, sha256: 'short' },
    'Asset',
  ),
  ...pair(
    'assetPage',
    ASSET_PAGE_SOURCE_ID,
    { items: [asset], pagination: offsetMeta },
    { items: [] },
    'AssetPage',
  ),
  ...pair(
    'assetUploadRequest',
    ASSET_UPLOAD_REQUEST_SOURCE_ID,
    { kind: 'image', contentType: 'image/png', byteSize: '100', sha256: SHA_1 },
    {
      kind: 'activity_question_audio',
      contentType: 'audio/wav',
      byteSize: '100',
      sha256: SHA_1,
    },
    'AssetUploadRequest',
  ),
  ...pair(
    'assetUpload',
    ASSET_UPLOAD_SOURCE_ID,
    {
      asset,
      uploadUrl: 'https://example.invalid/upload',
      expiresAt: TS_1,
      method: 'PUT',
      requiredHeaders: [{ name: 'content-type', value: 'image/png' }],
    },
    {
      asset,
      uploadUrl: 'not-uri',
      expiresAt: TS_1,
      method: 'POST',
      requiredHeaders: [],
    },
    'AssetUpload',
  ),
  ...pair(
    'assetAccess',
    ASSET_ACCESS_SOURCE_ID,
    {
      url: 'https://example.invalid/asset',
      expiresAt: TS_1,
      contentType: 'image/png',
    },
    { url: 'not-uri', expiresAt: TS_1, contentType: '' },
    'AssetAccess',
  ),
];
