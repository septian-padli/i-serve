import type { SignInMethods } from '@/contracts/dto/sign-in-methods';
import {
  ApiProblemError,
  requestJson,
} from '@/features/learning-content/api-client';

export { ApiProblemError };

const BASE_PATH = '/api/v1/account/sign-in-methods';

export interface SignInRedirect {
  url: string;
}

/**
 * Thin fetch client for the account sign-in methods endpoints.
 *
 * Errors surface as `ApiProblemError` (RFC 9457 `Problem`), so callers can map
 * `code` / `status` to localized copy instead of showing raw server messages.
 */
export const signInMethodsClient = {
  async get(): Promise<SignInMethods> {
    const { data } = await requestJson<SignInMethods>(BASE_PATH);
    return data;
  },

  async linkGoogle(password?: string): Promise<SignInRedirect> {
    const { data } = await requestJson<SignInRedirect>(
      `${BASE_PATH}/google/link`,
      {
        method: 'POST',
        body: JSON.stringify(password ? { password } : {}),
      },
    );
    return data;
  },

  async disconnectGoogle(password?: string): Promise<SignInMethods> {
    const { data } = await requestJson<SignInMethods>(
      `${BASE_PATH}/google/disconnect`,
      {
        method: 'POST',
        body: JSON.stringify(password ? { password } : {}),
      },
    );
    return data;
  },

  async setPassword(input: {
    newPassword: string;
    confirmPassword: string;
  }): Promise<SignInMethods> {
    const { data } = await requestJson<SignInMethods>(`${BASE_PATH}/password`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data;
  },

  async reauthGoogle(locale: 'en' | 'id'): Promise<SignInRedirect> {
    const { data } = await requestJson<SignInRedirect>(
      `${BASE_PATH}/reauth/google`,
      {
        method: 'POST',
        body: JSON.stringify({ locale }),
      },
    );
    return data;
  },
};
