export type DictionaryLang = 'en' | 'es' | 'ca' | 'fr';

export type DictionaryPair =
  | 'en-es'
  | 'es-en'
  | 'en-ca'
  | 'ca-en'
  | 'fr-es'
  | 'es-fr'
  | 'fr-ca'
  | 'ca-fr';

export const SUPPORTED_DICTIONARY_PAIRS: Array<{
  pair: DictionaryPair;
  source: DictionaryLang;
  target: DictionaryLang;
  label: string;
}> = [
  { pair: 'en-es', source: 'en', target: 'es', label: 'Inglés → Español' },
  { pair: 'es-en', source: 'es', target: 'en', label: 'Español → Inglés' },
  { pair: 'en-ca', source: 'en', target: 'ca', label: 'Inglés → Catalán' },
  { pair: 'ca-en', source: 'ca', target: 'en', label: 'Catalán → Inglés' },
  { pair: 'fr-es', source: 'fr', target: 'es', label: 'Francés → Español' },
  { pair: 'es-fr', source: 'es', target: 'fr', label: 'Español → Francés' },
  { pair: 'fr-ca', source: 'fr', target: 'ca', label: 'Francés → Catalán' },
  { pair: 'ca-fr', source: 'ca', target: 'fr', label: 'Catalán → Francés' },
];

export interface DictionaryDefinitionItem {
  definition: string;
  example?: string;
  synonyms: string[];
}

export interface DictionaryMeaningGroup {
  partOfSpeech: string;
  definitions: DictionaryDefinitionItem[];
}

export interface DictionaryLookupResult {
  query: string;
  pair: DictionaryPair;
  sourceLang: DictionaryLang;
  targetLang: DictionaryLang;
  phonetic: string;
  audioUrl: string;
  primaryTranslation: string;
  translationEs: string;
  translationCa: string;
  alternativeTranslations: string[];
  meanings: DictionaryMeaningGroup[];
  synonyms: string[];
  externalSources: string[];
  foundDefinitions: boolean;
  foundTranslation: boolean;
  warning?: string;
}

export function parseDictionaryPair(rawPair?: string | null): {
  pair: DictionaryPair;
  sourceLang: DictionaryLang;
  targetLang: DictionaryLang;
} {
  const normalized = String(rawPair || 'en-es').trim().toLowerCase();
  const match = SUPPORTED_DICTIONARY_PAIRS.find((p) => p.pair === normalized);
  if (match) {
    return {
      pair: match.pair,
      sourceLang: match.source,
      targetLang: match.target,
    };
  }
  return { pair: 'en-es', sourceLang: 'en', targetLang: 'es' };
}

function stripHtmlTagsPlainText(raw: string): string {
  // Decode minimal entities and iteratively remove angle-bracket markup cleanly
  let txt = String(raw || '');
  let prev = '';
  while (txt !== prev) {
    prev = txt;
    txt = txt.replace(/<[^>]*>/g, ' ');
  }
  return txt
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeFreeDictionaryEntries(payload: unknown): {
  phonetic: string;
  audioUrl: string;
  meanings: DictionaryMeaningGroup[];
  synonyms: string[];
} {
  if (!Array.isArray(payload) || payload.length === 0) {
    return { phonetic: '', audioUrl: '', meanings: [], synonyms: [] };
  }

  let phonetic = '';
  let audioUrl = '';
  const meanings: DictionaryMeaningGroup[] = [];
  const synSet = new Set<string>();

  for (const entry of payload as Array<Record<string, any>>) {
    if (!phonetic && typeof entry.phonetic === 'string' && entry.phonetic.trim()) {
      phonetic = entry.phonetic.trim();
    }
    if (Array.isArray(entry.phonetics)) {
      for (const ph of entry.phonetics) {
        if (!phonetic && typeof ph?.text === 'string' && ph.text.trim()) {
          phonetic = ph.text.trim();
        }
        if (!audioUrl && typeof ph?.audio === 'string' && ph.audio.trim().startsWith('https://')) {
          audioUrl = ph.audio.trim();
        }
      }
    }

    if (Array.isArray(entry.meanings)) {
      for (const m of entry.meanings) {
        const partOfSpeech = String(m?.partOfSpeech || '').trim() || 'general';
        if (Array.isArray(m?.synonyms)) {
          for (const s of m.synonyms) {
            if (typeof s === 'string' && s.trim()) synSet.add(s.trim());
          }
        }
        const defs: DictionaryDefinitionItem[] = [];
        if (Array.isArray(m?.definitions)) {
          for (const d of m.definitions.slice(0, 6)) {
            const defText = String(d?.definition || '').trim();
            if (!defText) continue;
            const dSyns: string[] = Array.isArray(d?.synonyms)
              ? d.synonyms.filter((s: unknown) => typeof s === 'string' && s.trim()).slice(0, 8)
              : [];
            for (const ds of dSyns) synSet.add(ds);
            defs.push({
              definition: defText,
              example: typeof d?.example === 'string' && d.example.trim() ? d.example.trim() : undefined,
              synonyms: dSyns,
            });
          }
        }
        if (defs.length > 0) {
          meanings.push({ partOfSpeech, definitions: defs });
        }
      }
    }
  }

  return {
    phonetic,
    audioUrl,
    meanings,
    synonyms: Array.from(synSet).slice(0, 16),
  };
}

export function normalizeWiktionaryPayload(
  payload: unknown,
  lang: DictionaryLang
): DictionaryMeaningGroup[] {
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  const list = Array.isArray(record[lang]) ? (record[lang] as Array<Record<string, any>>) : [];
  const meanings: DictionaryMeaningGroup[] = [];

  for (const item of list) {
    const partOfSpeech = String(item?.partOfSpeech || '').trim() || 'general';
    const defs: DictionaryDefinitionItem[] = [];
    if (Array.isArray(item?.definitions)) {
      for (const d of item.definitions.slice(0, 6)) {
        const cleanDef = stripHtmlTagsPlainText(String(d?.definition || ''));
        if (!cleanDef) continue;
        let example: string | undefined;
        if (Array.isArray(d?.parsedExamples) && d.parsedExamples[0]?.example) {
          example = stripHtmlTagsPlainText(String(d.parsedExamples[0].example));
        } else if (Array.isArray(d?.examples) && d.examples[0]) {
          example = stripHtmlTagsPlainText(String(d.examples[0]));
        }
        defs.push({
          definition: cleanDef,
          example: example || undefined,
          synonyms: [],
        });
      }
    }
    if (defs.length > 0) {
      meanings.push({ partOfSpeech, definitions: defs });
    }
  }
  return meanings;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 5500): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MyStudent-App/1.0 (https://mystudent.app)',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchMyMemoryTranslation(
  query: string,
  from: DictionaryLang,
  to: DictionaryLang
): Promise<{ primary: string; alternatives: string[] }> {
  if (from === to) return { primary: query, alternatives: [] };
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    query
  )}&langpair=${from}|${to}`;
  const data = (await fetchJsonWithTimeout(url)) as Record<string, any> | null;
  if (!data) return { primary: '', alternatives: [] };

  const primary =
    typeof data?.responseData?.translatedText === 'string'
      ? data.responseData.translatedText.trim()
      : '';
  const alts = new Set<string>();
  if (Array.isArray(data?.matches)) {
    for (const m of data.matches) {
      const candidate = typeof m?.translation === 'string' ? m.translation.trim() : '';
      if (
        candidate &&
        candidate.toLowerCase() !== query.toLowerCase() &&
        candidate.toLowerCase() !== primary.toLowerCase()
      ) {
        alts.add(candidate);
      }
    }
  }
  return {
    primary: primary && primary.toUpperCase() !== 'INVALID LANGUAGE PAIR' ? primary : '',
    alternatives: Array.from(alts).slice(0, 6),
  };
}

export async function lookupDictionaryWord(
  rawQuery: string,
  rawPair?: string | null
): Promise<DictionaryLookupResult> {
  const query = String(rawQuery || '').trim().slice(0, 120);
  const { pair, sourceLang, targetLang } = parseDictionaryPair(rawPair);

  if (!query) {
    throw new Error('Introduce una palabra o expresión para buscar.');
  }

  const encoded = encodeURIComponent(query.toLowerCase());
  const externalSources: string[] = [];

  // 1. Fetch definitions + phonetics + audio + synonyms from Free Dictionary API (en/es/fr)
  const freeDictPromise =
    sourceLang === 'en' || sourceLang === 'es' || sourceLang === 'fr'
      ? fetchJsonWithTimeout(`https://api.dictionaryapi.dev/api/v2/entries/${sourceLang}/${encoded}`)
      : Promise.resolve(null);

  // 2. Fetch primary translation, ES translation, and CA translation in parallel
  const primaryTransPromise = fetchMyMemoryTranslation(query, sourceLang, targetLang);
  const esTransPromise =
    sourceLang === 'es'
      ? Promise.resolve({ primary: query, alternatives: [] })
      : targetLang === 'es'
      ? primaryTransPromise
      : fetchMyMemoryTranslation(query, sourceLang, 'es');
  const caTransPromise =
    sourceLang === 'ca'
      ? Promise.resolve({ primary: query, alternatives: [] })
      : targetLang === 'ca'
      ? primaryTransPromise
      : fetchMyMemoryTranslation(query, sourceLang, 'ca');

  const [freeRaw, primaryTrans, esTrans, caTrans] = await Promise.all([
    freeDictPromise,
    primaryTransPromise,
    esTransPromise,
    caTransPromise,
  ]);

  let { phonetic, audioUrl, meanings, synonyms } = normalizeFreeDictionaryEntries(freeRaw);
  if (meanings.length > 0) {
    externalSources.push('Free Dictionary API');
  }

  // Fallback to Wiktionary REST API if Free Dictionary returned no meanings (or for Catalan)
  if (meanings.length === 0) {
    const wikiRaw = await fetchJsonWithTimeout(
      `https://${sourceLang}.wiktionary.org/api/rest_v1/page/definition/${encoded}`
    );
    const wikiMeanings = normalizeWiktionaryPayload(wikiRaw, sourceLang);
    if (wikiMeanings.length > 0) {
      meanings = wikiMeanings;
      externalSources.push('Wiktionary');
    }
  }

  if (primaryTrans.primary) {
    externalSources.push('MyMemory Translation');
  }

  const foundDefinitions = meanings.length > 0;
  const foundTranslation = Boolean(primaryTrans.primary);

  return {
    query,
    pair,
    sourceLang,
    targetLang,
    phonetic,
    audioUrl,
    primaryTranslation: primaryTrans.primary,
    translationEs: esTrans.primary,
    translationCa: caTrans.primary,
    alternativeTranslations: primaryTrans.alternatives,
    meanings,
    synonyms,
    externalSources,
    foundDefinitions,
    foundTranslation,
    ...(foundDefinitions || foundTranslation
      ? {}
      : {
          warning:
            'No se encontraron resultados externos para ese término o los servicios externos no respondieron.',
        }),
  };
}
