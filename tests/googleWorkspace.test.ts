import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getGoogleWorkspaceServerConfig,
} from '../src/services/connect/ConnectionService.ts';
import {
  extractParagraphsFromGoogleDoc,
  verifyGoogleAccessToken,
} from '../src/services/connect/GoogleWorkspaceService.ts';
import { getCallbackUriDiagnostics } from '../src/services/connect/oauthState.ts';
import { GOOGLE_WORKSPACE_SCOPES } from '../src/lib/googleWorkspaceAuth.ts';

test('1. GOOGLE_WORKSPACE_SCOPES contains the 7 least-privilege scopes', () => {
  assert.equal(GOOGLE_WORKSPACE_SCOPES.length, 7);
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/drive.file'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/drive.metadata.readonly'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/documents.readonly'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/classroom.courses.readonly'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/classroom.coursework.me.readonly'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/classroom.announcements.readonly'));
});

test('2. getGoogleWorkspaceServerConfig handles missing variables and numeric projectNumber reporting', async () => {
  const origClientId = process.env.GOOGLE_WORKSPACE_CLIENT_ID;
  const origApiKey = process.env.GOOGLE_WORKSPACE_API_KEY;
  const origProjectId = process.env.GOOGLE_WORKSPACE_PROJECT_ID;
  const origProjectNumber = process.env.GOOGLE_WORKSPACE_PROJECT_NUMBER;

  try {
    delete process.env.GOOGLE_WORKSPACE_CLIENT_ID;
    delete process.env.GOOGLE_WORKSPACE_API_KEY;
    delete process.env.GOOGLE_WORKSPACE_PROJECT_ID;
    delete process.env.GOOGLE_WORKSPACE_PROJECT_NUMBER;

    const unconfigured = await getGoogleWorkspaceServerConfig();
    assert.equal(unconfigured.configured, false);
    assert.ok(unconfigured.missingConfig.includes('GOOGLE_WORKSPACE_CLIENT_ID'));
    assert.ok(unconfigured.missingConfig.includes('GOOGLE_WORKSPACE_API_KEY'));
    assert.ok(unconfigured.missingConfig.includes('GOOGLE_WORKSPACE_PROJECT_ID'));

    // Test with values supplied including independent numeric projectNumber for Picker appId
    process.env.GOOGLE_WORKSPACE_CLIENT_ID = 'test-client-123.apps.googleusercontent.com';
    process.env.GOOGLE_WORKSPACE_API_KEY = 'AIzaSyTestKey456';
    process.env.GOOGLE_WORKSPACE_PROJECT_ID = 'mystudent-integrations';
    process.env.GOOGLE_WORKSPACE_PROJECT_NUMBER = '987654321012';

    const configured = await getGoogleWorkspaceServerConfig();
    assert.equal(configured.configured, true);
    assert.equal(configured.clientId, 'test-client-123.apps.googleusercontent.com');
    assert.equal(configured.apiKey, 'AIzaSyTestKey456');
    assert.equal(configured.projectId, 'mystudent-integrations');
    assert.equal(configured.projectNumber, '987654321012');
    assert.equal(configured.missingConfig.length, 0);
  } finally {
    if (origClientId !== undefined) process.env.GOOGLE_WORKSPACE_CLIENT_ID = origClientId;
    else delete process.env.GOOGLE_WORKSPACE_CLIENT_ID;
    if (origApiKey !== undefined) process.env.GOOGLE_WORKSPACE_API_KEY = origApiKey;
    else delete process.env.GOOGLE_WORKSPACE_API_KEY;
    if (origProjectId !== undefined) process.env.GOOGLE_WORKSPACE_PROJECT_ID = origProjectId;
    else delete process.env.GOOGLE_WORKSPACE_PROJECT_ID;
    if (origProjectNumber !== undefined) process.env.GOOGLE_WORKSPACE_PROJECT_NUMBER = origProjectNumber;
    else delete process.env.GOOGLE_WORKSPACE_PROJECT_NUMBER;
  }
});

test('3. verifyGoogleAccessToken rejects empty or malformed tokens', async () => {
  await assert.rejects(() => verifyGoogleAccessToken(''), /Falta el token/);
  await assert.rejects(() => verifyGoogleAccessToken('   '), /Falta el token/);
  await assert.rejects(() => verifyGoogleAccessToken('Bearer '), /Falta el token/);
});

test('4. extractParagraphsFromGoogleDoc converts Google Docs JSON to clean Markdown', () => {
  const mockDoc = {
    title: 'Apuntes de Biología Celular',
    body: {
      content: [
        {
          paragraph: {
            paragraphStyle: { namedStyleType: 'HEADING_1' },
            elements: [{ textRun: { content: '1. Estructura de la Célula\n' } }],
          },
        },
        {
          paragraph: {
            paragraphStyle: { namedStyleType: 'NORMAL_TEXT' },
            elements: [
              { textRun: { content: 'La célula es la unidad ' } },
              { textRun: { content: 'básica de la vida.\n' } },
            ],
          },
        },
        {
          paragraph: {
            bullet: { listId: 'list_1' },
            elements: [{ textRun: { content: 'Membrana plasmática\n' } }],
          },
        },
        {
          paragraph: {
            bullet: { listId: 'list_1' },
            elements: [{ textRun: { content: 'Citoplasma y orgánulos\n' } }],
          },
        },
        {
          table: {
            tableRows: [
              {
                tableCells: [
                  { content: [{ paragraph: { elements: [{ textRun: { content: 'Orgánulo' } }] } }] },
                  { content: [{ paragraph: { elements: [{ textRun: { content: 'Función' } }] } }] },
                ],
              },
              {
                tableCells: [
                  { content: [{ paragraph: { elements: [{ textRun: { content: 'Mitocondria' } }] } }] },
                  { content: [{ paragraph: { elements: [{ textRun: { content: 'Producción de ATP' } }] } }] },
                ],
              },
            ],
          },
        },
      ],
    },
  };

  const parsed = extractParagraphsFromGoogleDoc(mockDoc);
  assert.equal(parsed.title, 'Apuntes de Biología Celular');
  assert.ok(parsed.markdown.includes('# Apuntes de Biología Celular'));
  assert.ok(parsed.markdown.includes('## 1. Estructura de la Célula'));
  assert.ok(parsed.markdown.includes('La célula es la unidad básica de la vida.'));
  assert.ok(parsed.markdown.includes('- Membrana plasmática'));
  assert.ok(parsed.markdown.includes('- Citoplasma y orgánulos'));
  assert.ok(parsed.markdown.includes('| Orgánulo | Función |'));
  assert.ok(parsed.markdown.includes('| Mitocondria | Producción de ATP |'));
});

test('5. getCallbackUriDiagnostics generates exact Spotify and Canva redirect URIs', () => {
  const origAppUrl = process.env.APP_URL;
  const origSpotify = process.env.SPOTIFY_REDIRECT_URI;
  const origCanva = process.env.CANVA_REDIRECT_URI;
  try {
    process.env.APP_URL = 'https://mystudent.example.com/';
    delete process.env.SPOTIFY_REDIRECT_URI;
    delete process.env.CANVA_REDIRECT_URI;

    const diag = getCallbackUriDiagnostics();
    assert.equal(diag.appUrl, 'https://mystudent.example.com');
    assert.equal(diag.spotify, 'https://mystudent.example.com/auth/callback/spotify');
    assert.equal(diag.canva, 'https://mystudent.example.com/auth/callback/canva');
    assert.equal(diag.spotifyCustomOverride, false);
    assert.equal(diag.canvaCustomOverride, false);
  } finally {
    if (origAppUrl !== undefined) process.env.APP_URL = origAppUrl;
    else delete process.env.APP_URL;
    if (origSpotify !== undefined) process.env.SPOTIFY_REDIRECT_URI = origSpotify;
    else delete process.env.SPOTIFY_REDIRECT_URI;
    if (origCanva !== undefined) process.env.CANVA_REDIRECT_URI = origCanva;
    else delete process.env.CANVA_REDIRECT_URI;
  }
});
