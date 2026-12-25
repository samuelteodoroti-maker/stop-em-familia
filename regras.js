const TEMAS = ['Nome', 'Animal', 'Cor', 'Fruta', 'Comida', 'Objeto', 'Cidade, estado ou país', 'Profissão',
  'Personagem bíblico', 'Filme ou série', 'Famoso', 'Marca', 'Carro', 'Time de futebol', 'Parte do corpo',
  'Cantor ou banda', 'Desenho animado', 'Tem na cozinha', 'Minha sogra é', 'Motivo para chegar atrasado'];

// Sem K, W, X, Y e Z: quase ninguém completa a rodada com elas.
const LETRAS = [...'ABCDEFGHIJLMNOPQRSTUV'];

function sortearLetra(usadas) {
  let livres = LETRAS.filter(l => !usadas.includes(l));
  if (!livres.length) { usadas = []; livres = LETRAS; }
  const letra = livres[Math.floor(Math.random() * livres.length)];
  return { letra, usadas: [...usadas, letra] };
}

const normalizar = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().replace(/\s+/g, ' ');
const comecaCom = (resposta, letra) => normalizar(resposta).startsWith(letra);

// Cai a resposta que mais da metade dos outros jogadores marcou como "não vale".
const anulada = (votos, jogadores) => votos > (jogadores - 1) / 2;

// jogadores: [{ id, respostas: [texto por tema], votos: ['idDoJogador:indiceDoTema'] }]
// Única 10, repetida 5, só uma pessoa acertou o tema 15.
function pontuar(jogadores, letra, quantosTemas) {
  const pontos = Object.fromEntries(jogadores.map(j => [j.id, 0]));
  for (let t = 0; t < quantosTemas; t++) {
    const validas = jogadores.filter(j => comecaCom(j.respostas[t], letra) &&
      !anulada(jogadores.filter(o => o.votos.includes(`${j.id}:${t}`)).length, jogadores.length));
    for (const j of validas) {
      const iguais = validas.filter(o => normalizar(o.respostas[t]) === normalizar(j.respostas[t])).length;
      pontos[j.id] += iguais > 1 ? 5 : validas.length === 1 && jogadores.length > 1 ? 15 : 10;
    }
  }
  return pontos;
}

// Dois celulares podem mudar a sala ao mesmo tempo: todos ficam com a mesma mudança.
const maisNova = (a, b) => !b || a.v > b.v || (a.v === b.v && a.por > b.por);

if (typeof module !== 'undefined') module.exports = { TEMAS, LETRAS, sortearLetra, comecaCom, anulada, pontuar, maisNova };
