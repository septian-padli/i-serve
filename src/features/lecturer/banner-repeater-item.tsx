'use client';

import * as React from 'react';
import { useDrag, useDrop } from 'react-dnd';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  GripVertical,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import type {
  LocalizedBannerText,
  StudentBannerDraft,
  StudentBannerRoute,
  StudentBannerTone,
} from '@/features/dashboard/types';
import { Tabs } from '@/components/patterns';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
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
  onToggleExpand: () => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onChange: (nextDraft: StudentBannerDraft) => void;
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
  onToggleExpand,
  onMove,
  onChange,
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
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id={`${prefix}-badge`} label={copy.item.badgeFieldLabel}>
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

        <FormField id={`${prefix}-title`} label={copy.item.titleFieldLabel}>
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
          className="sm:col-span-2"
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

        {draft.actionEnabled ? (
          <FormField
            id={`${prefix}-action-label`}
            label={copy.item.actionLabelField}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                value={localized.actionLabel}
                placeholder={copy.item.actionLabelPlaceholder}
                onChange={(event) =>
                  updateLocalizedField(
                    targetLocale,
                    'actionLabel',
                    event.target.value,
                  )
                }
              />
            )}
          </FormField>
        ) : null}

        <FormField
          id={`${prefix}-alt`}
          label={copy.item.altTextFieldLabel}
          description={copy.item.altTextDescription}
          className={draft.actionEnabled ? undefined : 'sm:col-span-2'}
        >
          {(fieldProps) => (
            <Input
              {...fieldProps}
              value={localized.imageAlt}
              placeholder={copy.item.altTextPlaceholder}
              onChange={(event) =>
                updateLocalizedField(
                  targetLocale,
                  'imageAlt',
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
      <CardHeader className="gap-3 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              ref={dragHandleRef}
              type="button"
              aria-label={copy.item.dragHandleLabel(index)}
              className="inline-flex size-10 shrink-0 cursor-grab items-center justify-center rounded-[var(--radius-sm)] border border-border bg-muted/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <GripVertical className="size-4" aria-hidden="true" />
            </button>

            <Badge variant="neutral" size="sm">
              {copy.item.orderLabel(index)}
            </Badge>

            {draft.image ? (
              <div className="hidden h-7 w-28 shrink-0 overflow-hidden rounded border border-border bg-muted sm:block">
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
                className="hidden sm:inline-flex"
              >
                {draft.locales[locale].badgeLabel || copy.tones[draft.tone]}
              </Badge>
            )}

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">
                {summaryTitle}
              </p>
            </div>

            <Badge variant={draft.isActive ? 'success' : 'outline'} size="sm">
              {draft.isActive ? copy.item.activeLabel : copy.item.inactiveLabel}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <IconButton
              label={copy.item.moveUpLabel}
              variant="ghost"
              size="sm"
              disabled={index === 0}
              onClick={() => onMove(index, index - 1)}
              icon={<ChevronUp className="size-4" aria-hidden="true" />}
            />
            <IconButton
              label={copy.item.moveDownLabel}
              variant="ghost"
              size="sm"
              disabled={index >= totalCount - 1}
              onClick={() => onMove(index, index + 1)}
              icon={<ChevronDown className="size-4" aria-hidden="true" />}
            />
            <IconButton
              label={copy.item.duplicateAction}
              variant="ghost"
              size="sm"
              onClick={onDuplicate}
              icon={<Copy className="size-4" aria-hidden="true" />}
            />
            <IconButton
              label={copy.item.removeAction}
              variant="ghost"
              size="sm"
              onClick={onRemove}
              icon={<Trash2 className="size-4" aria-hidden="true" />}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={expanded}
              onClick={onToggleExpand}
            >
              {expanded ? copy.item.collapseLabel : copy.item.expandLabel}
            </Button>
          </div>
        </div>
      </CardHeader>

      {expanded ? (
        <CardContent className="space-y-6 border-t border-border pt-5">
          <div className="grid gap-4 rounded-[var(--radius-md)] border border-border bg-muted/25 p-4 md:grid-cols-2">
            <Switch
              id={`${fieldBaseId}-active`}
              checked={draft.isActive}
              onCheckedChange={(checked) =>
                onChange({ ...draft, isActive: checked })
              }
              label={copy.item.activeToggleLabel}
              description={copy.item.activeToggleDescription}
            />

            <Switch
              id={`${fieldBaseId}-cta`}
              checked={draft.actionEnabled}
              onCheckedChange={(checked) =>
                onChange({ ...draft, actionEnabled: checked })
              }
              label={copy.item.actionToggleLabel}
              description={copy.item.actionToggleDescription}
            />

            <FormField
              id={`${fieldBaseId}-tone`}
              label={copy.item.toneLabel}
              description={copy.item.toneDescription}
            >
              {(fieldProps) => (
                <Select
                  value={draft.tone}
                  onValueChange={(value) =>
                    onChange({ ...draft, tone: value as StudentBannerTone })
                  }
                >
                  <SelectTrigger
                    id={fieldProps.id}
                    aria-describedby={fieldProps['aria-describedby']}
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
              )}
            </FormField>

            {draft.actionEnabled ? (
              <FormField
                id={`${fieldBaseId}-route`}
                label={copy.item.actionRouteLabel}
              >
                {(fieldProps) => (
                  <Select
                    value={draft.actionRoute}
                    onValueChange={(value) =>
                      onChange({
                        ...draft,
                        actionRoute: value as StudentBannerRoute,
                      })
                    }
                  >
                    <SelectTrigger id={fieldProps.id}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROUTE_OPTIONS.map((route) => (
                        <SelectItem key={route} value={route}>
                          {copy.routes[route]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            ) : null}
          </div>

          <BannerImageField
            id={`${fieldBaseId}-image`}
            image={draft.image}
            copy={copy.imageField}
            closeLabel={closeLabel}
            onChange={(nextImage) => onChange({ ...draft, image: nextImage })}
          />

          <Tabs
            ariaLabel={copy.item.contentTabsLabel}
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
        </CardContent>
      ) : null}
    </Card>
  );
}
