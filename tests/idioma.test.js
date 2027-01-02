// Pruebas del idioma ES/EN: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../idioma.js');

test('el diccionario inglés cubre todas las claves del español', () => {
  assert.deepEqual(Object.keys(I.TEXTOS_IDIOMA.en).sort(), Object.keys(I.TEXTOS_IDIOMA.es).sort());
});

test('ningún texto queda vacío en ninguno de los dos idiomas', () => {
  for (const idioma of I.IDIOMAS)
    for (const [clave, texto] of Object.entries(I.TEXTOS_IDIOMA[idioma]))
      assert.ok(texto.trim(), idioma + '/' + clave);
});

test('elegirIsbnPorIdioma prefiere ediciones españolas en es', () => {
  assert.equal(I.elegirIsbnPorIdioma(['9780132350884', '9788401234567'], 'es'), '9788401234567');
  assert.equal(I.elegirIsbnPorIdioma(['9780132350884', '9791387810436'], 'es'), '9791387810436');
});

test('elegirIsbnPorIdioma prefiere ediciones anglófonas en en (Canadá incluido)', () => {
  assert.equal(I.elegirIsbnPorIdioma(['9788401234567', '9780132350884'], 'en'), '9780132350884');
  assert.equal(I.elegirIsbnPorIdioma(['9788401234567', '9781234567897'], 'en'), '9781234567897');
});

test('elegirIsbnPorIdioma sin edición preferida devuelve la primera de 13', () => {
  assert.equal(I.elegirIsbnPorIdioma(['9782070368228'], 'en'), '9782070368228');
  assert.equal(I.elegirIsbnPorIdioma([], 'es'), '');
  assert.equal(I.elegirIsbnPorIdioma(null, 'en'), '');
});

test('normalizarPerfil pasa lo tecleado al id del perfil', () => {
  assert.equal(I.normalizarPerfil('Isabel Bosch'), 'isabelbosch');
  assert.equal(I.normalizarPerfil('  ÁNA  '), 'ana');
  assert.equal(I.normalizarPerfil('luis'), 'luis');
  assert.equal(I.normalizarPerfil(''), '');
  assert.equal(I.normalizarPerfil(null), '');
});
