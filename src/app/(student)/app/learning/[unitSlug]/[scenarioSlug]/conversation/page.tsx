import type { Metadata } from 'next';
import { ProtectedPage } from '@/features/application/protected-page';
import type { PageSearchParams } from '@/features/application/locale';
import { ConversationPractice } from '@/features/student/conversation-practice';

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

  return (
    <ProtectedPage role="student" searchParams={searchParams}>
      <ConversationPractice unitSlug={unitSlug} scenarioSlug={scenarioSlug} />
    </ProtectedPage>
  );
}
