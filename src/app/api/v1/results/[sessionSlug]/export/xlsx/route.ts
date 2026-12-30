import { handleLecturerXlsxDetailRequest } from '@/features/results/lecturer-xlsx-http';
import { renderLecturerXlsxWorkbook } from '@/features/results/lecturer-xlsx-workbook';

export const dynamic = 'force-dynamic';

/** Export one authorized synthetic QA session as a detail XLSX workbook. */
export async function GET(
  request: Request,
  context: { params: Promise<{ sessionSlug: string }> },
): Promise<Response> {
  const { sessionSlug } = await context.params;
  return handleLecturerXlsxDetailRequest(request, sessionSlug, {
    renderer: renderLecturerXlsxWorkbook,
  });
}
