import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBoundedJsonBody,
  SECURE_API_HEADERS,
  validateLoopbackHttpUrl,
  verifyLocalMutationAuth,
} from './local-auth-guard';

function makeHeaderReq(headers: Record<string, string>) {
  const h = new Headers(headers);
  return { headers: h };
}

test('SECURE_API_HEADERS enforces nosniff and no-store', () => {
  assert.equal(SECURE_API_HEADERS['X-Content-Type-Options'], 'nosniff');
  assert.equal(SECURE_API_HEADERS['Cache-Control'], 'no-store');
});

test('verifyLocalMutationAuth enforces constant-time REA_LOCAL_AUTH_TOKEN when configured', () => {
  const prev = process.env.REA_LOCAL_AUTH_TOKEN;
  try {
    process.env.REA_LOCAL_AUTH_TOKEN = 'super-secret-loopback-token-2026';

    const ok = verifyLocalMutationAuth(
      makeHeaderReq({ 'x-rea-local-token': 'super-secret-loopback-token-2026' })
    );
    assert.equal(ok.authorized, true);

    const wrong = verifyLocalMutationAuth(
      makeHeaderReq({ 'x-rea-local-token': 'super-secret-loopback-token-2025' })
    );
    assert.equal(wrong.authorized, false);

    const missing = verifyLocalMutationAuth(makeHeaderReq({}));
    assert.equal(missing.authorized, false);
  } finally {
    if (prev === undefined) {
      delete process.env.REA_LOCAL_AUTH_TOKEN;
    } else {
      process.env.REA_LOCAL_AUTH_TOKEN = prev;
    }
  }
});

test('verifyLocalMutationAuth blocks cross-origin .run.app spoofing when X-Forwarded-Host is present', () => {
  const prev = process.env.REA_LOCAL_AUTH_TOKEN;
  delete process.env.REA_LOCAL_AUTH_TOKEN;
  try {
    const spoofed = verifyLocalMutationAuth(
      makeHeaderReq({
        origin: 'https://evil-attacker.run.app',
        'x-forwarded-host': 'ais-dev-legit.europe-west2.run.app',
        host: 'localhost:3000',
      })
    );
    assert.equal(spoofed.authorized, false);

    const exact = verifyLocalMutationAuth(
      makeHeaderReq({
        origin: 'https://ais-dev-legit.europe-west2.run.app',
        'x-forwarded-host': 'ais-dev-legit.europe-west2.run.app',
        host: 'localhost:3000',
      })
    );
    assert.equal(exact.authorized, true);

    // Stripped X-Forwarded-Host behind Cloud Run preview proxy (only localhost in Host)
    const strippedProxy = verifyLocalMutationAuth(
      makeHeaderReq({
        origin: 'https://ais-dev-legit.europe-west2.run.app',
        host: 'localhost:3000',
      })
    );
    assert.equal(strippedProxy.authorized, true);
  } finally {
    if (prev !== undefined) process.env.REA_LOCAL_AUTH_TOKEN = prev;
  }
});

test('verifyLocalMutationAuth approves loopback pairs and rejects prefix spoofing, null, and non-HTTP origins', () => {
  const prev = process.env.REA_LOCAL_AUTH_TOKEN;
  delete process.env.REA_LOCAL_AUTH_TOKEN;
  try {
    assert.equal(
      verifyLocalMutationAuth(
        makeHeaderReq({ origin: 'http://127.0.0.1:3000', host: 'localhost:3000' })
      ).authorized,
      true
    );

    assert.equal(
      verifyLocalMutationAuth(
        makeHeaderReq({ origin: 'http://localhost.evil.com', host: 'localhost:3000' })
      ).authorized,
      false
    );

    assert.equal(
      verifyLocalMutationAuth(
        makeHeaderReq({ origin: 'http://localhost:3000', host: 'localhost.evil.com' })
      ).authorized,
      false
    );

    assert.equal(
      verifyLocalMutationAuth(makeHeaderReq({ origin: 'null', host: 'localhost:3000' })).authorized,
      false
    );

    assert.equal(
      verifyLocalMutationAuth(makeHeaderReq({ origin: 'file:///etc/passwd', host: 'localhost:3000' }))
        .authorized,
      false
    );

    assert.equal(
      verifyLocalMutationAuth(
        makeHeaderReq({ origin: 'https://evil.example.com', host: 'localhost:3000' })
      ).authorized,
      false
    );
  } finally {
    if (prev !== undefined) process.env.REA_LOCAL_AUTH_TOKEN = prev;
  }
});

test('validateLoopbackHttpUrl allows loopback HTTP(S) and blocks remote, non-HTTP, and credentialed URLs', () => {
  assert.equal(validateLoopbackHttpUrl('http://127.0.0.1:8080/v1/chat/completions').ok, true);
  assert.equal(validateLoopbackHttpUrl('http://localhost:8080/v1/chat/completions').ok, true);
  assert.equal(validateLoopbackHttpUrl('http://[::1]:8080/v1/chat/completions').ok, true);

  assert.equal(validateLoopbackHttpUrl('https://example.com/v1/chat/completions').ok, false);
  assert.equal(validateLoopbackHttpUrl('file:///etc/passwd').ok, false);
  assert.equal(validateLoopbackHttpUrl('ftp://127.0.0.1:21/file').ok, false);
  assert.equal(validateLoopbackHttpUrl('http://admin:secret@127.0.0.1:8080/v1/chat').ok, false);
  assert.equal(validateLoopbackHttpUrl('not-a-url').ok, false);
});

test('parseBoundedJsonBody validates JSON objects and enforces byte limits', async () => {
  const validReq = new Request('http://localhost:3000/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'hello', engine: 'offline_deterministic' }),
  });
  const validRes = await parseBoundedJsonBody(validReq, { maxBytes: 1024, allowEmpty: false });
  assert.equal(validRes.ok, true);
  if (validRes.ok) {
    assert.equal(validRes.data.prompt, 'hello');
  }

  const malformedReq = new Request('http://localhost:3000/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad json',
  });
  const malformedRes = await parseBoundedJsonBody(malformedReq, { maxBytes: 1024, allowEmpty: true });
  assert.equal(malformedRes.ok, false);
  if (!malformedRes.ok) {
    assert.equal(malformedRes.status, 400);
  }

  const arrayReq = new Request('http://localhost:3000/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([1, 2, 3]),
  });
  const arrayRes = await parseBoundedJsonBody(arrayReq, { maxBytes: 1024, allowEmpty: true });
  assert.equal(arrayRes.ok, false);
  if (!arrayRes.ok) {
    assert.equal(arrayRes.status, 400);
  }

  const emptyAllowedReq = new Request('http://localhost:3000/api/test', {
    method: 'POST',
    body: '',
  });
  const emptyAllowedRes = await parseBoundedJsonBody(emptyAllowedReq, {
    maxBytes: 1024,
    allowEmpty: true,
  });
  assert.equal(emptyAllowedRes.ok, true);

  const emptyDeniedReq = new Request('http://localhost:3000/api/test', {
    method: 'POST',
    body: '',
  });
  const emptyDeniedRes = await parseBoundedJsonBody(emptyDeniedReq, {
    maxBytes: 1024,
    allowEmpty: false,
  });
  assert.equal(emptyDeniedRes.ok, false);
  if (!emptyDeniedRes.ok) {
    assert.equal(emptyDeniedRes.status, 400);
  }

  const oversizedReq = new Request('http://localhost:3000/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: 'x'.repeat(2048) }),
  });
  const oversizedRes = await parseBoundedJsonBody(oversizedReq, { maxBytes: 512, allowEmpty: false });
  assert.equal(oversizedRes.ok, false);
  if (!oversizedRes.ok) {
    assert.equal(oversizedRes.status, 413);
  }
});
