// Rodar: node teste.js
const assert = require('assert');
const { TEMAS, LETRAS, sortearLetra, comecaCom, anulada, pontuar, maisNova } = require('./regras.js');

assert.equal(new Set(TEMAS).size, TEMAS.length);
let usadas = [];
for (const _ of LETRAS) usadas = sortearLetra(usadas).usadas;
assert.equal(new Set(usadas).size, LETRAS.length); // sem repetir até acabar
assert.equal(sortearLetra(usadas).usadas.length, 1); // acabou: recomeça

assert(comecaCom(' água', 'A') && comecaCom('Érica', 'E') && !comecaCom('', 'A') && !comecaCom('Bola', 'A') && !comecaCom(undefined, 'A'));
assert(anulada(1, 2) && !anulada(1, 3) && anulada(2, 3) && !anulada(0, 1));

const j = (id, respostas, votos = []) => ({ id, respostas, votos });
assert.deepEqual(pontuar([j('a', ['Ana']), j('b', ['ána ']), j('c', ['Alice'])], 'A', 1), { a: 5, b: 5, c: 10 });
assert.deepEqual(pontuar([j('a', ['Ana']), j('b', ['']), j('c', ['Bia'])], 'A', 1), { a: 15, b: 0, c: 0 });
assert.deepEqual(pontuar([j('a', ['Axx', 'Abacate']), j('b', ['Ana', 'Abacaxi'], ['a:0'])], 'A', 2), { a: 10, b: 25 });

assert(maisNova({ v: 1, por: 'a' }, null) && maisNova({ v: 2, por: 'a' }, { v: 1, por: 'b' }));
assert(maisNova({ v: 1, por: 'b' }, { v: 1, por: 'a' }) && !maisNova({ v: 1, por: 'a' }, { v: 1, por: 'a' }));
console.log('ok');
