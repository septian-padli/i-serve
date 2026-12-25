import {
  evaluateAiSessionAccess,
  resolveAiAccessPolicy,
  type AiAccessDecision,
  type AiAccessPolicyEnvironment,
} from './ai-access-policy';

/**
 * Resolves the server-owned AI access policy and evaluates one authenticated
 * profile. Route handlers call this with the server-loaded profile; no client
 * flag, email pattern, model choice or lesson identity participates.
 */
export function authorizeAiAccess(
  environment: AiAccessPolicyEnvironment,
  profile: { slug: string; status: string },
): AiAccessDecision {
  return evaluateAiSessionAccess(profile, resolveAiAccessPolicy(environment));
}
