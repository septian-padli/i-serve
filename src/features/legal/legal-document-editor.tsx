'use client';

import * as React from 'react';
import { Save } from 'lucide-react';
import {
  ErrorState,
  LoadingState,
  PageHeader,
  SectionCard,
} from '@/components/patterns';
import { RichTextEditor } from '@/components/patterns/rich-text-editor';
import {
  createEmptyMaterialDocument,
  type RichTextDocument,
} from '@/components/patterns/rich-text-types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SegmentedSwitch } from '@/components/ui/segmented-switch';
import { Text } from '@/components/ui/typography';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { getLecturerCopy } from '@/features/lecturer/copy';
import type {
  LegalDocumentId,
  LegalDocumentLocale,
} from '@/contracts/dto/legal';
import { ApiProblemError, legalDocumentsClient } from './legal-api-client';
import { formatLegalUpdatedAt } from './legal-content';
import { getLegalEditorCopy, type LegalEditorCopy } from './legal-copy';

type LocaleContents = Record<LegalDocumentLocale, RichTextDocument>;
type LocaleTimestamps = Record<LegalDocumentLocale, string | null>;

const LOCALES: readonly LegalDocumentLocale[] = ['en', 'id'];

function emptyContents(): LocaleContents {
  return {
    en: createEmptyMaterialDocument(),
    id: createEmptyMaterialDocument(),
  };
}

function emptyTimestamps(): LocaleTimestamps {
  return { en: null, id: null };
}

function saveErrorMessage(error: unknown, copy: LegalEditorCopy): string {
  if (!(error instanceof ApiProblemError)) return copy.saveErrorGeneric;
  switch (error.code) {
    case 'UNAUTHENTICATED':
      return copy.saveErrorUnauthenticated;
    case 'ACCOUNT_INACTIVE':
      return copy.saveErrorInactive;
    case 'PERMISSION_DENIED':
      return copy.saveErrorPermission;
    case 'VALIDATION_FAILED':
      return copy.saveErrorValidation;
    default:
      return copy.saveErrorGeneric;
  }
}

export function LegalDocumentEditor({
  document,
}: {
  document: LegalDocumentId;
}) {
  const { locale } = useProtectedSession();
  const copy = getLegalEditorCopy(locale);
  const lecturerCopy = getLecturerCopy(locale);
  const [activeLocale, setActiveLocale] =
    React.useState<LegalDocumentLocale>(locale);
  const [contents, setContents] = React.useState<LocaleContents>(emptyContents);
  const [baselines, setBaselines] =
    React.useState<LocaleContents>(emptyContents);
  const [updatedAt, setUpdatedAt] =
    React.useState<LocaleTimestamps>(emptyTimestamps);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState(false);
  const [saving, setSaving] = React.useState<LegalDocumentLocale | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    setSaveError(null);
    setSavedFeedback(false);
    try {
      const data = await legalDocumentsClient.get(document);
      const nextContents: LocaleContents = {
        en: data.locales.en?.content ?? createEmptyMaterialDocument(),
        id: data.locales.id?.content ?? createEmptyMaterialDocument(),
      };
      setContents(nextContents);
      setBaselines(nextContents);
      setUpdatedAt({
        en: data.locales.en?.updatedAt ?? null,
        id: data.locales.id?.updatedAt ?? null,
      });
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [document]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const dirtyLocales = LOCALES.filter(
    (candidate) =>
      JSON.stringify(contents[candidate]) !==
      JSON.stringify(baselines[candidate]),
  );
  const hasUnsavedChanges = dirtyLocales.length > 0;
  const activeDirty = dirtyLocales.includes(activeLocale);

  React.useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsavedChanges]);

  const handleLocaleChange = (next: LegalDocumentLocale) => {
    setActiveLocale(next);
    setSaveError(null);
    setSavedFeedback(false);
  };

  const handleEditorChange = (next: RichTextDocument) => {
    setContents((current) => ({ ...current, [activeLocale]: next }));
    setSaveError(null);
    setSavedFeedback(false);
  };

  const handleSave = async () => {
    if (saving !== null || !activeDirty) return;
    const localeToSave = activeLocale;
    setSaving(localeToSave);
    setSaveError(null);
    setSavedFeedback(false);
    try {
      const saved = await legalDocumentsClient.save(document, localeToSave, {
        content: contents[localeToSave],
      });
      setContents((current) => ({
        ...current,
        [localeToSave]: saved.content,
      }));
      setBaselines((current) => ({
        ...current,
        [localeToSave]: saved.content,
      }));
      setUpdatedAt((current) => ({
        ...current,
        [localeToSave]: saved.updatedAt,
      }));
      setSavedFeedback(true);
    } catch (error) {
      setSaveError(saveErrorMessage(error, copy));
    } finally {
      setSaving(null);
    }
  };

  const activeTimestamp = updatedAt[activeLocale];
  const saveLabel =
    activeLocale === 'en' ? copy.saveEnglish : copy.saveIndonesian;
  const languageLabel =
    activeLocale === 'en' ? copy.englishLabel : copy.indonesianLabel;

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.pageTitle[document]}
        description={copy.pageDescription[document]}
        backLink={{
          label: copy.backToSettings,
          href: localeHref('/admin/settings', locale),
        }}
        breadcrumbs={[
          {
            label: lecturerCopy.nav.dashboard,
            href: localeHref('/admin', locale),
          },
          {
            label: lecturerCopy.nav.settings,
            href: localeHref('/admin/settings', locale),
          },
          { label: copy.pageTitle[document] },
        ]}
        breadcrumbLabel={lecturerCopy.nav.workspaceNavLabel}
      />

      {loading ? (
        <LoadingState label={copy.loadingLabel} />
      ) : loadError ? (
        <ErrorState
          title={copy.loadErrorTitle}
          description={copy.loadErrorDescription}
          onRetry={() => {
            void load();
          }}
          retryLabel={copy.retryAction}
          locale={locale}
        />
      ) : (
        <SectionCard
          title={copy.contentLabel}
          description={copy.editorDescription}
          actions={
            <SegmentedSwitch
              value={activeLocale}
              onValueChange={handleLocaleChange}
              ariaLabel={copy.localeSwitchLabel}
              disabled={saving !== null}
              options={[
                { value: 'en', label: copy.englishLabel },
                { value: 'id', label: copy.indonesianLabel },
              ]}
            />
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Text role="caption" as="p">
                {copy.updatedLabel}:{' '}
                <span className="font-medium text-foreground">
                  {activeTimestamp
                    ? formatLegalUpdatedAt(activeTimestamp, activeLocale)
                    : copy.neverSaved}
                </span>
              </Text>
              {activeDirty ? (
                <Text
                  role="caption"
                  as="p"
                  className="text-warning-subtle-foreground"
                >
                  {copy.unsavedNotice}
                </Text>
              ) : null}
            </div>

            {saveError ? (
              <Alert variant="destructive">{saveError}</Alert>
            ) : null}
            {savedFeedback ? (
              <Alert variant="success">{copy.saved}</Alert>
            ) : null}

            <RichTextEditor
              id={`legal-document-${document}-${activeLocale}`}
              label={`${copy.contentLabel} — ${languageLabel}`}
              description={copy.editorDescription}
              value={contents[activeLocale]}
              onChange={handleEditorChange}
              locale={locale}
              allowImages={false}
              surface="inline"
            />

            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => {
                  void handleSave();
                }}
                disabled={saving !== null || !activeDirty}
              >
                <Save className="size-4" aria-hidden="true" />
                {saving === activeLocale ? copy.saving : saveLabel}
              </Button>
            </div>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
