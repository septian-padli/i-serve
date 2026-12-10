import type { RawData } from 'ws';
import {
  clientEventSchema,
  serverEventSchema,
  type ClientEvent,
  type ServerEvent,
} from '../contracts/dto';
import { rawDataToUint8Array } from './binary-frame';

export type ParseControlResult =
  { ok: true; event: ClientEvent } | { ok: false; reason: string };

export function parseClientControlFrame(data: RawData): ParseControlResult {
  let text: string;
  try {
    text = Buffer.from(rawDataToUint8Array(data)).toString('utf8');
  } catch {
    return { ok: false, reason: 'Invalid UTF-8 control frame' };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'Malformed JSON control frame' };
  }

  const validated = clientEventSchema.safeParse(parsedJson);
  if (!validated.success) {
    return { ok: false, reason: 'Control event schema validation failed' };
  }

  return { ok: true, event: validated.data };
}

export function serializeServerEvent(event: ServerEvent): string {
  const validated = serverEventSchema.parse(event);
  return JSON.stringify(validated);
}
