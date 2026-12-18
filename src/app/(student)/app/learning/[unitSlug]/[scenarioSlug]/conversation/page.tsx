import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ConversationDetailView } from '@/features/student/conversation-detail-view';

export const metadata: Metadata = {
  title: 'Conversation practice',
};

export const dynamic = 'force-dynamic';

export default async function StudentConversationPage({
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
      <ConversationDetailView
        unitSlug={unitSlug}
        scenarioSlug={scenarioSlug}
        enableReplay={enableReplay}
      />
    </ProtectedPage>
  );
}
