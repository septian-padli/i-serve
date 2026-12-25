import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ConversationLiveView } from '@/features/student/conversation-live-view';
import { resolveAiProviderConfig } from '@/infrastructure/ai/config';
import { getServerEnvironment } from '@/infrastructure/config/env';

export const metadata: Metadata = {
  title: 'Live conversation',
};

export const dynamic = 'force-dynamic';

export default async function StudentConversationLivePage({
  params,
  searchParams,
}: {
  params: Promise<{ unitSlug: string; scenarioSlug: string }>;
  searchParams: PageSearchParams;
}) {
  const { unitSlug, scenarioSlug } = await params;
  const enableReplay =
    process.env.NODE_ENV === 'development' &&
    unitSlug === 'menu-talk-and-order-taking' &&
    scenarioSlug === 'guest-allergy-order-changes' &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(
      (await headers()).get('host') ?? '',
    );

  return (
    <ProtectedPage role="student" searchParams={searchParams}>
      <ConversationLiveView
        unitSlug={unitSlug}
        scenarioSlug={scenarioSlug}
        enableReplay={enableReplay}
        enableTranscript={process.env.ENABLE_TRANSCRIPT_DELTA === 'true'}
        enableSimulatedTurn={
          resolveAiProviderConfig(getServerEnvironment()).live.mode === 'mock'
        }
      />
    </ProtectedPage>
  );
}
