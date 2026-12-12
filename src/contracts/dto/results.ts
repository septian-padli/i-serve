import { z } from 'zod';
import { resultDetailSchema } from './assessment';
import { offsetMetaSchema } from './learning';
import { userSlugSchema } from './profile';
import { sessionSummarySchema } from './session';

/** Canonical source: urn:iserve:contract:1:LecturerResultSummary (docs/contracts/schemas/assessment/LecturerResultSummary.schema.json). */
export const LECTURER_RESULT_SUMMARY_SOURCE_ID =
  'urn:iserve:contract:1:LecturerResultSummary';

export const lecturerResultSummarySchema = z.strictObject({
  studentSlug: userSlugSchema,
  studentName: z.string().min(1),
  session: sessionSummarySchema,
});

/** Canonical source: urn:iserve:contract:1:LecturerResultDetail (docs/contracts/schemas/assessment/LecturerResultDetail.schema.json). */
export const LECTURER_RESULT_DETAIL_SOURCE_ID =
  'urn:iserve:contract:1:LecturerResultDetail';

export const lecturerResultDetailSchema = z.strictObject({
  studentSlug: userSlugSchema,
  studentName: z.string().min(1),
  result: resultDetailSchema,
});

/** Canonical source: urn:iserve:contract:1:ResultPage (docs/contracts/schemas/assessment/ResultPage.schema.json). */
export const RESULT_PAGE_SOURCE_ID = 'urn:iserve:contract:1:ResultPage';

export const resultPageSchema = z.strictObject({
  items: z.array(lecturerResultSummarySchema),
  pagination: offsetMetaSchema,
});

export type LecturerResultSummary = z.infer<typeof lecturerResultSummarySchema>;
export type LecturerResultDetail = z.infer<typeof lecturerResultDetailSchema>;
export type ResultPage = z.infer<typeof resultPageSchema>;
