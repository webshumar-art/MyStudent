import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeFreeDictionaryEntries,
  normalizeWiktionaryPayload,
  parseDictionaryPair,
  SUPPORTED_DICTIONARY_PAIRS,
} from '../src/services/dictionary/DictionaryService.ts';

test('1. parseDictionaryPair resolves supported pairs and falls back to en-es', () => {
  assert.equal(SUPPORTED_DICTIONARY_PAIRS.length, 8);
  assert.deepEqual(parseDictionaryPair('en-ca'), {
    pair: 'en-ca',
    sourceLang: 'en',
    targetLang: 'ca',
  });
  assert.deepEqual(parseDictionaryPair('FR-ES'), {
    pair: 'fr-es',
    sourceLang: 'fr',
    targetLang: 'es',
  });
  assert.deepEqual(parseDictionaryPair('unknown-pair'), {
    pair: 'en-es',
    sourceLang: 'en',
    targetLang: 'es',
  });
});

test('2. normalizeFreeDictionaryEntries extracts phonetic, audioUrl, meanings, examples, and synonyms', () => {
  const sample = [
    {
      word: 'resilience',
      phonetic: '/ɹɪˈzɪl.jəns/',
      phonetics: [
        { text: '/ɹɪˈzɪl.jəns/', audio: 'https://api.dictionaryapi.dev/media/pronunciations/en/resilience-us.mp3' },
      ],
      meanings: [
        {
          partOfSpeech: 'noun',
          synonyms: ['elasticity', 'flexibility'],
          definitions: [
            {
              definition: 'The capacity to recover quickly from difficulties.',
              example: 'She showed remarkable resilience during exams.',
              synonyms: ['toughness'],
            },
          ],
        },
      ],
    },
  ];

  const normalized = normalizeFreeDictionaryEntries(sample);
  assert.equal(normalized.phonetic, '/ɹɪˈzɪl.jəns/');
  assert.equal(
    normalized.audioUrl,
    'https://api.dictionaryapi.dev/media/pronunciations/en/resilience-us.mp3'
  );
  assert.equal(normalized.meanings.length, 1);
  assert.equal(normalized.meanings[0].partOfSpeech, 'noun');
  assert.equal(
    normalized.meanings[0].definitions[0].example,
    'She showed remarkable resilience during exams.'
  );
  assert.ok(normalized.synonyms.includes('elasticity'));
  assert.ok(normalized.synonyms.includes('toughness'));
});

test('3. normalizeWiktionaryPayload strips HTML cleanly and builds meaning groups', () => {
  const payload = {
    ca: [
      {
        partOfSpeech: 'Substantiu',
        definitions: [
          {
            definition: '<i>Ciència</i> que estudia els <b>nombres</b> i les estructures.',
            parsedExamples: [{ example: 'Estudia <b>matemàtiques</b> a l’institut.' }],
          },
        ],
      },
    ],
  };

  const meanings = normalizeWiktionaryPayload(payload, 'ca');
  assert.equal(meanings.length, 1);
  assert.equal(meanings[0].partOfSpeech, 'Substantiu');
  assert.equal(
    meanings[0].definitions[0].definition,
    'Ciència que estudia els nombres i les estructures.'
  );
  assert.equal(
    meanings[0].definitions[0].example,
    'Estudia matemàtiques a l’institut.'
  );
});
