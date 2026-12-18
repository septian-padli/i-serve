import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ConversationTranscript as BarrelConversationTranscript,
  type ConversationTranscriptItem,
  type ConversationTranscriptProps,
} from './index';
import { ConversationTranscript } from './conversation-transcript';

const SPEAKER_LABELS: ConversationTranscriptProps['speakerLabels'] = {
  student: 'You',
  guest: 'Guest',
};

describe('ConversationTranscript', () => {
  test('is exported from the patterns barrel', () => {
    expect(BarrelConversationTranscript).toBe(ConversationTranscript);
  });

  test('renders plain-text bounded container without card styling when empty', () => {
    const html = renderToStaticMarkup(
      <ConversationTranscript
        items={[]}
        speakerLabels={SPEAKER_LABELS}
        emptyLabel="Spoken lines will appear here..."
      />,
    );

    expect(html).toContain('role="log"');
    expect(html).toContain('max-h-[20dvh]');
    expect(html).toContain('overflow-y-auto');
    expect(html).toContain('Spoken lines will appear here...');
    expect(html).not.toContain('bg-card');
    expect(html).not.toContain('rounded-[var(--radius-panel)]');
    expect(html).not.toContain('No messages yet');
  });

  test('renders ElevenLabs TranscriptViewerWords with only spoken and active words (omitting unspoken words)', () => {
    const items: readonly ConversationTranscriptItem[] = [
      {
        id: 'turn-1',
        speaker: 'guest',
        text: 'Lorem ipsum dolor sit amet',
        final: true,
        timestamp: '00:01',
      },
      {
        id: 'turn-2',
        speaker: 'student',
        text: 'Consectetur adipiscing elit tempor',
        final: false,
        timestamp: '00:05',
        progressSeconds: 0.5,
        secondsPerChar: 0.04,
      },
    ];

    const html = renderToStaticMarkup(
      <ConversationTranscript
        items={items}
        speakerLabels={SPEAKER_LABELS}
        emptyLabel="Empty"
      />,
    );

    expect(html).toContain('data-slot="transcript-words"');
    expect(html).toContain('data-slot="transcript-word"');
    expect(html).toContain('data-speaker="guest"');
    expect(html).toContain('Guest');
    expect(html).toContain('00:01');
    expect(html).toContain('data-speaker="student"');
    expect(html).toContain('You');
    expect(html).toContain('00:05');
    expect(html).toContain('data-status="spoken"');
    expect(html).toContain('data-status="current"');
    expect(html).not.toContain('data-status="unspoken"');
    expect(html).not.toContain('elit');
    expect(html).not.toContain('tempor');
    expect(html).not.toContain('bg-card');
    expect(html).not.toContain('border-');
  });
});
