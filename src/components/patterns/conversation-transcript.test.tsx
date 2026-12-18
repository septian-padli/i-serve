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

  test('renders bounded empty state with optional ephemeral note', () => {
    const withNote = renderToStaticMarkup(
      <ConversationTranscript
        items={[]}
        speakerLabels={SPEAKER_LABELS}
        ephemeralNote="Captions"
        emptyLabel="Spoken lines will appear here temporarily..."
      />,
    );

    expect(withNote).toContain('max-h-[22dvh]');
    expect(withNote).toContain('overflow-y-auto');
    expect(withNote).toContain('rounded-[var(--radius-panel)]');
    expect(withNote).toContain('Captions');
    expect(withNote).toContain('Spoken lines will appear here temporarily...');
    expect(withNote).toContain('justify-center');

    const withoutNote = renderToStaticMarkup(
      <ConversationTranscript
        items={[]}
        speakerLabels={SPEAKER_LABELS}
        emptyLabel="Nothing yet"
      />,
    );

    expect(withoutNote).toContain('Nothing yet');
    expect(withoutNote).not.toContain('border-b border-border/50');
  });

  test('renders student and guest bubbles with distinct alignment and semantic tokens', () => {
    const items: readonly ConversationTranscriptItem[] = [
      {
        id: 'turn-1',
        speaker: 'guest',
        text: 'Good evening, I would like a table for two.',
        final: true,
      },
      {
        id: 'turn-2',
        speaker: 'student',
        text: 'Certainly, right this way please.',
        final: true,
      },
    ];

    const html = renderToStaticMarkup(
      <ConversationTranscript
        items={items}
        speakerLabels={SPEAKER_LABELS}
        emptyLabel="Empty"
      />,
    );

    expect(html).toContain('role="log"');
    expect(html).toContain('data-speaker="guest"');
    expect(html).toContain('is-assistant flex-row-reverse');
    expect(html).toContain('bg-muted/85');
    expect(html).toContain('rounded-bl-sm');
    expect(html).toContain('Guest');
    expect(html).toContain('Good evening, I would like a table for two.');

    expect(html).toContain('data-speaker="student"');
    expect(html).toContain('is-user');
    expect(html).toContain('bg-[var(--activity-conversation-soft)]');
    expect(html).toContain('text-[var(--activity-conversation-ink)]');
    expect(html).toContain('border-[var(--activity-conversation-line)]/60');
    expect(html).toContain('rounded-br-sm');
    expect(html).toContain('You');
    expect(html).toContain('Certainly, right this way please.');
  });

  test('applies streaming shimmer classes only to interim transcript lines', () => {
    const interimHtml = renderToStaticMarkup(
      <ConversationTranscript
        items={[
          {
            speaker: 'student',
            text: 'Checking availability...',
            final: false,
          },
        ]}
        speakerLabels={SPEAKER_LABELS}
        emptyLabel="Empty"
      />,
    );

    expect(interimHtml).toContain('data-final="false"');
    expect(interimHtml).toContain('opacity-80');
    expect(interimHtml).toContain('animate-pulse');
    expect(interimHtml).toContain('motion-reduce:animate-none');

    const finalHtml = renderToStaticMarkup(
      <ConversationTranscript
        items={[
          {
            speaker: 'guest',
            text: 'Thank you for checking.',
            final: true,
          },
        ]}
        speakerLabels={SPEAKER_LABELS}
        emptyLabel="Empty"
      />,
    );

    expect(finalHtml).toContain('data-final="true"');
    expect(finalHtml).not.toContain('animate-pulse');
    expect(finalHtml).not.toContain('opacity-80');
  });
});
