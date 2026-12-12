import { z } from 'zod';
import type { UiLocale } from '@/lib/ui/types';
import { getAuthCopy } from './auth-copy';

/**
 * Matches Better Auth emailAndPassword defaults (minPasswordLength: 8, maxPasswordLength: 128)
 * without introducing unsupported complexity rules.
 */
export const BETTER_AUTH_MIN_PASSWORD_LENGTH = 8;
export const BETTER_AUTH_MAX_PASSWORD_LENGTH = 128;

export function createLoginSchema(locale: UiLocale) {
  const copy = getAuthCopy(locale);

  return z.object({
    email: z
      .string()
      .trim()
      .min(1, copy.validation.emailRequired)
      .email(copy.validation.emailInvalid),
    password: z.string().min(1, copy.validation.passwordRequired),
  });
}

export function createRegisterSchema(locale: UiLocale) {
  const copy = getAuthCopy(locale);

  return z.object({
    name: z
      .string()
      .trim()
      .min(1, copy.validation.nameRequired)
      .max(120, copy.validation.nameTooLong),
    email: z
      .string()
      .trim()
      .min(1, copy.validation.emailRequired)
      .email(copy.validation.emailInvalid),
    password: z
      .string()
      .min(BETTER_AUTH_MIN_PASSWORD_LENGTH, copy.validation.passwordMinLength)
      .max(BETTER_AUTH_MAX_PASSWORD_LENGTH, copy.validation.passwordMaxLength),
  });
}

/** Recovery request form: validates the email locally; nothing is sent. */
export function createRecoverySchema(locale: UiLocale) {
  const copy = getAuthCopy(locale);

  return z.object({
    email: z
      .string()
      .trim()
      .min(1, copy.validation.emailRequired)
      .email(copy.validation.emailInvalid),
  });
}

/** Reset preview form: validation only; no token is consumed or password set. */
export function createResetPreviewSchema(locale: UiLocale) {
  const copy = getAuthCopy(locale);

  return z
    .object({
      password: z
        .string()
        .min(BETTER_AUTH_MIN_PASSWORD_LENGTH, copy.validation.passwordMinLength)
        .max(
          BETTER_AUTH_MAX_PASSWORD_LENGTH,
          copy.validation.passwordMaxLength,
        ),
      confirmPassword: z
        .string()
        .min(1, copy.validation.confirmPasswordRequired),
    })
    .refine((values) => values.password === values.confirmPassword, {
      path: ['confirmPassword'],
      message: copy.validation.passwordMismatch,
    });
}

/** Invitation-only Lecturer registration: name and password confirmation. */
export function createLecturerInvitationSchema(locale: UiLocale) {
  const copy = getAuthCopy(locale);

  return z
    .object({
      name: z
        .string()
        .trim()
        .min(1, copy.validation.nameRequired)
        .max(120, copy.validation.nameTooLong),
      password: z
        .string()
        .min(BETTER_AUTH_MIN_PASSWORD_LENGTH, copy.validation.passwordMinLength)
        .max(
          BETTER_AUTH_MAX_PASSWORD_LENGTH,
          copy.validation.passwordMaxLength,
        ),
      confirmPassword: z
        .string()
        .min(1, copy.validation.confirmPasswordRequired),
    })
    .refine((values) => values.password === values.confirmPassword, {
      path: ['confirmPassword'],
      message: copy.validation.passwordMismatch,
    });
}

export interface RecoveryFormValues {
  email: string;
}

export interface ResetPreviewFormValues {
  password: string;
  confirmPassword: string;
}
