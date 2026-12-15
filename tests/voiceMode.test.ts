import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAvailableVoiceCapabilities,
  getVoiceSystemConfig,
  precheckVoiceCredits,
  recordAndChargeVoiceTurn,
  selectVoiceProvider,
} from '../src/services/voice/VoiceUsageManager.ts';
import {
  mapVoiceToOpenAI,
  mintOpenAIRealtimeEphemeralSecret,
  sanitizeVoiceName,
} from '../src/services/voice/VoiceSessionManager.ts';
import {
  executeConfirmedVoiceAction,
  isMutatingVoiceAction,
  resolveVoiceToolProposal,
  verifyStudyRoomVoiceAccess,
} from '../src/services/voice/VoiceContextResolver.ts';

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

test('selectVoiceProvider aplica cascada OpenAI Realtime -> Gemini Live -> STT/TTS fallback', async () => {
  const sysConfig = await getVoiceSystemConfig();

  const bothReady = selectVoiceProvider({
    sysConfig,
    capabilities: {
      openaiRealtime: true,
      geminiLive: true,
      groqStt: true,
      sttTtsFallback: true,
    },
  });
  assert.equal(bothReady.providerKey, 'openai_realtime');
  assert.equal(bothReady.modelKey, 'gpt-realtime');

  const geminiOnly = selectVoiceProvider({
    requestedProvider: 'openai_realtime',
    sysConfig,
    capabilities: {
      openaiRealtime: false,
      geminiLive: true,
      groqStt: true,
      sttTtsFallback: true,
    },
  });
  assert.equal(geminiOnly.providerKey, 'gemini_live');
  assert.equal(geminiOnly.modelKey, 'gemini-4-live');
  assert.equal(geminiOnly.fallbackUsed, true);

  const fallbackOnly = selectVoiceProvider({
    requestedProvider: 'gemini_live',
    sysConfig,
    capabilities: {
      openaiRealtime: false,
      geminiLive: false,
      groqStt: false,
      sttTtsFallback: true,
    },
  });
  assert.equal(fallbackOnly.providerKey, 'stt_tts_fallback');
  assert.equal(fallbackOnly.fallbackUsed, true);

  const restrictedConfig = {
    ...sysConfig,
    allowedProviders: ['stt_tts_fallback' as const],
  };
  const disallowed = selectVoiceProvider({
    requestedProvider: 'openai_realtime',
    sysConfig: restrictedConfig,
    capabilities: {
      openaiRealtime: true,
      geminiLive: true,
      groqStt: true,
      sttTtsFallback: true,
    },
  });
  assert.equal(disallowed.providerKey, 'stt_tts_fallback');
});

test('getAvailableVoiceCapabilities detecta claves sin exponer secretos', () => {
  withEnv(
    {
      OPENAI_API_KEY: '',
      GEMINI_API_KEY: 'gm_fake_key_123',
      GROQ_API_KEY: 'gsk_fake_key_456',
    },
    () => {
      const caps = getAvailableVoiceCapabilities();
      assert.equal(caps.openaiRealtime, false);
      assert.equal(caps.geminiLive, true);
      assert.equal(caps.groqStt, true);
      assert.equal(caps.sttTtsFallback, true);
      assert.equal(JSON.stringify(caps).includes('gm_fake_key_123'), false);
      assert.equal(JSON.stringify(caps).includes('gsk_fake_key_456'), false);
    }
  );
});

test('mintOpenAIRealtimeEphemeralSecret envía OPENAI_API_KEY solo en servidor y devuelve token efímero ek_', async () => {
  const serverApiKey = 'sk-server-only-secret-never-client';
  const ephemeralValue = 'ek_ephemeral_client_token_999';
  let capturedAuthHeader = '';

  await withEnv({ OPENAI_API_KEY: serverApiKey }, async () => {
    const minted = await mintOpenAIRealtimeEphemeralSecret({
      model: 'gpt-realtime',
      voice: 'Kore',
      instructions: 'Eres MyStudent Voice',
      fetchImpl: (async (_url: unknown, init?: RequestInit) => {
        const headers = (init?.headers || {}) as Record<string, string>;
        capturedAuthHeader = headers.Authorization || '';
        const body = JSON.parse(String(init?.body || '{}')) as { voice?: string };
        assert.equal(body.voice, 'sage');
        return new Response(
          JSON.stringify({
            client_secret: { value: ephemeralValue, expires_at: 1799999999 },
            model: 'gpt-realtime',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch,
    });

    assert.equal(capturedAuthHeader, `Bearer ${serverApiKey}`);
    assert.equal(minted.clientSecret, ephemeralValue);
    assert.notEqual(minted.clientSecret, serverApiKey);
  });
});

test('precheckVoiceCredits no cobra créditos y recordAndChargeVoiceTurn es idempotente por turno', async () => {
  await withEnv(
    { DATABASE_URL: undefined, SUPABASE_DB_URL: undefined, SQL_HOST: undefined },
    async () => {
      const check = await precheckVoiceCredits('user-test-1');
      assert.equal(check.allowed, true);
      assert.equal(check.creditCostPerTurn >= 0, true);

      const first = await recordAndChargeVoiceTurn({
        userId: 'user-test-1',
        sessionId: 'sess-idem-1',
        providerKey: 'gemini_live',
        modelKey: 'gemini-4-live',
        turnId: 'turn-abc',
      });
      assert.equal(first.deduplicated, false);

      const duplicate = await recordAndChargeVoiceTurn({
        userId: 'user-test-1',
        sessionId: 'sess-idem-1',
        providerKey: 'gemini_live',
        modelKey: 'gemini-4-live',
        turnId: 'turn-abc',
      });
      assert.equal(duplicate.deduplicated, true);
      assert.equal(duplicate.creditsCharged, 0);
    }
  );
});

test('VoiceContextResolver exige confirmación explícita antes de crear tareas, recordatorios o apuntes', async () => {
  assert.equal(isMutatingVoiceAction('create_task'), true);
  assert.equal(isMutatingVoiceAction('create_reminder'), true);
  assert.equal(isMutatingVoiceAction('create_note'), true);
  assert.equal(isMutatingVoiceAction('navigate_to_section'), false);

  const nav = await resolveVoiceToolProposal({
    userId: 'user-test-1',
    actionName: 'navigate_to_section',
    args: { route: 'calendar', subTab: 'agenda' },
  });
  assert.equal(nav.requiresConfirmation, false);

  const taskProp = await resolveVoiceToolProposal({
    userId: 'user-test-1',
    actionName: 'create_task',
    args: { title: 'Repasar derivadas', dueDate: '2026-12-20' },
  });
  assert.equal(taskProp.requiresConfirmation, true);
  assert.ok(taskProp.proposal?.summary.includes('Repasar derivadas'));

  await assert.rejects(
    () =>
      executeConfirmedVoiceAction({
        userId: 'user-test-1',
        actionName: 'create_task',
        payload: { title: 'Sin confirmar' },
        confirmed: false,
      }),
    (err: unknown) =>
      (err as { code?: string; statusCode?: number })?.code === 'CONFIRMATION_REQUIRED' &&
      (err as { statusCode?: number })?.statusCode === 400
  );
});

test('sanitizeVoiceName y mapVoiceToOpenAI normalizan voces preestablecidas', () => {
  assert.equal(sanitizeVoiceName('kore'), 'Kore');
  assert.equal(sanitizeVoiceName('unknown-voice'), 'Zephyr');
  assert.equal(mapVoiceToOpenAI('Fenrir'), 'ballad');
});

test('verifyStudyRoomVoiceAccess deniega acceso seguro cuando no hay DB activa', async () => {
  await withEnv(
    { DATABASE_URL: undefined, SUPABASE_DB_URL: undefined, SQL_HOST: undefined },
    async () => {
      const res = await verifyStudyRoomVoiceAccess({
        userId: 'user-1',
        roomId: 'room-1',
        roomSubMode: 'SHARED',
        allowSharedGlobally: true,
      });
      assert.equal(res.allowed, false);
    }
  );
});
