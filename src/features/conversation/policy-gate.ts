import type { ProblemCode } from '../../contracts/dto';
import type { ProblemStatus } from '../../infrastructure/auth/problem';

export interface DomainFailure {
  status: ProblemStatus;
  code: ProblemCode;
  detail: string;
  issues?: Array<{ path: string; code: string; message: string }>;
  headers?: Record<string, string>;
}
