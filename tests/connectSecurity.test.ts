import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptConnectSecret,
  encryptConnectSecret,
  getTokenEncryptionDiagnostics,
} from '../src/services/connect/tokenCrypto.ts';
import {
  getSafeGoogleWorkspaceAdminConfig,
  listUserConnections,
  maskSecretPreview,
  validateGoogleWorkspaceProjectConsistency,
} from '../src/services/connect/ConnectionService.ts';
import {
  consumeOAuthStateEntry,
  createOAuthStateEntry,
  getCallbackUriDiagnostics,
} from '../src/services/connect/oauthState.ts';
import {
  verifyClassroomToken,
  verifyDocsToken,
  verifyDriveToken,
} from '../src/services/connect/GoogleWorkspaceService.ts';
import {
  buildSpotifyAuthorizeUrl,
  listRemoteSpotifyPlaylists,
} from '../src/services/connect/SpotifyImportService.ts';
import { listRemoteCanvaDesigns } from '../src/services/connect/MediaAnalysisService.ts';

function withEnv(vars: Record<string, string | undefined>, fn: () => void | Promise<void>) {
  const backup: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    backup[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  const restore = () => {
    for (const key of Object.keys(vars)) {
      if (backup[key] === undefined) delete process.env[key];
      else process.env[key] = backup[key];
    }
  };
  try {
    const res = fn();
    if (res && typeof (res as Promise<void>).then === 'function') {
      return (res as Promise<void>).finally(restore);
    }
    restore();
    return res;
  } catch (err) {
    restore();
    throw err;
  }
}

test('1. CONNECT_TOKEN_ENCRYPTION_KEY encrypts, decrypts, and supports legacy key fallback', () => {
  const legacyKey = 'legacy-secret-for-compat-test-32bytes';
  const connectKey = 'dedicated-connect-token-key-32bytes!';

  let legacyCipher = '';
  withEnv(
    {
      CONNECT_TOKEN_ENCRYPTION_KEY: undefined,
      TOKEN_ENCRYPTION_KEY: legacyKey,
      FILE_SIGNING_SECRET: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
    },
    () => {
      const diag = getTokenEncryptionDiagnostics();
      assert.equal(diag.keySource, 'TOKEN_ENCRYPTION_KEY');
      assert.equal(diag.persistentKeyConfigured, true);
      assert.equal(diag.hasDedicatedConnectKey, false);
      legacyCipher = encryptConnectSecret('tok_legacy_12345');
      assert.ok(legacyCipher.startsWith('v1.'));
      assert.ok(!legacyCipher.includes('tok_legacy_12345'));
    }
  );

  withEnv(
    {
      CONNECT_TOKEN_ENCRYPTION_KEY: connectKey,
      TOKEN_ENCRYPTION_KEY: legacyKey,
      FILE_SIGNING_SECRET: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
    },
    () => {
      const diag = getTokenEncryptionDiagnostics();
      assert.equal(diag.keySource, 'CONNECT_TOKEN_ENCRYPTION_KEY');
      assert.equal(diag.persistentKeyConfigured, true);
      assert.equal(diag.hasDedicatedConnectKey, true);

      // New cipher encrypted with CONNECT_TOKEN_ENCRYPTION_KEY roundtrips cleanly
      const newCipher = encryptConnectSecret('tok_new_67890');
      assert.equal(decryptConnectSecret(newCipher), 'tok_new_67890');

      // Legacy cipher encrypted under TOKEN_ENCRYPTION_KEY still decrypts via fallback
      assert.equal(decryptConnectSecret(legacyCipher), 'tok_legacy_12345');
    }
  );
});

test('2. validateGoogleWorkspaceProjectConsistency detects Client ID vs Project Number mismatch', () => {
  const mismatch = validateGoogleWorkspaceProjectConsistency({
    clientId: '111222333444-abc.apps.googleusercontent.com',
    apiKey: 'AIzaSyFakeExampleKey123456',
    projectId: 'mystudent-integrations',
    projectNumber: '999888777666',
    source: 'env',
    encryptedAtRest: true,
  });
  assert.equal(mismatch.projectAlignmentOk, false);
  assert.ok(mismatch.projectAlignmentMessage.includes('no coincide'));

  const aligned = validateGoogleWorkspaceProjectConsistency({
    clientId: '999888777666-abc.apps.googleusercontent.com',
    apiKey: 'AIzaSyFakeExampleKey123456',
    projectId: 'mystudent-integrations',
    projectNumber: '999888777666',
    source: 'env',
    encryptedAtRest: true,
  });
  assert.equal(aligned.projectAlignmentOk, true);
  assert.equal(aligned.clientIdFormatOk, true);
  assert.equal(aligned.apiKeyFormatOk, true);
  assert.equal(aligned.projectNumberFormatOk, true);
});

test('3. getSafeGoogleWorkspaceAdminConfig masks API key and never exposes raw secret', () => {
  const safe = getSafeGoogleWorkspaceAdminConfig({
    configured: true,
    clientId: '123456789012-web.apps.googleusercontent.com',
    apiKey: 'AIzaSyTestSecretKeyValue9876',
    projectId: 'mystudent-integrations',
    projectNumber: '123456789012',
    missingConfig: [],
  });

  assert.equal('apiKey' in safe, false);
  assert.equal(safe.hasApiKey, true);
  assert.equal(safe.apiKeyMasked, maskSecretPreview('AIzaSyTestSecretKeyValue9876'));
  assert.ok(!safe.apiKeyMasked.includes('SecretKeyValue'));
});

test('4. OAuth state & PKCE nonce validation is single-use, bound to provider, and rejects tampering', () => {
  const created = createOAuthStateEntry({
    provider: 'canva',
    userId: 'user-1',
    redirectUri: 'https://ais-dev-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app/auth/callback/canva',
  });
  assert.ok(created.state.length >= 32);
  assert.ok(created.codeChallenge.length >= 20);

  // Wrong provider or wrong cookie nonce fails
  assert.equal(consumeOAuthStateEntry('spotify', created.state, created.nonce), null);

  // First use on consumed state already deleted entry; create fresh one to test valid single-use
  const fresh = createOAuthStateEntry({
    provider: 'spotify',
    userId: 'user-1',
    redirectUri: 'https://ais-dev-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app/auth/callback/spotify',
  });
  assert.equal(consumeOAuthStateEntry('spotify', fresh.state, 'wrong-nonce'), null);

  const fresh2 = createOAuthStateEntry({
    provider: 'spotify',
    userId: 'user-1',
    redirectUri: 'https://ais-dev-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app/auth/callback/spotify',
  });
  const ok = consumeOAuthStateEntry('spotify', fresh2.state, fresh2.nonce);
  assert.ok(ok);
  assert.equal(ok.userId, 'user-1');
  // Replay rejected
  assert.equal(consumeOAuthStateEntry('spotify', fresh2.state, fresh2.nonce), null);
});

test('5. Callback URI diagnostics match Dev and Shared origins cleanly', () => {
  withEnv(
    {
      APP_URL: 'https://ais-dev-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app',
      SPOTIFY_REDIRECT_URI: undefined,
      CANVA_REDIRECT_URI: undefined,
    },
    () => {
      const diag = getCallbackUriDiagnostics();
      assert.equal(
        diag.spotify,
        'https://ais-dev-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app/auth/callback/spotify'
      );
      assert.equal(
        diag.canva,
        'https://ais-dev-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app/auth/callback/canva'
      );
    }
  );

  withEnv(
    {
      APP_URL: 'https://ais-pre-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app',
      SPOTIFY_REDIRECT_URI: undefined,
      CANVA_REDIRECT_URI: undefined,
    },
    () => {
      const diag = getCallbackUriDiagnostics();
      assert.equal(
        diag.spotify,
        'https://ais-pre-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app/auth/callback/spotify'
      );
      assert.equal(
        diag.canva,
        'https://ais-pre-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app/auth/callback/canva'
      );
    }
  );
});

test('6. listUserConnections never exposes encrypted token fields', async () => {
  await withEnv(
    {
      SQL_HOST: undefined,
      SUPABASE_DB_URL: undefined,
      DATABASE_URL: undefined,
    },
    async () => {
      const connections = await listUserConnections('00000000-0000-0000-0000-000000000001');
      assert.equal(connections.length, 6);
      for (const conn of connections) {
        assert.equal('accessTokenEnc' in conn, false);
        assert.equal('refreshTokenEnc' in conn, false);
        assert.equal('accessToken' in conn, false);
        assert.equal('refreshToken' in conn, false);
      }
    }
  );
});

async function withMockFetch(
  impl: typeof globalThis.fetch,
  fn: () => Promise<void>
): Promise<void> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('7. Google Workspace enforces per-operation scopes and Client ID audience check', async () => {
  await withEnv(
    {
      SQL_HOST: undefined,
      SUPABASE_DB_URL: undefined,
      DATABASE_URL: undefined,
      GOOGLE_WORKSPACE_CLIENT_ID: '123456789012-gw.apps.googleusercontent.com',
      GOOGLE_WORKSPACE_API_KEY: 'AIzaSyFakeExampleKey123456',
      GOOGLE_WORKSPACE_PROJECT_ID: 'mystudent-integrations',
      GOOGLE_WORKSPACE_PROJECT_NUMBER: '123456789012',
    },
    async () => {
      await withMockFetch(
        (async (input: string | URL | Request) => {
          const url = String(input);
          assert.ok(url.includes('oauth2.googleapis.com/tokeninfo'));
          if (url.includes('tok_drive_only')) {
            return new Response(
              JSON.stringify({
                aud: '123456789012-gw.apps.googleusercontent.com',
                sub: 'sub-1',
                email: 'student@example.com',
                scope: 'https://www.googleapis.com/auth/drive.metadata.readonly',
                expires_in: '3500',
              }),
              { status: 200 }
            );
          }
          if (url.includes('tok_wrong_aud')) {
            return new Response(
              JSON.stringify({
                aud: '999999999999-other.apps.googleusercontent.com',
                scope: 'https://www.googleapis.com/auth/drive.file',
              }),
              { status: 200 }
            );
          }
          return new Response(
            JSON.stringify({
              aud: '123456789012-gw.apps.googleusercontent.com',
              scope:
                'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/documents.readonly https://www.googleapis.com/auth/classroom.courses.readonly',
            }),
            { status: 200 }
          );
        }) as typeof globalThis.fetch,
        async () => {
          // Drive-only token succeeds for Drive, fails Docs and Classroom
          const driveInfo = await verifyDriveToken('tok_drive_only');
          assert.equal(driveInfo.email, 'student@example.com');
          await assert.rejects(() => verifyDocsToken('tok_drive_only'), /Google Docs/);
          await assert.rejects(() => verifyClassroomToken('tok_drive_only'), /Google Classroom/);

          // Mismatched audience rejected
          await assert.rejects(() => verifyDriveToken('tok_wrong_aud'), /audiencia/);

          // Full workspace scopes pass all three guards
          await verifyDriveToken('tok_all');
          await verifyDocsToken('tok_all');
          await verifyClassroomToken('tok_all');
        }
      );
    }
  );
});

test('8. Spotify authorize URL, playlist DTO id/collaborative fields, and 401/403 handling', async () => {
  await withEnv(
    {
      SQL_HOST: undefined,
      SUPABASE_DB_URL: undefined,
      DATABASE_URL: undefined,
      APP_URL: 'https://ais-dev-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app',
      SPOTIFY_CLIENT_ID: 'spotify-client-test',
      SPOTIFY_REDIRECT_URI: undefined,
    },
    async () => {
      const authUrl = new URL(buildSpotifyAuthorizeUrl('state_xyz'));
      assert.equal(authUrl.searchParams.get('scope'), 'playlist-read-private playlist-read-collaborative');
      assert.equal(
        authUrl.searchParams.get('redirect_uri'),
        'https://ais-dev-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app/auth/callback/spotify'
      );

      await withMockFetch(
        (async () =>
          new Response(
            JSON.stringify({
              items: [
                {
                  id: 'pl_123',
                  name: 'Estudio Profundo',
                  description: 'Lo-fi',
                  images: [{ url: 'https://img.example/cover.jpg' }],
                  external_urls: { spotify: 'https://open.spotify.com/playlist/pl_123' },
                  owner: { display_name: 'Ana' },
                  collaborative: true,
                  public: false,
                  tracks: { total: 18 },
                },
              ],
              next: null,
            }),
            { status: 200 }
          )) as typeof globalThis.fetch,
        async () => {
          const lists = await listRemoteSpotifyPlaylists('user-1', 'sp_tok_valid');
          assert.equal(lists.length, 1);
          assert.equal(lists[0].id, 'pl_123');
          assert.equal(lists[0].externalPlaylistId, 'pl_123');
          assert.equal(lists[0].collaborative, true);
          assert.equal(lists[0].isPublic, false);
          assert.equal(lists[0].trackCount, 18);
        }
      );

      await withMockFetch(
        (async () => new Response('Unauthorized', { status: 401 })) as typeof globalThis.fetch,
        async () => {
          await assert.rejects(() => listRemoteSpotifyPlaylists('user-1', 'sp_tok_exp'), /401/);
        }
      );

      await withMockFetch(
        (async () => new Response('Forbidden', { status: 403 })) as typeof globalThis.fetch,
        async () => {
          await assert.rejects(() => listRemoteSpotifyPlaylists('user-1', 'sp_tok_perm'), /403/);
        }
      );
    }
  );
});

test('9. Canva remote designs listing and 401/403 status detection', async () => {
  await withEnv(
    {
      SQL_HOST: undefined,
      SUPABASE_DB_URL: undefined,
      DATABASE_URL: undefined,
    },
    async () => {
      await withMockFetch(
        (async (input: string | URL | Request) => {
          assert.ok(String(input).startsWith('https://api.canva.com/rest/v1/designs'));
          return new Response(
            JSON.stringify({
              items: [
                {
                  id: 'DAGabc123',
                  title: 'Esquema Historia',
                  thumbnail: { url: 'https://cdn.example/thumb.png' },
                  urls: {
                    edit_url: 'https://www.canva.com/design/DAGabc123/edit',
                    view_url: 'https://www.canva.com/design/DAGabc123/view',
                  },
                  page_count: 12,
                  updated_at: 1730000000,
                },
              ],
            }),
            { status: 200 }
          );
        }) as typeof globalThis.fetch,
        async () => {
          const designs = await listRemoteCanvaDesigns('user-1', 'canva_tok_ok');
          assert.equal(designs.length, 1);
          assert.equal(designs[0].id, 'DAGabc123');
          assert.equal(designs[0].title, 'Esquema Historia');
          assert.equal(designs[0].pageCount, 12);
          assert.equal(designs[0].viewUrl, 'https://www.canva.com/design/DAGabc123/view');
        }
      );

      await withMockFetch(
        (async () => new Response('Unauthorized', { status: 401 })) as typeof globalThis.fetch,
        async () => {
          await assert.rejects(() => listRemoteCanvaDesigns('user-1', 'canva_tok_exp'), /401/);
        }
      );

      await withMockFetch(
        (async () => new Response('Forbidden', { status: 403 })) as typeof globalThis.fetch,
        async () => {
          await assert.rejects(() => listRemoteCanvaDesigns('user-1', 'canva_tok_perm'), /403/);
        }
      );
    }
  );
});
