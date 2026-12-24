import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { getStudentUiCopy } from './student-copy';
export interface ConversationObjectivesStatusProps {
  locale: UiLocale;
  awaitingClosing: boolean;
  allListedObjectivesMet: boolean;
  className?: string;
}
/**
 * Always-mounted live region for C09 objective progress. The closing
 * requirement stays server-authoritative and unlisted; this only prevents the
 * public objective count from implying that the active session is complete.
 */
export function ConversationObjectivesStatus({
  locale,
  awaitingClosing,
  allListedObjectivesMet,
  className,
}: ConversationObjectivesStatusProps) {
  const copy = getStudentUiCopy(locale);
  const showNote = awaitingClosing && allListedObjectivesMet;
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn('text-pretty text-xs text-muted-foreground', className)}
    >
      {showNote ? copy.conversation.live.objectivesAwaitingClosingNote : null}
    </p>
  );
}
