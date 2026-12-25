/**
 * Test environments always run offline. Ambient provider credentials from a
 * developer shell or private .env file must never activate live AI calls.
 */
process.env.AI_PROVIDER_MODE = 'mock';
process.env.AI_LIVE_MODE = 'mock';
process.env.AI_EVALUATOR_MODE = 'mock';
process.env.AI_SPEECH_MODE = 'mock';
process.env.AI_TTS_MODE = 'mock';
for (const key of [
  'GEMINI_API_KEY',
  'GEMINI_LIVE_MODEL',
  'GEMINI_EVALUATOR_MODEL',
  'GEMINI_TTS_MODEL',
  'AZURE_SPEECH_KEY',
  'AZURE_SPEECH_REGION',
  'AZURE_SPEECH_ENDPOINT',
  'ISE_MOCK_LIVE_SCRIPT_JSON',
]) {
  delete process.env[key];
}
