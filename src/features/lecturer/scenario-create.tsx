'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import type { Objective, UnitManagement } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { splitSyntheticTitle } from '@/features/dashboard/dashboard-shared';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTargets } from '@/lib/query/invalidation';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import {
  ConfirmDialog,
  ErrorState,
  LoadingState,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { getLecturerCopy } from './copy';
import { isValidContentSlug, slugifyTitle } from './shared';

export type ScenarioCreateInvalidField = 'title' | 'slug' | 'context';

export function getFirstInvalidField(input: {
  titleMissing: boolean;
  slugInvalid: boolean;
  slugInUse: boolean;
  contextMissing: boolean;
}): ScenarioCreateInvalidField | null {
  if (input.titleMissing) return 'title';
  if (input.slugInvalid || input.slugInUse) return 'slug';
  if (input.contextMissing) return 'context';
  return null;
}

export function ScenarioCreate({ unitSlug }: { unitSlug: string }) {
  const router = useRouter();
  const { profile, locale } = useProtectedSession();
  const queryClient = useQueryClient();
  const copy = getLecturerCopy(locale);

  const [parentUnit, setParentUnit] = React.useState<UnitManagement | null>(
    null,
  );
  const [unitStatus, setUnitStatus] = React.useState<
    'loading' | 'ready' | 'missing' | 'error'
  >('loading');

  const [title, setTitle] = React.useState('');
  const [slug, setSlug] = React.useState('');
  const [slugEdited, setSlugEdited] = React.useState(false);
  const [summary, setSummary] = React.useState('');
  const [context, setContext] = React.useState('');
  const [objectives, setObjectives] = React.useState<Objective[]>([]);
  const [newObjective, setNewObjective] = React.useState('');

  const [titleError, setTitleError] = React.useState<string | null>(null);
  const [slugError, setSlugError] = React.useState<string | null>(null);
  const [contextError, setContextError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const titleRef = React.useRef<HTMLInputElement>(null);
  const slugRef = React.useRef<HTMLInputElement>(null);
  const contextRef = React.useRef<HTMLTextAreaElement>(null);
  const [isDirty, setIsDirty] = React.useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await m02Client.getUnit(unitSlug);
        if (cancelled) return;
        setParentUnit(res.data);
        setUnitStatus('ready');
      } catch (err) {
        if (cancelled) return;
        if (
          err instanceof ApiProblemError &&
          (err.status === 404 || err.status === 400)
        ) {
          setUnitStatus('missing');
        } else {
          setUnitStatus('error');
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [unitSlug]);

  if (unitStatus === 'loading') {
    return (
      <div className="space-y-6">
        <LoadingState label={copy.learning.loadingLabel} />
      </div>
    );
  }

  if (unitStatus === 'missing' || !parentUnit) {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.scenarioCreate.parentMissingTitle}
          description={copy.scenarioCreate.parentMissingDescription}
          action={
            <Button asChild variant="outline">
              <Link href={localeHref('/admin/learning', locale)}>
                {copy.nav.backToLearning}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const parentTitle =
    parentUnit.draft?.content.title ??
    parentUnit.published?.content.title ??
    parentUnit.slug;
  const cleanParentTitle = splitSyntheticTitle(parentTitle);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    setTitleError(null);
    setIsDirty(true);
    if (!slugEdited) {
      setSlug(slugifyTitle(nextTitle));
      setSlugError(null);
    }
  };

  const handleAddObjective = () => {
    const trimmed = newObjective.trim();
    if (!trimmed) return;
    setObjectives((prev) => [
      ...prev,
      {
        key: `sc-obj-${prev.length + 1}-${Date.now().toString(36)}`,
        text: trimmed,
      },
    ]);
    setNewObjective('');
    setIsDirty(true);
  };

  const handleCancel = () => {
    if (isDirty) {
      setLeaveConfirmOpen(true);
      return;
    }
    router.push(localeHref(`/admin/learning/${parentUnit.slug}`, locale));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const trimmedTitle = title.trim();
    const trimmedSlug = slug.trim();
    const trimmedContext = context.trim();
    const titleMissing = trimmedTitle.length === 0;
    const contextMissing = trimmedContext.length === 0;
    const slugInvalid =
      trimmedSlug.length > 0 && !isValidContentSlug(trimmedSlug);

    if (titleMissing) {
      setTitleError(copy.scenarioCreate.validationTitleRequired);
    }
    if (contextMissing) {
      setContextError(copy.scenarioCreate.validationContextRequired);
    }
    if (slugInvalid) {
      setSlugError(copy.scenarioCreate.validationSlugInvalid);
    }
    const firstInvalid = getFirstInvalidField({
      titleMissing,
      slugInvalid,
      slugInUse: false,
      contextMissing,
    });
    if (firstInvalid === 'title') {
      titleRef.current?.focus();
      return;
    }
    if (firstInvalid === 'slug') {
      slugRef.current?.focus();
      return;
    }
    if (firstInvalid === 'context') {
      contextRef.current?.focus();
      return;
    }

    const cleanedObjectives = objectives
      .map((item) => ({ ...item, text: item.text.trim() }))
      .filter((item) => item.text.length > 0);

    setSubmitting(true);
    try {
      const { data: created } = await m02Client.createScenario(
        parentUnit.slug,
        {
          ...(trimmedSlug ? { slug: trimmedSlug } : {}),
          title: trimmedTitle,
          summary: summary.trim() ? summary.trim() : null,
          objectives: cleanedObjectives,
          context: {
            publicContext: {
              brief: trimmedContext,
            },
            facts: [],
            notes: null,
          },
          materials: null,
        },
      );
      await invalidateTargets(
        queryClient,
        { profileSlug: profile.slug, role: 'lecturer' },
        [
          {
            resource: 'lecturer-scenario',
            unitSlug: parentUnit.slug,
            scenarioSlug: created.slug,
          },
        ],
      );
      router.push(
        localeHref(
          `/admin/learning/${parentUnit.slug}/scenarios/${created.slug}`,
          locale,
        ),
      );
    } catch (err) {
      if (err instanceof ApiProblemError && err.code === 'SLUG_CONFLICT') {
        setSlugError(copy.scenarioCreate.validationSlugInUse);
        slugRef.current?.focus();
      } else {
        toast.error(
          err instanceof Error
            ? `${copy.common.errorPrefix}: ${err.message}`
            : copy.common.errorPrefix,
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.scenarioCreate.title}
        description={copy.scenarioCreate.description}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          {
            label: copy.nav.learning,
            href: localeHref('/admin/learning', locale),
          },
          {
            label: cleanParentTitle,
            href: localeHref(`/admin/learning/${parentUnit.slug}`, locale),
          },
          { label: copy.scenarioCreate.title },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={<StatusBadge status="draft" locale={locale} />}
      />

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <div className="grid gap-6 xl:grid-cols-5 xl:items-start">
          <SectionCard
            title={copy.scenarioCreate.infoTitle}
            className="min-w-0 xl:col-span-3"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="scenario-create-title"
                label={copy.scenarioCreate.titleLabel}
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
                    placeholder={copy.scenarioCreate.titlePlaceholder}
                  />
                )}
              </FormField>

              <FormField
                id="scenario-create-slug"
                label={copy.scenarioCreate.slugLabel}
                description={copy.scenarioCreate.slugDescription}
                error={slugError}
              >
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    ref={slugRef}
                    value={slug}
                    onChange={(event) => {
                      setSlugEdited(true);
                      setSlug(event.target.value.toLowerCase());
                      setSlugError(null);
                      setIsDirty(true);
                    }}
                    placeholder={copy.scenarioCreate.slugPlaceholder}
                  />
                )}
              </FormField>

              <FormField
                id="scenario-create-summary"
                label={copy.scenarioCreate.summaryLabel}
                className="sm:col-span-2"
              >
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    value={summary}
                    onChange={(event) => {
                      setSummary(event.target.value);
                      setIsDirty(true);
                    }}
                    placeholder={copy.scenarioCreate.summaryPlaceholder}
                  />
                )}
              </FormField>

              <FormField
                id="scenario-create-context"
                label={copy.scenarioCreate.contextLabel}
                description={copy.scenarioCreate.contextDescription}
                required
                requiredText={locale === 'id' ? 'Wajib diisi' : 'Required'}
                error={contextError}
                className="sm:col-span-2"
              >
                {(fieldProps) => (
                  <Textarea
                    {...fieldProps}
                    ref={contextRef}
                    rows={4}
                    value={context}
                    onChange={(event) => {
                      setContext(event.target.value);
                      setContextError(null);
                      setIsDirty(true);
                    }}
                    placeholder={copy.scenarioCreate.contextPlaceholder}
                  />
                )}
              </FormField>
            </div>
          </SectionCard>

          <SectionCard
            title={copy.scenarioCreate.objectivesTitle}
            className="min-w-0 xl:col-span-2"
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
                    aria-label={`${copy.scenarioCreate.objectivesTitle} ${idx + 1}`}
                    value={objective.text}
                    onChange={(event) => {
                      setObjectives((prev) =>
                        prev.map((item) =>
                          item.key === objective.key
                            ? { ...item, text: event.target.value }
                            : item,
                        ),
                      );
                      setIsDirty(true);
                    }}
                  />
                  <Button
                    type="button"
                    variant="destructive-outline"
                    size="icon"
                    aria-label={`${copy.common.removeItem} ${idx + 1}`}
                    className="shrink-0"
                    onClick={() => {
                      setObjectives((prev) =>
                        prev.filter((item) => item.key !== objective.key),
                      );
                      setIsDirty(true);
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                <Input
                  className="min-w-0 flex-1"
                  aria-label={copy.scenarioCreate.objectivePlaceholder}
                  value={newObjective}
                  onChange={(event) => setNewObjective(event.target.value)}
                  placeholder={copy.scenarioCreate.objectivePlaceholder}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={handleAddObjective}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>{copy.scenarioCreate.addObjective}</span>
                </Button>
              </div>
            </div>
          </SectionCard>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={handleCancel}
            className="w-full sm:w-auto"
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
          router.push(localeHref(`/admin/learning/${parentUnit.slug}`, locale));
        }}
      />
    </div>
  );
}
