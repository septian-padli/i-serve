import { handleAuthRequest } from '@/infrastructure/auth/http';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return handleAuthRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleAuthRequest(request);
}
