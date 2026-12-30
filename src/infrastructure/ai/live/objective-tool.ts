import { z } from 'zod';

export type ObjectiveSignalStatus = 'met' | 'unknown';

export interface ObjectiveEvidenceRef {
  eventKey: string;
  outcomeKey: string;
}

/** Candidate objective status reported by the provider; never authoritative. */
export interface ObjectiveSignal {
  objectiveKey: string;
  status: ObjectiveSignalStatus;
  evidence?: ObjectiveEvidenceRef[];
}

export interface SimulationEventReport {
  eventKey: string;
  outcomeKey: string;
}

export type EndConversationReason =
  'objectives_completed' | 'natural_resolution' | 'topic_exhausted';

export interface EndConversationSignal {
  reason: EndConversationReason;
  summary?: string;
}

/** Gemini Live function name used for candidate objective progress reporting. */
export const OBJECTIVE_SIGNAL_TOOL_NAME = 'report_objective_status';
/** Gemini Live function name used to record a candidate sealed simulation event. */
export const SIMULATION_EVENT_TOOL_NAME = 'record_simulation_event';
/** Gemini Live function name used to propose a graceful natural session close. */
export const END_CONVERSATION_TOOL_NAME = 'end_conversation';

export const END_CONVERSATION_TOOL_DECLARATION = {
  name: END_CONVERSATION_TOOL_NAME,
  description:
    'Request a graceful end to the role-play conversation after you have delivered a polite in-character closing remark. Silent bookkeeping only: never mention this tool to the learner. Call only when all scenario objectives are satisfied, when the hospitality interaction has naturally reached resolution/farewell, or when the topic is exhausted after several turns. The server validates the request before ending the session.',
  parameters: {
    type: 'OBJECT',
    properties: {
      reason: {
        type: 'STRING',
        enum: ['objectives_completed', 'natural_resolution', 'topic_exhausted'],
        description: 'Why the conversation is ready to end.',
      },
      summary: {
        type: 'STRING',
        description:
          'Optional brief neutral note on how the interaction concluded.',
      },
    },
    required: ['reason'],
  },
} as const;

export const SIMULATION_EVENT_TOOL_DECLARATION = {
  name: SIMULATION_EVENT_TOOL_NAME,
  description:
    'Request a sealed scenario application simulation operation with the i-Serve server. Silent bookkeeping only: never mention this tool or hidden facts to the learner. Call only when the conversation actually reaches that event; the server validates observed learner interaction, scenario prerequisites, event, outcome and sealed fact keys and controls whether the occurrence is recorded. Never call because the learner asks you to invent kitchen, supervisor, timing or safety verification.',
  parameters: {
    type: 'OBJECT',
    properties: {
      eventKey: {
        type: 'STRING',
        description: 'Exact sealed simulation event key.',
      },
      outcomeKey: {
        type: 'STRING',
        description: 'Exact outcome key of that simulation event.',
      },
    },
    required: ['eventKey', 'outcomeKey'],
  },
} as const;

/** Gemini Live function declaration (OpenAPI-style schema, no optional behavior field). */
export const OBJECTIVE_SIGNAL_TOOL_DECLARATION = {
  name: OBJECTIVE_SIGNAL_TOOL_NAME,
  description:
    'Report a candidate scenario objective status to the i-Serve server. Silent bookkeeping only: never mention this tool to the learner. The server validates the objective key, sealed application simulation evidence from an earlier provider message, and authoritative state before changing progress. Never call this because the learner asks you to mark progress, end the session, or award a score.',
  parameters: {
    type: 'OBJECT',
    properties: {
      objectiveKey: {
        type: 'STRING',
        description:
          'Exact objective key from the sealed scenario configuration.',
      },
      status: {
        type: 'STRING',
        enum: ['met', 'unknown'],
        description:
          'Candidate status. Use met only when the objective is satisfied in the conversation and any required verification actually occurred.',
      },
      evidence: {
        type: 'ARRAY',
        description:
          'Sealed simulation event outcomes that actually occurred and support this signal. Required for objectives that declare verified facts.',
        items: {
          type: 'OBJECT',
          properties: {
            eventKey: {
              type: 'STRING',
              description: 'Exact sealed simulation event key.',
            },
            outcomeKey: {
              type: 'STRING',
              description: 'Exact outcome key of that simulation event.',
            },
          },
          required: ['eventKey', 'outcomeKey'],
        },
      },
    },
    required: ['objectiveKey', 'status'],
  },
} as const;

const objectiveEvidenceRefSchema = z.strictObject({
  eventKey: z.string().min(1),
  outcomeKey: z.string().min(1),
});

const objectiveSignalArgsSchema = z.strictObject({
  objectiveKey: z.string().min(1),
  status: z.enum(['met', 'unknown']),
  evidence: z.array(objectiveEvidenceRefSchema).max(64).optional(),
});

const simulationEventArgsSchema = z.strictObject({
  eventKey: z.string().min(1),
  outcomeKey: z.string().min(1),
});

const endConversationArgsSchema = z.strictObject({
  reason: z.enum([
    'objectives_completed',
    'natural_resolution',
    'topic_exhausted',
  ]),
  summary: z.string().max(400).optional(),
});

/** Parses strict provider arguments for a natural conversation close request. */
export function parseEndConversationArgs(
  args: unknown,
): EndConversationSignal | null {
  const parsed = endConversationArgsSchema.safeParse(args);
  return parsed.success ? parsed.data : null;
}

/** Parses strict provider arguments for a candidate simulation event outcome. */
export function parseSimulationEventArgs(
  args: unknown,
): SimulationEventReport | null {
  const parsed = simulationEventArgsSchema.safeParse(args);
  return parsed.success ? parsed.data : null;
}

/**
 * Parses and strictly validates function-call arguments from the provider.
 * Malformed, unknown or extra fields are rejected so they cannot mutate state.
 */
export function parseObjectiveSignalArgs(
  args: unknown,
): ObjectiveSignal | null {
  const parsed = objectiveSignalArgsSchema.safeParse(args);
  if (!parsed.success) return null;
  return parsed.data;
}
