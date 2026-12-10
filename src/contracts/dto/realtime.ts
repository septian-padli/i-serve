import { z } from 'zod';
import { dateTime, uri } from '../formats';
import { objectiveProgressItemSchema } from './conversation';
import { problemCodeSchema } from './problem';
import {
  sessionSlugSchema,
  sessionStatusSchema,
  unsignedIntStringSchema,
} from './session';

/** Canonical source: urn:iserve:contract:1:AudioFormat (docs/contracts/schemas/realtime/AudioFormat.schema.json). */
export const AUDIO_FORMAT_SOURCE_ID = 'urn:iserve:contract:1:AudioFormat';

export const audioFormatSchema = z.strictObject({
  codec: z.string().min(1),
  sampleRateHz: z.number().int().min(1),
  channels: z.number().int().min(1),
  frameDurationMs: z.number().int().min(1),
});

/** Canonical source: urn:iserve:contract:1:ConnectionTicket (docs/contracts/schemas/realtime/ConnectionTicket.schema.json). */
export const CONNECTION_TICKET_SOURCE_ID =
  'urn:iserve:contract:1:ConnectionTicket';

export const connectionTicketSchema = z.strictObject({
  url: uri(),
  ticket: z.string().min(32),
  expiresAt: dateTime(),
  protocolVersion: z.literal('1.0'),
});

export const clientHelloEventSchema = z.strictObject({
  type: z.literal('hello'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    protocolVersion: z.literal('1.0'),
    ticket: z.string().min(32),
    supportedInputFormats: z.array(audioFormatSchema).min(1),
    supportedOutputFormats: z.array(audioFormatSchema).min(1),
    resumeAfterServerSequence: unsignedIntStringSchema.nullable(),
  }),
});

export const clientPingEventSchema = z.strictObject({
  type: z.literal('ping'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({}),
});

export const clientInterruptEventSchema = z.strictObject({
  type: z.literal('interrupt'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    playbackGeneration: unsignedIntStringSchema,
  }),
});

export const clientPlaybackAckEventSchema = z.strictObject({
  type: z.literal('playback_ack'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    playbackGeneration: unsignedIntStringSchema,
    lastPlayedAudioSequence: unsignedIntStringSchema,
  }),
});

export const clientFinishEventSchema = z.strictObject({
  type: z.literal('finish'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    expectedStateRevision: unsignedIntStringSchema,
  }),
});

export const clientCancelEventSchema = z.strictObject({
  type: z.literal('cancel'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    expectedStateRevision: unsignedIntStringSchema,
  }),
});

/** Canonical source: urn:iserve:contract:1:ClientEvent (docs/contracts/schemas/realtime/ClientEvent.schema.json). */
export const CLIENT_EVENT_SOURCE_ID = 'urn:iserve:contract:1:ClientEvent';

export const clientEventSchema = z.discriminatedUnion('type', [
  clientHelloEventSchema,
  clientPingEventSchema,
  clientInterruptEventSchema,
  clientPlaybackAckEventSchema,
  clientFinishEventSchema,
  clientCancelEventSchema,
]);

export const serverReadyEventSchema = z.strictObject({
  type: z.literal('ready'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    sessionSlug: sessionSlugSchema,
    inputFormat: audioFormatSchema,
    outputFormat: audioFormatSchema,
    stateRevision: unsignedIntStringSchema,
    connectionEpoch: unsignedIntStringSchema,
    resumed: z.boolean(),
  }),
});

export const serverPongEventSchema = z.strictObject({
  type: z.literal('pong'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({}),
});

export const serverStateEventSchema = z.strictObject({
  type: z.literal('state'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    status: sessionStatusSchema,
  }),
});

export const serverAudioAckEventSchema = z.strictObject({
  type: z.literal('audio_ack'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    lastAcceptedAudioSequence: unsignedIntStringSchema,
  }),
});

export const serverPlaybackStartEventSchema = z.strictObject({
  type: z.literal('playback_start'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    playbackGeneration: unsignedIntStringSchema,
  }),
});

export const serverPlaybackStopEventSchema = z.strictObject({
  type: z.literal('playback_stop'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    playbackGeneration: unsignedIntStringSchema,
    reason: z.enum([
      'interrupt',
      'finished',
      'cancelled',
      'failed',
      'disconnect',
    ]),
  }),
});

export const serverObjectiveProgressEventSchema = z.strictObject({
  type: z.literal('objective_progress'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    objectives: z.array(objectiveProgressItemSchema),
  }),
});

export const serverTranscriptDeltaEventSchema = z.strictObject({
  type: z.literal('transcript_delta'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    speaker: z.enum(['student', 'guest']),
    text: z.string(),
    final: z.boolean(),
  }),
});

export const serverErrorEventSchema = z.strictObject({
  type: z.literal('error'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    code: problemCodeSchema,
    message: z.string().min(1),
    retryable: z.boolean(),
    requestId: z.string().min(1),
  }),
});

export const serverTerminalEventSchema = z.strictObject({
  type: z.literal('terminal'),
  sequence: unsignedIntStringSchema,
  payload: z.strictObject({
    status: sessionStatusSchema,
  }),
});

/** Canonical source: urn:iserve:contract:1:ServerEvent (docs/contracts/schemas/realtime/ServerEvent.schema.json). */
export const SERVER_EVENT_SOURCE_ID = 'urn:iserve:contract:1:ServerEvent';

export const serverEventSchema = z.discriminatedUnion('type', [
  serverReadyEventSchema,
  serverPongEventSchema,
  serverStateEventSchema,
  serverAudioAckEventSchema,
  serverPlaybackStartEventSchema,
  serverPlaybackStopEventSchema,
  serverObjectiveProgressEventSchema,
  serverTranscriptDeltaEventSchema,
  serverErrorEventSchema,
  serverTerminalEventSchema,
]);

export type AudioFormat = z.infer<typeof audioFormatSchema>;
export type ConnectionTicket = z.infer<typeof connectionTicketSchema>;
export type ClientEvent = z.infer<typeof clientEventSchema>;
export type ServerEvent = z.infer<typeof serverEventSchema>;
