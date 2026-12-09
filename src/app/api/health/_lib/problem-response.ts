import { NextResponse } from 'next/server';
import { problemSchema, type ProblemCode } from '@/contracts/dto/problem';

interface ProblemResponseInput {
  status: number;
  code: ProblemCode;
  title: string;
  detail?: string;
  requestId: string;
}

/** Serializes an RFC 9457 problem without leaking dependency or topology detail. */
export function problemResponse({
  status,
  code,
  title,
  detail,
  requestId,
}: ProblemResponseInput): NextResponse {
  const problem = problemSchema.parse({
    type: 'urn:iserve:problem:technical-failure',
    title,
    status,
    code,
    ...(detail ? { detail } : {}),
    requestId,
  });

  return NextResponse.json(problem, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/problem+json',
      'X-Request-Id': requestId,
    },
  });
}
