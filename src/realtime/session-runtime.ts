import type { RawData, WebSocket } from 'ws';
import type {
  AudioFormat,
  ClientEvent,
  ProblemCode,
  ServerEvent,
  SessionStatus,
} from '../contracts/dto';
import { ConversationObjectiveEvaluator } from '../features/conversation/objective-evaluator';
import { assembleConversationPrompt } from '../features/conversation/prompt-assembler';
import { sessionEtag } from '../features/conversation/session-etag';
import {
  activateConversationSession,
  failConversationSession,
  finishOwnSession,
  cancelOwnSession,
  interruptConversationSession,
  updateConversationRuntime,
  type ActivatedConversationContext,
  type ConversationEndReason,
} from '../features/conversation/session-lifecycle';
import type { TicketStore } from '../features/conversation/ticket-service';
import type {
  LiveAdapter,
  LiveSessionHandle,
} from '../infrastructure/ai/live/types';
import { requireRole } from '../infrastructure/auth/guard';
import type { DatabaseClient } from '../infrastructure/database/client';
import { upsertTemporaryEvidenceRef } from '../infrastructure/evidence/evidence-refs';
import type {
  TemporaryEvidenceStore,
  TimelineEntry,
} from '../infrastructure/evidence/types';
import { getLogger } from '../infrastructure/observability/logger';
import { BargeInController } from './barge-in';
import {
  BINARY_HEADER_BYTES,
  encodeBinaryAudioFrame,
  frameByteLength,
  parseBinaryAudioFrame,
  rawDataToUint8Array,
} from './binary-frame';
import {
  parseClientControlFrame,
  serializeServerEvent,
} from './control-protocol';
import { SessionTimers } from './timers';
import type { VerifiedUpgradeContext } from './upgrade-auth';

type AppDb = DatabaseClient['db'];

const SUPPORTED_INPUT_FORMAT: AudioFormat = {
  codec: 'pcm_s16le',
  sampleRateHz: 16000,
  channels: 1,
  frameDurationMs: 100,
};

const SUPPORTED_OUTPUT_FORMAT: AudioFormat = {
  codec: 'pcm_s16le',
  sampleRateHz: 24000,
  channels: 1,
  frameDurationMs: 100,
};

export interface ConversationRuntimeOptions {
  db: AppDb;
  ticketStore: TicketStore;
  evidenceStore: TemporaryEvidenceStore;
  liveAdapter: LiveAdapter;
  connectionEpoch: bigint;
  maxFrameBytes: number;
  helloTimeoutMs: number;
  authRecheckIntervalMs: number;
  evidenceTtlMs: number;
  enableTranscriptDelta: boolean;
  onSessionReady: (
    sessionId: string,
    runtime: ConversationSessionRuntime,
  ) => void;
  onSessionClosed: (
    sessionId: string,
    runtime: ConversationSessionRuntime,
  ) => void;
  onAssessmentDispatch?: (sessionId: string) => Promise<void>;
}

function isCompatibleFormat(
  candidate: AudioFormat,
  expected: AudioFormat,
): boolean {
  return (
    candidate.codec === expected.codec &&
    candidate.sampleRateHz === expected.sampleRateHz &&
    candidate.channels === expected.channels
  );
}

export class ConversationSessionRuntime {
  private readonly logger;
  private readonly timers = new SessionTimers();
  private readonly bargeIn = new BargeInController();

  private phase:
    'unauthenticated_control_only' | 'active' | 'closing' | 'closed' =
    'unauthenticated_control_only';
  private serverSequence = 0n;
  private lastClientSequence = 0n;
  private lastAcceptedAudioSequence = 0n;
  private stateRevision = 0;

  private liveHandle: LiveSessionHandle | null = null;
  private context: ActivatedConversationContext | null = null;
  private objectiveEvaluator: ConversationObjectiveEvaluator | null = null;

  private timeline: TimelineEntry[] = [];
  private currentAudioSegmentNo = 1;
  private segmentHasAudio = false;
  private segmentStartedAtMs = 0;
  private sessionOpenedAtMs = Date.now();
  private lastTimelineWriteCount = 0;
  private latestAudioRef: {
    locator: string;
    byteSize: number;
    expiresAt: Date;
  } | null = null;

  private superseded = false;
  private terminalized = false;
  private activeGuestTurnIndex: number | null = null;
  private activeGuestGeneration: bigint = 0n;
  private closePromise: Promise<void> | null = null;
  private messageQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly socket: WebSocket,
    private readonly upgrade: VerifiedUpgradeContext,
    private readonly options: ConversationRuntimeOptions,
  ) {
    this.logger = getLogger().child({
      component: 'realtime',
      sessionSlug: upgrade.sessionSlug,
      connectionEpoch: options.connectionEpoch.toString(),
    });
  }

  start(): void {
    this.timers.startHelloTimer(this.options.helloTimeoutMs, () => {
      if (this.phase === 'unauthenticated_control_only') {
        this.sendError('UNAUTHENTICATED', 'Handshake hello timed out', false);
        this.closeSocket(1008, 'Hello handshake timeout');
      }
    });

    this.socket.on('message', (data, isBinary) => {
      this.messageQueue = this.messageQueue
        .then(() => this.handleMessage(data, isBinary))
        .catch((err) => {
          this.logger.error(
            { err: err instanceof Error ? err.message : 'unknown' },
            'Unhandled realtime message error',
          );
          return this.handleFatalFailure();
        });
    });

    this.socket.on('error', (err) => {
      const code = (err as { code?: string; statusCode?: number })?.code;
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (code === 'WS_ERR_UNSUPPORTED_MESSAGE_LENGTH' || statusCode === 1009) {
        this.closeSocket(1009, 'Frame too large');
        return;
      }
      this.logger.warn({ code }, 'WebSocket transport error');
    });

    this.socket.on('close', () => {
      void this.triggerClose();
    });
  }

  waitForCleanup(): Promise<void> {
    return this.closePromise ?? Promise.resolve();
  }

  async shutdown(): Promise<void> {
    this.closeSocket(1001, 'Server shutting down');
    await this.triggerClose();
  }

  private triggerClose(): Promise<void> {
    this.closePromise ??= this.handleClose();
    return this.closePromise;
  }

  async supersede(): Promise<void> {
    if (this.phase === 'closed' || this.phase === 'closing') return;
    this.superseded = true;
    this.sendError(
      'INVALID_TRANSITION',
      'Superseded by a newer connection epoch',
      false,
    );
    await this.cleanupResources();
    this.closeSocket(1008, 'Superseded by newer connection epoch');
  }

  private nextServerSeq(): string {
    this.serverSequence += 1n;
    return this.serverSequence.toString();
  }

  private sendEvent(event: ServerEvent): void {
    if (this.socket.readyState !== this.socket.OPEN) return;
    this.socket.send(serializeServerEvent(event));
  }

  private sendError(
    code: ProblemCode,
    message: string,
    retryable: boolean,
  ): void {
    this.sendEvent({
      type: 'error',
      sequence: this.nextServerSeq(),
      payload: {
        code,
        message,
        retryable,
        requestId: crypto.randomUUID(),
      },
    });
  }

  private closeSocket(code: number, reason: string): void {
    if (this.phase === 'closed') return;
    this.phase = 'closing';
    this.timers.clearAll();
    try {
      if (
        this.socket.readyState === this.socket.OPEN ||
        this.socket.readyState === this.socket.CONNECTING
      ) {
        this.socket.close(code, reason);
      }
    } catch {
      // Ignore already-closed sockets on Bun.
    }
  }

  private async handleMessage(data: RawData, isBinary: boolean): Promise<void> {
    if (this.phase === 'closing' || this.phase === 'closed') return;

    const totalBytes = frameByteLength(data);
    if (totalBytes > this.options.maxFrameBytes) {
      this.closeSocket(1009, 'Frame too large');
      return;
    }

    if (isBinary) {
      if (this.phase !== 'active') {
        this.closeSocket(1002, 'Binary frames are not allowed before ready');
        return;
      }
      await this.handleBinaryAudio(rawDataToUint8Array(data));
      return;
    }

    const parsed = parseClientControlFrame(data);
    if (!parsed.ok) {
      this.closeSocket(1002, parsed.reason);
      return;
    }

    const event = parsed.event;
    const seq = BigInt(event.sequence);
    if (this.phase === 'unauthenticated_control_only') {
      if (event.type !== 'hello' || seq !== 1n) {
        this.closeSocket(
          1002,
          'First control frame must be hello with sequence 1',
        );
        return;
      }
      this.lastClientSequence = seq;
      await this.handleHello(event);
      return;
    }

    if (seq <= this.lastClientSequence) {
      this.closeSocket(1002, 'Control sequence must increase monotonically');
      return;
    }
    this.lastClientSequence = seq;

    if (event.type === 'hello') {
      this.closeSocket(1002, 'Unexpected hello frame after authentication');
      return;
    }

    await this.handleAuthenticatedControl(event);
  }

  private async handleHello(
    event: Extract<ClientEvent, { type: 'hello' }>,
  ): Promise<void> {
    this.timers.clearHelloTimer();

    if (event.payload.resumeAfterServerSequence !== null) {
      this.closeSocket(1002, 'resumeAfterServerSequence must be null');
      return;
    }

    const inputMatch = event.payload.supportedInputFormats.find((fmt) =>
      isCompatibleFormat(fmt, SUPPORTED_INPUT_FORMAT),
    );
    const outputMatch = event.payload.supportedOutputFormats.find((fmt) =>
      isCompatibleFormat(fmt, SUPPORTED_OUTPUT_FORMAT),
    );
    if (!inputMatch || !outputMatch) {
      this.sendError(
        'MEDIA_NOT_SUPPORTED',
        'No mutually supported PCM audio format negotiated',
        false,
      );
      this.closeSocket(1003, 'Unsupported audio format');
      return;
    }

    const consumed = await this.options.ticketStore.consume({
      token: event.payload.ticket,
      sessionSlug: this.upgrade.sessionSlug,
      authSessionId: this.upgrade.authSessionId,
      origin: this.upgrade.origin,
    });
    if (!consumed) {
      this.sendError(
        'UNAUTHENTICATED',
        'Invalid, expired, or already used connection ticket',
        false,
      );
      this.closeSocket(1008, 'Invalid connection ticket');
      return;
    }

    const activated = await activateConversationSession(this.options.db, {
      sessionId: this.upgrade.sessionId,
      studentId: this.upgrade.studentId,
    });
    if (!activated.ok) {
      this.sendError(activated.failure.code, activated.failure.detail, false);
      this.closeSocket(
        activated.failure.status === 409 ? 1008 : 1011,
        activated.failure.code,
      );
      return;
    }

    this.context = activated.context;
    this.stateRevision = activated.context.stateRevision;
    this.objectiveEvaluator = new ConversationObjectiveEvaluator(
      activated.context.config,
      activated.context.objectiveOutcomes,
    );

    // Load prior timeline & server-side resumption handle if resuming
    if (activated.context.resumed) {
      const prior = await this.options.evidenceStore.loadSessionEvidence(
        activated.context.sessionId,
      );
      if (prior) {
        this.timeline = prior.timeline;
        this.currentAudioSegmentNo =
          prior.segments.length > 0
            ? prior.segments[prior.segments.length - 1].segmentNo + 1
            : 1;
        this.timeline.push({
          turnNo: this.timeline.length + 1,
          speaker: 'student',
          text: '[RESUME_BOUNDARY]',
          startedAtMs: Date.now() - this.sessionOpenedAtMs,
          endedAtMs: Date.now() - this.sessionOpenedAtMs,
          evidenceGap: true,
        });
      }
    }

    const priorResumptionHandle = activated.context.resumed
      ? await this.options.evidenceStore.getResumptionHandle(
          activated.context.sessionId,
        )
      : null;

    const assembledPrompt = assembleConversationPrompt({
      scenarioTitle: activated.context.scenarioTitle,
      scenarioContext: activated.context.scenarioContext,
      config: activated.context.config,
    });

    this.options.onSessionReady(activated.context.sessionId, this);

    try {
      this.liveHandle = await this.options.liveAdapter.connect(
        {
          sessionId: activated.context.sessionId,
          sessionSlug: activated.context.sessionSlug,
          systemInstruction: assembledPrompt.systemInstruction,
          initiator: activated.context.config.initiator,
          inputFormat: SUPPORTED_INPUT_FORMAT,
          outputFormat: SUPPORTED_OUTPUT_FORMAT,
          resumptionHandle: priorResumptionHandle,
        },
        {
          onTurnStart: () => this.handleLiveTurnStart(),
          onAudioChunk: (chunk) => this.handleLiveAudioChunk(chunk),
          onTurnComplete: () => this.handleLiveTurnComplete(),
          onInterrupted: () => this.handleLiveInterrupted(),
          onInputTranscript: (text, final) =>
            this.handleLiveInputTranscript(text, final),
          onOutputTranscript: (text, final) =>
            this.handleLiveOutputTranscript(text, final),
          onObjectiveSignal: (signal) =>
            void this.handleLiveObjectiveSignal(signal).catch((err) => {
              this.logger.warn(
                { err: err instanceof Error ? err.message : 'unknown' },
                'Objective signal persistence failed',
              );
            }),
          onResumptionUpdate: (update) => {
            if (update.resumable && update.newHandle && this.context) {
              void this.options.evidenceStore
                .saveResumptionHandle(
                  this.context.sessionId,
                  update.newHandle,
                  this.options.evidenceTtlMs,
                )
                .catch((err) => {
                  this.logger.warn(
                    { err: err instanceof Error ? err.message : 'unknown' },
                    'Failed to save live resumption handle',
                  );
                });
            }
          },
          onGoAway: () => {
            this.logger.info('Upstream Live provider sent GoAway notice');
          },
          onError: (err) => {
            this.sendError(err.code, err.message, err.retryable);
            if (!err.retryable) {
              void this.handleFatalFailure();
            }
          },
        },
      );
    } catch {
      this.sendError(
        'PROVIDER_UNAVAILABLE',
        'Unable to connect to interactive voice provider',
        true,
      );
      this.closeSocket(1011, 'Provider unavailable');
      return;
    }

    this.phase = 'active';
    this.sendEvent({
      type: 'ready',
      sequence: this.nextServerSeq(),
      payload: {
        sessionSlug: activated.context.sessionSlug,
        inputFormat: SUPPORTED_INPUT_FORMAT,
        outputFormat: SUPPORTED_OUTPUT_FORMAT,
        stateRevision: String(this.stateRevision),
        connectionEpoch: this.options.connectionEpoch.toString(),
        resumed: activated.context.resumed,
      },
    });
    this.sendEvent({
      type: 'state',
      sequence: this.nextServerSeq(),
      payload: {
        status: activated.context.status,
      },
    });

    this.armSessionTimers();

    if (
      activated.context.config.initiator === 'ai' &&
      !activated.context.resumed
    ) {
      await this.liveHandle.triggerAiGreeting();
    }
  }

  private armSessionTimers(): void {
    if (!this.context) return;
    const inactivityMs = this.context.config.inactivityLimitMs;
    const maxDurationMs = this.context.config.maxDurationMs;

    this.timers.resetInactivityTimer(inactivityMs, () => {
      void this.performTerminalFinish('inactivity');
    });
    this.timers.startMaxDurationTimer(maxDurationMs, () => {
      void this.performTerminalFinish('duration_limit');
    });
    this.timers.startAuthRecheck(this.options.authRecheckIntervalMs, () => {
      void this.recheckAuthorization();
    });
  }

  private async recheckAuthorization(): Promise<void> {
    if (this.phase !== 'active') return;
    const check = await requireRole(this.upgrade.requestHeaders, ['student']);
    if (!check.ok || check.identity.profileId !== this.upgrade.studentId) {
      this.sendError(
        check.ok ? 'PERMISSION_DENIED' : check.failure.code,
        'Account session is no longer authorized',
        false,
      );
      this.closeSocket(1008, 'Authorization revoked');
    }
  }

  private async handleBinaryAudio(raw: Uint8Array): Promise<void> {
    if (!this.context || !this.liveHandle) return;
    const parsed = parseBinaryAudioFrame(raw);
    if (!parsed.ok) {
      this.closeSocket(1002, parsed.reason);
      return;
    }

    const frame = parsed.frame;
    if (frame.playbackGeneration !== 0n) {
      this.closeSocket(1002, 'Input audio playbackGeneration must be 0');
      return;
    }

    // Duplicate acknowledged sequence: ignore idempotently without duplicating evidence.
    if (frame.audioSequence <= this.lastAcceptedAudioSequence) {
      return;
    }

    if (frame.audioSequence !== this.lastAcceptedAudioSequence + 1n) {
      this.closeSocket(1002, 'Input audioSequence out of order');
      return;
    }

    this.lastAcceptedAudioSequence = frame.audioSequence;
    this.timers.resetInactivityTimer(
      this.context.config.inactivityLimitMs,
      () => {
        void this.performTerminalFinish('inactivity');
      },
    );

    const nowOffsetMs = Date.now() - this.sessionOpenedAtMs;
    if (!this.segmentHasAudio) {
      this.segmentHasAudio = true;
      this.segmentStartedAtMs = nowOffsetMs;
    }

    this.latestAudioRef = await this.options.evidenceStore.appendStudentAudio(
      this.context.sessionId,
      this.currentAudioSegmentNo,
      frame.payload,
      {
        startMs: this.segmentStartedAtMs,
        endMs: nowOffsetMs,
        sampleRateHz: SUPPORTED_INPUT_FORMAT.sampleRateHz,
        channels: SUPPORTED_INPUT_FORMAT.channels,
        ttlMs: this.options.evidenceTtlMs,
      },
    );

    await this.liveHandle.sendAudio(frame.payload);

    this.sendEvent({
      type: 'audio_ack',
      sequence: this.nextServerSeq(),
      payload: {
        lastAcceptedAudioSequence: frame.audioSequence.toString(),
      },
    });
  }

  private async handleAuthenticatedControl(
    event: Exclude<ClientEvent, { type: 'hello' }>,
  ): Promise<void> {
    if (!this.context) return;

    switch (event.type) {
      case 'ping': {
        this.sendEvent({
          type: 'pong',
          sequence: this.nextServerSeq(),
          payload: {},
        });
        return;
      }

      case 'interrupt': {
        const targetGen = BigInt(event.payload.playbackGeneration);
        const result = this.bargeIn.interruptTarget(targetGen);
        if (!result.applied) {
          // Stale or inactive playback generation is ignored safely.
          return;
        }
        await this.liveHandle?.cancelCurrentResponse();
        this.markGuestTurnInterrupted();
        this.sendEvent({
          type: 'playback_stop',
          sequence: this.nextServerSeq(),
          payload: {
            playbackGeneration: result.generation,
            reason: 'interrupt',
          },
        });
        await updateConversationRuntime(this.options.db, {
          sessionId: this.context.sessionId,
          interruptionDelta: 1,
        });
        return;
      }

      case 'playback_ack': {
        const gen = BigInt(event.payload.playbackGeneration);
        const seq = BigInt(event.payload.lastPlayedAudioSequence);
        this.bargeIn.recordPlaybackAck(gen, seq);
        if (this.activeGuestTurnIndex !== null) {
          const entry = this.timeline[this.activeGuestTurnIndex];
          if (entry && entry.playbackGeneration === gen.toString()) {
            entry.deliveredUpToAudioSeq = seq.toString();
          }
        }
        return;
      }

      case 'finish': {
        if (
          event.payload.expectedStateRevision !== String(this.stateRevision)
        ) {
          this.sendError(
            'STALE_VERSION',
            'expectedStateRevision does not match current session revision',
            false,
          );
          return;
        }
        await this.performTerminalFinish('manual_finish');
        return;
      }

      case 'cancel': {
        if (
          event.payload.expectedStateRevision !== String(this.stateRevision)
        ) {
          this.sendError(
            'STALE_VERSION',
            'expectedStateRevision does not match current session revision',
            false,
          );
          return;
        }
        await this.performTerminalCancel();
        return;
      }
    }
  }

  private handleLiveTurnStart(): void {
    if (this.phase !== 'active') return;
    const genStr = this.bargeIn.startGeneration();
    this.activeGuestGeneration = BigInt(genStr);
    const nowOffset = Date.now() - this.sessionOpenedAtMs;
    this.activeGuestTurnIndex =
      this.timeline.push({
        turnNo: this.timeline.length + 1,
        speaker: 'guest',
        text: '',
        startedAtMs: nowOffset,
        endedAtMs: nowOffset,
        playbackGeneration: genStr,
      }) - 1;

    this.sendEvent({
      type: 'playback_start',
      sequence: this.nextServerSeq(),
      payload: {
        playbackGeneration: genStr,
      },
    });
  }

  private handleLiveAudioChunk(pcmOutput: Uint8Array): void {
    if (this.phase !== 'active') return;
    if (!this.bargeIn.isGenerationActive(this.activeGuestGeneration)) {
      return;
    }

    const maxOutputChunk = this.options.maxFrameBytes - BINARY_HEADER_BYTES;
    const slice =
      pcmOutput.byteLength > maxOutputChunk
        ? pcmOutput.subarray(0, maxOutputChunk)
        : pcmOutput;
    if (slice.byteLength === 0) return;

    const frame = encodeBinaryAudioFrame({
      audioSequence: this.bargeIn.nextOutputAudioSequence(),
      playbackGeneration: this.activeGuestGeneration,
      captureOffsetMs: BigInt(Math.max(0, Date.now() - this.sessionOpenedAtMs)),
      payload: slice,
    });
    if (this.socket.readyState === this.socket.OPEN) {
      this.socket.send(frame, { binary: true });
    }
  }

  private handleLiveTurnComplete(): void {
    if (this.activeGuestTurnIndex !== null) {
      const entry = this.timeline[this.activeGuestTurnIndex];
      if (entry) {
        entry.endedAtMs = Date.now() - this.sessionOpenedAtMs;
      }
    }
    this.bargeIn.completeGeneration(this.activeGuestGeneration);
  }

  private handleLiveInterrupted(): void {
    if (this.phase !== 'active') return;
    const interruptedGen = this.bargeIn.interruptActive();
    if (!interruptedGen) return;
    this.markGuestTurnInterrupted();
    this.sendEvent({
      type: 'playback_stop',
      sequence: this.nextServerSeq(),
      payload: {
        playbackGeneration: interruptedGen,
        reason: 'interrupt',
      },
    });
    if (this.context) {
      void updateConversationRuntime(this.options.db, {
        sessionId: this.context.sessionId,
        interruptionDelta: 1,
      }).catch((err) => {
        this.logger.warn(
          { err: err instanceof Error ? err.message : 'unknown' },
          'Failed to record live interruption count',
        );
      });
    }
  }

  private markGuestTurnInterrupted(): void {
    if (this.activeGuestTurnIndex !== null) {
      const entry = this.timeline[this.activeGuestTurnIndex];
      if (entry) {
        entry.interrupted = true;
        entry.endedAtMs = Date.now() - this.sessionOpenedAtMs;
      }
    }
  }

  private handleLiveInputTranscript(text: string, final: boolean): void {
    const nowOffset = Date.now() - this.sessionOpenedAtMs;
    if (final) {
      this.timeline.push({
        turnNo: this.timeline.length + 1,
        speaker: 'student',
        text,
        startedAtMs: this.segmentHasAudio ? this.segmentStartedAtMs : nowOffset,
        endedAtMs: nowOffset,
      });
      if (this.segmentHasAudio) {
        this.currentAudioSegmentNo += 1;
        this.segmentHasAudio = false;
      }
      if (this.context) {
        void updateConversationRuntime(this.options.db, {
          sessionId: this.context.sessionId,
          studentTurnDelta: 1,
        }).catch((err) => {
          this.logger.warn(
            { err: err instanceof Error ? err.message : 'unknown' },
            'Failed to record student turn count',
          );
        });
      }
    }

    if (this.options.enableTranscriptDelta) {
      this.sendEvent({
        type: 'transcript_delta',
        sequence: this.nextServerSeq(),
        payload: { speaker: 'student', text, final },
      });
    }
  }

  private handleLiveOutputTranscript(text: string, final: boolean): void {
    if (final && this.activeGuestTurnIndex !== null) {
      const entry = this.timeline[this.activeGuestTurnIndex];
      if (entry) {
        entry.text = entry.text ? `${entry.text} ${text}` : text;
      }
    }

    if (this.options.enableTranscriptDelta) {
      this.sendEvent({
        type: 'transcript_delta',
        sequence: this.nextServerSeq(),
        payload: { speaker: 'guest', text, final },
      });
    }
  }

  private async handleLiveObjectiveSignal(signal: {
    objectiveKey: string;
    status: 'met' | 'unknown';
  }): Promise<void> {
    if (!this.context || !this.objectiveEvaluator || this.phase !== 'active') {
      return;
    }
    const evaluation = this.objectiveEvaluator.applyObjectiveSignal(signal);
    if (!evaluation.accepted || !evaluation.changed) {
      return;
    }

    await updateConversationRuntime(this.options.db, {
      sessionId: this.context.sessionId,
      objectiveOutcomes: evaluation.persistedOutcomes,
    });

    this.sendEvent({
      type: 'objective_progress',
      sequence: this.nextServerSeq(),
      payload: {
        objectives: evaluation.objectives,
      },
    });
  }

  private async persistEvidenceRefs(): Promise<void> {
    if (!this.context) return;
    if (this.latestAudioRef) {
      await upsertTemporaryEvidenceRef(this.options.db, {
        sessionId: this.context.sessionId,
        kind: 'student_audio',
        locator: this.latestAudioRef.locator,
        byteSize: this.latestAudioRef.byteSize,
        contentType: 'audio/pcm;rate=16000',
        expiresAt: this.latestAudioRef.expiresAt,
      });
    }
    if (this.timeline.length > this.lastTimelineWriteCount) {
      const timelineRef = await this.options.evidenceStore.saveTimeline(
        this.context.sessionId,
        this.timeline,
        this.options.evidenceTtlMs,
      );
      await upsertTemporaryEvidenceRef(this.options.db, {
        sessionId: this.context.sessionId,
        kind: 'conversation_timeline',
        locator: timelineRef.locator,
        byteSize: timelineRef.byteSize,
        contentType: 'application/json',
        expiresAt: timelineRef.expiresAt,
      });
      this.lastTimelineWriteCount = this.timeline.length;
    }
  }

  private async performTerminalFinish(
    endReason: ConversationEndReason,
  ): Promise<void> {
    if (!this.context || this.terminalized) return;
    this.terminalized = true;
    this.timers.clearAll();

    const activeGen = this.bargeIn.interruptActive();
    if (activeGen) {
      this.sendEvent({
        type: 'playback_stop',
        sequence: this.nextServerSeq(),
        payload: { playbackGeneration: activeGen, reason: 'finished' },
      });
    }

    await this.persistEvidenceRefs();
    await this.liveHandle?.close();
    this.liveHandle = null;

    const result = await finishOwnSession(this.options.db, {
      studentId: this.upgrade.studentId,
      sessionSlug: this.upgrade.sessionSlug,
      ifMatchHeader: sessionEtag(this.context.sessionId, this.stateRevision),
      rawBody: {},
      endReason,
      onFinished: this.options.onAssessmentDispatch,
      ticketStore: this.options.ticketStore,
    });

    if (result.ok) {
      this.stateRevision = Number(result.status.stateRevision);
      this.sendEvent({
        type: 'terminal',
        sequence: this.nextServerSeq(),
        payload: { status: result.status },
      });
      this.closeSocket(1000, 'Session finished');
      return;
    }

    this.sendError(result.failure.code, result.failure.detail, false);
    this.closeSocket(1011, 'Unable to finalize session');
  }

  private async performTerminalCancel(): Promise<void> {
    if (!this.context || this.terminalized) return;
    this.terminalized = true;
    this.timers.clearAll();

    const activeGen = this.bargeIn.interruptActive();
    if (activeGen) {
      this.sendEvent({
        type: 'playback_stop',
        sequence: this.nextServerSeq(),
        payload: { playbackGeneration: activeGen, reason: 'cancelled' },
      });
    }

    await this.liveHandle?.close();
    this.liveHandle = null;

    const result = await cancelOwnSession(this.options.db, {
      studentId: this.upgrade.studentId,
      sessionSlug: this.upgrade.sessionSlug,
      ifMatchHeader: sessionEtag(this.context.sessionId, this.stateRevision),
      ticketStore: this.options.ticketStore,
    });

    await this.options.evidenceStore.deleteSession(this.context.sessionId);

    if (result.ok) {
      this.stateRevision = Number(result.status.stateRevision);
      this.sendEvent({
        type: 'terminal',
        sequence: this.nextServerSeq(),
        payload: { status: result.status },
      });
      this.closeSocket(1000, 'Session cancelled');
      return;
    }

    this.sendError(result.failure.code, result.failure.detail, false);
    this.closeSocket(1011, 'Unable to cancel session');
  }

  private async handleFatalFailure(): Promise<void> {
    if (this.terminalized) {
      this.closeSocket(1011, 'Internal failure');
      return;
    }
    this.terminalized = true;
    this.timers.clearAll();

    const activeGen = this.bargeIn.interruptActive();
    if (activeGen) {
      this.sendEvent({
        type: 'playback_stop',
        sequence: this.nextServerSeq(),
        payload: { playbackGeneration: activeGen, reason: 'failed' },
      });
    }

    await this.liveHandle?.close();
    this.liveHandle = null;

    if (this.context) {
      await this.options.evidenceStore.deleteSession(this.context.sessionId);
      const status: SessionStatus | null = await failConversationSession(
        this.options.db,
        { sessionId: this.context.sessionId },
      );
      if (status) {
        this.sendEvent({
          type: 'terminal',
          sequence: this.nextServerSeq(),
          payload: { status },
        });
      }
    }
    this.closeSocket(1011, 'Technical failure');
  }

  private async cleanupResources(): Promise<void> {
    this.timers.clearAll();
    if (this.liveHandle) {
      await this.liveHandle.close();
      this.liveHandle = null;
    }
  }

  private async handleClose(): Promise<void> {
    if (this.phase === 'closed') return;
    this.phase = 'closed';
    await this.cleanupResources();

    if (this.context) {
      this.options.onSessionClosed(this.context.sessionId, this);
      if (!this.terminalized && !this.superseded) {
        try {
          await this.persistEvidenceRefs();
          await interruptConversationSession(this.options.db, {
            sessionId: this.context.sessionId,
          });
        } catch (err) {
          const code =
            err && typeof err === 'object' && 'code' in err
              ? String((err as { code?: unknown }).code)
              : 'UNKNOWN';
          this.logger.warn({ code }, 'Session close persistence failed');
        }
      }
    }
  }
}
