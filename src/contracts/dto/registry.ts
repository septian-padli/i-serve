import {
  ASSESSMENT_SOURCE_ID,
  DIMENSION_RESULT_SOURCE_ID,
  NORMALIZED_SPEECH_EVIDENCE_SOURCE_ID,
  PROVIDER_JUDGMENT_SOURCE_ID,
  RESULT_DETAIL_SOURCE_ID,
} from './assessment';
import { CONVERSATION_SESSION_SOURCE_ID } from './conversation';
import { CURRENT_USER_SOURCE_ID } from './current-user';
import { HEALTH_SOURCE_ID } from './health';
import { PROBLEM_SOURCE_ID } from './problem';
import {
  CLIENT_EVENT_SOURCE_ID,
  CONNECTION_TICKET_SOURCE_ID,
  SERVER_EVENT_SOURCE_ID,
} from './realtime';
import {
  HISTORY_PAGE_SOURCE_ID,
  SESSION_CREATE_SOURCE_ID,
  SESSION_FINISH_SOURCE_ID,
  SESSION_STATUS_SOURCE_ID,
} from './session';

/** Runtime DTOs implemented so far, each tied to its canonical JSON Schema URN. */
export const dtoSourceIds = {
  currentUser: CURRENT_USER_SOURCE_ID,
  health: HEALTH_SOURCE_ID,
  problem: PROBLEM_SOURCE_ID,
  sessionCreate: SESSION_CREATE_SOURCE_ID,
  sessionStatus: SESSION_STATUS_SOURCE_ID,
  conversationSession: CONVERSATION_SESSION_SOURCE_ID,
  sessionFinish: SESSION_FINISH_SOURCE_ID,
  historyPage: HISTORY_PAGE_SOURCE_ID,
  connectionTicket: CONNECTION_TICKET_SOURCE_ID,
  clientEvent: CLIENT_EVENT_SOURCE_ID,
  serverEvent: SERVER_EVENT_SOURCE_ID,
  providerJudgment: PROVIDER_JUDGMENT_SOURCE_ID,
  normalizedSpeechEvidence: NORMALIZED_SPEECH_EVIDENCE_SOURCE_ID,
  assessment: ASSESSMENT_SOURCE_ID,
  dimensionResult: DIMENSION_RESULT_SOURCE_ID,
  resultDetail: RESULT_DETAIL_SOURCE_ID,
} as const;

export type DtoName = keyof typeof dtoSourceIds;
