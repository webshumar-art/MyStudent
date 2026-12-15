import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  dictionaryHistory,
  vocabularyCollections,
  vocabularyEntries,
} from '../db/schema.ts';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { getSmartStudySchemaStatus } from '../services/smartStudySchema.ts';
import {
  lookupDictionaryWord,
  parseDictionaryPair,
  SUPPORTED_DICTIONARY_PAIRS,
} from '../services/dictionary/DictionaryService.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

router.get('/pairs', (_req, res) => {
  res.json({ pairs: SUPPORTED_DICTIONARY_PAIRS });
});

router.get('/lookup', async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const pairParam = String(req.query.pair || 'en-es').trim();
    if (!q) {
      return res.status(400).json({ error: 'Introduce una palabra para consultar.' });
    }

    const result = await lookupDictionaryWord(q, pairParam);
    const schema = await getSmartStudySchemaStatus();
    let historyEntry: typeof dictionaryHistory.$inferSelect | null = null;

    if (schema.dictionaryV1) {
      const userId = req.profile!.id;
      const existing = await db
        .select()
        .from(dictionaryHistory)
        .where(
          and(
            eq(dictionaryHistory.userId, userId),
            eq(dictionaryHistory.query, result.query.toLowerCase()),
            eq(dictionaryHistory.sourceLang, result.sourceLang),
            eq(dictionaryHistory.targetLang, result.targetLang)
          )
        )
        .limit(1);

      if (existing[0]) {
        const [updated] = await db
          .update(dictionaryHistory)
          .set({
            resultSnapshotJson: result as unknown as Record<string, unknown>,
            updatedAt: new Date(),
          })
          .where(eq(dictionaryHistory.id, existing[0].id))
          .returning();
        historyEntry = updated || existing[0];
      } else {
        const [inserted] = await db
          .insert(dictionaryHistory)
          .values({
            userId,
            query: result.query.toLowerCase(),
            sourceLang: result.sourceLang,
            targetLang: result.targetLang,
            isFavorite: false,
            resultSnapshotJson: result as unknown as Record<string, unknown>,
          })
          .returning();
        historyEntry = inserted || null;
      }
    }

    res.json({
      schemaReady: schema.dictionaryV1,
      result,
      historyEntry,
    });
  } catch (error) {
    console.error('GET /dictionary/lookup error:', error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'No se pudo consultar el diccionario externo.',
    });
  }
});

router.get('/history', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.json({ schemaReady: false, history: [] });
    }
    const rows = await db
      .select()
      .from(dictionaryHistory)
      .where(eq(dictionaryHistory.userId, req.profile!.id))
      .orderBy(desc(dictionaryHistory.updatedAt))
      .limit(50);

    res.json({ schemaReady: true, history: rows });
  } catch (error) {
    console.error('GET /dictionary/history error:', error);
    res.status(500).json({ error: 'No se pudo cargar el historial del diccionario.' });
  }
});

router.patch('/history/:id/favorite', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.status(409).json({ error: 'Migración de diccionario pendiente.' });
    }
    const [existing] = await db
      .select()
      .from(dictionaryHistory)
      .where(
        and(
          eq(dictionaryHistory.id, req.params.id),
          eq(dictionaryHistory.userId, req.profile!.id)
        )
      )
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Entrada de historial no encontrada.' });
    }

    const nextFav =
      req.body.isFavorite !== undefined ? Boolean(req.body.isFavorite) : !existing.isFavorite;
    const [updated] = await db
      .update(dictionaryHistory)
      .set({ isFavorite: nextFav, updatedAt: new Date() })
      .where(eq(dictionaryHistory.id, existing.id))
      .returning();

    res.json({ historyEntry: updated });
  } catch (error) {
    console.error('PATCH /dictionary/history/:id/favorite error:', error);
    res.status(500).json({ error: 'No se pudo actualizar favorito.' });
  }
});

router.delete('/history/:id', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.status(409).json({ error: 'Migración de diccionario pendiente.' });
    }
    const [deleted] = await db
      .delete(dictionaryHistory)
      .where(
        and(
          eq(dictionaryHistory.id, req.params.id),
          eq(dictionaryHistory.userId, req.profile!.id)
        )
      )
      .returning();
    if (!deleted) {
      return res.status(404).json({ error: 'Entrada no encontrada.' });
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /dictionary/history/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar del historial.' });
  }
});

// ==================== COLLECTIONS ("Mi vocabulario") ====================
router.get('/collections', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.json({ schemaReady: false, collections: [] });
    }
    const cols = await db
      .select()
      .from(vocabularyCollections)
      .where(eq(vocabularyCollections.userId, req.profile!.id))
      .orderBy(desc(vocabularyCollections.updatedAt));
    res.json({ schemaReady: true, collections: cols });
  } catch (error) {
    console.error('GET /dictionary/collections error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las colecciones.' });
  }
});

router.post('/collections', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.status(409).json({ error: 'Migración de diccionario pendiente.' });
    }
    const name = String(req.body.name || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'El nombre de la colección es obligatorio.' });
    }
    const { pair } = parseDictionaryPair(req.body.languagePair);
    const [created] = await db
      .insert(vocabularyCollections)
      .values({
        userId: req.profile!.id,
        name,
        languagePair: pair,
        description: String(req.body.description || '').trim(),
        color: String(req.body.color || '#2563EB').trim(),
      })
      .returning();
    res.status(201).json({ collection: created });
  } catch (error) {
    console.error('POST /dictionary/collections error:', error);
    res.status(500).json({ error: 'No se pudo crear la colección.' });
  }
});

router.patch('/collections/:id', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.status(409).json({ error: 'Migración de diccionario pendiente.' });
    }
    const [existing] = await db
      .select()
      .from(vocabularyCollections)
      .where(
        and(
          eq(vocabularyCollections.id, req.params.id),
          eq(vocabularyCollections.userId, req.profile!.id)
        )
      )
      .limit(1);
    if (!existing) {
      return res.status(404).json({ error: 'Colección no encontrada.' });
    }
    const [updated] = await db
      .update(vocabularyCollections)
      .set({
        ...(req.body.name !== undefined ? { name: String(req.body.name).trim() } : {}),
        ...(req.body.languagePair !== undefined
          ? { languagePair: parseDictionaryPair(req.body.languagePair).pair }
          : {}),
        ...(req.body.description !== undefined
          ? { description: String(req.body.description).trim() }
          : {}),
        ...(req.body.color !== undefined ? { color: String(req.body.color).trim() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(vocabularyCollections.id, existing.id))
      .returning();

    res.json({ collection: updated });
  } catch (error) {
    console.error('PATCH /dictionary/collections/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la colección.' });
  }
});

router.delete('/collections/:id', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.status(409).json({ error: 'Migración de diccionario pendiente.' });
    }
    const [deleted] = await db
      .delete(vocabularyCollections)
      .where(
        and(
          eq(vocabularyCollections.id, req.params.id),
          eq(vocabularyCollections.userId, req.profile!.id)
        )
      )
      .returning();
    if (!deleted) {
      return res.status(404).json({ error: 'Colección no encontrada.' });
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /dictionary/collections/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la colección.' });
  }
});

// ==================== PERSONAL VOCABULARY ENTRIES ====================
router.get('/vocabulary', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.json({ schemaReady: false, entries: [] });
    }
    const entries = await db
      .select()
      .from(vocabularyEntries)
      .where(eq(vocabularyEntries.userId, req.profile!.id))
      .orderBy(desc(vocabularyEntries.createdAt));

    const collectionId = String(req.query.collectionId || '').trim();
    const favoriteOnly = String(req.query.favoriteOnly || '') === 'true';
    const q = String(req.query.q || '').trim().toLowerCase();

    const filtered = entries.filter((item) => {
      if (collectionId === 'NONE' && item.collectionId !== null) return false;
      if (collectionId && collectionId !== 'ALL' && collectionId !== 'NONE' && item.collectionId !== collectionId) {
        return false;
      }
      if (favoriteOnly && !item.isFavorite) return false;
      if (
        q &&
        !item.word.toLowerCase().includes(q) &&
        !item.translationEs.toLowerCase().includes(q) &&
        !item.translationCa.toLowerCase().includes(q) &&
        !item.translationTarget.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    res.json({ schemaReady: true, entries: filtered });
  } catch (error) {
    console.error('GET /dictionary/vocabulary error:', error);
    res.status(500).json({ error: 'No se pudo cargar tu vocabulario.' });
  }
});

router.post('/vocabulary', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.status(409).json({ error: 'Migración de diccionario pendiente.' });
    }
    const word = String(req.body.word || '').trim();
    if (!word) {
      return res.status(400).json({ error: 'La palabra es obligatoria.' });
    }
    const userId = req.profile!.id;
    let collectionId: string | null = req.body.collectionId ? String(req.body.collectionId) : null;
    if (collectionId) {
      const [col] = await db
        .select({ id: vocabularyCollections.id })
        .from(vocabularyCollections)
        .where(and(eq(vocabularyCollections.id, collectionId), eq(vocabularyCollections.userId, userId)))
        .limit(1);
      if (!col) collectionId = null;
    }

    const synonyms = Array.isArray(req.body.synonymsJson)
      ? req.body.synonymsJson.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 15)
      : [];

    const [created] = await db
      .insert(vocabularyEntries)
      .values({
        userId,
        collectionId,
        word,
        sourceLang: String(req.body.sourceLang || 'en').trim().slice(0, 10),
        targetLang: String(req.body.targetLang || 'es').trim().slice(0, 10),
        translationEs: String(req.body.translationEs || '').trim(),
        translationCa: String(req.body.translationCa || '').trim(),
        translationTarget: String(req.body.translationTarget || '').trim(),
        definition: String(req.body.definition || '').trim(),
        example: String(req.body.example || '').trim(),
        phonetic: String(req.body.phonetic || '').trim(),
        audioUrl: String(req.body.audioUrl || '').trim(),
        partOfSpeech: String(req.body.partOfSpeech || '').trim(),
        synonymsJson: synonyms,
        notes: String(req.body.notes || '').trim(),
        isFavorite: Boolean(req.body.isFavorite),
      })
      .returning();

    res.status(201).json({ entry: created });
  } catch (error) {
    console.error('POST /dictionary/vocabulary error:', error);
    res.status(500).json({ error: 'No se pudo guardar en Mi vocabulario.' });
  }
});

router.patch('/vocabulary/:id', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.status(409).json({ error: 'Migración de diccionario pendiente.' });
    }
    const userId = req.profile!.id;
    const [existing] = await db
      .select()
      .from(vocabularyEntries)
      .where(and(eq(vocabularyEntries.id, req.params.id), eq(vocabularyEntries.userId, userId)))
      .limit(1);
    if (!existing) {
      return res.status(404).json({ error: 'Palabra no encontrada.' });
    }

    const [updated] = await db
      .update(vocabularyEntries)
      .set({
        ...(req.body.collectionId !== undefined
          ? { collectionId: req.body.collectionId ? String(req.body.collectionId) : null }
          : {}),
        ...(req.body.translationEs !== undefined
          ? { translationEs: String(req.body.translationEs).trim() }
          : {}),
        ...(req.body.translationCa !== undefined
          ? { translationCa: String(req.body.translationCa).trim() }
          : {}),
        ...(req.body.translationTarget !== undefined
          ? { translationTarget: String(req.body.translationTarget).trim() }
          : {}),
        ...(req.body.definition !== undefined
          ? { definition: String(req.body.definition).trim() }
          : {}),
        ...(req.body.example !== undefined ? { example: String(req.body.example).trim() } : {}),
        ...(req.body.notes !== undefined ? { notes: String(req.body.notes).trim() } : {}),
        ...(req.body.isFavorite !== undefined ? { isFavorite: Boolean(req.body.isFavorite) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(vocabularyEntries.id, existing.id))
      .returning();

    res.json({ entry: updated });
  } catch (error) {
    console.error('PATCH /dictionary/vocabulary/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la palabra.' });
  }
});

router.post('/vocabulary/:id/review', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.status(409).json({ error: 'Migración de diccionario pendiente.' });
    }
    const userId = req.profile!.id;
    const [existing] = await db
      .select()
      .from(vocabularyEntries)
      .where(and(eq(vocabularyEntries.id, req.params.id), eq(vocabularyEntries.userId, userId)))
      .limit(1);
    if (!existing) {
      return res.status(404).json({ error: 'Palabra no encontrada.' });
    }

    const correct = Boolean(req.body.correct);
    const nextMastery = correct
      ? Math.min(5, (existing.masteryLevel || 0) + 1)
      : Math.max(0, (existing.masteryLevel || 0) - 1);

    const [updated] = await db
      .update(vocabularyEntries)
      .set({
        reviewCount: (existing.reviewCount || 0) + 1,
        masteryLevel: nextMastery,
        lastReviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(vocabularyEntries.id, existing.id))
      .returning();

    res.json({ entry: updated });
  } catch (error) {
    console.error('POST /dictionary/vocabulary/:id/review error:', error);
    res.status(500).json({ error: 'No se pudo registrar el repaso.' });
  }
});

router.delete('/vocabulary/:id', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.dictionaryV1) {
      return res.status(409).json({ error: 'Migración de diccionario pendiente.' });
    }
    const [deleted] = await db
      .delete(vocabularyEntries)
      .where(
        and(eq(vocabularyEntries.id, req.params.id), eq(vocabularyEntries.userId, req.profile!.id))
      )
      .returning();
    if (!deleted) {
      return res.status(404).json({ error: 'Palabra no encontrada.' });
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /dictionary/vocabulary/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la palabra.' });
  }
});

export default router;
