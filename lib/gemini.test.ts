import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FALLBACK_GEMINI_MODEL,
  PRIMARY_GEMINI_MODEL,
  classifyGeminiError,
  runGeminiWithRetry,
} from './gemini';

test('classifyGeminiError parses 429 RESOURCE_EXHAUSTED ApiError JSON into clean actionable 429 response', () => {
  const rawError = new Error(
    '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details.","status":"RESOURCE_EXHAUSTED"}}'
  );
  const classified = classifyGeminiError(rawError);
  assert.equal(classified.status, 429);
  assert.equal(classified.code, 'RESOURCE_EXHAUSTED');
  assert.equal(classified.retryable, true);
  assert.match(classified.message, /Settings > Secrets/);
});

test('classifyGeminiError detects PERMISSION_DENIED and missing key as non-retryable', () => {
  const denied = classifyGeminiError(
    new Error('{"error":{"code":403,"message":"API_KEY_INVALID","status":"PERMISSION_DENIED"}}')
  );
  assert.equal(denied.status, 403);
  assert.equal(denied.retryable, false);

  const missing = classifyGeminiError(new Error('GEMINI_API_KEY is not configured on the server.'));
  assert.equal(missing.status, 503);
  assert.equal(missing.code, 'API_KEY_MISSING');
  assert.equal(missing.retryable, false);
});

test('runGeminiWithRetry falls back from gemini-4-hydrogen to gemini-3.1-flash-lite on 429 quota error', async () => {
  const attemptedModels: string[] = [];
  const res = await runGeminiWithRetry(
    async (model) => {
      attemptedModels.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        throw new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"quota"}}');
      }
      return 'ok-from-fallback';
    },
    { retriesPerModel: 1, baseDelayMs: 5 }
  );

  assert.equal(res.result, 'ok-from-fallback');
  assert.equal(res.model, FALLBACK_GEMINI_MODEL);
  assert.deepEqual(attemptedModels, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
  ]);
});

test('runGeminiWithRetry does not retry non-retryable 403 errors', async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      runGeminiWithRetry(
        async () => {
          calls += 1;
          throw new Error('{"error":{"code":403,"status":"PERMISSION_DENIED","message":"denied"}}');
        },
        { retriesPerModel: 2, baseDelayMs: 5 }
      ),
    /PERMISSION_DENIED/
  );
  assert.equal(calls, 1);
});

test('runGeminiWithRetry fails over to fallback model when primary model exceeds timeoutMs', async () => {
  const res = await runGeminiWithRetry(
    async (model) => {
      if (model === PRIMARY_GEMINI_MODEL) {
        await new Promise((resolve) => setTimeout(resolve, 120));
        return 'too-slow';
      }
      return 'fast-fallback';
    },
    { retriesPerModel: 0, timeoutMs: 25 }
  );

  assert.equal(res.result, 'fast-fallback');
  assert.equal(res.model, FALLBACK_GEMINI_MODEL);
});
