import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  encryptConnectSecret,
  decryptConnectSecret,
} from '../src/services/connect/tokenCrypto.ts';
import {
  isPrivateOrReservedIp,
  validateExternalUrlSyntax,
  assertSafePublicUrl,
} from '../src/services/connect/urlSafety.ts';
import {
  createOAuthStateEntry,
  consumeOAuthStateEntry,
  createPkceChallenge,
  getExpectedAppOrigin,
  isTrustedMutationOrigin,
} from '../src/services/connect/oauthState.ts';
import {
  detectExternalUrlSource,
  cleanTranscriptInput,
} from '../src/services/connect/MediaAnalysisService.ts';
import { extractSpotifyPlaylistId } from '../src/services/connect/SpotifyImportService.ts';

test('1. tokenCrypto AES-256-GCM roundtrip & tamper detection', () => {
  assert.equal(encryptConnectSecret(''), '');
  assert.equal(decryptConnectSecret(''), '');

  const secret = 'oauth-refresh-token-mystudent-connect-98765';
  const encrypted = encryptConnectSecret(secret);
  assert.ok(encrypted.startsWith('v1.'));
  assert.notEqual(encrypted, secret);
  assert.equal(decryptConnectSecret(encrypted), secret);

  // Tamper auth tag -> must throw
  const parts = encrypted.split('.');
  assert.equal(parts.length, 4);
  const tamperedTag = `${parts[2].slice(0, -2)}AA`;
  const tamperedPayload = `${parts[0]}.${parts[1]}.${tamperedTag}.${parts[3]}`;
  assert.throws(() => decryptConnectSecret(tamperedPayload));

  // Malformed payload -> must throw
  assert.throws(() => decryptConnectSecret('invalid-format'));
});

test('2. urlSafety blocks SSRF internal, loopback, metadata IPs and unsafe protocols', async () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.1'), true);
  assert.equal(isPrivateOrReservedIp('172.16.0.5'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('fc00::1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  assert.throws(() => validateExternalUrlSyntax('http://localhost:3000/secret'));
  assert.throws(() => validateExternalUrlSyntax('http://127.0.0.1:8080'));
  assert.throws(() => validateExternalUrlSyntax('http://169.254.169.254/latest/meta-data'));
  assert.throws(() => validateExternalUrlSyntax('http://10.0.0.1/admin'));
  assert.throws(() => validateExternalUrlSyntax('http://192.168.1.1'));
  assert.throws(() => validateExternalUrlSyntax('file:///etc/passwd'));
  assert.throws(() => validateExternalUrlSyntax('https://user:pass@example.com/private'));

  await assert.rejects(() => assertSafePublicUrl('http://127.0.0.1/test'));
  await assert.rejects(() => assertSafePublicUrl('http://metadata.google.internal'));

  const valid = validateExternalUrlSyntax('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(valid.hostname, 'www.youtube.com');
});

test('3. oauthState enforces CSRF nonce, provider binding, PKCE, and single-use consumption', () => {
  const { state, nonce, codeVerifier, codeChallenge } = createOAuthStateEntry({
    provider: 'spotify',
    userId: 'user-123',
    redirectUri: 'https://example.com/auth/callback/spotify',
  });

  const expectedChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier, 'utf8')
    .digest('base64url');
  assert.equal(codeChallenge, expectedChallenge);
  assert.equal(createPkceChallenge(codeVerifier), expectedChallenge);

  // Wrong provider or wrong nonce consumes & rejects
  const wrongProvider = createOAuthStateEntry({
    provider: 'canva',
    userId: 'user-123',
    redirectUri: 'https://example.com/auth/callback/canva',
  });
  assert.equal(consumeOAuthStateEntry('spotify', wrongProvider.state, wrongProvider.nonce), null);

  const wrongNonceEntry = createOAuthStateEntry({
    provider: 'spotify',
    userId: 'user-123',
    redirectUri: 'https://example.com/auth/callback/spotify',
  });
  assert.equal(consumeOAuthStateEntry('spotify', wrongNonceEntry.state, 'wrong-nonce'), null);

  // Valid first consume succeeds
  const consumed = consumeOAuthStateEntry('spotify', state, nonce);
  assert.ok(consumed);
  assert.equal(consumed.userId, 'user-123');
  assert.equal(consumed.provider, 'spotify');

  // Replay fails (strictly single-use)
  assert.equal(consumeOAuthStateEntry('spotify', state, nonce), null);

  assert.equal(isTrustedMutationOrigin(getExpectedAppOrigin()), true);
  assert.equal(isTrustedMutationOrigin('https://evil.attacker.example'), false);
});

test('4. detectExternalUrlSource identifies YouTube, Canva, Spotify, Docs, Drive, and Web links', () => {
  const ytWatch = detectExternalUrlSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s');
  assert.deepEqual(ytWatch, { sourceType: 'youtube', externalId: 'dQw4w9WgXcQ' });

  const ytShort = detectExternalUrlSource('https://youtu.be/dQw4w9WgXcQ');
  assert.deepEqual(ytShort, { sourceType: 'youtube', externalId: 'dQw4w9WgXcQ' });

  const ytShortsPath = detectExternalUrlSource('https://www.youtube.com/shorts/dQw4w9WgXcQ');
  assert.deepEqual(ytShortsPath, { sourceType: 'youtube', externalId: 'dQw4w9WgXcQ' });

  const canva = detectExternalUrlSource('https://www.canva.com/design/DAGabc12345/view');
  assert.deepEqual(canva, { sourceType: 'canva', externalId: 'DAGabc12345' });

  const spotify = detectExternalUrlSource('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=xyz');
  assert.deepEqual(spotify, { sourceType: 'spotify', externalId: '37i9dQZF1DXcBWIGoYBM5M' });

  const gdoc = detectExternalUrlSource('https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit');
  assert.deepEqual(gdoc, { sourceType: 'google_docs', externalId: '1AbCdEfGhIjKlMnOpQrStUvWxYz' });

  const gdrive = detectExternalUrlSource('https://drive.google.com/file/d/1DriveFileId987654321/view');
  assert.deepEqual(gdrive, { sourceType: 'google_drive', externalId: '1DriveFileId987654321' });

  const web = detectExternalUrlSource('https://es.wikipedia.org/wiki/Fotos%C3%ADntesis');
  assert.deepEqual(web, { sourceType: 'web', externalId: null });
});

test('5. cleanTranscriptInput strips WEBVTT, SRT timestamps, and markup', () => {
  const raw = `WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.500\n<c>Hola</c> clase de biología.\n\n2\n00:00:05.000 --> 00:00:09.000\nHoy veremos la fotosíntesis.`;
  const cleaned = cleanTranscriptInput(raw);
  assert.equal(cleaned, 'Hola clase de biología.\nHoy veremos la fotosíntesis.');
});

test('6. extractSpotifyPlaylistId handles URLs, URIs, raw IDs, and invalid strings', () => {
  assert.equal(
    extractSpotifyPlaylistId('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=12345'),
    '37i9dQZF1DXcBWIGoYBM5M'
  );
  assert.equal(
    extractSpotifyPlaylistId('spotify:playlist:37i9dQZF1DX8Uebhn9wzrS'),
    '37i9dQZF1DX8Uebhn9wzrS'
  );
  assert.equal(
    extractSpotifyPlaylistId('37i9dQZF1DX8Uebhn9wzrS'),
    '37i9dQZF1DX8Uebhn9wzrS'
  );
  assert.throws(() => extractSpotifyPlaylistId('not-a-playlist'));
});
