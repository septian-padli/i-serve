/**
 * Server startup checks for the web process. Realtime and worker already call
 * `getAiAdapters()` before reporting ready; this hook gives the web process the
 * same fail-closed provider validation so an invalid provider matrix (missing
 * real credentials or a synthetic capability in a client profile) never serves
 * traffic.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'edge') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  // Platform-specific dynamic import: Next evaluates this module for both the
  // Node.js and Edge runtimes, and only Node loads server adapters.
  const { getAiAdapters } = await import('./infrastructure/ai/runtime');
  getAiAdapters();
}
