'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import type { Material, Objective } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTargets } from '@/lib/query/invalidation';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import {
  ConfirmDialog,
  PageHeader,
  SectionCard,
  createEmptyMaterialDocument,
  extractPlainText,
  type RichTextDocument,
  type RichTextNode,
} from '@/components/patterns';
import { RichTextEditor } from '@/components/patterns/rich-text-editor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { getLecturerCopy } from './copy';
import { isValidContentSlug, slugifyTitle } from './shared';

/**
 * The rich text editor emits an update when it mounts with its normalized
 * initial document. Only real text, image or table content counts as a user
 * edit, so the pristine form does not report unsaved changes.
 */
function documentHasContent(doc: RichTextDocument): boolean {
  if (extractPlainText(doc).trim().length > 0) {
    return true;
  }
  const stack: RichTextNode[] = [...(doc.content ?? [])];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    if (node.type === 'image' || node.type === 'table') {
      return true;
    }
    if (node.content) {
      stack.push(...node.content);
    }
  }
  return false;
}

export function UnitCreate() {
  const router = useRouter();
  const { profile, locale } = useProtectedSession();
  const queryClient = useQueryClient();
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
      await invalidateTargets(
        queryClient,
        { profileSlug: profile.slug, role: 'lecturer' },
        [{ resource: 'lecturer-units', unitSlug: created.slug }],
      );
      router.push(localeHref(`/admin/learning/${created.slug}`, locale));
    } catch (err) {
      if (err instanceof ApiProblemError) {
        if (err.code === 'SLUG_CONFLICT') {
          setSlugError(copy.unitCreate.validationSlugInUse);
          slugRef.current?.focus();
        } else {
          toast.error(`${copy.common.errorPrefix}: ${err.message}`);
        }
      } else {
        toast.error(`${copy.common.errorPrefix}: unexpected error`);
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
        status={<Badge variant="neutral">{copy.unitCreate.newUnitBadge}</Badge>}
      />

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <div className="grid gap-6 xl:grid-cols-12 xl:items-start">
          <div className="min-w-0 space-y-6 xl:col-span-8">
            <SectionCard title={copy.unitCreate.unitInfoTitle}>
              <div className="space-y-4">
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
                      className="sm:text-base"
                      value={title}
                      onChange={(event) =>
                        handleTitleChange(event.target.value)
                      }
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
              badge={
                objectives.length > 0 ? (
                  <Badge variant="neutral" size="sm">
                    {copy.unitCreate.objectivesCount(objectives.length)}
                  </Badge>
                ) : undefined
              }
            >
              <ul className="overflow-hidden rounded-[var(--radius-input)] border border-border">
                {objectives.map((objective, idx) => (
                  <li
                    key={objective.key}
                    className="flex items-center gap-2 border-b border-border px-2 py-2 last:border-b-0 sm:gap-3 sm:px-3"
                  >
                    <span
                      aria-hidden="true"
                      className="w-5 shrink-0 text-center text-xs font-medium tabular-nums text-muted-foreground"
                    >
                      {idx + 1}
                    </span>
                    <Input
                      className="min-w-0 flex-1 border-transparent bg-transparent shadow-none hover:border-input focus-visible:border-ring"
                      aria-label={`${copy.unitCreate.objectivesTitle} ${idx + 1}`}
                      value={objective.text}
                      onChange={(event) =>
                        handleObjectiveTextChange(
                          objective.key,
                          event.target.value,
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="destructive-outline"
                      size="icon"
                      aria-label={`${copy.common.removeItem} ${idx + 1}`}
                      className="shrink-0"
                      onClick={() => handleRemoveObjective(objective.key)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </li>
                ))}

                {objectives.length === 0 ? (
                  <li className="border-b border-border px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                    {copy.unitCreate.objectivesEmpty}
                  </li>
                ) : null}

                <li className="bg-muted/30 p-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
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
                      disabled={!newObjective.trim()}
                      onClick={handleAddObjective}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      <span>{copy.unitCreate.addObjective}</span>
                    </Button>
                  </div>
                </li>
              </ul>
            </SectionCard>

            <SectionCard
              title={copy.unitCreate.materialsTitle}
              description={copy.unitCreate.materialsDescription}
            >
              <RichTextEditor
                id="unit-create-material"
                surface="inline"
                label={copy.unitCreate.materialLabel}
                value={material}
                onChange={(next) => {
                  setMaterial(next);
                  if (documentHasContent(next)) {
                    setIsDirty(true);
                  }
                }}
                resolveAssetUrl={(assetId) =>
                  `/api/v1/assets/${assetId}/mock-content`
                }
                locale={locale}
              />
            </SectionCard>
          </div>

          <aside className="min-w-0 xl:col-span-4 xl:sticky xl:top-24">
            <SectionCard
              title={copy.unitCreate.guidanceTitle}
              description={copy.unitCreate.guidanceBody}
            >
              <div className="space-y-3 border-t border-border pt-4">
                <p className="text-xs font-medium text-muted-foreground">
                  {copy.unitCreate.requiredTitle}
                </p>
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-primary"
                  />
                  <span>{copy.unitCreate.requiredItem}</span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.unitCreate.optionalNote}
                </p>
              </div>
            </SectionCard>
          </aside>
        </div>

        <div className="sticky bottom-0 z-20 -mx-[var(--gutter-inline)] border-t border-border bg-background/95 px-[var(--gutter-inline)] py-3 backdrop-blur-md">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-h-5 text-xs font-medium text-muted-foreground">
              {isDirty ? (
                <span className="inline-flex items-center gap-2 text-foreground">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-primary"
                  />
                  {copy.unitCreate.unsavedChanges}
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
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
          </div>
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
