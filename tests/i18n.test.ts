import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translateString, splitAffixes, cleanLeadingAffix, matchCase } from '../src/i18n/autoTranslate.ts';
import { lookupWithInflection, contractCatalan, fixEnglishGrammar } from '../src/i18n/vocabDict.ts';

test('1. splitAffixes parses prefixes and suffixes cleanly', () => {
  const r1 = splitAffixes('¿Seguro que deseas eliminar?');
  assert.equal(r1.leading, '¿');
  assert.equal(r1.core, 'Seguro que deseas eliminar');
  assert.equal(r1.trailing, '?');

  const r2 = splitAffixes('1. Abre la aplicación');
  assert.equal(r2.leading, '1. ');
  assert.equal(r2.core, 'Abre la aplicación');
  assert.equal(r2.trailing, '');

  const r3 = splitAffixes('· Guardado automáticamente...');
  assert.equal(r3.leading, '· ');
  assert.equal(r3.core, 'Guardado automáticamente');
  assert.equal(r3.trailing, '...');

  const r4 = splitAffixes('¡Enhorabuena! +50 XP');
  assert.equal(r4.leading, '¡');
  assert.equal(r4.core, 'Enhorabuena! +50');
  assert.equal(r4.trailing, ' XP');
});

test('2. cleanLeadingAffix removes inverted Spanish ¿ and ¡ for Catalan and English', () => {
  assert.equal(cleanLeadingAffix('¿', 'ca'), '');
  assert.equal(cleanLeadingAffix('¿', 'en'), '');
  assert.equal(cleanLeadingAffix('¿', 'es'), '¿');
  assert.equal(cleanLeadingAffix('¡', 'ca'), '');
  assert.equal(cleanLeadingAffix('¡', 'en'), '');
  assert.equal(cleanLeadingAffix('· ¡', 'en'), '· ');
});

test('3. matchCase preserves casing', () => {
  assert.equal(matchCase('GUARDAR', 'desar'), 'DESAR');
  assert.equal(matchCase('Guardar', 'desar'), 'Desar');
  assert.equal(matchCase('guardar', 'desar'), 'desar');
});

test('4. translateString handles exact phrases with affixes', () => {
  assert.equal(translateString('Guardar cambios', 'ca'), 'Desar canvis');
  assert.equal(translateString('Guardar cambios', 'en'), 'Save changes');
  assert.equal(translateString('· Guardar cambios...', 'ca'), '· Desar canvis...');
  assert.equal(translateString('· Guardar cambios...', 'en'), '· Save changes...');
});

test('5. translateString handles inverted questions in Catalan and English', () => {
  const ca = translateString('¿Eliminar?', 'ca');
  const en = translateString('¿Eliminar?', 'en');
  assert.equal(ca, 'Elimina?');
  assert.equal(en, 'Delete?');
  assert.ok(!ca.startsWith('¿'));
  assert.ok(!en.startsWith('¿'));
});

test('6. translateString handles compound terms in arbitrary sentences', () => {
  const ca = translateString('Edición en tiempo real activada', 'ca');
  const en = translateString('Edición en tiempo real activada', 'en');
  assert.ok(ca.includes('temps real'));
  assert.ok(en.includes('real time'));
});

test('7. lookupWithInflection handles plurals and gender inflections', () => {
  assert.equal(lookupWithInflection('categorías', 'ca'), 'categories');
  assert.equal(lookupWithInflection('categorías', 'en'), 'categories');
  assert.equal(lookupWithInflection('representantes', 'ca'), 'representants');
  assert.equal(lookupWithInflection('representantes', 'en'), 'representatives');
  assert.equal(lookupWithInflection('inalámbrica', 'ca'), 'sense fil');
  assert.equal(lookupWithInflection('inalámbrica', 'en'), 'wireless');
});

test('8. contractCatalan and fixEnglishGrammar apply grammatical elisions', () => {
  assert.equal(contractCatalan('de el estudiant'), 'del estudiant');
  assert.equal(contractCatalan('a els companys'), 'als companys');
  assert.equal(contractCatalan('de aigua'), "d'aigua");
  assert.equal(fixEnglishGrammar('the your profile'), 'your profile');
  assert.equal(fixEnglishGrammar('a exam'), 'an exam');
});

test('9. translateString returns exact source on Spanish locale', () => {
  assert.equal(translateString('¿Eliminar?', 'es'), '¿Eliminar?');
  assert.equal(translateString('Guardar cambios', 'es'), 'Guardar cambios');
});

test('10. translateString handles MyStudent AI Connect, Audio Mixer Pro, Mis listas, and brand casing', () => {
  assert.equal(translateString('Adjuntar e importar', 'ca'), 'Adjuntar i importar');
  assert.equal(translateString('Adjuntar e importar', 'en'), 'Attach & Import');

  assert.equal(translateString('Cuentas conectadas y servicios externos', 'ca'), 'Comptes connectats i serveis externs');
  assert.equal(translateString('Cuentas conectadas y servicios externos', 'en'), 'Connected accounts and external services');

  assert.equal(translateString('Mis listas', 'ca'), 'Les meves llistes');
  assert.equal(translateString('Mis listas', 'en'), 'My playlists');

  assert.equal(translateString('Solo metadatos', 'ca'), 'Només metadades');
  assert.equal(translateString('Solo metadatos', 'en'), 'Metadata only');

  assert.equal(translateString('Mezclador Pro', 'ca'), 'Mesclador Pro');
  assert.equal(translateString('Mezclador Pro', 'en'), 'Pro Mixer');

  assert.equal(translateString('Sábado', 'ca'), 'Dissabte');
  assert.equal(translateString('Sábado', 'en'), 'Saturday');

  // Proper-noun preservation inside fallback sentence translations
  const driveCa = translateString('Importar archivo de Google Drive ahora', 'ca');
  const driveEn = translateString('Importar archivo de Google Drive ahora', 'en');
  assert.ok(driveCa.includes('Google Drive'), `Expected Google Drive in "${driveCa}"`);
  assert.ok(driveEn.includes('Google Drive'), `Expected Google Drive in "${driveEn}"`);

  const aiEn = translateString('Abrir analizador en MyStudent AI', 'en');
  assert.ok(aiEn.includes('MyStudent AI'), `Expected MyStudent AI in "${aiEn}"`);
});

