// Sem servidor próprio: cada celular manda { eu, sala } para todos quando algo muda e a cada 3 s.
// Vence a sala mais nova (ver maisNova). Quem cai ou chega depois se atualiza no próximo envio.
// shortcut: serviços públicos e gratuitos, sem garantia; trocar por um servidor próprio se falharem muito.
const PONTES = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_TEMAS = 12;
const BICHOS = [...'🦊🐼🐸🦁🐵🐯🐨🐷🐙🦄🐔🐧🐶🐱🐰🐻🐮🦉🐢🐝🦖🐳🦋🐞'];

const $ = id => document.getElementById(id);
const el = (tag, texto = '', props = {}) => Object.assign(document.createElement(tag), { textContent: texto }, props);
const bicho = id => { // sempre o mesmo para a mesma pessoa, em todos os celulares
  const b = el('span', BICHOS[[...id].reduce((s, c) => s * 31 + c.charCodeAt() >>> 0, 7) % BICHOS.length], { className: 'bicho' });
  b.setAttribute('aria-hidden', true);
  return b;
};
const aleatorio = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => ALFABETO[b % 32]).join('');

let codigo, eu, sala, chave, topico, pontes = [], batida, relogio, roleta;
let jogadores = new Map();

function mostrar(id) {
  if (!$(id).hidden) return;
  document.querySelectorAll('section').forEach(s => s.hidden = s.id !== id);
  scrollTo(0, 0);
}

// ---------- Conexão ----------
async function derivar(codigo) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(codigo), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 200000, salt: new TextEncoder().encode('stop-em-familia') }, base, 384));
  chave = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  topico = 'stopfam/' + Array.from(bits.slice(32), b => b.toString(16).padStart(2, '0')).join('');
}

async function enviar(extra) {
  if (!eu) return;
  try { localStorage.stop = JSON.stringify({ codigo, eu, sala }); } catch {}
  eu.n = Math.max(Date.now(), eu.n + 1);
  const [k, t, p] = [chave, topico, pontes];
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const dados = new TextEncoder().encode(JSON.stringify({ eu: { ...eu, ...extra }, sala }));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, dados));
  const pacote = new Uint8Array(12 + cifrado.length);
  pacote.set(iv);
  pacote.set(cifrado, 12);
  p.forEach(c => c.connected && c.publish(t, pacote));
}

async function receber(pacote) {
  let m;
  try {
    m = JSON.parse(new TextDecoder().decode(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: pacote.slice(0, 12) }, chave, pacote.slice(12))));
  } catch { return; } // não é da nossa sala
  if (!eu) return;
  if (m.eu.id !== eu.id) {
    const antigo = jogadores.get(m.eu.id);
    if (!antigo || m.eu.n > antigo.n) {
      if (m.eu.saiu) jogadores.delete(m.eu.id);
      else jogadores.set(m.eu.id, { ...m.eu, visto: Date.now() });
      if (!antigo && !m.eu.saiu) enviar(); // apresenta-se logo a quem chegou
    }
  }
  if (m.sala && maisNova(m.sala, sala)) aceitar(m.sala);
  else desenhar();
}

async function conectar(cod, novaSala) {
  let salvo = {};
  try { salvo = JSON.parse(localStorage.stop); } catch {}
  codigo = cod;
  const volta = salvo.codigo === cod;
  const nome = $('nome').value.trim() || salvo.eu?.nome;
  eu = volta ? { ...salvo.eu, nome } : { id: aleatorio(10), nome, n: 0, rodada: '', respostas: [], votos: [], pronto: false };
  sala = null;
  jogadores = new Map();
  $('tituloEspera').textContent = 'Entrando na sala…';
  mostrar('espera');
  await derivar(cod);
  history.replaceState(null, '', '#' + cod);
  pontes = PONTES.map(url => {
    const c = mqtt.connect(url, { keepalive: 15, reconnectPeriod: 2000, connectTimeout: 10000, queueQoSZero: false });
    c.on('connect', () => { c.subscribe(topico, () => enviar()); avisarConexao(); });
    c.on('close', avisarConexao);
    c.on('error', () => {}); // a reconexão é automática
    c.on('message', (_, pacote) => receber(new Uint8Array(pacote)));
    return c;
  });
  batida = setInterval(() => { enviar(); desenhar(); }, 3000);
  const inicial = novaSala || (volta && salvo.sala);
  if (inicial) aceitar(inicial);
  else setTimeout(() => {
    if (codigo === cod && !sala) $('tituloEspera').textContent = 'Ainda não achei essa sala. Confira o código e veja se alguém está com ela aberta.';
  }, 10000);
}

function avisarConexao() {
  // Espera um pouco para não piscar a cada queda rápida.
  setTimeout(() => {
    const fora = !!eu && !pontes.some(c => c.connected);
    $('aviso').hidden = !fora;
    $('aviso').textContent = fora ? 'Sem conexão. Tentando de novo…' : '';
  }, 2500);
}

async function sair() {
  await enviar({ saiu: true });
  clearInterval(batida); clearInterval(relogio); clearInterval(roleta);
  pontes.forEach(c => c.end());
  pontes = [];
  eu = sala = codigo = null;
  try { localStorage.removeItem('stop'); } catch {}
  history.replaceState(null, '', location.pathname);
  $('aviso').hidden = true;
  prepararInicio();
  mostrar('inicio');
}

// ---------- Sala ----------
const idRodada = s => `${s.rodada}${s.letra}`;
const presente = j => j.id === eu.id || Date.now() - j.visto < 20000;
const todos = () => [eu, ...jogadores.values()];
const daRodada = () => todos().filter(j => j.rodada === idRodada(sala)).sort((a, b) => a.id < b.id ? -1 : 1);

function mudar(parte) {
  aceitar({ ...sala, ...parte, v: sala.v + 1, por: eu.id });
}

function aceitar(nova) {
  const antes = sala;
  sala = nova;
  if (nova.fase === 'jogo' && !(antes?.fase === 'jogo' && idRodada(antes) === idRodada(nova))) comecarRodada();
  if (nova.fase !== 'jogo') { clearInterval(relogio); clearInterval(roleta); }
  if (antes?.fase === 'jogo' && nova.fase === 'avaliar') navigator.vibrate?.(300);
  enviar(); // ao parar, isto também entrega as minhas respostas finais
  desenhar();
}

function novaRodada() {
  mudar({ fase: 'jogo', rodada: sala.rodada + 1, ...sortearLetra(sala.usadas) });
}

function fecharPontos() {
  const ganhos = pontuar(daRodada(), sala.letra, sala.temas.length);
  const pontos = { ...sala.pontos };
  for (const id in ganhos) pontos[id] = (pontos[id] || 0) + ganhos[id];
  mudar({ fase: 'pontos', ganhos, pontos });
}

function girar(alvo, letra, fim) {
  let voltas = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 25;
  clearInterval(roleta);
  alvo.classList.remove('saiu');
  roleta = setInterval(() => {
    if (voltas-- > 0) return alvo.textContent = LETRAS[Math.floor(Math.random() * LETRAS.length)];
    clearInterval(roleta);
    alvo.textContent = letra;
    alvo.classList.add('saiu');
    fim();
  }, 80);
}

function comecarRodada() {
  manterTelaAcesa();
  clearInterval(relogio);
  if (eu.rodada !== idRodada(sala)) {
    Object.assign(eu, { rodada: idRodada(sala), respostas: sala.temas.map(() => ''), votos: [], pronto: false });
  }
  $('letraTopo').textContent = sala.letra;
  $('campos').replaceChildren(...sala.temas.map((tema, i) => {
    const rotulo = el('label', tema);
    const campo = el('input', '', { value: eu.respostas[i], maxLength: 40, autocomplete: 'off', enterKeyHint: 'next' });
    campo.oninput = () => { eu.respostas[i] = campo.value; };
    campo.onkeydown = e => {
      if (e.key === 'Enter') (rotulo.nextElementSibling?.querySelector('input') || campo).focus();
    };
    rotulo.append(campo);
    return rotulo;
  }));
  mostrar('roleta');
  girar($('letraRoleta'), sala.letra, () => {
    roleta = setTimeout(() => {
      mostrar('jogo');
      $('campos').querySelector('input').focus();
      contarTempo();
    }, 1200);
  });
}

function contarTempo() {
  const total = sala.tempo || 300; // 0 era o antigo "sem limite"
  const fim = Date.now() + total * 1000;
  const passo = () => {
    const falta = Math.ceil((fim - Date.now()) / 1000);
    $('barra').style.transform = `scaleX(${Math.max(0, falta / total)})`;
    $('topo').classList.toggle('acabando', falta <= 10);
    if (falta <= 0) return mudar({ fase: 'avaliar' });
    $('relogio').textContent = `${Math.floor(falta / 60)}:${String(falta % 60).padStart(2, '0')}`;
  };
  relogio = setInterval(passo, 250);
  passo();
}

// ---------- Telas ----------
function desenhar() {
  if (!eu || !sala || sala.fase === 'jogo') return; // durante o jogo nada redesenha os campos
  const foco = document.activeElement?.dataset?.foco;
  ({ lobby: desenharLobby, avaliar: desenharAvaliar, pontos: desenharPontos })[sala.fase]();
  if (foco) document.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
}

function desenharLobby() {
  $('codigo').textContent = codigo;
  $('pessoas').replaceChildren(...todos().map(j => {
    const li = el('li', '', { className: presente(j) ? '' : 'ausente' });
    li.append(bicho(j.id), j.nome + (j.id === eu.id ? ' (você)' : ''));
    return li;
  }));
  $('temas').replaceChildren(...[...new Set([...TEMAS, ...sala.temas])].map(t => {
    const b = el('button', t);
    const dentro = sala.temas.includes(t);
    b.dataset.foco = 't' + t;
    b.setAttribute('aria-pressed', dentro);
    b.disabled = !dentro && sala.temas.length >= MAX_TEMAS;
    b.onclick = () => mudar({ temas: dentro ? sala.temas.filter(x => x !== t) : [...sala.temas, t] });
    return b;
  }));
  if (document.activeElement !== $('tempo')) $('tempo').value = (sala.tempo || 300) / 60; // não apaga o que está sendo digitado
  $('comecar').disabled = !sala.temas.length;
  mostrar('lobby');
}

function desenharAvaliar() {
  const js = daRodada();
  if (eu.rodada !== idRodada(sala)) {
    $('tituloEspera').textContent = 'A família está avaliando esta rodada. Você entra na próxima.';
    return mostrar('espera');
  }
  $('respostas').replaceChildren(...sala.temas.map((tema, t) => {
    const caixa = el('div', '', { className: 'cartao' });
    const lista = el('ul');
    for (const j of js) {
      const alvo = `${j.id}:${t}`;
      const votos = js.filter(o => o.votos.includes(alvo)).length;
      const certa = comecaCom(j.respostas[t], sala.letra);
      const li = el('li');
      const texto = el('span', '', { className: 'texto' });
      texto.append(el('small', j.nome), el('strong', j.respostas[t]?.trim() || '—',
        { className: certa && !anulada(votos, js.length) ? '' : 'fora' }));
      li.append(bicho(j.id), texto);
      if (certa && j.id !== eu.id) {
        const meu = eu.votos.includes(alvo);
        const b = el('button', 'Não vale' + (votos ? ` (${votos})` : ''));
        b.dataset.foco = 'v' + alvo;
        b.setAttribute('aria-pressed', meu);
        b.setAttribute('aria-label', `Não vale: ${j.respostas[t]}, de ${j.nome}`);
        b.onclick = () => {
          eu.votos = meu ? eu.votos.filter(v => v !== alvo) : [...eu.votos, alvo];
          enviar(); desenhar();
        };
        li.append(b);
      } else if (votos) li.append(el('small', `Não vale (${votos})`));
      lista.append(li);
    }
    caixa.append(el('h3', tema), lista);
    return caixa;
  }));
  const faltam = js.filter(j => !j.pronto && presente(j));
  $('pronto').hidden = eu.pronto;
  $('semEsperar').hidden = !eu.pronto;
  $('faltam').textContent = eu.pronto ? `Falta: ${faltam.map(j => j.nome).join(', ')}` : '';
  mostrar('avaliar');
  if (!faltam.length) fecharPontos();
}

function desenharPontos() {
  const lista = todos().map(j => ({ id: j.id, nome: j.nome, total: sala.pontos[j.id] || 0, ganho: sala.ganhos[j.id] || 0 }))
    .sort((a, b) => b.total - a.total);
  $('tituloPontos').textContent = `Placar da rodada ${sala.rodada}`;
  $('placar').replaceChildren(...lista.map((j, i) => {
    const li = el('li');
    const total = el('span', j.total, { className: 'total' });
    total.append(el('small', `+${j.ganho} na rodada`));
    li.append(el('span', ['🥇', '🥈', '🥉'][i] || i + 1, { className: 'lugar' }), bicho(j.id), el('span', j.nome), total);
    return li;
  }));
  mostrar('pontos');
}

// ---------- Botões ----------
function manterTelaAcesa() { navigator.wakeLock?.request('screen').catch(() => {}); }
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !eu) return;
  manterTelaAcesa();
  pontes.forEach(c => c.connected || c.reconnect());
  enviar();
});

function comNome(acao) {
  if (!$('nome').value.trim()) { $('erro').textContent = 'Escreva o seu nome primeiro.'; return $('nome').focus(); }
  $('erro').textContent = '';
  try { localStorage.nome = $('nome').value.trim(); } catch {}
  manterTelaAcesa();
  acao();
}

$('criar').onclick = () => comNome(() => conectar(aleatorio(6), {
  v: 1, por: '', fase: 'lobby', rodada: 0, letra: '', usadas: [], temas: TEMAS.slice(0, 8), tempo: 300, pontos: {}, ganhos: {},
}));
$('entrar').onclick = () => comNome(() => {
  const cod = $('entrada').value.trim().toUpperCase();
  if (cod.length !== 6) return $('erro').textContent = 'O código da sala tem 6 letras e números.';
  conectar(cod);
});
document.querySelectorAll('[data-sair]').forEach(b => b.onclick = sair);

$('convidar').onclick = async () => {
  try {
    if (navigator.share) return await navigator.share({ title: 'Stop em Família', text: `Entre na sala ${codigo}`, url: location.href });
    await navigator.clipboard.writeText(location.href);
    $('convidar').textContent = 'Link copiado!';
  } catch (e) {
    if (e.name !== 'AbortError') $('convidar').textContent = 'Passe o código da sala para a família';
  }
};
$('formTema').onsubmit = e => {
  e.preventDefault();
  const t = $('novoTema').value.trim();
  if (!t || sala.temas.length >= MAX_TEMAS) return;
  if (!sala.temas.includes(t)) mudar({ temas: [...sala.temas, t] });
  $('novoTema').value = '';
};
$('tempo').oninput = () => {
  const minutos = Number($('tempo').value);
  if (Number.isInteger(minutos) && minutos >= 1 && minutos <= 60) mudar({ tempo: minutos * 60 });
};
const somarMinuto = n => mudar({ tempo: Math.min(60, Math.max(1, (sala.tempo || 300) / 60 + n)) * 60 });
$('menos').onclick = () => somarMinuto(-1);
$('mais').onclick = () => somarMinuto(1);
$('tempo').onblur = desenhar; // valor inválido volta para o último que valeu
$('comecar').onclick = $('proxima').onclick = novaRodada;
$('pronto').onclick = () => { eu.pronto = true; enviar(); desenhar(); };
$('semEsperar').onclick = fecharPontos;
$('mudarTemas').onclick = () => mudar({ fase: 'lobby' });
$('zerar').onclick = () => mudar({ pontos: {}, ganhos: {} });

let soltas = [];
$('abrirLetra').onclick = () => mostrar('sorteador');
$('fecharLetra').onclick = () => mostrar('inicio');
$('sortear').onclick = () => {
  const r = sortearLetra(soltas);
  soltas = r.usadas;
  $('sortear').disabled = true;
  girar($('letraSolta'), r.letra, () => {
    $('sortear').disabled = false;
    $('jaForam').textContent = `Já saíram: ${soltas.join(', ')}`;
  });
};

function prepararInicio() {
  const cod = location.hash.slice(1).toUpperCase();
  try { $('nome').value ||= localStorage.nome || ''; } catch {}
  $('entrada').value = cod;
  $('criar').hidden = !!cod;
  $('convite').textContent = cod ? 'Chamaram você para jogar! Escreva o seu nome e toque em Entrar.' : 'Todo mundo na mesma sala, cada um no seu celular.';
}
prepararInicio();
try {
  const salvo = JSON.parse(localStorage.stop);
  if (salvo.codigo === location.hash.slice(1)) conectar(salvo.codigo); // recarregou a página no meio do jogo
} catch {}
addEventListener('hashchange', () => location.reload()); // abriu o link de outra sala na mesma aba
