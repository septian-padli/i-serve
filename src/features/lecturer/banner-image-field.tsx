'use client';

import * as React from 'react';
import { useDropzone, type FileRejection } from 'react-dropzone';
import ReactCrop, {
  convertToPixelCrop,
  type PercentCrop,
} from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import {
  Crop,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import type { BannerImageDraft } from '@/features/dashboard/types';
import { ConfirmDialog } from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import type { BannerManagementCopy } from './banner-copy';
import {
  BANNER_ASPECT_RATIO,
  BANNER_MAX_FILE_BYTES,
  createCentered4x1PercentCrop,
  loadImageElement,
  readFileAsDataUrl,
  renderCroppedBannerBlob,
} from './banner-helpers';

export interface BannerImageFieldProps {
  id: string;
  image?: BannerImageDraft;
  copy: BannerManagementCopy['imageField'];
  closeLabel: string;
  locale?: UiLocale;
  onUpload: (blob: Blob, fileName?: string) => Promise<void>;
  onRemoveImage: () => Promise<void>;
}

function toFriendlyError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export function BannerImageField({
  id,
  image,
  copy,
  closeLabel,
  locale = 'en',
  onUpload,
  onRemoveImage,
}: BannerImageFieldProps) {
  const [cropDialogOpen, setCropDialogOpen] = React.useState(false);
  const [removeDialogOpen, setRemoveDialogOpen] = React.useState(false);
  const [cropSourceUrl, setCropSourceUrl] = React.useState<string | null>(null);
  const [cropFileName, setCropFileName] = React.useState<string | undefined>(
    undefined,
  );
  const [percentCrop, setPercentCrop] = React.useState<PercentCrop>();
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const previewUrlRef = React.useRef<string | null>(null);
  const cropImgRef = React.useRef<HTMLImageElement | null>(null);

  const busy = uploading || removing;

  React.useEffect(
    () => () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    },
    [],
  );

  const setPreview = React.useCallback((url: string | null) => {
    if (previewUrlRef.current && previewUrlRef.current !== url) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }, []);

  const openCropDialog = React.useCallback(
    (sourceUrl: string, fileName?: string) => {
      setCropSourceUrl(sourceUrl);
      setCropFileName(fileName);
      setPercentCrop(undefined);
      setCropDialogOpen(true);
    },
    [],
  );

  const handleDropAccepted = React.useCallback(
    async (acceptedFiles: File[]) => {
      const file = acceptedFiles[0];
      if (!file) {
        return;
      }
      try {
        const sourceUrl = await readFileAsDataUrl(file);
        openCropDialog(sourceUrl, file.name);
      } catch {
        toast.error(copy.errorLoadFailed);
      }
    },
    [copy.errorLoadFailed, openCropDialog],
  );

  const handleDropRejected = React.useCallback(
    (rejections: FileRejection[]) => {
      const firstError = rejections[0]?.errors[0];
      if (!firstError) {
        toast.error(copy.errorInvalidType);
        return;
      }
      if (firstError.code === 'file-too-large') {
        toast.error(copy.errorTooLarge);
        return;
      }
      toast.error(copy.errorInvalidType);
    },
    [copy.errorInvalidType, copy.errorTooLarge],
  );

  const {
    getRootProps,
    getInputProps,
    isDragActive,
    isDragReject,
    open: openFilePicker,
  } = useDropzone({
    accept: {
      'image/webp': ['.webp'],
      'image/png': ['.png'],
      'image/jpeg': ['.jpg', '.jpeg'],
    },
    maxFiles: 1,
    maxSize: BANNER_MAX_FILE_BYTES,
    noDragEventsBubbling: true,
    disabled: busy,
    onDropAccepted: (files) => {
      void handleDropAccepted(files);
    },
    onDropRejected: handleDropRejected,
  });

  const handleCropImageLoad = (
    event: React.SyntheticEvent<HTMLImageElement>,
  ) => {
    const img = event.currentTarget;
    cropImgRef.current = img;
    setPercentCrop(
      createCentered4x1PercentCrop(img.naturalWidth, img.naturalHeight),
    );
  };

  const handleResetCenter = () => {
    const img = cropImgRef.current;
    if (!img) {
      return;
    }
    setPercentCrop(
      createCentered4x1PercentCrop(img.naturalWidth, img.naturalHeight),
    );
  };

  const handleApplyCrop = async () => {
    if (!cropSourceUrl || !percentCrop || busy) {
      setCropDialogOpen(false);
      return;
    }

    try {
      const img = cropImgRef.current ?? (await loadImageElement(cropSourceUrl));
      const pixelCrop = convertToPixelCrop(
        percentCrop,
        img.naturalWidth,
        img.naturalHeight,
      );
      const blob = await renderCroppedBannerBlob(img, pixelCrop);

      setCropDialogOpen(false);
      setPreview(URL.createObjectURL(blob));
      setUploading(true);
      await onUpload(blob, cropFileName ?? image?.fileName);
    } catch (error) {
      toast.error(toFriendlyError(error, copy.errorUploadFailed));
    } finally {
      setPreview(null);
      setUploading(false);
    }
  };

  const handleRemoveImage = async () => {
    if (busy) {
      return;
    }
    setRemoving(true);
    try {
      await onRemoveImage();
    } catch (error) {
      toast.error(toFriendlyError(error, copy.errorRemoveFailed));
    } finally {
      setRemoving(false);
    }
  };

  const rootProps = getRootProps({
    className: cn(
      'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-dashed px-4 py-6 text-center transition-colors duration-150',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      isDragReject
        ? 'border-destructive bg-destructive-subtle/60'
        : isDragActive
          ? 'border-primary bg-accent/70'
          : 'border-input bg-muted/40 hover:border-primary/60 hover:bg-muted/70',
    ),
  });

  const displaySrc = previewUrl ?? image?.src;

  return (
    <div className="space-y-3">
      <div className="space-y-0.5">
        <Label
          htmlFor={`${id}-dropzone-input`}
          className="text-base font-semibold leading-snug"
        >
          {copy.label}
        </Label>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {copy.helperText}
        </p>
      </div>

      {displaySrc ? (
        <div className="space-y-3">
          {/* Keep the dropzone input mounted so "Replace image" can open the picker. */}
          <input {...getInputProps({ id: `${id}-dropzone-input` })} />

          <div className="relative aspect-[4/1] w-full overflow-hidden rounded-[var(--radius-sm)] border border-border bg-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={displaySrc}
              alt={image?.alt ?? ''}
              className="size-full object-cover"
            />
            {uploading ? (
              <div
                role="status"
                aria-live="polite"
                className="absolute inset-0 flex items-center justify-center gap-2 bg-background/70 text-sm font-medium text-foreground"
              >
                <Loader2
                  className="size-4 animate-spin text-primary motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>{copy.uploadingLabel}</span>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2">
              {image ? (
                <Badge variant="neutral" size="sm" className="shrink-0">
                  {copy.croppedBadge(image.width, image.height)}
                </Badge>
              ) : null}
              {image?.fileName ? (
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {image.fileName}
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:ml-auto sm:flex sm:flex-wrap sm:items-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-center px-2.5 sm:w-auto sm:px-3.5"
                disabled={busy || !image}
                onClick={() =>
                  openCropDialog(
                    image?.originalSrc ?? image?.src ?? '',
                    image?.fileName,
                  )
                }
              >
                <Crop className="size-3.5" aria-hidden="true" />
                <span>{copy.adjustCropAction}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-center px-2.5 sm:w-auto sm:px-3.5"
                disabled={busy}
                onClick={openFilePicker}
              >
                <Upload className="size-3.5" aria-hidden="true" />
                <span>{copy.replaceAction}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="col-span-full w-full justify-center text-destructive-subtle-foreground hover:bg-destructive-subtle hover:text-destructive-subtle-foreground sm:w-auto"
                disabled={busy}
                onClick={() => setRemoveDialogOpen(true)}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span>{copy.removeImageAction}</span>
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div {...rootProps}>
          <input {...getInputProps({ id: `${id}-dropzone-input` })} />
          <div className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <ImageIcon className="size-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-foreground">
            {isDragActive ? copy.dropzoneActive : copy.dropzoneIdle}
          </p>
          <p className="text-xs text-muted-foreground">{copy.dropzoneHint}</p>
        </div>
      )}

      <Dialog
        open={cropDialogOpen}
        onOpenChange={setCropDialogOpen}
        title={copy.cropDialogTitle}
        description={copy.cropDialogDescription}
        closeLabel={closeLabel}
        maxWidthClassName="max-w-3xl"
        closeOnBackdropClick={!busy}
        closeOnEscape={!busy}
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full justify-center sm:w-auto"
              disabled={busy}
              onClick={handleResetCenter}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>{copy.resetCenterAction}</span>
            </Button>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-center sm:w-auto"
                disabled={busy}
                onClick={() => setCropDialogOpen(false)}
              >
                {copy.cancelCropAction}
              </Button>
              <Button
                type="button"
                size="sm"
                className="w-full justify-center sm:w-auto"
                disabled={busy}
                onClick={() => {
                  void handleApplyCrop();
                }}
              >
                <Crop className="size-3.5" aria-hidden="true" />
                <span>{copy.applyCropAction}</span>
              </Button>
            </div>
          </div>
        }
      >
        {cropSourceUrl ? (
          <div className="flex justify-center overflow-hidden rounded-[var(--radius-md)] border border-border bg-muted/40 p-2">
            <ReactCrop
              crop={percentCrop}
              aspect={BANNER_ASPECT_RATIO}
              keepSelection
              ruleOfThirds
              onChange={(_, nextPercentCrop) => setPercentCrop(nextPercentCrop)}
              ariaLabels={{
                cropArea: copy.cropAreaAriaLabel,
                nwDragHandle: copy.cropAreaAriaLabel,
                nDragHandle: copy.cropAreaAriaLabel,
                neDragHandle: copy.cropAreaAriaLabel,
                eDragHandle: copy.cropAreaAriaLabel,
                seDragHandle: copy.cropAreaAriaLabel,
                sDragHandle: copy.cropAreaAriaLabel,
                swDragHandle: copy.cropAreaAriaLabel,
                wDragHandle: copy.cropAreaAriaLabel,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={cropSourceUrl}
                alt=""
                onLoad={handleCropImageLoad}
                className="max-h-[55dvh] w-auto object-contain"
              />
            </ReactCrop>
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog
        open={removeDialogOpen}
        onOpenChange={(open) => {
          if (!removing) {
            setRemoveDialogOpen(open);
          }
        }}
        title={copy.removeDialogTitle}
        description={copy.removeDialogDescription}
        confirmLabel={copy.removeConfirmAction}
        variant="destructive"
        loading={removing}
        locale={locale}
        onConfirm={async () => {
          await handleRemoveImage();
          setRemoveDialogOpen(false);
        }}
      />
    </div>
  );
}
