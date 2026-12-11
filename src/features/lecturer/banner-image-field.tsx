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
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { BannerImageDraft } from '@/features/dashboard/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import type { BannerManagementCopy } from './banner-copy';
import {
  autoCrop4x1FromSource,
  BANNER_ASPECT_RATIO,
  BANNER_MAX_FILE_BYTES,
  BANNER_OUTPUT_HEIGHT,
  BANNER_OUTPUT_WIDTH,
  createCentered4x1PercentCrop,
  loadImageElement,
  readFileAsDataUrl,
  renderCroppedBannerDataUrl,
} from './banner-helpers';

export interface BannerImageFieldProps {
  id: string;
  image?: BannerImageDraft;
  copy: BannerManagementCopy['imageField'];
  closeLabel: string;
  onChange: (nextImage: BannerImageDraft | undefined) => void;
}

export function BannerImageField({
  id,
  image,
  copy,
  closeLabel,
  onChange,
}: BannerImageFieldProps) {
  const [dropError, setDropError] = React.useState<string | null>(null);
  const [cropDialogOpen, setCropDialogOpen] = React.useState(false);
  const [cropSourceUrl, setCropSourceUrl] = React.useState<string | null>(null);
  const [cropFileName, setCropFileName] = React.useState<string | undefined>(
    undefined,
  );
  const [percentCrop, setPercentCrop] = React.useState<PercentCrop>();
  const cropImgRef = React.useRef<HTMLImageElement | null>(null);

  const openCropDialog = React.useCallback(
    (sourceUrl: string, fileName?: string) => {
      setCropSourceUrl(sourceUrl);
      setCropFileName(fileName);
      setPercentCrop(undefined);
      setCropDialogOpen(true);
    },
    [],
  );

  const currentAlt = image?.alt ?? '';

  const handleDropAccepted = React.useCallback(
    async (acceptedFiles: File[]) => {
      const file = acceptedFiles[0];
      if (!file) {
        return;
      }
      setDropError(null);
      try {
        const originalSrc = await readFileAsDataUrl(file);
        const croppedSrc = await autoCrop4x1FromSource(originalSrc);
        onChange({
          src: croppedSrc,
          originalSrc,
          fileName: file.name,
          alt: currentAlt,
          width: BANNER_OUTPUT_WIDTH,
          height: BANNER_OUTPUT_HEIGHT,
        });
        openCropDialog(originalSrc, file.name);
      } catch {
        setDropError(copy.errorLoadFailed);
      }
    },
    [copy.errorLoadFailed, currentAlt, onChange, openCropDialog],
  );

  const handleDropRejected = React.useCallback(
    (rejections: FileRejection[]) => {
      const firstError = rejections[0]?.errors[0];
      if (!firstError) {
        setDropError(copy.errorInvalidType);
        return;
      }
      if (firstError.code === 'file-too-large') {
        setDropError(copy.errorTooLarge);
        return;
      }
      setDropError(copy.errorInvalidType);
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
    if (!cropSourceUrl || !percentCrop) {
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
      const croppedSrc = renderCroppedBannerDataUrl(img, pixelCrop);

      onChange({
        src: croppedSrc,
        originalSrc: cropSourceUrl,
        fileName: cropFileName ?? image?.fileName,
        alt: image?.alt ?? '',
        width: BANNER_OUTPUT_WIDTH,
        height: BANNER_OUTPUT_HEIGHT,
      });
      setCropDialogOpen(false);
    } catch {
      setDropError(copy.errorLoadFailed);
      setCropDialogOpen(false);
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

      {image ? (
        <div className="space-y-3 rounded-[var(--radius-md)] border border-border bg-muted/30 p-3">
          {/* Keep the dropzone input mounted so "Replace image" can open the picker. */}
          <input {...getInputProps({ id: `${id}-dropzone-input` })} />

          <div className="relative aspect-[4/1] w-full overflow-hidden rounded-[var(--radius-sm)] border border-border bg-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={image.src}
              alt={image.alt}
              className="size-full object-cover"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Badge variant="neutral" size="sm">
                {copy.croppedBadge(image.width, image.height)}
              </Badge>
              {image.fileName ? (
                <span className="truncate text-xs text-muted-foreground">
                  {image.fileName}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  openCropDialog(image.originalSrc ?? image.src, image.fileName)
                }
              >
                <Crop className="size-3.5" aria-hidden="true" />
                <span>{copy.adjustCropAction}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openFilePicker}
              >
                <Upload className="size-3.5" aria-hidden="true" />
                <span>{copy.replaceAction}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDropError(null);
                  onChange(undefined);
                }}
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

      {dropError ? (
        <p
          role="alert"
          className="text-xs font-medium text-destructive-subtle-foreground"
        >
          {dropError}
        </p>
      ) : null}

      <Dialog
        open={cropDialogOpen}
        onOpenChange={setCropDialogOpen}
        title={copy.cropDialogTitle}
        description={copy.cropDialogDescription}
        closeLabel={closeLabel}
        maxWidthClassName="max-w-3xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetCenter}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>{copy.resetCenterAction}</span>
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCropDialogOpen(false)}
              >
                {copy.cancelCropAction}
              </Button>
              <Button
                type="button"
                size="sm"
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
    </div>
  );
}
