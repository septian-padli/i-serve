import * as React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { Label } from './label';

export interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  requiredText?: string;
  description?: string;
  error?: string | null;
  className?: string;
  children: (fieldProps: {
    id: string;
    'aria-describedby'?: string;
    'aria-invalid'?: true;
    required?: boolean;
  }) => React.ReactNode;
}

export function FormField({
  id,
  label,
  required = false,
  requiredText,
  description,
  error,
  className,
  children,
}: FormFieldProps) {
  const descriptionId = description ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy =
    [descriptionId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Label htmlFor={id} required={required} requiredText={requiredText}>
        {label}
      </Label>
      {children({
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        required: required || undefined,
      })}
      {description ? (
        <p
          id={descriptionId}
          className="text-sm leading-relaxed text-muted-foreground"
        >
          {description}
        </p>
      ) : null}
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="flex items-start gap-1.5 text-sm font-medium leading-relaxed text-destructive-subtle-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
