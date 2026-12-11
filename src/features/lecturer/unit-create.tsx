'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import type { Material, Objective } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import {
  ConfirmDialog,
  PageHeader,
  SectionCard,
  StatusBadge,
  createEmptyMaterialDocument,
  type RichTextDocument,
} from '@/components/patterns';
import { RichTextEditor } from '@/components/patterns/rich-text-editor';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getLecturerCopy } from './copy';
import {
  ActionFeedbackAlert,
  isValidContentSlug,
  slugifyTitle,
} from './shared';

export function UnitCreate() {
  const router = useRouter();
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const [title, setTitle] = React.useState('');
  const [slug, setSlug] = React.useState('');
  const [slugEdited, setSlugEdited] = React.useState(false);
  const [summary, setSummary] = React.useState('');
  const [objectives, setObjectives] = React.useState<Objective[]>([]);
  const [newObjective, setNewObjective] = React.useState('');
  const [material, setMaterial] = React.useState<RichTextDocument>(() =>
    createEmptyMaterialDocument(),
  );

  const [titleError, setTitleError] = React.useState<string | null>(null);
  const [slugError, setSlugError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const titleRef = React.useRef<HTMLInputElement>(null);
  const slugRef = React.useRef<HTMLInputElement>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = React.useState(false);
  const [isDirty, setIsDirty] = React.useState(false);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    setTitleError(null);
    setIsDirty(true);
    if (!slugEdited) {
      setSlug(slugifyTitle(nextTitle));
      setSlugError(null);
    }
  };

  const handleSlugChange = (nextSlug: string) => {
    setSlugEdited(true);
    setSlug(nextSlug.toLowerCase());
    setSlugError(null);
    setIsDirty(true);
  };

  const handleAddObjective = () => {
    const trimmed = newObjective.trim();
    if (!trimmed) return;
    setObjectives((prev) => [
      ...prev,
      {
        key: `obj-${prev.length + 1}-${Date.now().toString(36)}`,
        text: trimmed,
      },
    ]);
    setNewObjective('');
    setIsDirty(true);
  };

  const handleObjectiveTextChange = (key: string, nextText: string) => {
    setObjectives((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, text: nextText } : item,
      ),
    );
    setIsDirty(true);
  };

  const handleRemoveObjective = (key: string) => {
    setObjectives((prev) => prev.filter((item) => item.key !== key));
    setIsDirty(true);
  };

  const handleCancel = () => {
    if (isDirty) {
      setLeaveConfirmOpen(true);
      return;
    }
    router.push(localeHref('/admin/learning', locale));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError(null);

    const trimmedTitle = title.trim();
    const trimmedSlug = slug.trim();
    const titleMissing = trimmedTitle.length === 0;
    const slugInvalid =
      trimmedSlug.length > 0 && !isValidContentSlug(trimmedSlug);

    if (titleMissing) {
      setTitleError(copy.unitCreate.validationTitleRequired);
    }
    if (slugInvalid) {
      setSlugError(copy.unitCreate.validationSlugInvalid);
    }
    if (titleMissing) {
      titleRef.current?.focus();
      return;
    }
    if (slugInvalid) {
      slugRef.current?.focus();
      return;
    }

    const cleanedObjectives = objectives
      .map((item) => ({ ...item, text: item.text.trim() }))
      .filter((item) => item.text.length > 0);

    setSubmitting(true);
    try {
      const { data: created } = await m02Client.createUnit({
        ...(trimmedSlug ? { slug: trimmedSlug } : {}),
        title: trimmedTitle,
        summary: summary.trim() ? summary.trim() : null,
        objectives: cleanedObjectives,
        materials: material as Material,
      });
      router.push(localeHref(`/admin/learning/${created.slug}`, locale));
    } catch (err) {
      if (err instanceof ApiProblemError) {
        if (err.code === 'SLUG_CONFLICT') {
          setSlugError(copy.unitCreate.validationSlugInUse);
          slugRef.current?.focus();
        } else {
          setSubmitError(`${copy.common.errorPrefix}: ${err.message}`);
        }
      } else {
        setSubmitError(`${copy.common.errorPrefix}: unexpected error`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.unitCreate.title}
        description={copy.unitCreate.description}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          {
            label: copy.nav.learning,
            href: localeHref('/admin/learning', locale),
          },
          { label: copy.unitCreate.title },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={<StatusBadge status="draft" locale={locale} />}
      />

      <ActionFeedbackAlert feedback={null} error={submitError} />

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <SectionCard title={copy.unitCreate.unitInfoTitle}>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="unit-create-title"
              label={copy.unitCreate.titleLabel}
              required
              requiredText={locale === 'id' ? 'Wajib diisi' : 'Required'}
              error={titleError}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  ref={titleRef}
                  value={title}
                  onChange={(event) => handleTitleChange(event.target.value)}
                  placeholder={copy.unitCreate.titlePlaceholder}
                />
              )}
            </FormField>

            <FormField
              id="unit-create-slug"
              label={copy.unitCreate.slugLabel}
              description={copy.unitCreate.slugDescription}
              error={slugError}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  ref={slugRef}
                  value={slug}
                  onChange={(event) => handleSlugChange(event.target.value)}
                  placeholder={copy.unitCreate.slugPlaceholder}
                />
              )}
            </FormField>

            <FormField
              id="unit-create-summary"
              label={copy.unitCreate.summaryLabel}
              className="sm:col-span-2"
            >
              {(fieldProps) => (
                <Textarea
                  {...fieldProps}
                  rows={3}
                  value={summary}
                  onChange={(event) => {
                    setSummary(event.target.value);
                    setIsDirty(true);
                  }}
                  placeholder={copy.unitCreate.summaryPlaceholder}
                />
              )}
            </FormField>
          </div>
        </SectionCard>

        <SectionCard
          title={copy.unitCreate.objectivesTitle}
          description={copy.unitCreate.objectivesDescription}
        >
          <div className="space-y-3">
            {objectives.map((objective, idx) => (
              <div key={objective.key} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className="w-5 shrink-0 pt-3 text-right text-xs font-medium tabular-nums text-muted-foreground"
                >
                  {idx + 1}
                </span>
                <Input
                  className="min-w-0 flex-1"
                  aria-label={`${copy.unitCreate.objectivesTitle} ${idx + 1}`}
                  value={objective.text}
                  onChange={(event) =>
                    handleObjectiveTextChange(objective.key, event.target.value)
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`${copy.common.removeItem} ${idx + 1}`}
                  className="shrink-0 text-muted-foreground hover:text-destructive-subtle-foreground"
                  onClick={() => handleRemoveObjective(objective.key)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ))}

            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
              <Input
                className="min-w-0 flex-1"
                aria-label={copy.unitCreate.objectivePlaceholder}
                value={newObjective}
                onChange={(event) => setNewObjective(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleAddObjective();
                  }
                }}
                placeholder={copy.unitCreate.objectivePlaceholder}
              />
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                onClick={handleAddObjective}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{copy.unitCreate.addObjective}</span>
              </Button>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title={copy.unitCreate.materialsTitle}
          description={copy.unitCreate.materialsDescription}
        >
          <RichTextEditor
            id="unit-create-material"
            label={copy.unitCreate.materialLabel}
            value={material}
            onChange={(next) => {
              setMaterial(next);
              setIsDirty(true);
            }}
            resolveAssetUrl={(assetId) =>
              `/api/v1/assets/${assetId}/mock-content`
            }
            locale={locale}
          />
        </SectionCard>

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={handleCancel}
          >
            {copy.common.cancel}
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto"
          >
            {copy.common.createDraft}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={leaveConfirmOpen}
        onOpenChange={setLeaveConfirmOpen}
        title={copy.common.unsavedTitle}
        description={copy.common.unsavedDescription}
        confirmLabel={copy.common.leaveWithoutSaving}
        cancelLabel={copy.common.stayAndEdit}
        variant="destructive"
        locale={locale}
        onConfirm={() => {
          setLeaveConfirmOpen(false);
          router.push(localeHref('/admin/learning', locale));
        }}
      />
    </div>
  );
}
