'use client';

import * as React from 'react';
import { useDrag, useDrop } from 'react-dnd';
import {
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronUp,
  Copy,
  GripVertical,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import {
  normalizeBannerCustomHref,
  type LocalizedBannerText,
  type StudentBannerDraft,
  type StudentBannerRoute,
  type StudentBannerTone,
} from '@/features/dashboard/types';
import { Tabs } from '@/components/patterns';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Heading, Text } from '@/components/ui/typography';
import type { BannerManagementCopy } from './banner-copy';
import { BannerImageField } from './banner-image-field';

export const BANNER_DND_ITEM_TYPE = 'STUDENT_BANNER_SLIDE';

interface DragBannerItem {
  id: string;
  index: number;
}

const TONE_BADGE_VARIANT: Record<
  StudentBannerTone,
  NonNullable<BadgeProps['variant']>
> = {
  fuchsia: 'default',
  conversation: 'conversation',
  'ai-activity': 'ai-activity',
  'vocab-focus': 'vocab-focus',
};

const TONE_OPTIONS: readonly StudentBannerTone[] = [
  'fuchsia',
  'conversation',
  'ai-activity',
  'vocab-focus',
];

const ROUTE_OPTIONS: readonly StudentBannerRoute[] = [
  '/app/learning',
  '/app/history',
  '/app/settings',
];

export interface BannerRepeaterItemProps {
  draft: StudentBannerDraft;
  index: number;
  totalCount: number;
  expanded: boolean;
  locale: UiLocale;
  copy: BannerManagementCopy;
  closeLabel: string;
  dirty: boolean;
  duplicateDisabled?: boolean;
  onToggleExpand: () => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onChange: (nextDraft: StudentBannerDraft) => void;
  onUploadImage: (blob: Blob, fileName?: string) => Promise<void>;
  onRemoveImage: () => Promise<void>;
  onDuplicate: () => void;
  onRemove: () => void;
}

export function BannerRepeaterItem({
  draft,
  index,
  totalCount,
  expanded,
  locale,
  copy,
  closeLabel,
  dirty,
  duplicateDisabled = false,
  onToggleExpand,
  onMove,
  onChange,
  onUploadImage,
  onRemoveImage,
  onDuplicate,
  onRemove,
}: BannerRepeaterItemProps) {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const dragHandleRef = React.useRef<HTMLButtonElement>(null);
  const [contentLocale, setContentLocale] = React.useState<UiLocale>(locale);
  const fieldBaseId = React.useId();

  const [{ isDragging }, connectDrag, connectPreview] = useDrag({
    type: BANNER_DND_ITEM_TYPE,
    item: (): DragBannerItem => ({ id: draft.id, index }),
    collect: (monitor) => ({
      isDragging: monitor.isDragging(),
    }),
  });

  const [, connectDrop] = useDrop<DragBannerItem>({
    accept: BANNER_DND_ITEM_TYPE,
    hover(draggedItem, monitor) {
      if (!cardRef.current) {
        return;
      }
      const dragIndex = draggedItem.index;
      const hoverIndex = index;
      if (dragIndex === hoverIndex) {
        return;
      }

      const hoverRect = cardRef.current.getBoundingClientRect();
      const hoverMiddleY = (hoverRect.bottom - hoverRect.top) / 2;
      const clientOffset = monitor.getClientOffset();
      if (!clientOffset) {
        return;
      }
      const hoverClientY = clientOffset.y - hoverRect.top;

      if (dragIndex < hoverIndex && hoverClientY < hoverMiddleY) {
        return;
      }
      if (dragIndex > hoverIndex && hoverClientY > hoverMiddleY) {
        return;
      }

      onMove(dragIndex, hoverIndex);
      draggedItem.index = hoverIndex;
    },
  });

  React.useEffect(() => {
    connectDrag(dragHandleRef.current);
  }, [connectDrag]);

  React.useEffect(() => {
    connectPreview(connectDrop(cardRef.current));
  }, [connectPreview, connectDrop]);

  const summaryTitle =
    draft.locales[locale].title.trim() ||
    draft.locales[locale === 'en' ? 'id' : 'en'].title.trim() ||
    copy.item.untitledLabel;

  const updateLocalizedField = (
    targetLocale: UiLocale,
    field: keyof LocalizedBannerText,
    value: string,
  ) => {
    onChange({
      ...draft,
      locales: {
        ...draft.locales,
        [targetLocale]: {
          ...draft.locales[targetLocale],
          [field]: value,
        },
      },
    });
  };

  const renderLocaleFields = (targetLocale: UiLocale) => {
    const localized = draft.locales[targetLocale];
    const prefix = `${fieldBaseId}-${targetLocale}`;

    return (
      <div className="grid gap-4 sm:grid-cols-12">
        <FormField
          id={`${prefix}-badge`}
          label={copy.item.badgeFieldLabel}
          className="sm:col-span-4"
        >
          {(fieldProps) => (
            <Input
              {...fieldProps}
              value={localized.badgeLabel}
              placeholder={copy.item.badgePlaceholder}
              onChange={(event) =>
                updateLocalizedField(
                  targetLocale,
                  'badgeLabel',
                  event.target.value,
                )
              }
            />
          )}
        </FormField>

        <FormField
          id={`${prefix}-title`}
          label={copy.item.titleFieldLabel}
          className="sm:col-span-8"
        >
          {(fieldProps) => (
            <Input
              {...fieldProps}
              value={localized.title}
              placeholder={copy.item.titlePlaceholder}
              onChange={(event) =>
                updateLocalizedField(targetLocale, 'title', event.target.value)
              }
            />
          )}
        </FormField>

        <FormField
          id={`${prefix}-description`}
          label={copy.item.descriptionFieldLabel}
          className="sm:col-span-12"
        >
          {(fieldProps) => (
            <Textarea
              {...fieldProps}
              rows={2}
              value={localized.description}
              placeholder={copy.item.descriptionPlaceholder}
              onChange={(event) =>
                updateLocalizedField(
                  targetLocale,
                  'description',
                  event.target.value,
                )
              }
            />
          )}
        </FormField>
      </div>
    );
  };

  return (
    <Card
      ref={cardRef}
      variant="raised"
      className={cn(
        'transition-shadow duration-150',
        isDragging && 'opacity-60 ring-2 ring-primary/40',
      )}
    >
      <CardHeader className="gap-3 pb-3.5 sm:pb-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-2.5 lg:flex lg:items-center lg:gap-3">
          <div className="flex min-w-0 items-center gap-2.5 lg:flex-1">
            <button
              ref={dragHandleRef}
              type="button"
              aria-label={copy.item.dragHandleLabel(index)}
              className="hidden size-10 shrink-0 cursor-grab items-center justify-center rounded-[var(--radius-sm)] border border-border bg-muted/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:inline-flex"
            >
              <GripVertical className="size-4" aria-hidden="true" />
            </button>

            <Badge variant="neutral" size="sm" className="shrink-0">
              {copy.item.orderLabel(index)}
            </Badge>

            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
              {summaryTitle}
            </p>
          </div>

          <div className="shrink-0 lg:order-4">
            <IconButton
              label={expanded ? copy.item.collapseLabel : copy.item.expandLabel}
              title={expanded ? copy.item.collapseLabel : copy.item.expandLabel}
              variant={expanded ? 'secondary-outline' : 'outline'}
              size="sm"
              className="size-10 lg:size-9"
              aria-expanded={expanded}
              onClick={onToggleExpand}
              icon={
                expanded ? (
                  <ChevronsDownUp className="size-4" aria-hidden="true" />
                ) : (
                  <ChevronsUpDown className="size-4" aria-hidden="true" />
                )
              }
            />
          </div>

          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 lg:order-2 lg:col-span-1 lg:border-t-0 lg:pt-0">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {draft.image ? (
                <div className="hidden h-7 w-20 shrink-0 overflow-hidden rounded border border-border bg-muted sm:block xl:w-28">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={draft.image.src}
                    alt=""
                    className="size-full object-cover"
                  />
                </div>
              ) : (
                <Badge
                  variant={TONE_BADGE_VARIANT[draft.tone]}
                  size="sm"
                  className="hidden shrink-0 sm:inline-flex"
                >
                  {draft.locales[locale].badgeLabel.trim() ||
                    copy.tones[draft.tone]}
                </Badge>
              )}

              <Badge
                variant={draft.isActive ? 'success' : 'outline'}
                size="sm"
                className="shrink-0"
              >
                {draft.isActive
                  ? copy.item.activeLabel
                  : copy.item.inactiveLabel}
              </Badge>

              {dirty ? (
                <Badge variant="warning" size="sm" className="shrink-0">
                  {copy.item.unsavedLabel}
                </Badge>
              ) : null}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1">
              <IconButton
                label={copy.item.moveUpLabel}
                variant="ghost"
                size="sm"
                className="size-10 lg:size-9"
                disabled={index === 0}
                onClick={() => onMove(index, index - 1)}
                icon={<ChevronUp className="size-4" aria-hidden="true" />}
              />
              <IconButton
                label={copy.item.moveDownLabel}
                variant="ghost"
                size="sm"
                className="size-10 lg:size-9"
                disabled={index >= totalCount - 1}
                onClick={() => onMove(index, index + 1)}
                icon={<ChevronDown className="size-4" aria-hidden="true" />}
              />
              <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border" />
              <IconButton
                label={copy.item.duplicateAction}
                variant="ghost"
                size="sm"
                className="size-10 lg:size-9"
                disabled={duplicateDisabled}
                onClick={onDuplicate}
                icon={<Copy className="size-4" aria-hidden="true" />}
              />
              <IconButton
                label={copy.item.removeAction}
                variant="ghost"
                size="sm"
                className="size-10 lg:size-9"
                onClick={onRemove}
                icon={<Trash2 className="size-4" aria-hidden="true" />}
              />
            </div>
          </div>
        </div>
      </CardHeader>

      {expanded ? (
        <CardContent className="space-y-4 border-t border-border pt-4 sm:space-y-5 sm:pt-5">
          <div className="divide-y divide-border rounded-[var(--radius-md)] border border-border bg-muted/20 px-3 sm:px-4">
            <div className="py-3 sm:py-4">
              <Switch
                id={`${fieldBaseId}-active`}
                checked={draft.isActive}
                onCheckedChange={(checked) =>
                  onChange({ ...draft, isActive: checked })
                }
                label={copy.item.activeToggleLabel}
                description={copy.item.activeToggleDescription}
              />
            </div>

            <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:py-4">
              <div className="min-w-0 space-y-0.5">
                <Label htmlFor={`${fieldBaseId}-tone`}>
                  {copy.item.toneLabel}
                </Label>
                <p
                  id={`${fieldBaseId}-tone-description`}
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  {copy.item.toneDescription}
                </p>
              </div>

              <div className="w-full shrink-0 sm:w-64 md:w-72">
                <Select
                  value={draft.tone}
                  onValueChange={(value) =>
                    onChange({ ...draft, tone: value as StudentBannerTone })
                  }
                >
                  <SelectTrigger
                    id={`${fieldBaseId}-tone`}
                    aria-describedby={`${fieldBaseId}-tone-description`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TONE_OPTIONS.map((tone) => (
                      <SelectItem key={tone} value={tone}>
                        {copy.tones[tone]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="space-y-4 rounded-[var(--radius-md)] border border-border bg-card p-3 sm:p-4">
            <Tabs
              ariaLabel={copy.item.contentTabsLabel}
              tone="secondary"
              header={
                <div className="space-y-0.5">
                  <Heading as="h4" role="card">
                    {copy.item.textSectionTitle}
                  </Heading>
                  <Text role="caption">{copy.item.textSectionDescription}</Text>
                </div>
              }
              value={contentLocale}
              onValueChange={(nextValue) =>
                setContentLocale(nextValue as UiLocale)
              }
              items={[
                {
                  id: 'en',
                  label: copy.item.localeTabEn,
                  content: renderLocaleFields('en'),
                },
                {
                  id: 'id',
                  label: copy.item.localeTabId,
                  content: renderLocaleFields('id'),
                },
              ]}
            />
          </div>

          <div className="space-y-4 rounded-[var(--radius-md)] border border-border bg-muted/20 p-3 sm:p-4">
            <Switch
              id={`${fieldBaseId}-cta`}
              checked={draft.actionEnabled}
              onCheckedChange={(checked) =>
                onChange({ ...draft, actionEnabled: checked })
              }
              label={copy.item.actionToggleLabel}
              description={copy.item.actionToggleDescription}
            />

            {draft.actionEnabled ? (
              <div className="space-y-4 border-t border-border pt-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id={`${fieldBaseId}-action-label-en`}
                    label={copy.item.actionLabelEnField}
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        value={draft.locales.en.actionLabel}
                        placeholder={copy.item.actionLabelPlaceholderEn}
                        onChange={(event) =>
                          updateLocalizedField(
                            'en',
                            'actionLabel',
                            event.target.value,
                          )
                        }
                      />
                    )}
                  </FormField>

                  <FormField
                    id={`${fieldBaseId}-action-label-id`}
                    label={copy.item.actionLabelIdField}
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        value={draft.locales.id.actionLabel}
                        placeholder={copy.item.actionLabelPlaceholderId}
                        onChange={(event) =>
                          updateLocalizedField(
                            'id',
                            'actionLabel',
                            event.target.value,
                          )
                        }
                      />
                    )}
                  </FormField>
                </div>

                <FormField
                  id={`${fieldBaseId}-route`}
                  label={copy.item.actionRouteLabel}
                >
                  {(fieldProps) => (
                    <Select
                      value={
                        draft.actionKind === 'custom'
                          ? 'custom'
                          : draft.actionRoute
                      }
                      onValueChange={(value) => {
                        if (value === 'custom') {
                          onChange({
                            ...draft,
                            actionKind: 'custom',
                            actionCustomHref: draft.actionCustomHref ?? '',
                            actionOpenInNewTab:
                              draft.actionOpenInNewTab ?? true,
                          });
                          return;
                        }
                        onChange({
                          ...draft,
                          actionKind: 'route',
                          actionRoute: value as StudentBannerRoute,
                        });
                      }}
                    >
                      <SelectTrigger
                        id={fieldProps.id}
                        aria-describedby={fieldProps['aria-describedby']}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROUTE_OPTIONS.map((route) => (
                          <SelectItem key={route} value={route}>
                            {copy.routes[route]}
                          </SelectItem>
                        ))}
                        <SelectItem value="custom">
                          {copy.item.actionCustomOption}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </FormField>

                {draft.actionKind === 'custom' ? (
                  <div className="space-y-3">
                    <FormField
                      id={`${fieldBaseId}-custom-href`}
                      label={copy.item.actionCustomHrefLabel}
                      description={copy.item.actionCustomHrefHint}
                      error={
                        (draft.actionCustomHref ?? '').trim().length > 0 &&
                        !normalizeBannerCustomHref(draft.actionCustomHref)
                          ? copy.item.actionCustomHrefError
                          : null
                      }
                    >
                      {(fieldProps) => (
                        <Input
                          {...fieldProps}
                          value={draft.actionCustomHref ?? ''}
                          placeholder={copy.item.actionCustomHrefPlaceholder}
                          onChange={(event) =>
                            onChange({
                              ...draft,
                              actionCustomHref: event.target.value,
                            })
                          }
                        />
                      )}
                    </FormField>
                    <Checkbox
                      id={`${fieldBaseId}-open-new-tab`}
                      checked={Boolean(draft.actionOpenInNewTab)}
                      onChange={(event) =>
                        onChange({
                          ...draft,
                          actionOpenInNewTab: event.target.checked,
                        })
                      }
                      label={copy.item.actionOpenInNewTabLabel}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="space-y-4 rounded-[var(--radius-md)] border border-border bg-card p-3 sm:p-4">
            <BannerImageField
              id={`${fieldBaseId}-image`}
              image={draft.image}
              copy={copy.imageField}
              closeLabel={closeLabel}
              locale={locale}
              onUpload={onUploadImage}
              onRemoveImage={onRemoveImage}
            />

            {draft.image ? (
              <div className="space-y-3 border-t border-border pt-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-foreground">
                    {copy.item.altTextSectionLabel}
                  </p>
                  <Text role="caption">{copy.item.altTextDescription}</Text>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id={`${fieldBaseId}-alt-en`}
                    label={copy.item.altTextEnLabel}
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        value={draft.locales.en.imageAlt}
                        placeholder={copy.item.altTextPlaceholderEn}
                        onChange={(event) =>
                          updateLocalizedField(
                            'en',
                            'imageAlt',
                            event.target.value,
                          )
                        }
                      />
                    )}
                  </FormField>

                  <FormField
                    id={`${fieldBaseId}-alt-id`}
                    label={copy.item.altTextIdLabel}
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        value={draft.locales.id.imageAlt}
                        placeholder={copy.item.altTextPlaceholderId}
                        onChange={(event) =>
                          updateLocalizedField(
                            'id',
                            'imageAlt',
                            event.target.value,
                          )
                        }
                      />
                    )}
                  </FormField>
                </div>
              </div>
            ) : null}
          </div>
        </CardContent>
      ) : null}
    </Card>
  );
}
