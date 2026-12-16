import { z } from 'zod';
import { uriReference } from '../formats';

/** Canonical source: urn:iserve:contract:1:Problem (docs/contracts/common/Problem.schema.json). */
export const PROBLEM_SOURCE_ID = 'urn:iserve:contract:1:Problem';

export const problemCodeSchema = z.enum([
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'PERMISSION_DENIED',
  'RESOURCE_NOT_FOUND',
  'ACCOUNT_INACTIVE',
  'EMAIL_NOT_VERIFIED',
  'CONTENT_NOT_AVAILABLE',
  'CONVERSATION_PREREQUISITE_REQUIRED',
  'INVALID_TRANSITION',
  'STALE_VERSION',
  'PRECONDITION_REQUIRED',
  'IDEMPOTENCY_CONFLICT',
  'SLUG_CONFLICT',
  'CONTENT_REFERENCED',
  'READINESS_FAILED',
  'ACADEMIC_POLICY_REQUIRED',
  'PRIVACY_APPROVAL_REQUIRED',
  'INVITATION_INVALID',
  'ASSET_NOT_READY',
  'MEDIA_NOT_SUPPORTED',
  'PAYLOAD_TOO_LARGE',
  'EVIDENCE_EXPIRED',
  'RETRY_NOT_ALLOWED',
  'ASSESSMENT_NOT_READY',
  'STATISTICS_NOT_READY',
  'RATE_LIMITED',
  'PROVIDER_UNAVAILABLE',
  'TECHNICAL_FAILURE',
  'INTERNAL_ERROR',
  'EXPORT_POLICY_REQUIRED',
  'CURSOR_INVALID',
]);

export const problemIssueSchema = z.strictObject({
  path: z.string().min(1),
  code: z.string().min(1),
  message: z.string().min(1),
});

export const problemSchema = z.strictObject({
  type: uriReference(),
  title: z.string().min(1),
  status: z.number().int().min(400).max(599),
  code: problemCodeSchema,
  detail: z.string().min(1).optional(),
  instance: uriReference().optional(),
  requestId: z.string().min(1),
  issues: z.array(problemIssueSchema).optional(),
});

export type Problem = z.infer<typeof problemSchema>;
export type ProblemCode = z.infer<typeof problemCodeSchema>;
