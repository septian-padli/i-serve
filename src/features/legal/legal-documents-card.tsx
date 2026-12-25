import Link from 'next/link';
import { ArrowRight, FileText, ShieldCheck } from 'lucide-react';
import { SectionCard } from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { localeHref } from '@/features/application/locale';
import type { UiLocale } from '@/lib/ui/types';
import { getLegalEditorCopy } from './legal-copy';

export function LegalDocumentsCard({ locale }: { locale: UiLocale }) {
  const copy = getLegalEditorCopy(locale).card;

  return (
    <SectionCard title={copy.title} description={copy.description}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Button asChild variant="outline" className="justify-between">
          <Link href={localeHref('/admin/settings/legal/privacy', locale)}>
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="size-4" aria-hidden="true" />
              {copy.privacyAction}
            </span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
        <Button asChild variant="outline" className="justify-between">
          <Link href={localeHref('/admin/settings/legal/terms', locale)}>
            <span className="inline-flex items-center gap-2">
              <FileText className="size-4" aria-hidden="true" />
              {copy.termsAction}
            </span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </SectionCard>
  );
}
