import { handleLecturerXlsxBulkRequest } from '@/features/results/lecturer-xlsx-http';
import { renderLecturerXlsxWorkbook } from '@/features/results/lecturer-xlsx-workbook';

export const dynamic = 'force-dynamic';

/** Export the authorized synthetic QA cohort as a six-sheet XLSX workbook. */
export async function GET(request: Request): Promise<Response> {
  return handleLecturerXlsxBulkRequest(request, {
    renderer: renderLecturerXlsxWorkbook,
  });
}
