'use client';
import * as React from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import type { ChainedCommands, Editor, JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from '@tiptap/extension-table';
import {
  AlertCircle,
  Bold,
  Code,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Rows3,
  Strikethrough,
  Table2,
  Underline,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RichTextContent } from './rich-text-content';
import {
  isSafeHttpsHref,
  type RichTextDocument,
  type RichTextMark,
  type RichTextMarkType,
  type RichTextNode,
} from './rich-text-types';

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
  /**
   * Outer chrome of the editor frame. `card` renders the standalone bordered
   * container; `inline` drops the card chrome for editors nested inside a card.
   */
  surface?: 'card' | 'inline';
}

const TRANSPARENT_IMAGE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_MARKS: Readonly<Partial<Record<RichTextMarkType, true>>> = {
  bold: true,
  italic: true,
  underline: true,
  strike: true,
  code: true,
  link: true,
};
const NODE_ATTR_KEYS: Readonly<Record<string, readonly string[]>> = {
  heading: ['level'],
  orderedList: ['start'],
  image: ['assetId', 'alt', 'title'],
  tableCell: ['colspan', 'rowspan', 'colwidth'],
  tableHeader: ['colspan', 'rowspan', 'colwidth'],
};

const ImageAsset = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      assetId: { default: null },
    };
  },
}).configure({ inline: false, allowBase64: true });

function canonicalMarks(
  marks: JSONContent['marks'],
): RichTextMark[] | undefined {
  if (!marks || marks.length === 0) {
    return undefined;
  }
  const result: RichTextMark[] = [];
  for (const mark of marks) {
    const type = mark.type as RichTextMarkType;
    if (ALLOWED_MARKS[type] !== true) {
      continue;
    }
    if (type === 'link') {
      const attrs = mark.attrs as { href?: unknown } | undefined;
      if (typeof attrs?.href === 'string' && isSafeHttpsHref(attrs.href)) {
        result.push({ type, attrs: { href: attrs.href } });
      }
      continue;
    }
    result.push({ type });
  }
  return result.length > 0 ? result : undefined;
}

function canonicalAttrs(node: JSONContent): RichTextNode['attrs'] | undefined {
  const keys = NODE_ATTR_KEYS[node.type ?? ''] ?? [];
  const source = node.attrs ?? {};
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    const value = source[key];
    if (value === undefined || value === null) {
      continue;
    }
    if (key === 'colwidth' && !Array.isArray(value)) {
      continue;
    }
    result[key] = value;
  }
  return Object.keys(result).length > 0
    ? (result as RichTextNode['attrs'])
    : undefined;
}

function canonicalNode(node: JSONContent): RichTextNode | null {
  if (node.type === 'text') {
    const text = node.text ?? '';
    if (text.length === 0) {
      return null;
    }
    const marks = canonicalMarks(node.marks);
    return marks ? { type: 'text', text, marks } : { type: 'text', text };
  }
  if (node.type === 'hardBreak') {
    return { type: 'hardBreak' };
  }
  if (node.type === 'horizontalRule') {
    return { type: 'horizontalRule' };
  }
  if (node.type === 'image') {
    const attrs = canonicalAttrs(node);
    const assetId = attrs?.assetId;
    if (typeof assetId !== 'string' || !UUID_PATTERN.test(assetId)) {
      return null;
    }
    const safeAttrs: NonNullable<RichTextNode['attrs']> = { assetId };
    if (typeof attrs?.alt === 'string' && attrs.alt.length > 0) {
      safeAttrs.alt = attrs.alt;
    }
    if (typeof attrs?.title === 'string' && attrs.title.length > 0) {
      safeAttrs.title = attrs.title;
    }
    return { type: 'image', attrs: safeAttrs };
  }
  if (
    node.type !== 'paragraph' &&
    node.type !== 'heading' &&
    node.type !== 'bulletList' &&
    node.type !== 'orderedList' &&
    node.type !== 'listItem' &&
    node.type !== 'blockquote' &&
    node.type !== 'table' &&
    node.type !== 'tableRow' &&
    node.type !== 'tableCell' &&
    node.type !== 'tableHeader'
  ) {
    return null;
  }
  const attrs = canonicalAttrs(node);
  const content = (node.content ?? [])
    .map(canonicalNode)
    .filter((child): child is RichTextNode => child !== null);
  const result = { type: node.type } as RichTextNode;
  if (attrs) {
    result.attrs = attrs;
  }
  if (content.length > 0) {
    result.content = content;
  }
  return result;
}

function toCanonicalDocument(json: JSONContent): RichTextDocument {
  const content = (json.content ?? [])
    .map(canonicalNode)
    .filter((node): node is RichTextNode => node !== null);
  return {
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }],
  };
}

function toEditorContent(
  document: RichTextDocument,
  resolveAssetUrl: ((assetId: string) => string | null) | undefined,
): JSONContent {
  const mapNode = (node: RichTextNode): JSONContent => {
    if (node.type === 'image') {
      const assetId = node.attrs?.assetId ?? '';
      const src = assetId ? resolveAssetUrl?.(assetId) : null;
      return {
        type: 'image',
        attrs: {
          ...node.attrs,
          src: src && src.length > 0 ? src : TRANSPARENT_IMAGE,
        },
      };
    }
    return {
      type: node.type,
      attrs: node.attrs,
      marks: node.marks,
      text: node.text,
      content: node.content?.map(mapNode),
    };
  };
  return {
    type: 'doc',
    content: document.content.map(mapNode),
  };
}

function normalizeDocument(
  document: RichTextDocument,
  resolveAssetUrl: ((assetId: string) => string | null) | undefined,
): RichTextDocument {
  const source =
    document.content.length > 0
      ? document
      : { type: 'doc' as const, content: [{ type: 'paragraph' as const }] };
  return toCanonicalDocument(toEditorContent(source, resolveAssetUrl));
}

function ToolbarButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant={active ? 'secondary' : 'ghost'}
      size="sm"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className="size-11 p-0 sm:size-9"
    >
      {children}
    </Button>
  );
}

function EditorToolbar({
  editor,
  disabled,
  locale,
  flattened,
  onLink,
  onImage,
}: {
  editor: Editor;
  disabled: boolean;
  locale: UiLocale;
  flattened: boolean;
  onLink: () => void;
  onImage: () => void;
}) {
  const copy = getUiCopy(locale).patterns.richText;
  const toolbarGroupClass = cn(
    'flex flex-wrap items-center gap-1 rounded-md p-1',
    flattened ? 'bg-muted/40' : 'border border-border bg-muted/40',
  );
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            bold: current.isActive('bold'),
            italic: current.isActive('italic'),
            underline: current.isActive('underline'),
            strike: current.isActive('strike'),
            code: current.isActive('code'),
            link: current.isActive('link'),
            heading2: current.isActive('heading', { level: 2 }),
            heading3: current.isActive('heading', { level: 3 }),
            paragraph: current.isActive('paragraph'),
            bulletList: current.isActive('bulletList'),
            orderedList: current.isActive('orderedList'),
            blockquote: current.isActive('blockquote'),
            table: current.isActive('table'),
          }
        : null,
  });
  const run = (command: (chain: ChainedCommands) => void) => {
    command(editor.chain().focus());
  };
  return (
    <div className="space-y-2">
      <div
        role="toolbar"
        aria-label={copy.marksLabel}
        aria-orientation="horizontal"
        className={toolbarGroupClass}
      >
        <ToolbarButton
          label={copy.marks.bold}
          active={state?.bold}
          disabled={disabled}
          onClick={() => run((chain) => chain.toggleBold().run())}
        >
          <Bold className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.marks.italic}
          active={state?.italic}
          disabled={disabled}
          onClick={() => run((chain) => chain.toggleItalic().run())}
        >
          <Italic className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.marks.underline}
          active={state?.underline}
          disabled={disabled}
          onClick={() => run((chain) => chain.toggleUnderline().run())}
        >
          <Underline className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.marks.strike}
          active={state?.strike}
          disabled={disabled}
          onClick={() => run((chain) => chain.toggleStrike().run())}
        >
          <Strikethrough className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.marks.code}
          active={state?.code}
          disabled={disabled}
          onClick={() => run((chain) => chain.toggleCode().run())}
        >
          <Code className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
        <ToolbarButton
          label={copy.linkUrlLabel}
          active={state?.link}
          disabled={disabled}
          onClick={onLink}
        >
          <Link2 className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.removeLabel}
          disabled={disabled || !state?.link}
          onClick={() => run((chain) => chain.unsetLink().run())}
        >
          <Link2Off className="size-4" aria-hidden="true" />
        </ToolbarButton>
      </div>
      <div
        role="toolbar"
        aria-label={copy.blockTypes.heading}
        aria-orientation="horizontal"
        className={toolbarGroupClass}
      >
        <ToolbarButton
          label={copy.blockTypes.paragraph}
          active={state?.paragraph}
          disabled={disabled}
          onClick={() => run((chain) => chain.setParagraph().run())}
        >
          <Pilcrow className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={`${copy.blockTypes.heading} 2`}
          active={state?.heading2}
          disabled={disabled}
          onClick={() =>
            run((chain) => chain.toggleHeading({ level: 2 }).run())
          }
        >
          <Heading2 className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={`${copy.blockTypes.heading} 3`}
          active={state?.heading3}
          disabled={disabled}
          onClick={() =>
            run((chain) => chain.toggleHeading({ level: 3 }).run())
          }
        >
          <Heading3 className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.blockTypes.bulletList}
          active={state?.bulletList}
          disabled={disabled}
          onClick={() => run((chain) => chain.toggleBulletList().run())}
        >
          <List className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.blockTypes.orderedList}
          active={state?.orderedList}
          disabled={disabled}
          onClick={() => run((chain) => chain.toggleOrderedList().run())}
        >
          <ListOrdered className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.blockTypes.blockquote}
          active={state?.blockquote}
          disabled={disabled}
          onClick={() => run((chain) => chain.toggleBlockquote().run())}
        >
          <Quote className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.blockTypes.horizontalRule}
          disabled={disabled}
          onClick={() => run((chain) => chain.setHorizontalRule().run())}
        >
          <Minus className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
        <ToolbarButton
          label={copy.blockTypes.table}
          active={state?.table}
          disabled={disabled}
          onClick={() =>
            run((chain) =>
              chain
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run(),
            )
          }
        >
          <Table2 className="size-4" aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={copy.blockTypes.image}
          disabled={disabled}
          onClick={onImage}
        >
          <ImagePlus className="size-4" aria-hidden="true" />
        </ToolbarButton>
      </div>
      {state?.table ? (
        <div
          role="toolbar"
          aria-label={copy.blockTypes.table}
          aria-orientation="horizontal"
          className={toolbarGroupClass}
        >
          <ToolbarButton
            label={copy.tableActions.addRow}
            disabled={disabled}
            onClick={() => run((chain) => chain.addRowAfter().run())}
          >
            <Rows3 className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => run((chain) => chain.addColumnAfter().run())}
          >
            {copy.tableActions.addColumn}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => run((chain) => chain.deleteRow().run())}
          >
            {copy.tableActions.deleteRow}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => run((chain) => chain.deleteColumn().run())}
          >
            {copy.tableActions.deleteColumn}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => run((chain) => chain.deleteTable().run())}
          >
            {copy.tableActions.deleteTable}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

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
  surface = 'card',
}: RichTextEditorProps) {
  const flattened = surface === 'inline';
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  const labelId = `${fieldId}-label`;
  const descriptionId = description ? `${fieldId}-description` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy =
    [descriptionId, errorId].filter(Boolean).join(' ') || undefined;
  const uiCopy = getUiCopy(locale);
  const copy = uiCopy.patterns.richText;
  const onChangeRef = React.useRef(onChange);
  const resolveAssetUrlRef = React.useRef(resolveAssetUrl);
  React.useEffect(() => {
    onChangeRef.current = onChange;
    resolveAssetUrlRef.current = resolveAssetUrl;
  });
  const [initialDocument] = React.useState(() =>
    normalizeDocument(value, resolveAssetUrl),
  );
  const [activeTab, setActiveTab] = React.useState<'edit' | 'preview'>('edit');
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [linkInput, setLinkInput] = React.useState('');
  const [imageOpen, setImageOpen] = React.useState(false);
  const [imageAssetId, setImageAssetId] = React.useState('');
  const [imageAlt, setImageAlt] = React.useState('');
  const [imageTitle, setImageTitle] = React.useState('');
  const linkError =
    linkInput.trim().length > 0 && !isSafeHttpsHref(linkInput)
      ? copy.invalidHttpsError
      : null;
  const imageError =
    imageAssetId.trim().length > 0 && !UUID_PATTERN.test(imageAssetId.trim())
      ? copy.invalidAssetIdError
      : null;
  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: !disabled,
      extensions: [
        StarterKit.configure({
          codeBlock: false,
          heading: { levels: [2, 3] },
          link: {
            openOnClick: false,
            autolink: true,
            linkOnPaste: true,
            protocols: ['https'],
            defaultProtocol: 'https',
            isAllowedUri: (url) => isSafeHttpsHref(url),
            HTMLAttributes: {
              rel: 'noopener noreferrer',
              target: '_blank',
            },
          },
        }),
        ImageAsset,
        Table.configure({ resizable: false }),
        TableRow,
        TableHeader,
        TableCell,
      ],
      content: toEditorContent(initialDocument, resolveAssetUrl),
      editorProps: {
        attributes: {
          class: cn(
            'rich-text-prose min-h-40 rounded-md border border-input bg-card px-3 py-2 text-base focus:outline-none',
            disabled ? 'bg-muted text-muted-foreground' : '',
          ),
        },
      },
      onUpdate: ({ editor: current }) => {
        onChangeRef.current(toCanonicalDocument(current.getJSON()));
      },
    },
    [],
  );
  React.useEffect(() => {
    if (!editor) {
      return;
    }
    editor.setEditable(!disabled);
  }, [editor, disabled]);
  React.useEffect(() => {
    if (!editor) {
      return;
    }
    const dom = editor.view.dom;
    dom.setAttribute('aria-labelledby', labelId);
    if (describedBy) {
      dom.setAttribute('aria-describedby', describedBy);
    } else {
      dom.removeAttribute('aria-describedby');
    }
    if (error) {
      dom.setAttribute('aria-invalid', 'true');
    } else {
      dom.removeAttribute('aria-invalid');
    }
  }, [editor, labelId, describedBy, error]);
  React.useEffect(() => {
    if (!editor) {
      return;
    }
    const normalized = normalizeDocument(value, resolveAssetUrlRef.current);
    const current = toCanonicalDocument(editor.getJSON() as JSONContent);
    if (JSON.stringify(current) !== JSON.stringify(normalized)) {
      editor.commands.setContent(
        toEditorContent(normalized, resolveAssetUrlRef.current),
        { emitUpdate: false },
      );
    }
  }, [editor, value]);
  const openLinkDialog = () => {
    if (!editor) {
      return;
    }
    const href = editor.getAttributes('link').href;
    setLinkInput(typeof href === 'string' ? href : '');
    setLinkOpen(true);
  };
  const applyLink = () => {
    if (!editor || !isSafeHttpsHref(linkInput)) {
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: linkInput.trim() })
      .run();
    setLinkOpen(false);
  };
  const openImageDialog = () => {
    setImageAssetId(
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : '00000000-0000-4000-8000-000000000000',
    );
    setImageAlt('');
    setImageTitle('');
    setImageOpen(true);
  };
  const insertImage = () => {
    if (!editor || imageError) {
      return;
    }
    const assetId = imageAssetId.trim();
    const resolved = assetId ? resolveAssetUrlRef.current?.(assetId) : null;
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'image',
        attrs: {
          assetId,
          src: resolved && resolved.length > 0 ? resolved : TRANSPARENT_IMAGE,
          alt: imageAlt.trim() || null,
          title: imageTitle.trim() || null,
        },
      })
      .run();
    setImageOpen(false);
  };
  const focusEditor = () => {
    if (disabled) {
      return;
    }
    setActiveTab('edit');
    window.requestAnimationFrame(() => {
      editor?.commands.focus();
    });
  };
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label
        id={labelId}
        className={disabled ? undefined : 'cursor-pointer'}
        required={required}
        requiredText={uiCopy.actions.requiredIndicator}
        onClick={focusEditor}
      >
        {label}
      </Label>
      <>
        <div
          className={cn(
            'space-y-3',
            flattened ? undefined : 'rounded-lg border bg-card p-3 sm:p-4',
            flattened
              ? undefined
              : error
                ? 'border-destructive'
                : 'border-input',
          )}
        >
          <div
            role="group"
            aria-label={label}
            className="flex flex-wrap items-center gap-1 rounded-md bg-muted p-1"
          >
            <Button
              type="button"
              size="sm"
              variant={activeTab === 'edit' ? 'secondary' : 'ghost'}
              aria-pressed={activeTab === 'edit'}
              onClick={() => setActiveTab('edit')}
            >
              {copy.editTab}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={activeTab === 'preview' ? 'secondary' : 'ghost'}
              aria-pressed={activeTab === 'preview'}
              onClick={() => setActiveTab('preview')}
            >
              {copy.previewTab}
            </Button>
          </div>
          <div hidden={activeTab !== 'edit'} className="space-y-2">
            {editor ? (
              <>
                <EditorToolbar
                  editor={editor}
                  disabled={disabled}
                  locale={locale}
                  flattened={flattened}
                  onLink={openLinkDialog}
                  onImage={openImageDialog}
                />
                <EditorContent
                  editor={editor}
                  className="rounded-md focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring"
                />
              </>
            ) : null}
          </div>
          <div hidden={activeTab !== 'preview'}>
            <RichTextContent
              document={value}
              locale={locale}
              resolveAssetUrl={resolveAssetUrl ?? undefined}
              className="mx-auto"
            />
          </div>
        </div>
        <Dialog
          open={linkOpen}
          onOpenChange={setLinkOpen}
          title={copy.linkUrlLabel}
          closeLabel={copy.cancelLabel}
          closeOnBackdropClick={false}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setLinkOpen(false)}
              >
                {copy.cancelLabel}
              </Button>
              <Button
                type="button"
                disabled={!isSafeHttpsHref(linkInput)}
                onClick={applyLink}
              >
                {copy.applyLabel}
              </Button>
            </div>
          }
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${fieldId}-link`}>{copy.linkUrlLabel}</Label>
            <Input
              id={`${fieldId}-link`}
              value={linkInput}
              inputMode="url"
              placeholder={copy.linkUrlPlaceholder}
              aria-invalid={linkError ? true : undefined}
              aria-describedby={linkError ? `${fieldId}-link-error` : undefined}
              onChange={(event) => setLinkInput(event.target.value)}
            />
            {linkError ? (
              <p
                id={`${fieldId}-link-error`}
                role="alert"
                className="text-sm text-destructive"
              >
                {linkError}
              </p>
            ) : null}
          </div>
        </Dialog>
        <Dialog
          open={imageOpen}
          onOpenChange={setImageOpen}
          title={copy.blockTypes.image}
          closeLabel={copy.cancelLabel}
          closeOnBackdropClick={false}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setImageOpen(false)}
              >
                {copy.cancelLabel}
              </Button>
              <Button
                type="button"
                disabled={Boolean(imageError) || imageAlt.trim().length === 0}
                onClick={insertImage}
              >
                {copy.insertLabel}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${fieldId}-image-asset`}>
                {copy.imageAssetLabel}
              </Label>
              <Input
                id={`${fieldId}-image-asset`}
                value={imageAssetId}
                aria-invalid={imageError ? true : undefined}
                aria-describedby={
                  imageError ? `${fieldId}-image-error` : undefined
                }
                onChange={(event) => setImageAssetId(event.target.value)}
              />
              {imageError ? (
                <p
                  id={`${fieldId}-image-error`}
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {imageError}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label
                htmlFor={`${fieldId}-image-alt`}
                required
                requiredText={uiCopy.actions.requiredIndicator}
              >
                {copy.imageAltLabel}
              </Label>
              <Input
                id={`${fieldId}-image-alt`}
                value={imageAlt}
                aria-required="true"
                onChange={(event) => setImageAlt(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${fieldId}-image-title`}>
                {copy.imageTitleLabel}
              </Label>
              <Input
                id={`${fieldId}-image-title`}
                value={imageTitle}
                onChange={(event) => setImageTitle(event.target.value)}
              />
            </div>
          </div>
        </Dialog>
      </>
      {description ? (
        <p
          id={descriptionId}
          className="text-xs leading-relaxed text-muted-foreground"
        >
          {description}
        </p>
      ) : null}
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="flex items-start gap-1.5 text-sm font-medium text-destructive-subtle-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
