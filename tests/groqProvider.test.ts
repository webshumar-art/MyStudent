import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getGroqConfig,
  GROQ_ACTIVE_MODELS,
  isGroqModelError,
  isRetiredGroqModel,
  resolveGroqModelKey,
} from '../src/services/ai/providers/groqConfig.ts';
import { discoverGroqModels, GroqProvider } from '../src/services/ai/providers/GroqProvider.ts';
import type { AIProviderError } from '../src/services/ai/types.ts';

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void> | void) {
  const prev: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  const restore = () => {
    for (const key of Object.keys(vars)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  };
  try {
    const res = fn();
    if (res && typeof (res as Promise<void>).finally === 'function') {
      return (res as Promise<void>).finally(restore);
    }
    restore();
    return res;
  } catch (err) {
    restore();
    throw err;
  }
}

test('resolveGroqModelKey migra modelos retirados de Groq a modelos activos de producción', () => {
  assert.equal(isRetiredGroqModel('llama-3.1-8b-instant'), true);
  assert.equal(isRetiredGroqModel('llama-3.3-70b-versatile'), true);
  assert.equal(isRetiredGroqModel('openai/gpt-oss-20b'), false);

  assert.equal(resolveGroqModelKey('llama-3.1-8b-instant'), GROQ_ACTIVE_MODELS.fast);
  assert.equal(resolveGroqModelKey('llama-3.3-70b-versatile'), GROQ_ACTIVE_MODELS.versatile);
  assert.equal(resolveGroqModelKey('mixtral-8x7b-32768'), GROQ_ACTIVE_MODELS.versatile);
  assert.equal(resolveGroqModelKey('openai/gpt-oss-120b'), 'openai/gpt-oss-120b');
});

test('getGroqConfig sanea API key con comillas/espacios y respeta overrides de entorno', () => {
  withEnv(
    {
      GROQ_API_KEY: '  "gsk_test_clean_123"  ',
      GROQ_MODEL: 'openai/gpt-oss-120b',
      GROQ_TIMEOUT_MS: '30000',
    },
    () => {
      const cfg = getGroqConfig();
      assert.equal(cfg.apiKey, 'gsk_test_clean_123');
      assert.equal(cfg.defaultModel, 'openai/gpt-oss-120b');
      assert.equal(cfg.timeoutMs, 30000);
    }
  );
});

test('GroqProvider reescribe modelo retirado y completa generateText + generateStream SSE', async () => {
  const originalFetch = globalThis.fetch;
  const seenModels: string[] = [];

  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || '{}')) as { model: string; stream?: boolean; reasoning_effort?: string };
    seenModels.push(body.model);
    assert.equal(body.reasoning_effort, 'low');

    if (body.stream) {
      const sse = [
        'data: {"choices":[{"delta":{"content":"Hola "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Groq"},"finish_reason":"stop"}]}\n\n',
        'data: {"choices":[],"usage":{"prompt_tokens":11,"completion_tokens":4}}\n\n',
        'data: [DONE]\n\n',
      ].join('');
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(sse));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }

    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'OK Groq' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 9, completion_tokens: 2 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    await withEnv({ GROQ_API_KEY: 'gsk_unit_test', GROQ_MODEL: undefined }, async () => {
      const provider = new GroqProvider();
      assert.equal(provider.isConfigured(), true);

      const textRes = await provider.generateText({
        modelKey: 'llama-3.1-8b-instant',
        systemInstruction: 'Responde breve',
        prompt: 'Hola',
      });
      assert.equal(textRes.text, 'OK Groq');
      assert.equal(textRes.inputTokens, 9);
      assert.equal(textRes.outputTokens, 2);

      let streamed = '';
      const streamRes = await provider.generateStream(
        {
          modelKey: 'llama-3.3-70b-versatile',
          systemInstruction: 'Responde breve',
          prompt: 'Hola',
        },
        (d) => {
          streamed += d;
        }
      );
      assert.equal(streamed, 'Hola Groq');
      assert.equal(streamRes.text, 'Hola Groq');
      assert.equal(streamRes.inputTokens, 11);
      assert.equal(streamRes.outputTokens, 4);
      assert.deepEqual(seenModels, [GROQ_ACTIVE_MODELS.fast, GROQ_ACTIVE_MODELS.versatile]);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GroqProvider recupera 404 model_not_found con fallback seguro y clasifica errores sin exponer secretos', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    calls += 1;
    const body = JSON.parse(String(init?.body || '{}')) as { model: string };
    if (body.model === 'custom-broken-model') {
      return new Response(
        JSON.stringify({
          error: {
            message: 'The model `custom-broken-model` does not exist or you do not have access to it.',
            code: 'model_not_found',
          },
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'Recuperado' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 5, completion_tokens: 1 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    await withEnv({ GROQ_API_KEY: 'gsk_unit_test', GROQ_MODEL: undefined }, async () => {
      const provider = new GroqProvider();
      const res = await provider.generateText({
        modelKey: 'custom-broken-model',
        systemInstruction: 'Test',
        prompt: 'Hi',
      });
      assert.equal(calls, 2);
      assert.equal(res.text, 'Recuperado');
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Test non-recoverable auth error & model-error helper
  assert.equal(isGroqModelError(404, 'model_not_found', ''), true);
  assert.equal(isGroqModelError(400, 'model_decommissioned', 'decommissioned'), true);

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: { message: 'Invalid API Key', code: 'invalid_api_key' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  try {
    await withEnv({ GROQ_API_KEY: 'gsk_invalid' }, async () => {
      const provider = new GroqProvider();
      await assert.rejects(
        () =>
          provider.generateText({
            modelKey: GROQ_ACTIVE_MODELS.fast,
            systemInstruction: 'Test',
            prompt: 'Hi',
          }),
        (err: unknown) => (err as AIProviderError)?.code === 'PROVIDER_AUTH_ERROR'
      );
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('discoverGroqModels filtra modelos STT whisper e inactivos', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        data: [
          { id: 'openai/gpt-oss-20b', owned_by: 'OpenAI', active: true },
          { id: 'openai/gpt-oss-120b', owned_by: 'OpenAI', active: true },
          { id: 'whisper-large-v3-turbo', owned_by: 'OpenAI', active: true },
          { id: 'old-disabled', owned_by: 'Meta', active: false },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    await withEnv({ GROQ_API_KEY: 'gsk_discover' }, async () => {
      const models = await discoverGroqModels();
      assert.deepEqual(
        models.map((m) => m.id),
        ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']
      );
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
