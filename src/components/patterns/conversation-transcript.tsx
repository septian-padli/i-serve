'use client';

import * as React from 'react';
import { MessageSquare } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '@/components/ui/conversation';
import { Message, MessageContent } from '@/components/ui/message';

export interface ConversationTranscriptItem {
  id?: string;
  speaker: 'student' | 'guest';
  text: string;
  final: boolean;
}

export interface ConversationTranscriptProps {
  items: readonly ConversationTranscriptItem[];
  speakerLabels: {
    student: string;
    guest: string;
  };
  ephemeralNote?: string;
  emptyLabel: string;
  className?: string;
}

/**
 * Bounded live transcript feed built directly on the official ElevenLabs UI
 * `Conversation` and `Message` primitives. Scrolls internally inside `100dvh`
 * without ever expanding or scrolling the outer viewport.
 */
export function ConversationTranscript({
  items,
  speakerLabels,
  ephemeralNote,
  emptyLabel,
  className,
}: ConversationTranscriptProps) {
  return (
    <div
      aria-live="polite"
      className={cn(
        'flex w-full max-w-lg flex-col overflow-hidden rounded-[var(--radius-panel)] border border-border/70 bg-card/85 text-left shadow-[var(--shadow-surface)] backdrop-blur-md',
        className,
      )}
    >
      {ephemeralNote ? (
        <div className="shrink-0 border-b border-border/50 px-3.5 py-1.5">
          <p className="truncate text-[11px] font-medium text-muted-foreground">
            {ephemeralNote}
          </p>
        </div>
      ) : null}

      <Conversation className="max-h-[22dvh] min-h-[4.75rem] flex-none">
        {items.length === 0 ? (
          <ConversationEmptyState
            className="min-h-[4.75rem] gap-1.5 p-3"
            icon={<MessageSquare className="size-4" aria-hidden="true" />}
            description={emptyLabel}
            title={undefined}
          />
        ) : (
          <ConversationContent className="flex flex-col gap-2 px-3 py-2.5">
            {items.map((item, index) => {
              const isStudent = item.speaker === 'student';
              return (
                <Message
                  key={item.id ?? `${item.speaker}-${index}`}
                  from={isStudent ? 'user' : 'assistant'}
                  data-speaker={item.speaker}
                  data-final={String(item.final)}
                  className="py-0.5"
                >
                  <MessageContent
                    variant="contained"
                    className={cn(
                      'gap-0.5 rounded-2xl px-3 py-1.5 text-xs leading-snug',
                      isStudent
                        ? 'rounded-br-sm border border-[var(--activity-conversation-line)]/60 bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]'
                        : 'rounded-bl-sm border border-border/60 bg-muted/85 text-foreground',
                      !item.final &&
                        'animate-pulse opacity-80 motion-reduce:animate-none',
                    )}
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
                      {isStudent ? speakerLabels.student : speakerLabels.guest}
                    </span>
                    <span className="break-words">{item.text}</span>
                  </MessageContent>
                </Message>
              );
            })}
          </ConversationContent>
        )}
        <ConversationScrollButton className="bottom-2 size-8" />
      </Conversation>
    </div>
  );
}
