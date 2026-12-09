'use client';

import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Code,
  Heading,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { RichTextContent } from './rich-text-content';
import {
  createEmptyMaterialDocument,
  extractPlainText,
  isSafeHttpsHref,
  type RichTextDocument,
  type RichTextMark,
  type RichTextMarkType,
  type RichTextNode,
} from './rich-text-types';
import { Tabs } from './tabs';

export interface RichTextEditorProps {
  id?: string;
  label: string;
  description?: string;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  value: RichTextDocument;
  onChange: (next: RichTextDocument) => void;
  locale?: UiLocale;
  resolveAssetUrl?: (assetId: string) => string | null;
  className?: string;
}

type EditableBlockKind =
  | 'paragraph'
  | 'heading'
  | 'bulletList'
  | 'orderedList'
  | 'blockquote'
  | 'table'
  | 'image'
  | 'horizontalRule';

function createSampleUuidV7(seed: number): string {
  const hex = seed.toString(16).padStart(12, '0').slice(-12);
  return `0195a000-0000-7000-8000-${hex}`;
}

function makeInlineNode(
  text: string,
  marks: readonly RichTextMark[],
): RichTextNode[] {
  if (!text && marks.length === 0) {
    return [];
  }
  return [
    {
      type: 'text',
      text,
      ...(marks.length > 0 ? { marks: [...marks] } : {}),
    },
  ];
}

function getInlineMarks(node: RichTextNode): RichTextMark[] {
  const firstText = node.content?.find((child) => child.type === 'text');
  return firstText?.marks ? [...firstText.marks] : [];
}

function getListLines(node: RichTextNode): string[] {
  if (!node.content || node.content.length === 0) {
    return [''];
  }
  return node.content.map((item) => extractPlainText(item));
}

function buildListNode(
  kind: 'bulletList' | 'orderedList',
  rawText: string,
): RichTextNode {
  const lines = rawText.split('\n');
  return {
    type: kind,
    ...(kind === 'orderedList' ? { attrs: { start: 1 } } : {}),
    content: lines.map((line) => ({
      type: 'listItem',
      content: [
        {
          type: 'paragraph',
          content: line ? [{ type: 'text', text: line }] : [],
        },
      ],
    })),
  };
}

function getTableParts(node: RichTextNode): {
  headersText: string;
  rowsText: string;
} {
  const rows = node.content ?? [];
  const headerCells = (rows[0]?.content ?? []).map((cell) =>
    extractPlainText(cell).trim(),
  );
  const bodyRows = rows
    .slice(1)
    .map((row) =>
      (row.content ?? [])
        .map((cell) => extractPlainText(cell).trim())
        .join(', '),
    );
  return {
    headersText: headerCells.join(', '),
    rowsText: bodyRows.join('\n'),
  };
}

function buildTableNode(headersText: string, rowsText: string): RichTextNode {
  const headers = headersText
    .split(',')
    .map((cell) => cell.trim())
    .filter(
      (cell, idx, arr) => cell.length > 0 || arr.length === 1 || idx === 0,
    );

  const columnCount = Math.max(1, headers.length);
  const headerRow: RichTextNode = {
    type: 'tableRow',
    content: Array.from({ length: columnCount }, (_, idx) => ({
      type: 'tableHeader',
      content: [
        {
          type: 'paragraph',
          content: headers[idx] ? [{ type: 'text', text: headers[idx] }] : [],
        },
      ],
    })),
  };

  const bodyLines = rowsText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const bodyRows: RichTextNode[] = bodyLines.map((line) => {
    const cells = line.split(',').map((cell) => cell.trim());
    return {
      type: 'tableRow',
      content: Array.from({ length: columnCount }, (_, idx) => ({
        type: 'tableCell',
        content: [
          {
            type: 'paragraph',
            content: cells[idx] ? [{ type: 'text', text: cells[idx] }] : [],
          },
        ],
      })),
    };
  });

  return {
    type: 'table',
    content: [headerRow, ...bodyRows],
  };
}

function createDefaultBlock(
  kind: EditableBlockKind,
  indexHint: number,
): RichTextNode {
  switch (kind) {
    case 'paragraph':
      return { type: 'paragraph', content: [{ type: 'text', text: '' }] };
    case 'heading':
      return {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: '' }],
      };
    case 'bulletList':
      return buildListNode('bulletList', '');
    case 'orderedList':
      return buildListNode('orderedList', '');
    case 'blockquote':
      return {
        type: 'blockquote',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: '' }] }],
      };
    case 'table':
      return buildTableNode('Column 1, Column 2', 'Sample A, Sample B');
    case 'image':
      return {
        type: 'image',
        attrs: {
          assetId: createSampleUuidV7(indexHint + 1),
          alt: '',
          title: '',
        },
      };
    case 'horizontalRule':
      return { type: 'horizontalRule' };
  }
}

const SIMPLE_MARK_ITEMS: readonly {
  type: Exclude<RichTextMarkType, 'link'>;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}[] = [
  { type: 'bold', icon: Bold },
  { type: 'italic', icon: Italic },
  { type: 'underline', icon: Underline },
  { type: 'strike', icon: Strikethrough },
  { type: 'code', icon: Code },
];

/**
 * Accessible structured block rich-text editor producing canonical Material /
 * RichTextNode JSON with https-only link sanitization and live preview.
 * Serves as the compliant non-Tiptap fallback until I1 integrates @tiptap/react.
 */
export function RichTextEditor({
  id,
  label,
  description,
  error,
  required = false,
  disabled = false,
  value,
  onChange,
  locale = 'en',
  resolveAssetUrl,
  className,
}: RichTextEditorProps) {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  const uiCopy = getUiCopy(locale);
  const copy = uiCopy.patterns.richText;

  const doc = value?.content?.length ? value : createEmptyMaterialDocument();
  const blocks = doc.content;

  const updateBlocks = (nextBlocks: RichTextNode[]) => {
    onChange({
      type: 'doc',
      content: nextBlocks,
    });
  };

  const updateBlockAt = (index: number, nextNode: RichTextNode) => {
    const next = [...blocks];
    next[index] = nextNode;
    updateBlocks(next);
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) {
      return;
    }
    const next = [...blocks];
    const current = next[index];
    const swapped = next[target];
    if (!current || !swapped) {
      return;
    }
    next[index] = swapped;
    next[target] = current;
    updateBlocks(next);
  };

  const removeBlock = (index: number) => {
    const next = blocks.filter((_, idx) => idx !== index);
    updateBlocks(
      next.length > 0 ? next : createEmptyMaterialDocument().content,
    );
  };

  const addBlock = (kind: EditableBlockKind) => {
    updateBlocks([...blocks, createDefaultBlock(kind, blocks.length + 1)]);
  };

  const addButtons: readonly {
    kind: EditableBlockKind;
    label: string;
    icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  }[] = [
    { kind: 'paragraph', label: copy.blockTypes.paragraph, icon: Pilcrow },
    { kind: 'heading', label: copy.blockTypes.heading, icon: Heading },
    { kind: 'bulletList', label: copy.blockTypes.bulletList, icon: List },
    {
      kind: 'orderedList',
      label: copy.blockTypes.orderedList,
      icon: ListOrdered,
    },
    { kind: 'blockquote', label: copy.blockTypes.blockquote, icon: Quote },
    { kind: 'table', label: copy.blockTypes.table, icon: Table2 },
    { kind: 'image', label: copy.blockTypes.image, icon: ImagePlus },
    {
      kind: 'horizontalRule',
      label: copy.blockTypes.horizontalRule,
      icon: Minus,
    },
  ];

  return (
    <FormField
      id={fieldId}
      label={label}
      required={required}
      requiredText={uiCopy.actions.requiredIndicator}
      description={description}
      error={error}
      className={className}
    >
      {(fieldProps) => (
        <div
          id={fieldProps.id}
          aria-describedby={fieldProps['aria-describedby']}
          aria-invalid={fieldProps['aria-invalid']}
          className={cn(
            'rounded-lg border bg-card p-3 sm:p-4',
            error ? 'border-destructive' : 'border-input',
          )}
        >
          <Tabs
            ariaLabel={label}
            defaultValue="edit"
            items={[
              {
                id: 'edit',
                label: copy.editTab,
                content: (
                  <div className="space-y-4">
                    <Alert variant="info" className="py-2.5 text-xs">
                      {copy.fallbackNotice}
                    </Alert>

                    <div className="space-y-3">
                      {blocks.map((block, index) => {
                        const blockTypeLabel =
                          block.type in copy.blockTypes
                            ? copy.blockTypes[
                                block.type as keyof typeof copy.blockTypes
                              ]
                            : block.type;
                        const blockInputId = `${fieldId}-block-${index}`;

                        return (
                          <div
                            key={`${block.type}-${index}`}
                            className="space-y-3 rounded-md border border-border bg-background p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                              <span className="text-xs font-semibold text-secondary">
                                #{index + 1} {blockTypeLabel}
                              </span>
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={disabled || index === 0}
                                  aria-label={`${copy.moveUp} #${index + 1}`}
                                  onClick={() => moveBlock(index, -1)}
                                >
                                  <ArrowUp
                                    className="size-4"
                                    aria-hidden="true"
                                  />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={
                                    disabled || index === blocks.length - 1
                                  }
                                  aria-label={`${copy.moveDown} #${index + 1}`}
                                  onClick={() => moveBlock(index, 1)}
                                >
                                  <ArrowDown
                                    className="size-4"
                                    aria-hidden="true"
                                  />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={disabled}
                                  aria-label={`${copy.removeBlock} #${index + 1}`}
                                  onClick={() => removeBlock(index)}
                                >
                                  <Trash2
                                    className="size-4"
                                    aria-hidden="true"
                                  />
                                </Button>
                              </div>
                            </div>

                            {block.type === 'paragraph' ||
                            block.type === 'heading' ? (
                              <InlineBlockEditor
                                inputId={blockInputId}
                                block={block}
                                disabled={disabled}
                                locale={locale}
                                onChange={(nextNode) =>
                                  updateBlockAt(index, nextNode)
                                }
                              />
                            ) : null}

                            {block.type === 'bulletList' ||
                            block.type === 'orderedList' ? (
                              <div className="space-y-1.5">
                                <Label
                                  htmlFor={blockInputId}
                                  className="text-xs"
                                >
                                  {copy.blockContentLabel}
                                </Label>
                                <Textarea
                                  id={blockInputId}
                                  disabled={disabled}
                                  rows={3}
                                  value={getListLines(block).join('\n')}
                                  onChange={(event) =>
                                    updateBlockAt(
                                      index,
                                      buildListNode(
                                        block.type as
                                          'bulletList' | 'orderedList',
                                        event.target.value,
                                      ),
                                    )
                                  }
                                />
                                <p className="text-xs text-muted-foreground">
                                  {copy.listItemsHelper}
                                </p>
                              </div>
                            ) : null}

                            {block.type === 'blockquote' ? (
                              <div className="space-y-1.5">
                                <Label
                                  htmlFor={blockInputId}
                                  className="text-xs"
                                >
                                  {copy.blockContentLabel}
                                </Label>
                                <Textarea
                                  id={blockInputId}
                                  disabled={disabled}
                                  rows={2}
                                  value={extractPlainText(block)}
                                  onChange={(event) =>
                                    updateBlockAt(index, {
                                      type: 'blockquote',
                                      content: [
                                        {
                                          type: 'paragraph',
                                          content: event.target.value
                                            ? [
                                                {
                                                  type: 'text',
                                                  text: event.target.value,
                                                },
                                              ]
                                            : [],
                                        },
                                      ],
                                    })
                                  }
                                />
                              </div>
                            ) : null}

                            {block.type === 'table' ? (
                              <TableBlockEditor
                                inputId={blockInputId}
                                block={block}
                                disabled={disabled}
                                locale={locale}
                                onChange={(nextNode) =>
                                  updateBlockAt(index, nextNode)
                                }
                              />
                            ) : null}

                            {block.type === 'image' ? (
                              <ImageBlockEditor
                                inputId={blockInputId}
                                block={block}
                                disabled={disabled}
                                locale={locale}
                                onChange={(nextNode) =>
                                  updateBlockAt(index, nextNode)
                                }
                              />
                            ) : null}

                            {block.type === 'horizontalRule' ? (
                              <hr className="border-t border-border" />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>

                    <div className="space-y-2 border-t border-border pt-3">
                      <p className="text-xs font-semibold text-muted-foreground">
                        {copy.addBlockLabel}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {addButtons.map((item) => {
                          const Icon = item.icon;
                          return (
                            <Button
                              key={item.kind}
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={disabled}
                              onClick={() => addBlock(item.kind)}
                            >
                              <Icon className="size-4" aria-hidden={true} />
                              <span>{item.label}</span>
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                id: 'preview',
                label: copy.previewTab,
                content: (
                  <div className="rounded-md border border-border bg-background p-4">
                    <RichTextContent
                      document={doc}
                      locale={locale}
                      resolveAssetUrl={resolveAssetUrl}
                    />
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}
    </FormField>
  );
}

function InlineBlockEditor({
  inputId,
  block,
  disabled,
  locale,
  onChange,
}: {
  inputId: string;
  block: RichTextNode;
  disabled: boolean;
  locale: UiLocale;
  onChange: (next: RichTextNode) => void;
}) {
  const copy = getUiCopy(locale).patterns.richText;
  const text = extractPlainText(block);
  const marks = getInlineMarks(block);
  const activeLinkMark = marks.find((mark) => mark.type === 'link');
  const [linkInput, setLinkInput] = React.useState(
    activeLinkMark?.attrs?.href ?? '',
  );
  const linkError =
    linkInput.trim().length > 0 && !isSafeHttpsHref(linkInput)
      ? copy.invalidHttpsError
      : null;

  const toggleMark = (markType: Exclude<RichTextMarkType, 'link'>) => {
    const exists = marks.some((mark) => mark.type === markType);
    const nextMarks = exists
      ? marks.filter((mark) => mark.type !== markType)
      : [...marks, { type: markType }];
    onChange({
      ...block,
      content: makeInlineNode(text, nextMarks),
    });
  };

  const handleLinkChange = (rawHref: string) => {
    setLinkInput(rawHref);
    const trimmed = rawHref.trim();
    const withoutLink = marks.filter((mark) => mark.type !== 'link');
    const nextMarks: RichTextMark[] =
      trimmed && isSafeHttpsHref(trimmed)
        ? [...withoutLink, { type: 'link', attrs: { href: trimmed } }]
        : withoutLink;
    onChange({
      ...block,
      content: makeInlineNode(text, nextMarks),
    });
  };

  return (
    <div className="space-y-3">
      {block.type === 'heading' ? (
        <div className="max-w-44 space-y-1">
          <Label htmlFor={`${inputId}-level`} className="text-xs">
            {copy.headingLevelLabel}
          </Label>
          <Select
            id={`${inputId}-level`}
            disabled={disabled}
            value={String(block.attrs?.level ?? 2)}
            onChange={(event) =>
              onChange({
                ...block,
                attrs: {
                  ...block.attrs,
                  level: Number(event.target.value),
                },
              })
            }
          >
            <option value="1">H1</option>
            <option value="2">H2</option>
            <option value="3">H3</option>
          </Select>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor={inputId} className="text-xs">
          {copy.blockContentLabel}
        </Label>
        <Textarea
          id={inputId}
          disabled={disabled}
          rows={block.type === 'heading' ? 2 : 3}
          value={text}
          onChange={(event) =>
            onChange({
              ...block,
              content: makeInlineNode(event.target.value, marks),
            })
          }
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-muted-foreground">
          {copy.marksLabel}:
        </span>
        {SIMPLE_MARK_ITEMS.map((item) => {
          const active = marks.some((mark) => mark.type === item.type);
          const Icon = item.icon;
          return (
            <Button
              key={item.type}
              type="button"
              variant={active ? 'subtle' : 'outline'}
              size="sm"
              disabled={disabled}
              aria-pressed={active}
              aria-label={copy.marks[item.type]}
              onClick={() => toggleMark(item.type)}
            >
              <Icon className="size-4" aria-hidden={true} />
            </Button>
          );
        })}
      </div>

      <div className="space-y-1">
        <Label htmlFor={`${inputId}-link`} className="text-xs">
          {copy.linkUrlLabel}
        </Label>
        <Input
          id={`${inputId}-link`}
          type="url"
          disabled={disabled}
          value={linkInput}
          placeholder={copy.linkUrlPlaceholder}
          aria-invalid={linkError ? true : undefined}
          onChange={(event) => handleLinkChange(event.target.value)}
        />
        {linkError ? (
          <p
            role="alert"
            className="text-xs font-medium text-destructive-subtle-foreground"
          >
            {linkError}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function TableBlockEditor({
  inputId,
  block,
  disabled,
  locale,
  onChange,
}: {
  inputId: string;
  block: RichTextNode;
  disabled: boolean;
  locale: UiLocale;
  onChange: (next: RichTextNode) => void;
}) {
  const copy = getUiCopy(locale).patterns.richText;
  const { headersText, rowsText } = getTableParts(block);

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor={`${inputId}-headers`} className="text-xs">
          {copy.tableHeadersLabel}
        </Label>
        <Input
          id={`${inputId}-headers`}
          disabled={disabled}
          value={headersText}
          onChange={(event) =>
            onChange(buildTableNode(event.target.value, rowsText))
          }
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${inputId}-rows`} className="text-xs">
          {copy.blockContentLabel}
        </Label>
        <Textarea
          id={`${inputId}-rows`}
          disabled={disabled}
          rows={3}
          value={rowsText}
          onChange={(event) =>
            onChange(buildTableNode(headersText, event.target.value))
          }
        />
        <p className="text-xs text-muted-foreground">{copy.tableRowsHelper}</p>
      </div>
    </div>
  );
}

function ImageBlockEditor({
  inputId,
  block,
  disabled,
  locale,
  onChange,
}: {
  inputId: string;
  block: RichTextNode;
  disabled: boolean;
  locale: UiLocale;
  onChange: (next: RichTextNode) => void;
}) {
  const copy = getUiCopy(locale).patterns.richText;
  const assetId = block.attrs?.assetId ?? '';
  const alt = block.attrs?.alt ?? '';
  const title = block.attrs?.title ?? '';

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor={`${inputId}-alt`} className="text-xs">
          {copy.imageAltLabel}
        </Label>
        <Input
          id={`${inputId}-alt`}
          disabled={disabled}
          value={alt}
          onChange={(event) =>
            onChange({
              ...block,
              attrs: { ...block.attrs, alt: event.target.value },
            })
          }
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${inputId}-title`} className="text-xs">
          {copy.imageTitleLabel}
        </Label>
        <Input
          id={`${inputId}-title`}
          disabled={disabled}
          value={title}
          onChange={(event) =>
            onChange({
              ...block,
              attrs: { ...block.attrs, title: event.target.value },
            })
          }
        />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={`${inputId}-asset`} className="text-xs">
          {copy.imageAssetLabel}
        </Label>
        <Input
          id={`${inputId}-asset`}
          disabled={disabled}
          value={assetId}
          onChange={(event) =>
            onChange({
              ...block,
              attrs: { ...block.attrs, assetId: event.target.value },
            })
          }
        />
      </div>
    </div>
  );
}
