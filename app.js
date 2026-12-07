import { criarStore, modoLocal, COLECOES } from './store.js?v=5.31.1';
import * as C from './calc.js?v=5.31.1';
import * as P from './planos.js?v=5.31.1';
import * as L from './lock.js?v=5.31.1';
import { interpretar, marcar } from './parser.js?v=5.31.1';
import { icone, vigiarEmojis } from './icons.js?v=5.31.1';
import * as H from './hoje.js?v=5.31.1';
import * as F from './folego.js?v=5.31.1';
import * as V from './dividas.js?v=5.31.1';
import * as U from './ui.js?v=5.31.1';
import * as G from './grupos.js?v=5.31.1';
import * as K from './caixa.js?v=5.31.1';
import { comTempo, buscar, carregarScript } from './rede.js?v=5.31.1';
import { verificarHumano, PORTEIRO } from './turnstile.js?v=5.31.1';
import * as A from './ajuda.js?v=5.31.1';
import * as CX from './caixinhas.js?v=5.31.1';
import * as FE from './fechamento.js?v=5.31.1';
import * as AS from './assinaturas.js?v=5.31.1';
import * as VT from './voltar.js?v=5.31.1';

const VERSAO = '5.31.1';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

// ---------------- Estado ----------------
let store;
let usuario = null;
let ym = C.ymAtual();
let tela = 'inicio';
let sub = 'apagar';
let ocultar = localStorage.getItem('fin-ocultar') === '1' || localStorage.getItem('fin-ocultar-abrir') === '1';
const D = Object.fromEntries(COLECOES.map((c) => [c, []]));
const srv = {};
let syncStatus = '';
let configVista = false;
let apagando = false;
const prefs = () => D.config.find((x) => x.id === 'prefs') || {};
const modCom = () => !!prefs().modComissoes;
let filtroEmpresa = '';
let diaSel = null;
let dicasAbertas = false;
document.addEventListener('toggle', (e) => { if (e.target.matches && e.target.matches('details.dicas')) dicasAbertas = e.target.open; }, true);
const salvarPrefs = (mud) => { const { id, ...atual } = prefs(); store.definir('config', 'prefs', { ...atual, ...mud }); };
let paradas = [];
const geradosNestaSessao = new Set();

const fmt = (v) => (ocultar ? 'R$ ••••' : brl.format(Number(v) || 0));
const fmtCurto = (v) => (ocultar ? '••' : new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(v || 0));

const ICON_OLHO = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_OLHO_OFF = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg>';

// desfazer: função opcional; mostra o botão "Desfazer" por 5 s.
function toast(msg, desfazer) {
  const t = $('#toast');
  t.textContent = msg; t.classList.remove('hidden');
  if (desfazer) {
    const b = document.createElement('button');
    b.className = 'toast-btn'; b.textContent = 'Desfazer';
    b.onclick = () => { desfazer(); t.classList.add('hidden'); };
    t.append(b);
  }
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), desfazer ? 5000 : 2400);
}

// Indicador discreto de gravação: "Salvo" some sozinho; sem internet fica "Sem internet · sincroniza depois".
let gravando = 0;
function mostrarSync(agora) {
  const el = $('#sync'); if (!el || modoLocal) return;
  const off = !navigator.onLine;
  clearTimeout(mostrarSync._t);
  el.className = 'sync' + (off ? ' off' : '');
  el.textContent = off ? (gravando ? 'Sem internet · sincroniza depois' : 'Sem internet') : gravando ? 'Salvando…' : 'Salvo ✓';
  if (!off && !gravando && !agora) { el.classList.add('hidden'); return; }
  if (!off && !gravando) mostrarSync._t = setTimeout(() => el.classList.add('hidden'), 1800);
}
function vigiarGravacoes() {
  if (modoLocal) return;
  for (const m of ['adicionar', 'definir', 'atualizar', 'remover', 'definirGasto', 'removerGasto', 'definirItem', 'atualizarItem', 'removerItem', 'acertarGrupo', 'removerAcertoGrupo']) {
    const f = store[m]; if (typeof f !== 'function') continue;
    store[m] = (...args) => {
      const r = f.apply(store, args); gravando++; mostrarSync();
      store.gravado().catch(() => {}).finally(() => { gravando = Math.max(0, gravando - 1); mostrarSync(true); });
      return r;
    };
  }
}

const carteira = (id) => D.carteiras.find((c) => c.id === id);
// Linha de transferência: neutra em Movimentos; com `ref` (tela da conta), mostra se entrou ou saiu dela.
function linhaTransf(t, ref) {
  const sai = ref && t.de === ref; const entra = ref && t.para === ref;
  const tit = ref ? (sai ? `Para ${nomeConta(t.para)}` : `De ${nomeConta(t.de)}`) : `${nomeConta(t.de)} → ${nomeConta(t.para)}`;
  return `<div class="row clic" ${t.metaId ? `data-a="editar-meta" data-id="${t.metaId}"` : `data-a="editar-transf" data-id="${t.id}"`}>
    <div class="ic" style="--c:#60a5fa">🔁</div>
    <div class="info"><div class="t">${esc(tit)}</div><div class="m">${C.dataBR(t.data)}${t.metaId ? ' · caixinha' : ' · transferência'}</div></div>
    <div class="v ${entra ? 'pos' : ''}">${sai ? '− ' : entra ? '+ ' : ''}${fmt(t.valor)}</div></div>`;
}

// Nome de conta ou de caixinha (transferências para caixinha usam 'cx:{id}').
const nomeConta = (id) => (CX.ehCaixinha(id) ? `Caixinha ${D.metas.find((m) => m.id === CX.idCaixinha(id))?.nome || ''}`.trim() : carteira(id)?.nome || '?');
function carteiraPadrao() {
  const bancos = C.contasBancarias(D);
  const ult = localStorage.getItem('fin-ultima-carteira');
  return (bancos.find((b) => b.id === ult) || bancos[0] || {}).id || null;
}

// ---------------- Inicialização ----------------
async function iniciar() {
  try { store = await criarStore(); } catch (e) {
    // Sem o SDK do Firebase (sem rede na 1ª abertura, CDN fora): o login avisa e oferece tentar de novo.
    console.warn(e);
    $('#login-erro').textContent = 'Servidor indisponível agora. Confira a internet.';
    $('#btn-login').textContent = 'Tentar de novo';
    $('#btn-login').addEventListener('click', () => location.reload());
    return;
  }
  // Link só de leitura de um grupo (?ver=token): abre sem login.
  const ver = new URLSearchParams(location.search).get('ver');
  if (ver) { mostrarPublico(ver.replace(/[^a-z0-9]/gi, '')); return; }
  $('#btn-login').addEventListener('click', async () => {
    $('#login-erro').textContent = '';
    try { await store.entrar(); } catch (e) { $('#login-erro').textContent = 'Não foi possível entrar: ' + (e.code || e.message); }
  });
  if (modoLocal) $('#btn-login').textContent = 'Entrar (modo local de teste)';
  ligarEventos();
  ligarErrosCampo();
  A.ligar();
  atualizarOlho();
  await store.init((u) => { usuario = u; u ? (mostrarApp(), armarVoltar()) : mostrarLogin(); });
  store.assinarStatus((s) => { syncStatus = s; mostrarSync(); });
  vigiarGravacoes();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

function mostrarLogin() {
  paradas.forEach((f) => f()); paradas = [];
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
}

function mostrarApp() {
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#avatar').innerHTML = avatarHTML();
  if (L.config()) travar();
  paradas.forEach((f) => f());
  setTimeout(abrirAtalho, 1500);
  paradas = COLECOES.map((col) => store.assinar(col, (lista, doServidor) => {
    D[col] = lista; srv[col] = doServidor;
    if (col === 'config') {
      const antes = C.diaInicio();
      C.configurar(prefs());
      // Ao carregar as preferências pela 1ª vez, abre no mês financeiro atual.
      if (!configVista || antes !== C.diaInicio()) { ym = C.ymAtual(); configVista = true; }
    }
    gerarRecorrentes();
    if (col === 'contas' || col === 'entradas') sincronizarAcertos();
    agendarRender();
  }));
  paradas.push(ouvirConexoes());
  paradas.push(ouvirGrupos());
  // Link de convite para dividir contas (?convite=código).
  const convG = new URLSearchParams(location.search).get('grupo');
  viaConvite = convG ? 'grupo' : new URLSearchParams(location.search).has('convite') ? '1:1' : '';
  if (convG) {
    const u = new URL(location.href); u.searchParams.delete('grupo'); history.replaceState(null, '', u);
    setTimeout(() => abrirConviteGrupo(convG.toLowerCase()).then((ok) => { if (!ok) toast('Convite não encontrado'); }), 1800);
  }
  const conv = new URLSearchParams(location.search).get('convite');
  if (conv) {
    const u = new URL(location.href); u.searchParams.delete('convite'); history.replaceState(null, '', u);
    setTimeout(() => abrirConvite(conv.toLowerCase()), 1800);
  }
  agendarRender();
}

const avatarHTML = () => (usuario.photoURL
  ? `<img src="${esc(usuario.photoURL)}" alt="" referrerpolicy="no-referrer">`
  : esc(((usuario.displayName || '?')[0]).toUpperCase()));

let renderPendente = false;
function agendarRender() {
  if (renderPendente) return;
  renderPendente = true;
  requestAnimationFrame(() => { renderPendente = false; render(); });
}

// Cria os lançamentos das recorrências para o mês aberto e o atual.
// O bot faz o mesmo para o mês atual (gerarRecorrentesBot, mesmo id): manter as duas regras em sincronia.
// Só roda com dados confirmados pelo servidor, para não duplicar nem sobrescrever.
function gerarRecorrentes() {
  if (apagando || !srv.contas || !srv.entradas || !srv.recorrentes || !srv.config || !srv.compras) return;
  C.configurar(prefs());
  // O mês anterior também entra: a assinatura cobrada nele cai na fatura do mês aberto.
  for (const mes of new Set([C.somarMes(ym, -1), ym, C.ymAtual()])) {
    for (const r of D.recorrentes) {
      if (!r.inicio || r.inicio > mes || (r.fim && mes > r.fim)) continue;
      if (r.tipo === 'compra' && !carteira(r.carteiraId)) continue;
      const id = `${r.id}_${mes}`;
      const col = r.tipo === 'entrada' ? 'entradas' : r.tipo === 'compra' ? 'compras' : 'contas';
      if (D[col].some((x) => x.id === id) || geradosNestaSessao.has(id)) continue;
      geradosNestaSessao.add(id);
      const desc = r.financiamento ? `${r.descricao} · parcela ${(Number(r.parcelaInicial) || 1) + P.mesesEntre(r.inicio, mes)}/${r.totalParcelas}` : r.descricao;
      const doc = { descricao: desc, valor: r.valor, data: C.dataNoPeriodo(mes, r.dia), recorrenteId: r.id, carteiraId: r.carteiraId || null };
      if (col === 'contas') Object.assign(doc, { categoria: r.categoria || 'Outros', pago: false, pagoEm: null });
      if (col === 'compras') Object.assign(doc, { categoria: r.categoria || 'Assinaturas', parcelas: 1 });
      store.definir(col, id, doc);
    }
  }
}

// ---------------- Render ----------------
function render() {
  C.configurar(prefs());
  topoMes();
  $('#avatar').classList.toggle('ativo', tela === 'conta');
  // Subtelas acendem a aba de onde se chega nelas (Hoje, Movimentos, Planejar, Mais). Fluxo e Dívidas moram em Planejar.
  const aba = { caixa: 'inicio', regras: 'mais', assinaturas: 'planejar', dividas: 'planejar', folego: 'planejar', fluxo: 'planejar', relatorios: 'mais', conta: 'mais', dividir: 'mais', grupos: 'mais', grupo: 'mais' }[tela] || tela;
  $$('.dock [data-tela]').forEach((b) => b.classList.toggle('active', b.dataset.tela === aba));
  seloMovimentos();
  if (tela !== 'inicio' && bvSessao) bvSessao = false;
  const el = $('#conteudo');
  const html = { inicio: telaInicio, lanc: telaLanc, planejar: telaPlanejar, relatorios: telaRelatorios, conta: telaConta, dividas: telaDividas, folego: telaFolego, fluxo: telaFluxo, dividir: telaDividir, mais: telaMais, grupos: telaGrupos, grupo: telaGrupo, caixa: telaCaixa, regras: telaRegras, openfinance: telaOF, assinaturas: telaAssinaturas }[tela]();
  el.innerHTML = html;
  // Animações de entrada só na troca de tela (ou na 1ª abertura), nunca a cada atualização dos dados.
  if (entrar) {
    entrar = false;
    U.cascata(el);
    el.classList.remove('entrando'); void el.offsetWidth; el.classList.add('entrando');
    clearTimeout(render.t); render.t = setTimeout(() => el.classList.remove('entrando'), 2200);
  }
  animarHero();
  if (tela !== 'dividas') dvParar();
  else { dvAtualizar(); dvConferirQuitadas(); }
}
let entrar = true;
let dirMes = 0;

// Topo: ← Dezembro → com a etiqueta embaixo; o nome desliza da direita ao avançar e da esquerda ao voltar.
function topoMes() {
  const atual = C.ymAtual();
  $('#mes-label').textContent = C.nomeMes(ym) + (ym.slice(0, 4) !== atual.slice(0, 4) ? ` ${ym.slice(0, 4)}` : '');
  const tag = $('#mes-tag');
  tag.textContent = ym === atual ? 'Este mês' : ym > atual ? 'Previsão' : 'Fechado';
  tag.classList.toggle('atual', ym === atual);
  if (!dirMes) return;
  const el = $('#mes-in');
  el.classList.remove('in-r', 'in-l'); void el.offsetWidth; el.classList.add(dirMes > 0 ? 'in-r' : 'in-l');
  dirMes = 0;
}

// Selo da aba Movimentos: contas vencidas ou que vencem em até 5 dias (as mesmas do "Precisa de você").
function seloMovimentos() {
  const s = $('#dock-selo'); if (!s || !usuario) return;
  let n = 0;
  try { n = itensPendentes(C.resumoMes(D, C.ymAtual()), { min: { s: 0 }, podeGastar: 1 }, null).filter((x) => x.pagar).length; } catch (e) { n = 0; }
  s.hidden = !n;
  s.textContent = n > 9 ? '9+' : String(n);
  s.setAttribute('aria-label', plural(n, 'conta pendente', 'contas pendentes'));
}

function trocarTela(t) {
  pilhaTelas = VT.empilhar(pilhaTelas, { tela, grpAtual, divAba }, t);
  tela = t;
  entrar = true;
  render();
  window.scrollTo({ top: 0 });
}

// Voltar do Android (botão ou gesto) dentro do app: uma entrada "guarda" no histórico segura a saída.
let pilhaTelas = [];
let sairArmado = false;
function armarVoltar() {
  sairArmado = false;
  if (history.state?.moss !== 'guarda') history.pushState({ moss: 'guarda' }, '');
}
function aoVoltar() {
  if (!usuario || !$('#lock').classList.contains('hidden')) { armarVoltar(); return; }
  const acao = VT.acaoVoltar({ ajuda: !!$('#ajuda:not(.hidden)'), modal: !$('#modal').classList.contains('hidden'), tela, pilha: pilhaTelas });
  if (acao === 'sair') {
    // Na Hoje: o próximo voltar fecha o app (a guarda não volta).
    if (!sairArmado) { sairArmado = true; toast('Volte de novo para sair'); }
    return;
  }
  if (acao === 'ajuda') A.fechar();
  else if (acao === 'modal') fecharModal();
  else {
    const ant = pilhaTelas.pop() || { tela: 'inicio' };
    if (ant.grpAtual !== undefined) grpAtual = ant.grpAtual;
    if (ant.divAba !== undefined) divAba = ant.divAba;
    tela = ant.tela; entrar = true; render(); window.scrollTo({ top: 0 });
  }
  armarVoltar();
}

// Número herói: odômetro (cada dígito rola até o valor). A chave junta tela e posição para rolar do valor anterior.
function animarHero() {
  $$('#conteudo [data-count]').forEach((el, i) => {
    const v = Number(el.dataset.count);
    U.odometro(el, el.dataset.texto || fmt(v), el.dataset.odo || `${tela}-${i}`, ocultar);
  });
}

function tagVenc(x) {
  if (x.pago) return `<span class="tag green">Pago ${x.pagoEm ? 'em ' + C.dataBR(x.pagoEm) : ''}</span>`;
  const d = C.diasAte(x.data);
  if (d < 0) return `<span class="tag red">Venceu há ${plural(-d, 'dia', 'dias')}</span>`;
  if (d === 0) return '<span class="tag amber">Vence hoje</span>';
  if (d <= 3) return `<span class="tag amber">Vence em ${plural(d, 'dia', 'dias')}</span>`;
  return '';
}

function linhaPagavel(x) {
  const fat = x.tipo === 'fatura';
  const ci = fat ? { e: '💳', c: x.card.cor || '#8b5cf6' } : C.catInfo(x.categoria);
  const cart = !fat && x.carteiraId ? carteira(x.carteiraId) : null;
  return `<div class="row">
    <div class="ic" style="--c:${ci.c}">${icone(ci.e)}</div>
    <button type="button" class="info extrato-item" data-a="${fat ? 'ver-fatura' : 'editar-conta'}" data-id="${fat ? x.card.id : x.id}">
      <span class="t">${esc(x.descricao)}</span>
      <span class="m">${C.dataBR(x.data)}${fat ? ` · ${plural(x.itens.length, 'compra', 'compras')}${x.saldoAnterior > 0 ? ' · inclui atraso' : ''}${x.rolada ? ' · somada à próxima fatura' : ''}` : ''}${x.recorrenteId ? ' · 🔁' : ''}${x.parteOutro > 0 ? ' · 🤝' : ''}${cart ? ' · ' + esc(cart.nome) : ''} ${tagVenc(x)}</span>
    </button>
    <div class="v">${fmt(x.valor)}</div>
    <button class="chk ${x.pago ? 'on' : ''}" data-a="pagar" data-tipo="${x.tipo}" data-id="${x.id}" aria-label="${x.pago ? 'Desmarcar pagamento' : 'Marcar como pago'}">✓</button>
  </div>`;
}

// Lançamentos que contam como gasto num dia (mesma regra de C.gastosPorDia).
function gastosDoDia(iso) {
  const l = [];
  const dv = (x) => (x.parteOutro > 0 ? ' · 🤝 sua parte' : '');
  C.vis(D.contas).filter((c) => c.pago && c.pagoEm === iso).forEach((c) => l.push({ d: c.descricao, v: C.r2(c.valor * C.minhaFracao(c)), cat: c.categoria, o: 'conta paga' + dv(c) }));
  C.vis(D.compras).filter((p) => p.data === iso).forEach((p) => l.push({ d: p.descricao, v: C.r2(p.valor * C.minhaFracao(p)), cat: p.categoria, o: (carteira(p.carteiraId)?.nome || 'cartão') + (p.parcelas > 1 ? ` · ${p.parcelas}x` : '') + dv(p) }));
  divItens.filter((x) => x.data === iso && !(x.criadoPor === usuario.uid && x.lancado)).forEach((x) => {
    const v = C.minhaParteItem(x, usuario.uid);
    if (v > 0) l.push({ d: x.descricao, v, cat: x.categoria, o: `🤝 sua parte com ${nomeOutro()}` });
  });
  grupos.forEach((g) => (grpDados[g.id]?.gastos || []).filter((s) => s.data === iso && s.lancadoPor !== usuario.uid).forEach((s) => {
    const v = G.minhaParteRelatorio(s, usuario.uid);
    if (v > 0) l.push({ d: s.descricao, v, cat: s.categoria, o: `🤝 sua parte · ${G.tituloGrupo(g, usuario.uid)}` });
  }));
  return l.sort((a, b) => b.v - a.v);
}

function heatmap() {
  const dias = C.gastosPorDia(D, ym);
  const lista = C.diasDoPeriodo(ym);
  const [a, m, d0] = lista[0].split('-').map(Number);
  const offset = new Date(a, m - 1, d0).getDay();
  const vals = Object.values(dias).filter((v) => v > 0).sort((x, y) => x - y);
  const q = (p) => vals[Math.floor((vals.length - 1) * p)] || 0;
  const nivel = (v) => (!(v > 0) ? '' : v <= q(.25) ? 'l1' : v <= q(.5) ? 'l2' : v <= q(.8) ? 'l3' : 'l4');
  const hoje = C.hojeISO();
  if (diaSel && !lista.includes(diaSel)) diaSel = null;
  let cells = '<i class="vz"></i>'.repeat(offset);
  for (const iso of lista) {
    cells += `<i class="${nivel(dias[iso])} ${iso === hoje ? 'hoje' : ''} ${iso === diaSel ? 'sel' : ''} ${iso > hoje ? 'fut' : ''}" data-a="dia" data-id="${iso}" title="${C.dataBR(iso)}: ${fmt(dias[iso] || 0)}"><b>${Number(iso.slice(8))}</b></i>`;
  }
  const soma = Object.values(dias).reduce((t, v) => t + v, 0);
  // Estatísticas do período (até hoje, se for o mês atual)
  const passados = lista.filter((d) => d <= hoje);
  const nDias = Math.max(1, passados.length || lista.length);
  const media = soma / nDias;
  const maior = Object.entries(dias).sort((x, y) => y[1] - x[1])[0];
  const semGasto = (passados.length ? passados : lista).filter((d) => !(dias[d] > 0)).length;
  // Comparação com o mesmo ponto do mês anterior
  const ant = C.gastosPorDia(D, C.somarMes(ym, -1));
  const listaAnt = C.diasDoPeriodo(C.somarMes(ym, -1)).slice(0, nDias);
  const somaAnt = listaAnt.reduce((t, d) => t + (ant[d] || 0), 0);
  const delta = somaAnt > 0 ? Math.round(((soma - somaAnt) / somaAnt) * 100) : null;
  // Dia da semana em que mais gasta
  const sem = [0, 0, 0, 0, 0, 0, 0];
  Object.entries(dias).forEach(([d, v]) => { const [y, mm, dd] = d.split('-').map(Number); sem[new Date(y, mm - 1, dd).getDay()] += v; });
  const nomes = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const iSem = sem.indexOf(Math.max(...sem));
  const det = diaSel ? gastosDoDia(diaSel) : [];
  return `<div class="card g heatcard">
    <div class="lbl">Gastos por dia · ${C.nomeMes(ym)}</div>
    <div class="val">${fmt(soma)} ${delta !== null ? `<span class="delta ${delta > 0 ? 'neg' : 'pos'}">${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)}% vs ${C.nomeMes(C.somarMes(ym, -1), true).toLowerCase()}</span>` : ''}</div>
    <div class="hstats">
      <div><span>Média/dia</span><b>${fmt(media)}</b></div>
      <div><span>Maior gasto</span><b>${maior ? `${fmt(maior[1])}` : '—'}</b><small>${maior ? C.dataBR(maior[0]) : ''}</small></div>
      <div><span>Dias sem gastar</span><b>${semGasto}</b><small>de ${passados.length || lista.length}</small></div>
    </div>
    <div class="heat-h"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div>
    <div class="heat">${cells}</div>
    <div class="heat-leg"><span>menos</span><i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>mais</span>
      ${sem[iSem] > 0 ? `<em>Você gasta mais às ${nomes[iSem]}s</em>` : ''}</div>
    ${diaSel ? `<div class="dia-det">
      <div class="dia-h"><b>${C.dataBR(diaSel)}</b><span>${fmt(dias[diaSel] || 0)}</span></div>
      ${det.length ? det.map((x) => `<div class="dia-l"><span>${C.catInfo(x.cat).e} ${esc(x.d)}<small>${esc(x.o)}</small></span><b>${fmt(x.v)}</b></div>`).join('') : '<div class="sub">Nenhum gasto neste dia 🎉</div>'}
    </div>` : '<div class="sub" style="margin-top:10px">Toque num dia para ver o que foi gasto.</div>'}
  </div>`;
}

function cardSaude() {
  const s = C.saudeFinanceira(D, ym, fmt);
  const cor = { verde: '🟢', amarelo: '🟡', vermelho: '🔴' };
  return `<div class="card g saude s-${s.nivel}">
    <div class="saude-top">
      <div class="semaforo"><i class="r ${s.nivel === 'vermelho' ? 'on' : ''}"></i><i class="a ${s.nivel === 'amarelo' ? 'on' : ''}"></i><i class="v ${s.nivel === 'verde' ? 'on' : ''}"></i></div>
      <div style="flex:1;min-width:0"><div class="lbl">Saúde financeira · ${C.nomeMes(ym).toLowerCase()}</div><div class="val">${s.titulo}</div></div>
      <div class="nota"><b>${s.nota}</b><small>/100</small></div>
    </div>
    <div class="barra saude-barra"><div style="width:${s.nota}%"></div></div>
    <p class="saude-res">${s.resumo}</p>
    <div class="sinais">${s.sinais.map((x) => `<div class="sinal"><span>${cor[x.n]}</span><div><b>${esc(x.t)}</b><small>${esc(x.d)}</small></div></div>`).join('')}</div>
    ${s.nivel !== 'verde' ? '<button class="btn big" style="margin-top:10px;position:relative" data-a="ir" data-id="dividas">📉 Ver plano de saída das dívidas</button>' : ''}
    <details class="dicas" ${dicasAbertas ? 'open' : ''}><summary>💡 ${s.dicas.length} dicas para melhorar</summary>
      ${s.dicas.map((d) => `<div class="dica"><span>${d.e}</span><p>${esc(d.t)}</p></div>`).join('')}
    </details>
  </div>`;
}

function seletorMes(ano) {
  ano = ano || Number(ym.slice(0, 4));
  const atual = C.ymAtual();
  const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${C.pad(i + 1)}`);
  abrirModal('Escolher mês', `
    <div class="ano-nav"><button class="ico g" data-a="ano" data-id="${ano - 1}" aria-label="Ano anterior">‹</button><b>${ano}</b><button class="ico g" data-a="ano" data-id="${ano + 1}" aria-label="Próximo ano">›</button></div>
    <div class="mes-grid">${meses.map((m) => `<button class="${m === ym ? 'sel' : ''} ${m === atual ? 'atual' : ''}" data-a="escolher-mes" data-id="${m}">${C.nomeMes(m, true)}</button>`).join('')}</div>
    <button class="btn big" data-a="escolher-mes" data-id="${atual}">📅 Ir para o mês atual (${C.rotuloMes(atual).toLowerCase()})</button>`);
}

// ----- Início -----
// "Pode gastar hoje" e "Precisa de você" são sobre hoje; em outro mês, a Hoje vira o resumo daquele mês.
function telaInicio() {
  if (ym !== C.ymAtual()) return telaOutroMes();
  if (bvSessao === null && carregado() && A.mostrarBoasVindas(D, prefs(), localStorage.getItem('fin-bv') === '1')) {
    bvSessao = true;
    // Conta como vista já ao aparecer: some na próxima abertura mesmo sem tocar em Começar.
    try { localStorage.setItem('fin-bv', '1'); } catch (e) { /* sem armazenamento */ }
    setTimeout(() => salvarPrefs({ bemVindo: true }), 0);
  }
  if (bvSessao) return boasVindasHTML();
  const r = C.resumoMes(D, ym);
  const rc = modCom() ? C.resumoComissoes(D, ym) : null;
  const previsao = C.r2(r.previsao + (rc ? rc.previstoMes : 0));
  const p = P.projecao(D, 60, { comissoes: modCom() });
  const hoje = C.hojeISO();

  // Cor do valor: âmbar quando cai abaixo de 30% da média diária gasta no mês, vermelho quando acaba.
  const gastoDia = C.gastosPorDia(D, ym);
  const passados = C.diasDoPeriodo(ym).filter((d) => d <= hoje);
  const mediaDia = Object.values(gastoDia).reduce((t, v) => t + v, 0) / Math.max(1, passados.length);
  const corHero = p.podeGastar <= 0 ? 'neg' : mediaDia > 0 && p.podeGastar < mediaDia * 0.3 ? 'warn' : '';

  const nDias = p.prox ? Math.min(31, Math.max(1, C.diasAte(p.prox.d))) : 30;
  const diaSemana = (iso) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(`${iso}T12:00`).getDay()];
  const ateQuando = p.prox
    ? `Até ${esc(p.prox.t.toLowerCase())}, ${diaSemana(p.prox.d)} ${C.dataBR(p.prox.d)} · ${plural(nDias, 'dia', 'dias')}`
    : 'Nos próximos 30 dias';

  // Saldo previsto negativo antes da próxima entrada: "R$ 0,00/dia" esconderia o tamanho do buraco.
  const falta = p.podeGastar <= 0 && p.min.s < 0 && (!p.prox || p.min.d <= p.prox.d);
  const casc = H.cascata(D, p, prefs().reserva || 0);
  const porDia = casc.reserva > 0 ? casc.porDia : p.podeGastar;
  const corValor = porDia <= 0 ? 'neg' : casc.reserva > 0 ? '' : corHero;
  hjDados = H.grafico30(p);
  // Chips Hoje / Semana / Mês: por dia; por dia × 7 (até a sobra); a sobra até a próxima entrada.
  const sobra = casc.sobra;
  const ateTxt = p.prox ? `${esc(p.prox.t.toLowerCase())}, ${diaSemana(p.prox.d)} ${C.dataBR(p.prox.d)}` : '';
  const per = {
    hoje: [porDia, p.prox ? `por dia, até ${esc(p.prox.t.toLowerCase())} em ${plural(nDias, 'dia', 'dias')}` : 'por dia, nos próximos 30 dias', 'hoje'],
    semana: [Math.max(0, Math.min(C.r2(porDia * 7), sobra)), nDias < 7 && p.prox ? `até ${ateTxt}` : 'nos próximos 7 dias', 'na semana'],
    mes: [Math.max(0, sobra), p.prox ? `livre até ${ateTxt}` : 'livre nos próximos 30 dias', 'até a entrada'],
  }[hjPeriodo];
  return `
  <div class="hero2">
    ${falta ? `<span class="h2-lbl">Falta dinheiro${p.prox ? ` até ${esc(p.prox.t.toLowerCase())}` : ''}</span>
    <span class="h2-linha"><span class="hero-val neg" data-count="${-p.min.s}">${fmt(-p.min.s)}</span></span>
    <span class="h2-sub">O saldo chega a ${fmt(p.min.s)} em ${diaSemana(p.min.d)} ${C.dataBR(p.min.d)}. Antecipe uma entrada, adie uma conta ou corte gastos até lá.</span>`
    : `<span class="h2-lbl">Pode gastar ${per[2]}</span>
    <span class="h2-linha"><span class="hero-val ${per[0] <= 0 ? 'neg' : hjPeriodo === 'hoje' ? corValor : ''}" data-count="${per[0]}">${fmt(per[0])}</span></span>
    <span class="h2-sub">${per[1]}</span>
    ${U.chips([['hoje', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês']], hjPeriodo, 'hj-periodo', 'Período')}`}
  </div>
  ${passosHTML()}
  ${cxSelo()}
  ${precisaDeVoce(r, p, rc)}
  <section class="hj-cartao">
    <button class="hj-explica" data-a="hj-casc" aria-expanded="${hjCasc}" aria-controls="hj-casc"><span>De onde vem esse número</span>${U.SETA}</button>
    ${hjCascataHTML(casc)}
  </section>

  ${hjGraficoHTML()}

  ${iaCardHTML()}

  ${fgLinhaHoje()}

  <div class="duo">
    <div class="mini-card"><span>Sobrou até agora</span><b class="${r.sobra < 0 ? 'neg' : ''}">${fmt(r.sobra)}</b></div>
    <div class="mini-card"><span>Fim do mês previsto</span><b class="${previsao < 0 ? 'neg' : ''}">${fmt(previsao)}</b></div>
  </div>

  ${hjCategoriasHTML()}

  ${saudeCompacta()}`;
}

// ----- Boas-vindas (Fase 8): uma tela curta na 1ª entrada; "Começar" leva aos Primeiros passos -----
let bvSessao = null; // null: ainda não decidido; true: mostrando nesta sessão; false: já passou
let viaConvite = '';
const carregado = () => ['config', 'contas', 'compras', 'entradas', 'recorrentes', 'carteiras'].every((c) => srv[c]);
function boasVindasHTML() {
  const nome = esc(prefs().apelido || (usuario.displayName || '').split(' ')[0] || '');
  return `<section class="bv" aria-labelledby="bv-t">
    ${viaConvite ? `<div class="bv-conv">Você chegou por um convite ${viaConvite === 'grupo' ? 'de grupo' : 'para dividir contas'}. Aceite e depois comece por aqui.</div>` : ''}
    <span class="cap">Boas-vindas${nome ? `, ${nome}` : ''}</span>
    <h1 id="bv-t" class="t-t">Seu dinheiro, sem susto.</h1>
    <ul class="bv-lista">${A.BOAS_VINDAS.map((c) => `<li class="card g bv-card">
      <svg class="bv-ic" viewBox="0 0 24 24" aria-hidden="true">${c.svg}</svg>
      <div><b>${c.t}</b><p>${c.s}</p></div></li>`).join('')}</ul>
    <p class="bv-priv">Seus dados ficam na sua conta, protegidos pelo login do Google.</p>
    <button class="btn primary bv-btn" data-a="bv-comecar">Começar</button>
  </section>`;
}
function comecarBV() {
  bvSessao = false; entrar = true; tela = 'inicio'; pilhaTelas = []; render();
  const pp = $('.pp');
  if (pp) { pp.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => $('.pp-prox')?.focus({ preventScroll: true }), 400); }
}

// ----- Primeiros passos (Fase UX): checklist para quem está começando; some quando completo ou dispensado -----
function passosHTML() {
  const pf = prefs();
  if (!A.mostrarPassos(D, pf.passosOk, pf.passosSemCartao)) return '';
  const feitos = A.passosFeitos(D, pf.passosSemCartao);
  const n = A.PASSOS.filter((x) => feitos[x.k]).length;
  const prox = A.PASSOS.find((x) => !feitos[x.k]);
  return `<section class="card g pp" aria-label="Primeiros passos">
    <div class="pp-h"><div><span class="cap">Primeiros passos</span><div class="t-st">Deixe o app com a sua cara</div></div><span class="pp-n">${n} de ${A.PASSOS.length}</span></div>
    <div class="pp-barra" role="progressbar" aria-valuemin="0" aria-valuemax="${A.PASSOS.length}" aria-valuenow="${n}"><i style="width:${(n / A.PASSOS.length) * 100}%"></i></div>
    <ol class="pp-lista">${A.PASSOS.map((x) => feitos[x.k]
      ? `<li class="pp-ok"><span class="pp-ck" aria-hidden="true">✓</span><span><b>${x.t}</b></span></li>`
      : `<li><button class="pp-item ${x === prox ? 'pp-prox' : ''}" data-a="${x.a}"${x.id ? ` data-id="${x.id}"` : ''}><span class="pp-ck" aria-hidden="true"></span><span><b>${x.t}</b><small>${x.s}</small></span><span class="pp-seta" aria-hidden="true">→</span></button>
        ${x.k === 'cartao' ? '<button class="link pp-pular" data-a="passo-sem-cartao">Não uso cartão de crédito</button>' : ''}</li>`).join('')}</ol>
    <button class="link pp-dispensar" data-a="passos-dispensar">Dispensar</button>
  </section>`;
}

// ----- Hoje visual (v4.1): cascata, gráfico de 30 dias, categorias contra a média -----
let hjCasc = false;
let hjCascAnim = false;
let hjPeriodo = 'hoje';
const hjPagos = new Map(); // contas pagas agora pelo "Paguei": ficam com o ✓ por alguns segundos
let hjDados = null;
let hjCursor = 0;
let hjArrasto = false;
let hjTodas = false;
const hjAbertos = new Set();
const hjSeta = '<svg class="hj-seta" width="8" height="12" viewBox="0 0 8 12" fill="none"><path d="M1.5 1.5L6 6l-4.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const hjDiaSem = (iso) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(`${iso}T12:00`).getDay()];

function hjPasso(id, nome, sub, valor, det, menos) {
  const ab = hjAbertos.has(id);
  return `<button class="hj-passo" data-a="hj-passo" data-id="${id}" aria-expanded="${ab}"><span class="hj-n">${nome}<small>${sub}</small></span><span class="hj-v ${menos ? 'menos' : ''}">${menos ? '− ' : ''}${fmt(valor)}</span>${hjSeta}</button>
  <div class="hj-det" ${ab ? '' : 'hidden'}>${det || '<div><span>Nada por aqui</span><span></span></div>'}</div>`;
}

function hjCascataHTML(c) {
  const lista = (l) => l.map((e) => `<div><span>${esc(e.t)} · ${hjDiaSem(e.d)} ${C.dataBR(e.d)}</span><span>${fmt(Math.abs(e.v))}</span></div>`).join('');
  const ate = c.ate ? C.dataBR(c.ate) : '30 dias';
  const anim = hjCascAnim; hjCascAnim = false;
  return `<div class="hj-casc ${anim ? 'abrindo' : ''}" id="hj-casc" ${hjCasc ? '' : 'hidden'}>
    ${hjPasso('saldo', 'Saldo nas carteiras', 'hoje', c.saldo, c.carteiras.map((x) => `<div><span>${esc(x.nome)}</span><span>${fmt(x.valor)}</span></div>`).join(''), false)}
    ${hjPasso('contas', 'Contas até a próxima entrada', `${plural(c.contas.length, 'conta', 'contas')}, até ${ate}`, c.totalContas, lista(c.contas), true)}
    ${hjPasso('faturas', 'Faturas de cartão', `${plural(c.faturas.length, 'fatura', 'faturas')} antes da entrada`, c.totalFaturas, lista(c.faturas), true)}
    <div class="hj-reserva"><span class="hj-n">Reserva<small>guardar sem gastar</small></span>
      <div class="hj-step"><button data-a="hj-reserva" data-id="-50" aria-label="Diminuir reserva">−</button><output>${fmt(c.reserva)}</output><button data-a="hj-reserva" data-id="50" aria-label="Aumentar reserva">+</button></div></div>
    <div class="hj-passo res"><span class="hj-n">Sobra até ${ate}<small>÷ ${plural(c.janela, 'dia', 'dias')}</small></span><span class="hj-v ${c.sobra < 0 ? 'neg' : ''}">${fmt(c.sobra)}</span><span></span></div>
  </div>`;
}

const HJ = { W: 360, H: 190, L: 8, R: 8, T: 14, B: 26 };
function hjEscala() {
  const s = hjDados.serie.map((x) => x.s);
  const min = Math.min(...s, 0), max = Math.max(...s, 0);
  const pad = Math.max(1, (max - min) * 0.08), N = s.length - 1 || 1;
  const y = (v) => HJ.T + (1 - (v - (min - pad)) / ((max + pad) - (min - pad))) * (HJ.H - HJ.T - HJ.B);
  const x = (n) => HJ.L + (n / N) * (HJ.W - HJ.L - HJ.R);
  return { y, x, N };
}

function hjLeituraHTML(n) {
  const s = hjDados.serie[n];
  const es = hjDados.eventos[n] || [];
  const nome = n === 0 ? 'Hoje' : `${hjDiaSem(s.d)} ${C.dataBR(s.d)}`;
  return `<div class="hj-d">${nome}</div><div class="hj-s ${s.s < 0 ? 'neg' : ''}">${fmt(s.s)}</div>
  <div class="hj-e">${es.length ? es.map((e) => `${esc(e.t)} ${e.v > 0 ? '+' : '−'}${fmt(Math.abs(e.v))}`).join(' · ') : 'Sem movimentos neste dia'}</div>`;
}

function hjGraficoHTML() {
  const { serie, eventos, pior, falta } = hjDados;
  const { y, x, N } = hjEscala();
  const { W, H, L, R, T, B } = HJ;
  const pts = [];
  serie.forEach((v, n) => { if (n > 0) pts.push([x(n), y(serie[n - 1].s)]); pts.push([x(n), y(v.s)]); });
  const linha = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  const z = y(0);
  const area = `${linha}L${x(N).toFixed(1)} ${z.toFixed(1)}L${x(0).toFixed(1)} ${z.toFixed(1)}Z`;
  // Vencimentos como pontinhos (entrada em branco, conta em cinza); coral no dia mais apertado, lima no fim.
  const pontos = Object.entries(eventos).filter(([n]) => Number(n) !== pior && Number(n) !== N).map(([n, es]) => `<circle cx="${x(n).toFixed(1)}" cy="${y(serie[n].s).toFixed(1)}" r="2.6" fill="${es.some((e) => e.v > 0) ? 'var(--text)' : '#5a5a5a'}"/>`).join('');
  const marcas = [0, 7, 14, 21, 28].filter((n) => n <= N).map((n) => `<text x="${x(n).toFixed(1)}" y="${H - 6}" font-size="10" fill="var(--faint)" text-anchor="${n === 0 ? 'start' : n === 28 ? 'end' : 'middle'}" font-family="Geist,sans-serif" letter-spacing=".06em">${n === 0 ? 'HOJE' : C.dataBR(serie[n].d)}</text>`).join('');
  hjCursor = Math.min(hjCursor, N);
  const alerta = falta > 0 ? `<div class="hj-alerta"><svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M7 1.5l6 10.5H1L7 1.5z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M7 5.5v3M7 10v.01" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg><span>Faltam <b>${fmt(falta)}</b> em ${hjDiaSem(serie[pior].d)} ${C.dataBR(serie[pior].d)}. Antecipe uma entrada, adie uma conta ou corte gastos até lá.</span></div>` : '';
  const apertado = pior === 0 ? 'mais apertado: hoje' : `mais apertado: dia ${Number(serie[pior].d.slice(8))}`;
  return `<section class="sec">
    <div class="sec-h"><h3>Próximos 30 dias</h3><span class="hj-apertado">${apertado}</span></div>
    <div class="hj-leitura" id="hj-leitura">${hjLeituraHTML(hjCursor)}</div>
    <svg class="hj-chart" id="hj-chart" viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="Saldo previsto dos próximos 30 dias, ${apertado}. Arraste ou use as setas para ler cada dia.">
      <defs><clipPath id="hj-acima"><rect x="0" y="0" width="${W}" height="${z.toFixed(1)}"/></clipPath><clipPath id="hj-abaixo"><rect x="0" y="${z.toFixed(1)}" width="${W}" height="${(H - z).toFixed(1)}"/></clipPath></defs>
      <path d="${area}" fill="var(--red)" opacity=".14" clip-path="url(#hj-abaixo)"/>
      <line x1="${L}" x2="${W - R}" y1="${z.toFixed(1)}" y2="${z.toFixed(1)}" stroke="var(--line-hi)" stroke-dasharray="3 4"/>
      <text x="${W - R}" y="${(z - 5).toFixed(1)}" font-size="10" fill="var(--faint)" text-anchor="end" font-family="Geist,sans-serif">R$ 0</text>
      <path class="desenha" pathLength="1" d="${linha}" fill="none" stroke="var(--text)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#hj-acima)"/>
      <path class="desenha" pathLength="1" d="${linha}" fill="none" stroke="var(--red)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#hj-abaixo)"/>
      ${pontos}${marcas}
      <circle class="pop" style="--d:1.3s" cx="${x(pior).toFixed(1)}" cy="${y(serie[pior].s).toFixed(1)}" r="4.5" fill="var(--red)"/>
      ${pior !== N ? `<circle class="pop" style="--d:1.8s" cx="${x(N).toFixed(1)}" cy="${y(serie[N].s).toFixed(1)}" r="4.5" fill="var(--azul)"/>` : ''}
      <g><line id="hj-cl" y1="${T}" y2="${H - B}" x1="${x(hjCursor).toFixed(1)}" x2="${x(hjCursor).toFixed(1)}" stroke="var(--faint)" stroke-width="1"/><circle id="hj-cc" cx="${x(hjCursor).toFixed(1)}" cy="${y(serie[hjCursor].s).toFixed(1)}" r="5" fill="var(--text)" stroke="var(--bg)" stroke-width="2"/></g>
    </svg>
    ${alerta}
    <div class="hj-leg"><span><i style="background:var(--text)"></i>Entrada</span><span><i style="background:var(--faint)"></i>Conta ou fatura</span><span><i style="background:var(--red)"></i>Mais apertado</span><span><i style="background:var(--azul)"></i>Em 30 dias</span></div>
    <button class="hj-link" data-a="ir" data-id="fluxo">Ver fluxo de 60 dias →</button>
  </section>`;
}

function hjMoverCursor(n) {
  if (!hjDados) return;
  const { y, x, N } = hjEscala();
  hjCursor = Math.max(0, Math.min(N, n));
  const l = $('#hj-leitura'), cl = $('#hj-cl'), cc = $('#hj-cc');
  if (!l || !cl || !cc) return;
  l.innerHTML = hjLeituraHTML(hjCursor);
  cl.setAttribute('x1', x(hjCursor)); cl.setAttribute('x2', x(hjCursor));
  cc.setAttribute('cx', x(hjCursor)); cc.setAttribute('cy', y(hjDados.serie[hjCursor].s));
}

function hjDiaDoPonteiro(e) {
  const svg = $('#hj-chart');
  const r = svg.getBoundingClientRect();
  const { N } = hjEscala();
  const px = ((e.clientX - r.left) / r.width) * HJ.W;
  return Math.round(((px - HJ.L) / (HJ.W - HJ.L - HJ.R)) * N);
}

function hjCategoriasHTML() {
  const cats = H.categoriasVsMedia(D, ym);
  if (!cats.length) return '';
  const mostradas = hjTodas ? cats : cats.slice(0, 6);
  const mx = Math.max(...cats.map((c) => Math.max(c.valor, c.media))) * 1.08 || 1;
  const linhas = mostradas.map((c, i) => {
    const d = C.r2(c.valor - c.media), pct = (c.valor / mx) * 100, mp = (c.media / mx) * 100;
    const igual = Math.abs(d) < c.media * 0.03 || (c.media === 0 && c.valor === 0);
    const txt = c.media === 0 ? 'sem média ainda' : igual ? 'na média' : d > 0 ? `+${fmt(d)} que a média` : `−${fmt(-d)} que a média`;
    const cl = c.media === 0 || igual ? '' : d > 0 ? 'up' : 'dn';
    const id = `cat:${c.cat}`, ab = hjAbertos.has(id);
    const ls = ab ? H.lancamentosDaCategoria(D, ym, c.cat) : [];
    const nome = `${esc(C.catInfo(c.cat).e)} ${esc(c.cat)}`;
    return `<button class="hj-cat" data-a="hj-passo" data-id="${esc(id)}" aria-expanded="${ab}">
      <span class="hj-cat-t"><span>${nome}</span><b>${fmt(c.valor)}</b></span>
      <span class="hj-trilho"><span class="hj-b cresce-x ${d > 0 && c.media > 0 ? 'acima' : ''}" style="--d:${300 + i * 60}ms;width:${pct.toFixed(1)}%;--ate:${pct ? Math.min(100, (mp / pct) * 100).toFixed(1) : 100}%"></span>${c.media > 0 ? `<span class="hj-m" style="left:${mp.toFixed(1)}%"></span>` : ''}</span>
      <span class="hj-cat-s"><span class="${cl}">${txt}</span><span>média ${fmt(c.media)}</span></span></button>
      <div class="hj-det hj-det-cat" ${ab ? '' : 'hidden'}>${ls.map((x) => `<div><span>${esc(x.descricao || 'Sem descrição')} · ${C.dataBR(x.data)}</span><span>${fmt(x.valor)}</span></div>`).join('') || '<div><span>Sem lançamentos</span><span></span></div>'}</div>`;
  }).join('');
  return `<section class="sec">
    <div class="sec-h"><h3>Gastos por categoria</h3><span>${esc(C.rotuloMes(ym).toUpperCase())}</span></div>
    ${linhas}
    ${cats.length > 6 ? `<button class="hj-link" data-a="hj-todas">${hjTodas ? 'Mostrar só as maiores' : `Ver todas (${cats.length})`}</button>` : ''}
    <div class="hj-leg2"><i></i>traço = média dos últimos 3 meses</div>
  </section>`;
}

function telaOutroMes() {
  const r = C.resumoMes(D, ym);
  const rc = modCom() ? C.resumoComissoes(D, ym) : null;
  const previsao = C.r2(r.previsao + (rc ? rc.previstoMes : 0));
  const passado = ym < C.ymAtual();
  const nome = C.nomeMes(ym).toLowerCase();
  const valor = passado ? r.sobra : previsao;
  const abertos = [...r.abertos].sort((a, b) => a.data.localeCompare(b.data));
  const rot = valor < 0 ? `Falta em ${nome}` : passado ? `Sobrou em ${nome}` : `Sobra prevista em ${nome}`;
  return `
  <div class="hero2">
    <span class="h2-lbl">${rot}</span>
    <span class="h2-linha"><span class="hero-val ${valor < 0 ? 'neg' : ''}" data-count="${Math.abs(valor)}">${fmt(Math.abs(valor))}</span></span>
    <span class="h2-sub">${passado ? `Entrou ${fmt(r.entrou)} e você pagou ${fmt(r.pago)}.` : valor < 0 ? `Vai faltar no fim do mês, se nada mudar. Entram ${fmt(r.entrou)} e saem ${fmt(r.total)}.` : `Entram ${fmt(r.entrou)} e saem ${fmt(r.total)} em contas e faturas.`}</span>
    <button class="btn voltar-hoje" data-a="escolher-mes" data-id="${C.ymAtual()}">← Voltar para ${C.nomeMes(C.ymAtual()).toLowerCase()}</button>
  </div>
  <div class="duo">
    <div class="mini-card"><span>${passado ? 'Pago' : 'Já pago'}</span><b>${fmt(r.pago)}</b></div>
    <div class="mini-card"><span>${passado ? 'Ficou em aberto' : 'A pagar'}</span><b class="${r.aPagar > 0 && passado ? 'neg' : ''}">${fmt(r.aPagar)}</b></div>
  </div>
  <div class="sec">
    <div class="sec-h"><h3>${passado ? 'Ficou em aberto' : `Contas de ${nome}`}</h3>${abertos.length ? `<span class="cont">${abertos.length}</span>` : ''}</div>
    ${abertos.length ? `<div class="list g">${abertos.slice(0, 6).map(linhaPagavel).join('')}</div>${abertos.length > 6 ? '<button class="link ver-tudo" data-a="ir" data-id="lanc">Ver tudo →</button>' : ''}`
      : `<p class="vazio-txt">Nenhuma conta em aberto em ${nome}.</p>`}
  </div>
  ${saudeCompacta()}`;
}

// ----- Fechamento do mês (item 06): nos primeiros 10 dias, até a pessoa concluir -----
// Conta os 10 dias a partir do início do mês financeiro (que pode começar antes do dia 1, ver C.diaInicio).
const mesAFechar = () => {
  const ant = C.somarMes(C.ymAtual(), -1);
  const dias = -C.diasAte(C.periodo(C.ymAtual())[0]);
  return dias >= 0 && dias < 10 && !(prefs().fechados || []).includes(ant) ? ant : null;
};

// Números do fechamento (cards e IA). Dívidas comparam com o total guardado no fechamento anterior.
function dadosRetro(m) {
  const ds = P.listaDividas(D);
  const total = C.r2(ds.reduce((t, d) => t + d.saldo, 0));
  const ini = Math.max(Number(prefs().dividasInicio) || 0, total);
  const antes = (prefs().retroDiv || {})[C.somarMes(m, -1)];
  return {
    nome: C.nomeMes(m), r: C.resumoMes(D, m), rAnt: C.resumoMes(D, C.somarMes(m, -1)),
    cats: H.categoriasVsMedia(D, m),
    dividas: ds.length || antes > 0 ? { total, pct: ini > 0 ? Math.max(0, Math.min(100, Math.round((1 - total / ini) * 100))) : 0, antes: antes ?? null } : null,
    cx: D.metas.length ? { n: D.metas.length, total: C.r2(D.metas.reduce((t, x) => t + (Number(x.guardado) || 0), 0)), noMes: CX.guardadoNoMes(D.transferencias, (d) => C.noMes(d, m)) } : null,
  };
}
// Resumo em texto pela IA, guardado em insights/fech_{mês}; sem resposta, o card some.
async function fechIA(m, d) {
  const id = `fech_${m}`;
  const card = () => $('#fech-ia');
  const ja = D.insights.find((x) => x.id === id);
  if (ja) { if (card()) card().querySelector('p').textContent = ja.texto; return; }
  try {
    const texto = await iaPedir('fechamento', '', FE.totaisIA(d));
    await store.definir('insights', id, { texto, criadoEm: Date.now() });
    const c = card(); if (c) { c.querySelector('p').textContent = texto; c.classList.remove('carregando'); }
  } catch (e) { console.warn('IA fechamento', e); card()?.remove(); }
}

function abrirFechamento() {
  const m = mesAFechar(); if (!m) return;
  const d = dadosRetro(m);
  const r = d.r;
  const nome = C.nomeMes(m).toLowerCase();
  const comIA = !prefs().iaDesligada;
  const ja = D.insights.find((x) => x.id === `fech_${m}`);
  const sobra = Math.max(0, r.sobra);
  const metas = D.metas.filter((x) => Number(x.alvo) > 0 && Number(x.guardado || 0) < Number(x.alvo));
  const estouros = C.orcamentosMes(D, m).filter((o) => o.pct > 100);
  const sugerido = (o) => Math.ceil(o.gasto / 50) * 50;
  abrirModal(`Fechar ${nome}`, `
    <div class="retro">${FE.cards(d, fmt).map((c, i) => `<section class="card g retro-card" style="--i:${i}">
      <span class="cap">${esc(c.cap)}</span><b class="retro-big ${c.cls || ''}">${esc(c.big)}</b><span class="retro-sub">${esc(c.sub)}</span></section>`).join('')}
      ${comIA ? `<section class="card g retro-card retro-ia ${ja ? '' : 'carregando'}" id="fech-ia" style="--i:6">
        <div class="pl-h"><span class="cap">Resumo do mês</span><span class="ia-tag">IA</span></div><p>${ja ? esc(ja.texto) : 'Escrevendo…'}</p></section>` : ''}
    </div>
    ${sobra > 0 && metas.length ? `<div class="sec-h" style="margin:18px 0 8px"><h3>Guardar a sobra numa caixinha</h3></div>
      <div class="list g">${metas.map((x) => { const v = Math.min(sobra, C.r2(Number(x.alvo) - Number(x.guardado || 0))); return `<div class="pend"><div class="info"><div class="t">${esc(x.nome)}</div><div class="m">${fmt(x.guardado || 0)} de ${fmt(x.alvo)}</div></div><button class="pg" data-a="fech-guardar" data-id="${x.id}" data-v="${v}">Guardar ${fmt(v)}</button></div>`; }).join('')}</div>` : ''}
    ${estouros.length ? `<div class="sec-h" style="margin:18px 0 8px"><h3>Orçamentos que estouraram</h3></div>
      <div class="list g">${estouros.map((o) => `<div class="pend"><div class="info"><div class="t">${esc(o.categoria)}</div><div class="m">gastou ${fmt(o.gasto)} de ${fmt(o.limite)}</div></div><button class="pg" data-a="fech-orc" data-id="${o.id}" data-v="${sugerido(o)}">Ajustar para ${fmt(sugerido(o))}</button></div>`).join('')}</div>` : ''}
    <button class="btn primary big" style="margin-top:18px" data-a="fech-concluir">Concluir</button>`);
  if (comIA && !ja) fechIA(m, d);
}

// "Precisa de você": só o que pede ação, na ordem de urgência (máx. 4 na Início).
function itensPendentes(r, p, rc) {
  const hoje = C.hojeISO();
  const quando = (d) => `${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(`${d}T12:00`).getDay()]}, ${C.dataBR(d)}`;
  const l = [];
  const fm = mesAFechar();
  if (fm) {
    const rf = C.resumoMes(D, fm);
    l.push({ cor: 'muted', t: `Fechar ${C.nomeMes(fm).toLowerCase()}`, s: rf.sobra >= 0 ? `Sobrou ${fmt(rf.sobra)}` : `Faltou ${fmt(-rf.sobra)}`, acao: 'data-a="fechamento"' });
  }
  C.emAtraso(D).forEach((x) => {
    const d = -C.diasAte(x.data);
    l.push({ cor: 'red', t: x.descricao, s: `Venceu há ${plural(d, 'dia', 'dias')}`, sCls: 'neg', v: x.valor, pagar: x, primario: true });
  });
  const vistos = new Set(l.filter((x) => x.pagar).map((x) => x.pagar.id));
  [...r.abertos, ...C.pagaveisMes(D, C.somarMes(C.ymAtual(), 1))]
    .filter((x) => !x.pago && !vistos.has(x.id) && C.diasAte(x.data) >= 0 && C.diasAte(x.data) <= 5)
    .sort((a, b) => a.data.localeCompare(b.data))
    .forEach((x) => { vistos.add(x.id); l.push({ cor: 'amber', t: x.descricao, s: C.diasAte(x.data) === 0 ? 'Vence hoje' : `Vence ${quando(x.data)}`, v: x.valor, pagar: x }); });
  C.cartoes(D).forEach((card) => {
    [C.ymAtual(), C.somarMes(C.ymAtual(), 1)].map((m) => C.faturaDe(D, card, m))
      .filter((f) => !f.pago && f.valor > 0 && f.fecha >= hoje && C.diasAte(f.fecha) <= 5)
      .slice(0, 1)
      .forEach((f) => {
        const pct = Number(card.limite) > 0 ? Math.round((C.limiteUsado(D, card) / Number(card.limite)) * 100) : null;
        l.push({ cor: 'muted', t: `${card.nome} fecha`, s: `Fecha ${C.dataBR(f.fecha)}${pct !== null ? ` · ${pct}% do limite` : ''}`, v: f.valor, acao: `data-a="ver-fatura" data-id="${card.id}"` });
      });
  });
  C.orcamentosMes(D, ym).filter((o) => o.pct >= 90).forEach((o) => {
    l.push({ cor: o.pct >= 100 ? 'red' : 'amber', t: `Orçamento de ${o.categoria}`, s: `${o.pct}% usado`, v: o.gasto, acao: 'data-a="ir" data-id="planejar"' });
  });
  // Radar de assinaturas: aviso de aumento até abrir o radar.
  try { AS.avisosNovos(asRadar(), prefs().radarVistos).forEach((a) => l.push({ cor: 'amber', t: `${a.nome} ficou mais cara`, s: `De ${fmt(a.aumento.de)} para ${fmt(a.aumento.para)} · +${fmt(a.aumento.porAno)}/ano`, v: a.aumento.para, acao: 'data-a="ir" data-id="assinaturas"' })); } catch (e) { /* radar não pode quebrar a Hoje */ }
  // Quando o destaque já mostra "Falta dinheiro", o item repetido sai da lista.
  if (p.min.s < 0 && !(p.podeGastar <= 0 && (!p.prox || p.min.d <= p.prox.d))) l.push({ cor: 'red', t: 'Saldo previsto negativo', s: `Chega a ${fmt(p.min.s)} em ${C.dataBR(p.min.d)}`, acao: 'data-a="ir" data-id="fluxo"' });
  // Módulos ativos entram só quando têm algo a dizer (item 09).
  if (rc && rc.previstoMes > 0) {
    const prox = [...rc.pendentes].sort((a, b) => a.data.localeCompare(b.data))[0];
    l.push({ cor: 'muted', t: 'Comissões a receber', s: prox ? `Próxima dia ${Number(prox.data.slice(8))}` : 'Neste mês', v: rc.previstoMes, acao: 'data-a="ir-comissoes"' });
  }
  const cx = conexao();
  if (cx) {
    const saldo = C.saldoDivisao(divItens, usuario.uid);
    if (saldo) l.push({ cor: 'muted', t: saldo > 0 ? `${nomeOutro(cx)} te deve` : `Você deve a ${nomeOutro(cx)}`, s: 'Dividir contas', v: Math.abs(saldo), acao: 'data-a="ir-dividir"' });
  }
  grupos.filter(ativo).forEach((g) => { const m = grpInfo(g).meu; const um = G.eh11(g); if (Math.abs(m) > 0.005) l.push({ cor: 'muted', t: G.tituloGrupo(g, usuario.uid), s: um ? (m > 0 ? 'Te deve' : 'Você deve') : m > 0 ? 'Te devem no grupo' : 'Você deve no grupo', sCls: m < 0 ? 'neg' : '', v: Math.abs(m), acao: `data-a="ir-grupo" data-id="${g.id}"` }); });
  return l;
}

function linhaPendente(x) {
  const btn = x.pagar
    ? `<button class="pg branco" data-a="pagar-pendente" data-tipo="${x.pagar.tipo}" data-id="${x.pagar.id}">Paguei</button>`
    : '<span class="seta">→</span>';
  const abre = x.acao || (x.pagar ? `data-a="${x.pagar.tipo === 'fatura' ? 'ver-fatura' : 'editar-conta'}" data-id="${x.pagar.tipo === 'fatura' ? x.pagar.card.id : x.pagar.id}"` : '');
  const simbolo = x.pagar ? (x.pagar.tipo === 'fatura' ? '💳' : C.catInfo(x.pagar.categoria).e) : '📅';
  return `<div class="pend">
    <span class="pend-ic" aria-hidden="true">${icone(simbolo)}</span>
    <div class="info" ${abre}><div class="t">${esc(x.t)}</div><div class="m ${x.sCls || (x.cor === 'amber' ? 'warn' : '')}">${x.s}${x.v !== undefined ? ` · ${fmt(x.v)}` : ''}</div></div>
    ${btn}
  </div>`;
}

// Conta que acabou de ser paga pelo "Paguei": fica no lugar com o ✓ lima por alguns segundos.
const linhaPaga = (x) => `<div class="pend pago"><span class="pend-ic" aria-hidden="true">${icone(C.catInfo(x.categoria).e)}</span><div class="info"><div class="t">${esc(x.t)}</div><div class="m pos">paga agora · ${fmt(x.v)}</div></div>
  <span class="pend-ok pop-agora" role="img" aria-label="Pago"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></div>`;

function precisaDeVoce(r, p, rc) {
  const l = itensPendentes(r, p, rc);
  const linhas = l.slice(0, 4).map(linhaPendente);
  for (const pago of [...hjPagos.values()].sort((a, b) => a.posicao - b.posicao)) {
    linhas.splice(Math.min(pago.posicao, linhas.length), 0, linhaPaga(pago));
  }
  const prox = [...r.abertos].filter((x) => !x.pago).sort((a, b) => a.data.localeCompare(b.data))[0];
  return `<section class="sec hj-pendencias" aria-labelledby="hj-pendencias-titulo">
    <div class="sec-h"><h3 id="hj-pendencias-titulo">Precisa de você</h3>${l.length ? `<span class="cont">${l.length}</span>` : ''}</div>
    ${linhas.length ? `<div class="pend-lista">${linhas.join('')}</div>
      ${l.length > 4 ? '<button class="link ver-tudo" data-a="pendentes">Ver tudo →</button>' : ''}`
      : `<p class="vazio-txt">Nada pendente.${prox ? ` Próxima conta: ${esc(prox.descricao)} em ${C.dataBR(prox.data)}.` : ''}</p>`}
  </section>`;
}

function saudeCompacta() {
  const s = C.saudeFinanceira(D, ym, fmt);
  return `<button class="card g saude-mini s-${s.nivel}" data-a="saude">
    <span class="lbl">Saúde financeira</span>
    <span class="barra saude-barra"><span style="width:${s.nota}%"></span></span>
    <b>${s.nota} · ${esc(s.titulo)}</b>
  </button>`;
}

// ----- Lançamentos -----
function telaLanc() {
  const abas = [['apagar', 'A pagar'], ['pagas', 'Pagas'], ['entradas', 'Entradas'], ['transf', 'Transferências'], ['cartoes', 'Cartões']];
  if (modCom()) abas.push(['comissoes', '💼 Comissões']);
  else if (sub === 'comissoes') sub = 'apagar';
  const pills = `<div class="pills extrato-filtros" role="group" aria-label="Filtrar movimentos">${abas.map(([k, t]) => `<button class="pill g ${sub === k ? 'active' : ''}" data-a="sub" data-id="${k}" aria-pressed="${sub === k}">${t}</button>`).join('')}</div>`;
  const r = C.resumoMes(D, ym);
  let corpo = '';
  if (sub === 'apagar' || sub === 'pagas') {
    const pagas = sub === 'pagas';
    const l = (pagas ? r.pagos : r.abertos).sort(pagas ? (a, b) => (b.pagoEm || '').localeCompare(a.pagoEm || '') : (a, b) => a.data.localeCompare(b.data));
    corpo = l.length
      ? `<div class="total-linha"><span>${plural(l.length, 'conta', 'contas')}</span><span>Total <b>${fmt(C.soma(l))}</b></span></div><div class="list extrato-lista">${l.map(linhaPagavel).join('')}</div>`
      : `<div class="vazio g"><span class="big">${pagas ? '🧾' : '🎉'}</span>${pagas ? 'Nenhuma conta paga neste mês ainda' : 'Nada a pagar neste mês.<br>Cadastre aluguel, luz e outras contas para ver o que vence e quando.'}${pagas ? '' : vazioBtn('Nova conta a pagar', 'nova-conta')}</div>`;
  } else if (sub === 'entradas') {
    const l = [...r.entradas].sort((a, b) => a.data.localeCompare(b.data));
    const tr = D.transferencias.filter((t) => C.noMes(t.data, ym)).sort((a, b) => a.data.localeCompare(b.data));
    corpo = l.length
      ? `<div class="total-linha"><span>${plural(l.length, 'entrada', 'entradas')}</span><span>Total <b>${fmt(C.soma(l))}</b></span></div>
        <div class="list extrato-lista">${l.map((e) => {
          const cart = e.carteiraId ? carteira(e.carteiraId) : null;
          return `<div class="row"><div class="ic" style="--c:${e.comissaoId ? '#fbbf24' : '#4ade80'}">${e.comissaoId ? '💼' : '💰'}</div>
            <div class="info" data-a="editar-entrada" data-id="${e.id}"><div class="t">${esc(e.descricao)}</div>
            <div class="m">${C.dataBR(e.data)}${e.recorrenteId ? ' · 🔁 todo mês' : ''}${cart ? ' · ' + esc(cart.nome) : ''}</div></div>
            <div class="v pos">+ ${fmt(e.valor)}</div></div>`;
        }).join('')}</div>`
      : `<div class="vazio g"><span class="big">💰</span>Nenhuma entrada neste mês.<br>Registre o salário e outros recebimentos para saber quanto pode gastar.${vazioBtn('Nova entrada', 'nova-entrada')}</div>`;
    if (tr.length) {
      corpo += `<div class="sec"><div class="sec-h"><h3>Transferências</h3><button data-a="sub" data-id="transf">Ver todas</button></div><div class="list extrato-lista">${tr.map((t) => linhaTransf(t)).join('')}</div>
        <p class="sub tr-nota">Transferências não contam como entrada nem saída.</p></div>`;
    }
  } else if (sub === 'transf') {
    const tr = D.transferencias.filter((t) => C.noMes(t.data, ym)).sort((a, b) => b.data.localeCompare(a.data));
    const nova = C.contasBancarias(D).length >= 2 ? vazioBtn('Nova transferência', 'nova-transf') : '';
    corpo = tr.length
      ? `<div class="total-linha"><span>${plural(tr.length, 'transferência', 'transferências')}</span><span>Não contam nos totais</span></div>
        <div class="list extrato-lista">${tr.map((t) => linhaTransf(t)).join('')}</div>${nova}`
      : `<div class="vazio g"><span class="big">🔁</span>Nenhuma transferência neste mês.<br>Passou dinheiro de uma conta para outra? Registre aqui para os saldos baterem.${nova}</div>`;
  } else if (sub === 'comissoes') {
    corpo = telaComissoes();
  } else {
    corpo = telaCartoes();
  }
  return `<section class="extrato" aria-labelledby="extrato-titulo">
    <h1 id="extrato-titulo">Movimentos</h1>
    ${pills}${corpo}
  </section>`;
}

// ----- Comissões -----
function tagComissao(p) {
  if (p.com.cancelada) return '<span class="tag red">Venda cancelada</span>';
  if (p.recebido) return `<span class="tag green">Recebida ${C.dataBR(p.recebidoEm)}</span>`;
  const d = C.diasAte(p.data);
  if (d < 0) return `<span class="tag red">Atrasada ${plural(-d, 'dia', 'dias')}</span>`;
  if (C.noMes(p.data, C.ymAtual())) return '<span class="tag amber">Este mês</span>';
  return '';
}

function linhaComissao(p) {
  return `<div class="row">
    <div class="ic" style="--c:#fbbf24">💼</div>
    <div class="info" data-a="editar-comissao" data-id="${p.com.id}">
      <div class="t">${esc(p.com.empresa)}</div>
      <div class="m">${esc(p.com.produto || '—')} · ${p.recebido ? 'recebida' : 'prevista'} ${C.dataBR(p.recebido ? p.recebidoEm : p.data)}${p.n > 1 ? ` · ${p.i + 1}/${p.n}` : ''} ${tagComissao(p)}</div>
    </div>
    <div class="v ${p.recebido ? 'pos' : ''}">${fmt(p.valor)}</div>
    <button class="chk ${p.recebido ? 'on' : ''}" data-a="receber" data-id="${p.com.id}" data-i="${p.i}" aria-label="${p.recebido ? 'Desmarcar recebimento' : 'Marcar como recebida'}">✓</button>
  </div>`;
}

function telaComissoes() {
  const rc = C.resumoComissoes(D, ym);
  const empresas = [...new Set((D.comissoes || []).map((c) => c.empresa).filter(Boolean))].sort();
  if (filtroEmpresa && !empresas.includes(filtroEmpresa)) filtroEmpresa = '';
  const filtra = (l) => (filtroEmpresa ? l.filter((p) => p.com.empresa === filtroEmpresa) : l);
  const pend = filtra([...rc.pendentes]).sort((a, b) => a.data.localeCompare(b.data));
  const receb = filtra([...rc.recebidasMes]).sort((a, b) => (b.recebidoEm || '').localeCompare(a.recebidoEm || ''));
  const vendas = rc.vendasMes.filter((c) => !filtroEmpresa || c.empresa === filtroEmpresa);
  if (!D.comissoes.length) {
    return `<div class="vazio g"><span class="big">💼</span>Nenhuma venda registrada ainda.<br>
      <button class="link" data-a="nova-comissao">Registrar uma venda</button></div>`;
  }
  return `
  <div class="card g">
    <div class="stats">
      <div><div class="lbl">Previsto em ${C.nomeMes(ym, true).toLowerCase()}</div><div class="val warn">${fmt(rc.previstoMes)}</div></div>
      <div><div class="lbl">Recebido</div><div class="val pos">${fmt(rc.recebidoMes)}</div></div>
      <div><div class="lbl">Total pendente</div><div class="val">${fmt(rc.aReceber)}</div></div>
    </div>
    <div class="barra-lbl" style="margin-top:12px"><span>Vendido em ${C.nomeMes(ym).toLowerCase()}: <b style="color:var(--text)">${fmt(rc.vendidoMes)}</b></span><span>comissão ${fmt(rc.geradoMes)}</span></div>
  </div>
  ${empresas.length > 1 ? `<form id="f-filtro" style="margin-top:12px"><select name="emp" data-filtro-emp>
      <option value="">Todas as empresas</option>${empresas.map((e) => `<option ${e === filtroEmpresa ? 'selected' : ''}>${esc(e)}</option>`).join('')}
    </select></form>` : ''}
  <div class="sec">
    <div class="sec-h"><h3>A receber</h3><button data-a="nova-comissao">+ Venda</button></div>
    ${pend.length ? `<div class="list g">${pend.map(linhaComissao).join('')}</div>` : '<div class="vazio g">Nada pendente 🎉</div>'}
  </div>
  <div class="sec">
    <div class="sec-h"><h3>Recebidas em ${C.nomeMes(ym).toLowerCase()}</h3></div>
    ${receb.length ? `<div class="list g">${receb.map(linhaComissao).join('')}</div>` : '<div class="vazio g">Nenhuma comissão recebida neste mês.</div>'}
  </div>
  ${vendas.length ? `<div class="sec"><div class="sec-h"><h3>Vendas fechadas em ${C.nomeMes(ym).toLowerCase()}</h3></div><div class="list g">
    ${vendas.map((c) => `<div class="row clic" data-a="editar-comissao" data-id="${c.id}"><div class="ic" style="--c:#60a5fa">🤝</div>
      <div class="info"><div class="t">${esc(c.empresa)}</div><div class="m">${esc(c.produto || '—')} · ${C.dataBR(c.dataVenda)} · ${String(c.percentual).replace('.', ',')}%</div></div>
      <div style="text-align:right"><div class="v">${fmt(c.valorVenda)}</div><div class="m t-r" style="color:var(--muted)">comissão ${fmt(C.soma(c.parcelas || []))}</div></div></div>`).join('')}
  </div></div>` : ''}`;
}

function receberComissao(id, i) {
  const com = D.comissoes.find((c) => c.id === id); if (!com) return;
  const ps = (com.parcelas || []).map((p) => ({ ...p }));
  const p = ps[i]; if (!p) return;
  const entradaId = `com-${id}-${i}`;
  const n = ps.length;
  if (p.recebido) {
    Object.assign(p, { recebido: false, recebidoEm: null, carteiraId: null });
    store.remover('entradas', entradaId);
    toast('Comissão voltou para "a receber"');
  } else {
    const carteiraId = carteiraPadrao();
    Object.assign(p, { recebido: true, recebidoEm: C.hojeISO(), carteiraId });
    store.definir('entradas', entradaId, {
      descricao: `Comissão · ${com.empresa}${n > 1 ? ` (${i + 1}/${n})` : ''}`, valor: p.valor, data: C.hojeISO(), carteiraId, comissaoId: id,
    });
    toast(`💼 Comissão de ${fmt(p.valor)} recebida`);
  }
  store.atualizar('comissoes', id, { parcelas: ps });
}

// Datas previstas dos pagamentos do cliente: mesmo dia, mês a mês, a partir do 1º.
const datasParcelas = (d1, n) => Array.from({ length: n }, (_, i) => (i === 0 ? d1 : C.diaNoMes(C.somarMes(d1.slice(0, 7), i), Number(d1.slice(8, 10)))));

function formComissao(com) {
  const novo = !com;
  const pctPadrao = Number(prefs().percentualComissao) || 1;
  com = com || { empresa: '', produto: '', dataVenda: C.hojeISO(), valorVenda: null, percentual: pctPadrao, parcelas: [], cancelada: false, obs: '' };
  const ps = com.parcelas || [];
  const totalCom = ps.length ? C.soma(ps) : null;
  const recebidas = ps.filter((p) => p.recebido).length;
  const empresas = [...new Set(D.comissoes.map((c) => c.empresa).filter(Boolean))];
  const produtos = [...new Set(D.comissoes.map((c) => c.produto).filter(Boolean))];
  const num = (v) => (v || v === 0 ? Number(v).toFixed(2).replace('.', ',') : '');
  abrirModal(novo ? 'Nova venda' : 'Editar venda', `<form id="f">
    ${campoValor(com.valorVenda, 'Valor da venda')}
    <div class="linha">
      <div><label>Empresa (cliente)</label><input name="empresa" list="dl-emp" required maxlength="60" placeholder="Quem comprou" value="${esc(com.empresa)}"></div>
      <div><label>Produto</label><input name="produto" list="dl-prod" maxlength="60" placeholder="O que foi vendido" value="${esc(com.produto)}"></div>
    </div>
    <datalist id="dl-emp">${empresas.map((e) => `<option value="${esc(e)}">`).join('')}</datalist>
    <datalist id="dl-prod">${produtos.map((e) => `<option value="${esc(e)}">`).join('')}</datalist>
    <div class="linha">
      <div><label>Data da venda</label><input name="dataVenda" type="date" required value="${com.dataVenda}"></div>
      <div><label>Comissão (%)</label><input name="percentual" inputmode="decimal" required value="${String(com.percentual ?? pctPadrao).replace('.', ',')}"></div>
    </div>
    <div class="linha">
      <div><label>Cliente paga em</label><select name="n">${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}" ${i + 1 === (ps.length || 1) ? 'selected' : ''}>${i === 0 ? '1 pagamento' : `${i + 1} parcelas`}</option>`).join('')}</select></div>
      <div><label>${'1º pagamento do cliente'}</label><input name="data1" type="date" required value="${ps[0]?.data || com.dataVenda}"></div>
    </div>
    <label>Comissão total (calculada, pode ajustar)</label><input name="comissao" inputmode="decimal" placeholder="0,00" value="${num(totalCom)}">
    <div class="aviso" id="prev-com"></div>
    <label>Observação</label><input name="obs" maxlength="120" placeholder="Opcional: nº do pedido, contato…" value="${esc(com.obs || '')}">
    ${novo ? '' : `<label class="chk-l"><input type="checkbox" name="cancelada" ${com.cancelada ? 'checked' : ''}> Venda cancelada</label>`}
    ${recebidas ? `<div class="aviso">${plural(recebidas, 'parcela já recebida', 'parcelas já recebidas')}: o recebimento fica mantido.</div>` : ''}
    ${botoes(!novo)}
  </form>`);
  const form = $('#f');
  let comissaoEditada = !novo && totalCom !== null && Math.abs(totalCom - C.r2((com.valorVenda * com.percentual) / 100)) > 0.009;
  const calcular = (ev) => {
    const f = new FormData(form);
    if (ev && ev.target.name === 'comissao') comissaoEditada = true;
    const venda = C.parseValor(f.get('valor'));
    const pct = C.parseValor(f.get('percentual'));
    if (!comissaoEditada && venda > 0 && pct >= 0) form.comissao.value = num(C.r2((venda * pct) / 100));
    const total = C.parseValor(form.comissao.value);
    const n = Number(f.get('n')); const d1 = f.get('data1');
    if (!(total > 0) || !d1) { $('#prev-com').textContent = 'Informe o valor da venda para calcular a comissão.'; return; }
    const partes = C.dividir(total, n);
    const meses = datasParcelas(d1, n).map((d) => C.rotuloMes(C.mesDe(d)).toLowerCase());
    $('#prev-com').innerHTML = n === 1
      ? `Você recebe <b>${fmt(total)}</b> em <b>${meses[0]}</b>, quando o cliente pagar.`
      : `${n} parcelas de <b>${fmt(partes[n - 1])}</b> de comissão, de <b>${meses[0]}</b> a <b>${meses[n - 1]}</b>.`;
  };
  form.addEventListener('input', calcular); calcular();
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const valorVenda = lerValor(f); if (valorVenda === null) return;
    const percentual = C.parseValor(f.get('percentual'));
    if (!(percentual >= 0 && percentual <= 100)) { erroCampo(form.percentual, 'Use um número de 0 a 100'); return; }
    const total = C.parseValor(form.comissao.value);
    if (!(total > 0)) { erroCampo(form.comissao, 'Informe a comissão'); return; }
    const n = Number(f.get('n')); const d1 = f.get('data1');
    const partes = C.dividir(total, n);
    const datas = datasParcelas(d1, n);
    const novas = partes.map((valor, i) => {
      const antiga = ps[i] || {};
      const data = datas[i];
      return { data, valor, valorVenda: C.dividir(valorVenda, n)[i], recebido: !!antiga.recebido, recebidoEm: antiga.recebidoEm || null, carteiraId: antiga.carteiraId || null };
    });
    // Parcelas que deixaram de existir: remove a entrada, se tinham sido recebidas.
    ps.slice(n).forEach((p, k) => { if (p.recebido) store.remover('entradas', `com-${com.id}-${n + k}`); });
    const dados = {
      empresa: f.get('empresa').trim(), produto: f.get('produto').trim(), dataVenda: f.get('dataVenda'),
      valorVenda, percentual, parcelas: novas, cancelada: f.get('cancelada') === 'on', obs: f.get('obs').trim(),
    };
    if (novo) store.adicionar('comissoes', dados);
    else {
      store.definir('comissoes', com.id, dados);
      // Mantém as entradas já criadas com o valor atualizado.
      novas.forEach((p, i) => { if (p.recebido) store.atualizar('entradas', `com-${com.id}-${i}`, { valor: p.valor, descricao: `Comissão · ${dados.empresa}${n > 1 ? ` (${i + 1}/${n})` : ''}` }); });
    }
    fecharModal(); toast(novo ? '💼 Venda registrada' : 'Venda atualizada');
  });
  ligarExcluir(() => {
    ps.forEach((p, i) => { if (p.recebido) store.remover('entradas', `com-${com.id}-${i}`); });
    store.remover('comissoes', com.id);
  });
}

function configPercentual() {
  abrirModal('Comissão padrão', `<form id="f">
    <label>Percentual sugerido em novas vendas</label><input name="p" inputmode="decimal" required value="${String(Number(prefs().percentualComissao) || 1).replace('.', ',')}">
    <div class="aviso">Você ainda pode mudar o percentual em cada venda.</div>
    <div class="acoes"><button class="btn primary">Salvar</button></div></form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const p = C.parseValor(new FormData(ev.target).get('p'));
    if (!(p >= 0 && p <= 100)) { erroCampo(ev.target.p, 'Use um número de 0 a 100'); return; }
    salvarPrefs({ percentualComissao: p }); fecharModal(); toast('Salvo');
  });
}

function telaCartoes() {
  const cards = C.cartoes(D);
  if (!cards.length) return '<div class="vazio g"><span class="big">💳</span>Nenhum cartão cadastrado.<br><button class="link" data-a="nova-carteira" data-id="cartao">Adicionar cartão de crédito</button></div>';
  return cards.map((card) => {
    const f = C.faturaDe(D, card, ym);
    const usado = C.limiteUsado(D, card);
    const lim = Number(card.limite) || 0;
    const status = f.pago ? '<span class="tag green">Paga</span>' : f.valor > 0 ? tagVenc(f) : '';
    return `<div class="ccard" style="--c:${card.cor || '#8b5cf6'}">
      <div class="cc-top"><span>${esc(card.nome)}</span><span>💳</span></div>
      <div class="cc-lbl">Fatura de ${C.nomeMes(ym).toLowerCase()}</div>
      <div class="cc-val">${fmt(f.valor)}</div>
      <div class="cc-meta">Fecha ${C.dataBR(f.fecha)} · vence ${C.dataBR(f.data)} ${status}</div>
      ${f.saldoAnterior > 0 ? `<div class="cc-meta">Inclui ${fmt(f.saldoAnterior)} da fatura de ${C.nomeMes(f.mesAnterior).toLowerCase()} em atraso${f.jurosEst ? ` + ${fmt(f.jurosEst)} de juros estimados` : ''}</div>` : ''}
      ${f.rolada ? '<div class="cc-meta">⚠️ Não paga: o valor passa para a próxima fatura, com juros</div>' : ''}
      ${lim ? `<div class="barra"><div style="width:${Math.min(100, Math.round((usado / lim) * 100))}%"></div></div>
        <div class="cc-meta" style="justify-content:space-between"><span>Usado ${fmt(usado)}</span><span>Disponível ${fmt(Math.max(0, lim - usado))}</span></div>` : ''}
      <div class="cc-btns">
        <button data-a="ver-fatura" data-id="${card.id}">Ver fatura</button>
        <button data-a="nova-compra" data-id="${card.id}">+ Compra</button>
      </div>
    </div>`;
  }).join('');
}

// ----- Planejar -----
function anel(pct, cor, conteudo) {
  const r = 25; const c = 2 * Math.PI * r;
  return `<div class="ring"><svg viewBox="0 0 58 58"><circle cx="29" cy="29" r="${r}" stroke="rgba(255,255,255,.1)"/>
    <circle cx="29" cy="29" r="${r}" stroke="${cor}" stroke-linecap="round" stroke-dasharray="${(Math.min(100, pct) / 100) * c} ${c}"/></svg>${conteudo}</div>`;
}

// Linha mini (fluxo de 60 dias) em traço branco que se desenha.
function linhaMini(serie, W = 132, H = 40) {
  const vs = serie.map((x) => x.s); const mx = Math.max(...vs, 0), mn = Math.min(...vs, 0), amp = mx - mn || 1;
  const d = serie.map((x, i) => `${i ? 'L' : 'M'}${((i / (serie.length - 1)) * W).toFixed(1)} ${(H - 2 - ((x.s - mn) / amp) * (H - 4)).toFixed(1)}`).join('');
  return `<svg class="pl-mini" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="desenha" pathLength="1" d="${d}" fill="none" stroke="var(--text)" stroke-width="1.6" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}

function telaPlanejar() {
  const orc = C.orcamentosMes(D, ym);
  const carts = D.carteiras;
  const h = C.ymAtual();
  const { r } = fgResumo();
  // Fôlego: meses que o dinheiro dura + régua de 7 barras (brancas com saldo, contorno coral quando falta)
  const dura = r.acaba === -1 ? `${F.HORIZONTE}+` : String(r.acaba);
  const ate = r.acaba === -1 ? `sem faltar até ${fgMes(r.meses[F.HORIZONTE - 1].ym)}` : r.acaba === 0 ? `falta já em ${fgMes(r.meses[0].ym)}` : `${r.acaba === 1 ? 'mês' : 'meses'}, até o fim de ${fgMes(r.meses[r.acaba - 1].ym, true).replace(/ de \d+$/, '')}`;
  const sete = r.meses.slice(0, 7); const top = Math.max(1, ...sete.map((x) => Math.abs(x.fim)));
  const regua = sete.map((x, i) => `<span class="cresce-y ${x.fim < 0 ? 'falta' : ''}" style="--d:${200 + i * 50}ms;height:${Math.max(8, Math.round((Math.abs(x.fim) / top) * 100))}%"></span>`).join('');
  // Dívidas: quando fica livre e quanto já foi pago desde que o plano começou a ser acompanhado
  const ds = P.listaDividas(D);
  const totalD = C.r2(ds.reduce((t, d) => t + d.saldo, 0));
  let cardDiv = '';
  if (ds.length) {
    const { aporte, est } = dvCtx(); const sim = P.simular(ds, aporte, est);
    const ini = Math.max(Number(prefs().dividasInicio) || 0, totalD);
    if (ini > (Number(prefs().dividasInicio) || 0) + 0.5) salvarPrefs({ dividasInicio: ini });
    const pct = ini > 0 ? Math.max(0, Math.min(100, Math.round((1 - totalD / ini) * 100))) : 0;
    const quando = sim.viavel ? `Livre em ${C.nomeMes(C.somarMes(h, sim.meses), true).toLowerCase()}/${C.somarMes(h, sim.meses).slice(2, 4)}` : 'Ajuste o valor mensal';
    cardDiv = `<button class="card g pl-card" data-a="ir" data-id="dividas">
      <span class="pl-h"><span>Plano das dívidas</span><span>→</span></span>
      <span class="pl-quando">${quando}</span>
      <span class="pl-prog"><span class="cresce-x" style="--d:300ms;width:${pct}%"></span></span>
      <span class="pl-rod"><span>${plural(ds.length, 'dívida', 'dívidas')} · ${fmt(totalD)}</span><span>${pct}% pago</span></span></button>`;
  } else cardDiv = '<button class="card g pl-card" data-a="ir" data-id="dividas"><span class="pl-h"><span>Plano das dívidas</span><span>→</span></span><span class="pl-quando">Sem dívidas</span></button>';
  const pj = P.projecao(D, 60, { comissoes: modCom() });
  const perto = orc.filter((o) => o.pct >= 80).length;
  const meta = D.metas.find((m) => Number(m.guardado || 0) < Number(m.alvo || 0)) || D.metas[0];
  const metaPct = meta && meta.alvo > 0 ? Math.round((meta.guardado / meta.alvo) * 100) : 0;
  return `
  <div class="pl-topo"><span class="cap">Planejar</span><h1>O que vem pela frente</h1></div>
  <button class="card g pl-card pl-projecao" data-a="ir" data-id="fluxo">
    <span class="pl-h"><span>Saldo previsto · 60 dias</span><span aria-hidden="true">→</span></span>
    <span class="pl-quando">${fmt(pj.min.s)}</span>
    <span class="pl-nota ${pj.min.s < 0 ? 'neg' : ''}">Menor saldo previsto · ${C.dataBR(pj.min.d)}</span>
    ${linhaMini(pj.serie, 320, 76)}
  </button>
  <section class="pl-ferramentas sec" aria-labelledby="pl-ferramentas-titulo">
    <div class="sec-h"><h3 id="pl-ferramentas-titulo">Ferramentas do plano</h3></div>
    <button class="card g pl-card pl-folego" data-a="ir" data-id="folego">
      <span class="pl-h"><span>Quantos meses eu aguento</span><span>→</span></span>
      <span class="pl-dura"><b class="${r.acaba === 0 ? 'neg' : ''}">${dura}</b><span>${ate}</span></span>
      <span class="pl-regua" aria-hidden="true">${regua}</span>
    </button>
    ${cardDiv}
    <button class="card g pl-card" data-a="pl-orc"><span class="pl-h"><span>Orçamentos</span></span>
      <span class="pl-num">${orc.length ? `${perto} de ${orc.length}` : '—'}</span><span class="pl-nota ${perto ? 'warn' : ''}">${orc.length ? (perto ? 'perto do limite' : 'tudo dentro') : 'nenhum ainda'}</span></button>
    ${asCardPlanejar()}
    ${meta ? `<button class="card g pl-card pl-meta" data-a="editar-meta" data-id="${meta.id}"><span><span class="pl-h"><span>Caixinhas</span></span><span class="pl-mt">${esc(meta.nome)}</span></span><b>${metaPct}%</b></button>` : ''}
  </section>

  <div class="sec" id="pl-orcamentos">
    <div class="sec-h"><h3>Orçamentos de ${C.nomeMes(ym).toLowerCase()}</h3><button data-a="novo-orcamento">+ Novo</button></div>
    ${orc.length ? `<div class="list g">${orc.map((o) => {
      const ci = C.catInfo(o.categoria);
      const cls = o.pct >= 100 ? 'red' : o.pct >= 80 ? 'amber' : '';
      return `<div class="row" data-a="editar-orcamento" data-id="${o.id}" style="cursor:pointer;flex-wrap:wrap">
        <div class="ic" style="--c:${ci.c}">${icone(ci.e)}</div>
        <div class="info"><div class="t">${esc(o.categoria)}</div><div class="m">${fmt(o.gasto)} de ${fmt(o.limite)}</div></div>
        <div class="v ${cls === 'red' ? 'neg' : cls === 'amber' ? 'warn' : ''}">${o.pct}%</div>
        <div class="barra ${cls}" style="width:100%;margin-top:4px"><div style="width:${Math.min(100, o.pct)}%"></div></div>
      </div>`;
    }).join('')}</div>` : `<div class="vazio g"><span class="big">🎯</span>Defina limites de gasto por categoria e acompanhe aqui.${vazioBtn('Criar orçamento', 'novo-orcamento')}</div>`}
  </div>

  <div class="sec">
    <div class="sec-h"><h3>Caixinhas</h3><button data-a="nova-meta">+ Nova</button></div>
    ${D.metas.length ? D.metas.map((m) => {
      const pct = CX.pct(m);
      const ritmo = cxRitmo(m, h) ? ` · ${cxRitmo(m, h)}` : '';
      return `<button class="meta g" data-a="editar-meta" data-id="${m.id}">
        ${anel(pct, m.cor || '#bed0f6', esc(m.emoji || '🎯'))}
        <div class="info"><div class="t">${esc(m.nome)}</div>
        <div class="v">${fmt(m.guardado)} <span class="t-r" style="color:var(--faint)">de ${fmt(m.alvo)}</span></div>
        <div class="m">${pct >= 100 ? '🎉 Chegou lá!' : `${pct}%${ritmo}`}</div></div>
      </button>`;
    }).join('') : `<div class="vazio g"><span class="big">🏝️</span>Crie caixinhas para viagem, reserva de emergência ou o que quiser. O que você guarda nelas sai do "pode gastar".${vazioBtn('Criar caixinha', 'nova-meta')}</div>`}
  </div>

  <div class="sec">
    <div class="sec-h"><h3>Carteiras e cartões</h3><button data-a="nova-carteira">+ Nova</button></div>
    ${carts.length ? `<div class="list g">${carts.map((c) => {
      const s = C.saldoCarteira(D, c);
      const tipo = c.tipo === 'cartao' ? `Cartão · vence dia ${c.vencimento}` : c.tipo === 'dinheiro' ? 'Dinheiro' : 'Conta bancária';
      return `<div class="row" data-a="editar-carteira" data-id="${c.id}" style="cursor:pointer">
        <div class="ic" style="--c:${c.cor || '#888'}">${c.tipo === 'cartao' ? '💳' : c.tipo === 'dinheiro' ? '💵' : '🏦'}</div>
        <div class="info"><div class="t">${esc(c.nome)}</div><div class="m">${tipo}</div>${c.tipo !== 'cartao' && ofDono() && ofContaDe(c.id) ? `<div class="m">${ofConferenciaHTML(c)}</div>` : ''}</div>
        <div class="v ${s < 0 ? 'neg' : ''}">${c.tipo === 'cartao' ? (s ? fmt(-s) + ' usado' : '—') : fmt(s)}</div>
      </div>`;
    }).join('')}</div>
    <button class="add-btn" data-a="nova-transf">🔁 Transferir entre contas</button>`
      : `<div class="vazio g"><span class="big">🏦</span>Cadastre suas contas (Nubank, Itaú, dinheiro…) e cartões para ver o saldo de cada uma.${vazioBtn('Cadastrar conta', 'nova-carteira', 'conta')}</div>`}
  </div>

  <div class="sec"><button class="add-btn" data-a="recorrencias">🔁 O que se repete todo mês</button></div>`;
}

// ----- Relatórios -----
function telaRelatorios() {
  const cats = C.gastosPorCategoria(D, ym);
  const total = cats.reduce((t, [, v]) => t + v, 0);
  const R = 60; const circ = 2 * Math.PI * R;
  let acc = 0;
  const segs = cats.map(([k, v]) => {
    const len = (v / total) * circ;
    const s = `<circle cx="75" cy="75" r="${R}" stroke="${C.catInfo(k).c}" stroke-dasharray="${Math.max(0, len - 2)} ${circ}" stroke-dashoffset="${-acc}"/>`;
    acc += len; return s;
  }).join('');
  const donut = cats.length ? `<div class="donut-wrap">
      <div class="donut"><svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="${R}" stroke="rgba(255,255,255,.06)"/>${segs}</svg>
      <div class="c"><div><b>${fmt(total)}</b>no mês</div></div></div>
      <div class="legend">${cats.slice(0, 6).map(([k, v]) => `<div><i style="background:${C.catInfo(k).c}"></i><span>${esc(k)}</span><b>${Math.round((v / total) * 100)}%</b></div>`).join('')}</div>
    </div>` : '<div class="sub" style="margin-top:10px">Sem gastos neste mês.</div>';

  const serie = C.serieMeses(D, ym, 6);
  const max = Math.max(1, ...serie.flatMap((s) => [s.entrou, s.saiu]));
  const bars = `<div class="bars">${serie.map((s) => `<div class="col ${s.ym === ym ? 'atual' : ''}">
      <div class="pair"><i class="in" style="height:${(s.entrou / max) * 100}%" title="Entrou ${fmt(s.entrou)}"></i><i class="out" style="height:${(s.saiu / max) * 100}%" title="Saiu ${fmt(s.saiu)}"></i></div>
      <span>${C.nomeMes(s.ym, true)}</span></div>`).join('')}</div>
    <div class="leg-inline"><span><i style="background:var(--green)"></i>Entrou</span><span><i style="background:var(--text-2)"></i>Contas do mês</span></div>`;
  const comDados = serie.filter((s) => s.entrou || s.saiu);
  const media = comDados.length ? comDados.reduce((t, s) => t + (s.entrou - s.saiu), 0) / comDados.length : 0;

  const ant = Object.fromEntries(C.gastosPorCategoria(D, C.somarMes(ym, -1)));
  const atual = Object.fromEntries(cats);
  const keys = [...new Set([...Object.keys(atual), ...Object.keys(ant)])].sort((a, b) => (atual[b] || 0) - (atual[a] || 0));
  const cmp = keys.length ? keys.map((k) => {
    const a = atual[k] || 0; const b = ant[k] || 0;
    const d = b ? Math.round(((a - b) / b) * 100) : null;
    const ci = C.catInfo(k);
    const delta = d === null ? '<span class="delta" style="color:var(--faint)">novo</span>'
      : `<span class="delta ${d > 0 ? 'neg' : d < 0 ? 'pos' : ''}">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d)}%</span>`;
    return `<div class="row"><div class="ic" style="--c:${ci.c}">${icone(ci.e)}</div>
      <div class="info"><div class="t">${esc(k)}</div><div class="m">antes ${fmt(b)}</div></div>
      <div style="text-align:right"><div class="v">${fmt(a)}</div>${delta}</div></div>`;
  }).join('') : '<div class="sub">Sem dados para comparar.</div>';

  return `${subTopo('Mais · Relatórios', 'mais')}
  <div class="card g" style="margin-top:12px"><div class="lbl">Para onde foi o dinheiro</div><div class="val">${C.nomeMes(ym)}</div>${donut}</div>
  <div class="card g"><div class="lbl">Últimos 6 meses</div><div class="val ${media < 0 ? 'neg' : 'pos'}">${fmt(media)}<span class="t-r" style="color:var(--muted)"> sobra média/mês</span></div>${bars}</div>
  <div class="card g cmp"><div class="lbl">Comparado a ${C.nomeMes(C.somarMes(ym, -1)).toLowerCase()}</div>${cmp}</div>
  ${modCom() ? relatorioComissoes() : ''}
  <div class="sec">${heatmap()}</div>`;
}

function relatorioComissoes() {
  const serie = C.serieComissoes(D, ym, 6);
  const max = Math.max(1, ...serie.map((s) => s.valor));
  const total = serie.reduce((t, s) => t + s.valor, 0);
  const rank = (campo, icone) => {
    const l = C.rankingComissoes(D, campo).slice(0, 5);
    if (!l.length) return '<div class="sub">Sem vendas ainda.</div>';
    const top = l[0][1] || 1;
    return l.map(([k, v]) => `<div class="cat" style="padding:10px 0;border:0">
      <div class="cat-top t-tx" style="display:flex;justify-content:space-between"><span>${icone} ${esc(k)}</span><b>${fmt(v)}</b></div>
      <div class="barra" style="margin-top:6px;height:6px"><div style="width:${Math.round((v / top) * 100)}%;background:var(--text-2)"></div></div></div>`).join('');
  };
  return `
  <div class="card g"><div class="lbl">💼 Comissões recebidas · 6 meses</div><div class="val pos">${fmt(total)}</div>
    <div class="bars">${serie.map((s) => `<div class="col ${s.ym === ym ? 'atual' : ''}"><div class="pair">
      <i style="width:55%;max-width:26px;height:${(s.valor / max) * 100}%;background:var(--text-2)" title="${fmt(s.valor)}"></i></div>
      <span>${C.nomeMes(s.ym, true)}</span></div>`).join('')}</div></div>
  <div class="card g"><div class="lbl">Comissão por empresa</div>${rank('empresa', '🏢')}</div>
  <div class="card g"><div class="lbl">Comissão por produto</div>${rank('produto', '📦')}</div>`;
}

// ---------------- Modais ----------------
function abrirModal(titulo, html) {
  $('#modal-titulo').textContent = titulo;
  $('#modal-corpo').innerHTML = html;
  $('#modal').classList.remove('hidden');
  const primeiro = $('#modal-corpo input:not([type=checkbox]):not([type=radio])');
  if (primeiro && window.matchMedia('(pointer: fine)').matches) primeiro.focus();
}
const fecharModal = () => $('#modal').classList.add('hidden');
const dataPadrao = () => (ym === C.ymAtual() ? C.hojeISO() : C.periodo(ym)[0]);
const optsCategorias = (sel) => [...new Set([...C.listaCategorias(), ...(sel ? [sel] : [])])].map((k) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${C.catInfo(k).e} ${esc(k)}</option>`).join('');
const optsCarteiras = (sel, nenhuma = 'Nenhuma') => `<option value="">${nenhuma}</option>` + C.contasBancarias(D).map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
const campoValor = (v, lbl = 'Valor') => `<label>${lbl}</label><input name="valor" class="valor-big" required inputmode="decimal" placeholder="R$ 0,00" value="${v ? Number(v).toFixed(2).replace('.', ',') : ''}">`;
const vazioBtn = (rot, acao, id) => `<button class="btn primary vazio-btn" data-a="${acao}"${id ? ` data-id="${id}"` : ''}>${rot}</button>`;
const botoes = (podeExcluir) => `<div class="acoes">${podeExcluir ? '<button type="button" class="btn danger" data-excluir>Excluir</button>' : ''}<button class="btn primary">Salvar</button></div>`;

function lerValor(f) {
  const v = C.parseValor(f.get('valor'));
  if (!(v > 0)) { erroCampo(campoDoModal('valor'), f.get('valor') ? 'Não entendi o valor. Ex.: 1.234,56' : 'Informe o valor'); return null; }
  return v;
}

// Erro no próprio campo (borda + texto embaixo, lido pelo leitor de tela); some quando a pessoa volta a digitar.
const MSG_VALOR = 'Não entendi o valor. Ex.: 1.234,56 ou 1234.56';
const campoDoModal = (nome) => $(`#modal-corpo [name="${nome}"]`) || $(`[name="${nome}"]`);
function limparErro(campo) {
  if (!campo?.classList?.contains('campo-erro')) return;
  campo.classList.remove('campo-erro'); campo.removeAttribute('aria-invalid');
  const m = document.getElementById(campo.getAttribute('aria-describedby')); if (m?.classList.contains('erro-msg')) m.remove();
  campo.removeAttribute('aria-describedby');
}
function erroCampo(campo, msg, focar = true) {
  if (!campo) { toast(msg); return; }
  limparErro(campo);
  const m = document.createElement('small'); m.className = 'erro-msg'; m.id = 'erro-' + Math.random().toString(36).slice(2, 8);
  m.setAttribute('role', 'alert'); m.textContent = msg;
  campo.classList.add('campo-erro'); campo.setAttribute('aria-invalid', 'true'); campo.setAttribute('aria-describedby', m.id);
  campo.after(m);
  if (focar) campo.focus();
}
// Campos de dinheiro: confere ao sair do campo; campos obrigatórios mostram o aviso no lugar do balão do navegador.
function ligarErrosCampo() {
  document.addEventListener('input', (e) => limparErro(e.target));
  document.addEventListener('change', (e) => limparErro(e.target));
  document.addEventListener('focusout', (e) => {
    const c = e.target;
    if (c.matches?.('input[inputmode="decimal"]') && c.value.trim() && Number.isNaN(C.parseValor(c.value))) erroCampo(c, MSG_VALOR, false);
  });
  let ultimo = 0;
  document.addEventListener('invalid', (e) => {
    e.preventDefault();
    const c = e.target; const agora = Date.now(); const primeiro = agora - ultimo > 300; ultimo = agora;
    erroCampo(c, c.validity.valueMissing ? 'Preencha este campo' : c.validationMessage, primeiro);
  }, true);
}

// Botão "Excluir" pede confirmação com um segundo toque.
function ligarExcluir(acao, desfazer) {
  const b = $('#modal-corpo [data-excluir]');
  if (!b) return;
  b.addEventListener('click', () => {
    if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Toque de novo para excluir'; return; }
    const desf = desfazer || capturarDesfazer(acao);
    if (desfazer) acao();
    fecharModal(); toast('Excluído', desf);
  });
}

// Roda `acao` anotando o estado anterior de cada documento que ela grava ou apaga; devolve a função que volta tudo.
const semId = ({ id, ...r }) => r;
function capturarDesfazer(acao) {
  const antes = []; const orig = {};
  const anotar = (c, id) => { if (!antes.some((a) => a.c === c && a.id === id)) { const d = (D[c] || []).find((x) => x.id === id); antes.push({ c, id, d: d && structuredClone(semId(d)) }); } };
  for (const m of ['remover', 'atualizar', 'definir']) { orig[m] = store[m]; store[m] = (c, id, ...r) => { anotar(c, id); return orig[m](c, id, ...r); }; }
  orig.removerItem = store.removerItem; const itens = [];
  store.removerItem = (cid, id) => { const it = divItens.find((i) => i.id === id); if (it) itens.push({ cid, it }); return orig.removerItem(cid, id); };
  orig.adicionar = store.adicionar; const novos = [];
  store.adicionar = (c, dados) => { const p = orig.adicionar(c, dados); novos.push(p.then((id) => ({ c, id }))); return p; };
  try { acao(); } finally { Object.assign(store, orig); }
  return async () => {
    antes.forEach(({ c, id, d }) => (d ? store.definir(c, id, d) : store.remover(c, id)));
    itens.forEach(({ cid, it }) => store.definirItem(cid, it.id, semId(it)));
    (await Promise.all(novos)).forEach(({ c, id }) => store.remover(c, id));
    toast('Exclusão desfeita');
  };
}

function blocoRecorrente(rec) {
  if (!rec) return '';
  return `<div class="aviso">🔁 Lançamento recorrente. Alterações aqui valem só para este mês.
    ${rec.fim ? `<br>Parou de repetir em ${C.rotuloMes(rec.fim)}.` : `<br><button type="button" class="btn" style="margin-top:10px;width:100%" data-parar="${rec.id}">Parar de repetir depois deste mês</button>`}</div>`;
}
function ligarParar() {
  const b = $('#modal-corpo [data-parar]');
  if (b) b.addEventListener('click', () => { store.atualizar('recorrentes', b.dataset.parar, { fim: ym }); fecharModal(); toast('Não vai mais repetir após ' + C.rotuloMes(ym)); });
}

// "N pessoas · N grupos" (pessoas = 1:1 novos + a conexão antiga).
function divResumo(cx, saldoDiv) {
  const nP = grupos.filter(G.eh11).length + (cx ? 1 : 0); const nG = grupos.length - grupos.filter(G.eh11).length;
  if (!nP && !nG) return 'Com uma pessoa ou em grupo, com acerto por Pix';
  if (nP === 1 && cx && !nG) return `Com ${esc(nomeOutro(cx))}${saldoDiv ? ` · ${saldoDiv > 0 ? 'te deve' : 'você deve'} ${fmt(Math.abs(saldoDiv))}` : ''}`;
  return [nP && plural(nP, 'pessoa', 'pessoas'), nG && plural(nG, 'grupo', 'grupos')].filter(Boolean).join(' · ');
}

// ----- Mais (item 05): tudo que não é aba fica a no máximo 2 toques -----
function telaMais() {
  const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  // Fluxo e Dívidas moram em Planejar (decisão do usuário, 01/12).
  const cx = conexao(); const saldoDiv = cx ? C.saldoDivisao(divItens, usuario.uid) : 0;
  const atividade = [
    ['Relatórios', 'Gastos por categoria e comparação com meses anteriores', ic('<path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/>'), 'data-a="ir" data-id="relatorios"'],
    ['Dividir contas', divResumo(cx, saldoDiv), ic('<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2 20c1-3 3-5 6-5s5 2 6 5M14 15c3 0 5 2 6 5"/>'), 'data-a="ir-grupos"'],
    ...(modCom() ? [['Comissões', 'Vendas e comissões a receber', ic('<path d="M4 7h16v12H4z"/><path d="M9 7V5h6v2"/>'), 'data-a="ir-comissoes"']] : []),
    ['Caixa de entrada', D.capturas.length ? `${plural(D.capturas.length, 'gasto capturado', 'gastos capturados')} para revisar` : 'Gastos lidos das notificações do banco', ic('<path d="M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z"/>'), 'data-a="ir" data-id="caixa"'],
  ];
  const integracoes = [
    ...(ofDono() ? [['Open Finance', ofResumo(), ic('<path d="m3 9 9-6 9 6M4 10h16M6 12v6m6-6v6m6-6v6M3 21h18"/>'), 'data-a="ir-of"']] : []),
    ['Regras de categoria', D.regras.length ? `${plural(D.regras.length, 'regra aprendida', 'regras aprendidas')}` : 'O que o bot aprende quando você muda a categoria', ic('<path d="M4 6h16M4 12h10M4 18h6"/><circle cx="18" cy="16" r="3"/>'), 'data-a="ir" data-id="regras"'],
    ['Insights com IA', prefs().iaDesligada ? 'Desligado · toque para ligar' : 'Ligado · insight do dia e Pergunte (Gemini)', ic('<path d="M12 3l1.8 4.7L18.5 9l-4.7 1.8L12 15.5l-1.8-4.7L5.5 9l4.7-1.3z"/><path d="M18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"/>'), 'data-a="ia-toggle"'],
    ['Bot do Telegram', (D.config.find((x) => x.id === 'telegram') || {}).conectado ? 'Ligado · avisos e lançamentos pelo chat' : 'Lance pelo Telegram e receba avisos', ic('<path d="M21 4L3 11l6 2 2 6 3-4 5 4 2-15z"/>'), 'data-a="cfg-telegram"'],
  ];
  const configuracao = [
    ['Perfil e configurações', 'Conta, bloqueio, backup, módulos', ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'), 'data-a="ir" data-id="conta"'],
  ];
  const secao = (titulo, itens) => `<section class="sec"><div class="sec-h"><h3>${titulo}</h3></div>
    <nav class="list g mais" aria-label="${titulo}">${itens.map(([t, d, i, a]) => `<button class="row" ${a}>
    <span class="mais-ic">${i}</span><span class="info"><span class="t">${t}</span><span class="m">${d}</span></span><span class="seta">→</span></button>`).join('')}</nav></section>`;
  const nome = prefs().apelido || (usuario.displayName || '').split(' ')[0] || 'Você';
  return `<div class="mais-topo"><span class="avatar mais-av">${avatarHTML()}</span><div><div class="mais-nome">${esc(nome)}</div><div class="mais-sync">${esc(syncStatus || 'Sincronizado')}</div></div></div>
  ${secao('Atividade', atividade)}
  ${secao('Integrações e captura', integracoes)}
  ${secao('Configuração', configuracao)}`;
}

// ----- Radar de assinaturas (Fase 6, v5.21): cobranças que se repetem todo mês, linha do tempo do ano e aviso de aumento -----
// A conta fica em assinaturas.js. "Não é assinatura" guarda a chave em prefs.radarOcultas; aviso visto em prefs.radarVistos.
let asAno = null;
const asRadar = (ano) => AS.radar(D, { hoje: C.hojeISO(), ano: ano || Number(C.hojeISO().slice(0, 4)), ocultas: prefs().radarOcultas || [] });
const asMesNome = (m) => C.nomeMes(m).toLowerCase();

function asCardPlanejar() {
  const r = asRadar();
  const ativas = r.lista.filter((a) => a.ativa).length;
  const novos = AS.avisosNovos(r, prefs().radarVistos);
  const nota = novos.length ? `<span class="pl-nota warn">${novos.length === 1 ? `${esc(novos[0].nome)} ficou mais cara` : `${novos.length} ficaram mais caras`}</span>`
    : `<span class="pl-nota">${ativas ? `${plural(ativas, 'ativa', 'ativas')} · ${fmt(r.porMes)}/mês` : 'Nenhuma achada ainda'}</span>`;
  return `<button class="card g pl-card" data-a="ir" data-id="assinaturas">
    <span class="pl-h"><span>Radar de assinaturas</span><span>→</span></span>
    <span class="pl-num">${fmt(r.porAno)}<small class="as-suf"> por ano</small></span>${nota}</button>`;
}

function telaAssinaturas() {
  const ano = asAno || Number(C.hojeISO().slice(0, 4));
  const r = asRadar(ano);
  const hoje = C.hojeISO();
  // Abrir o radar conta como ter visto os avisos de aumento.
  const vistos = prefs().radarVistos || {};
  if (AS.avisosNovos(r, vistos).length) setTimeout(() => salvarPrefs({ radarVistos: { ...vistos, ...Object.fromEntries(r.aumentos.map((a) => [a.chave, a.aumento.para])) } }), 0);
  const ativas = r.lista.filter((a) => a.ativa);
  const paradas = r.lista.filter((a) => !a.ativa);
  if (!r.lista.length) {
    return `${subTopo('Planejar · Assinaturas')}
    <div class="hero2"><span class="h2-lbl">Radar de assinaturas</span><span class="h2-linha"><span class="hero-val">${fmt(0)}</span></span>
    <span class="h2-sub">Nada se repete todo mês por enquanto. O radar procura nos seus lançamentos, no cartão e no Open Finance o que cobra todo mês com valor parecido (2 meses para Netflix, Spotify e afins; 3 meses para o resto).</span></div>
    <div class="vazio g"><span class="big">📡</span>Tem uma assinatura no cartão? Cadastre como compra marcando "repetir todo mês" e ela aparece aqui.${vazioBtn('Nova compra no cartão', 'nova-compra')}</div>`;
  }
  const avisos = r.aumentos.map((a) => `<button class="as-aviso rise" style="--d:150ms" data-a="as-ver" data-id="${esc(a.chave)}">
    <span class="as-av-ic" aria-hidden="true">↑</span>
    <span class="info"><span class="t">${esc(a.nome)} ficou mais cara</span><span class="m">de ${fmt(a.aumento.de)} para ${fmt(a.aumento.para)} em ${asMesNome(a.aumento.ym)} (+${a.aumento.pct}%) · ${fmt(a.aumento.porAno)} a mais por ano</span></span></button>`).join('');
  const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${C.pad(i + 1)}`);
  const ymH = hoje.slice(0, 7);
  const cab = `<div class="as-linha as-cab" aria-hidden="true"><span></span><span class="as-cel">${meses.map((m) => `<i class="${m === ymH ? 'agora' : ''}">${C.nomeMes(m, true).slice(0, 1)}</i>`).join('')}</span></div>`;
  const linha = (a, k) => {
    const l = AS.linhaDoAno(a, ano, hoje);
    const pagos = l.filter((c) => c.estado === 'pago' || c.estado === 'subiu').length;
    const prev = l.filter((c) => c.estado === 'previsto').length;
    const rot = `${a.nome}: ${fmt(a.valor)} por mês. ${plural(pagos, 'cobrança', 'cobranças')} em ${ano}${prev ? `, ${plural(prev, 'prevista', 'previstas')}` : ''}${a.aumento ? `. Subiu em ${asMesNome(a.aumento.ym)}` : ''}`;
    return `<button class="as-linha ${a.ativa ? '' : 'parada'}" data-a="as-ver" data-id="${esc(a.chave)}" aria-label="${esc(rot)}">
      <span class="as-nome"><b>${esc(a.nome)}</b><small>${a.ativa ? `${fmt(a.valor)}/mês` : `parou em ${asMesNome(Object.keys(a.meses).at(-1))}`}</small></span>
      <span class="as-cel" aria-hidden="true">${l.map((c, i) => `<i class="${c.estado} ${c.estado ? 'pop' : ''}" style="--d:${300 + k * 60 + i * 25}ms"></i>`).join('')}</span></button>`;
  };
  const pagoAnoTxt = ano === Number(hoje.slice(0, 4)) ? `já foram ${fmt(r.pagoAno)} em ${ano}` : `${fmt(r.pagoAno)} pagos em ${ano}`;
  return `${subTopo('Planejar · Assinaturas')}
  <div class="hero2">
    <span class="h2-lbl">Assinaturas custam por ano</span>
    <span class="h2-linha"><span class="hero-val" data-count="${r.porAno}">${fmt(r.porAno)}</span></span>
    <span class="h2-sub">${plural(ativas.length, 'ativa', 'ativas')} · ${fmt(r.porMes)} por mês · ${pagoAnoTxt}</span>
  </div>
  ${avisos}
  <section class="card g as-tempo">
    <div class="ano-nav"><button class="ico g" data-a="as-ano" data-id="${ano - 1}" aria-label="Ano anterior">‹</button><b>${ano}</b><button class="ico g" data-a="as-ano" data-id="${ano + 1}" aria-label="Próximo ano">›</button></div>
    ${cab}
    ${ativas.map(linha).join('')}
    ${paradas.length ? `<div class="cap as-sep">Paradas</div>${paradas.map((a, k) => linha(a, ativas.length + k)).join('')}` : ''}
    <div class="as-leg" aria-hidden="true"><span><i class="pago"></i>cobrou</span><span><i class="previsto"></i>vai cobrar</span><span><i class="subiu"></i>subiu</span></div>
  </section>
  <p class="rodape">O radar acha o que se repete todo mês com valor parecido nos lançamentos, no cartão e no Open Finance. Toque numa linha para ver os meses ou tirar do radar.</p>`;
}

function asVer(k) {
  const r = asRadar(asAno);
  const a = r.lista.find((x) => x.chave === k); if (!a) return;
  const ms = Object.entries(a.meses).reverse().slice(0, 12);
  abrirModal(a.nome, `<div class="as-det">
    <div class="as-det-top"><div><span class="cap">Por mês</span><b>${fmt(a.valor)}</b></div><div><span class="cap">Por ano</span><b>${fmt(C.r2(a.valor * 12))}</b></div></div>
    ${a.aumento ? `<div class="aviso as-det-av">Subiu de ${fmt(a.aumento.de)} para ${fmt(a.aumento.para)} em ${asMesNome(a.aumento.ym)} de ${a.aumento.ym.slice(0, 4)} (+${a.aumento.pct}%).</div>` : ''}
    <div class="as-det-l"><span>${a.ativa ? 'Próxima cobrança' : 'Situação'}</span><span>${a.ativa ? (a.proxima ? `${C.dataBR(a.proxima)} (todo dia ${a.dia})` : '—') : 'Parou de cobrar'}</span></div>
    <div class="as-det-l"><span>Achada em</span><span>${a.fontes.map(esc).join(', ')}</span></div>
    ${ms.length ? `<div class="cap" style="margin-top:14px">Cobranças</div>${ms.map(([m, v]) => `<div class="as-det-l"><span>${fgCap(C.nomeMes(m).toLowerCase())} de ${m.slice(0, 4)}</span><span>${fmt(v)}</span></div>`).join('')}` : ''}
    <div class="acoes"><button type="button" class="btn" data-a="as-ocultar" data-id="${esc(a.chave)}">Não é assinatura</button></div>
  </div>`);
}

function asOcultar(k) {
  const antes = prefs().radarOcultas || [];
  salvarPrefs({ radarOcultas: [...new Set([...antes, k])] });
  fecharModal();
  toast('Tirado do radar', () => salvarPrefs({ radarOcultas: antes }));
}

// ----- Caixa de entrada (v5.2): gastos lidos das notificações, ainda não confirmados no Telegram -----
// O bot grava cada captura em capturas/{pid}; confirmar aqui ou no Telegram apaga o documento.
function cxSelo() {
  const n = D.capturas.length;
  if (!n) return '';
  return `<button class="cx-selo" data-a="ir" data-id="caixa"><span class="cx-ponto" aria-hidden="true"></span><span><b>${n}</b> para revisar</span><span class="cx-selo-m">${n === 1 ? 'gasto capturado' : 'gastos capturados'}</span><span class="seta">→</span></button>`;
}

function telaCaixa() {
  const l = K.ordenarCapturas(D.capturas);
  const card = (c) => {
    const ent = c.tipo === 'entrada';
    const banco = c.origem === 'openfinance';
    const rep = banco ? K.repetidoDe(c, D) : null;
    return `<article class="cx-card" data-id="${c.id}">
      <div class="cx-fundo" aria-hidden="true"><span class="cx-f-ok">✓ Confirmar</span><span class="cx-f-ign">Ignorar ✕</span></div>
      <div class="cx-frente">
        <div class="cx-h"><span class="cap">${banco ? '<span class="tag of-selo">Banco</span> ' : ''}${esc(c.app || 'Notificação')} · ${C.dataBR(c.data)}${Number(c.parcelas) > 1 ? ` · ${c.parcelas}x` : ''}</span><span class="cx-val ${ent ? 'pos' : ''}">${ent ? '+ ' : ''}${fmt(c.valor)}</span></div>
        <div class="cx-desc">${esc(c.descricao || 'Sem descrição')}</div>
        ${rep ? `<div class="aviso cx-rep">Parece repetido: você já lançou ${esc(rep.descricao || 'um gasto')} de ${fmt(rep.valor)} em ${C.dataBR(rep.pagoEm || rep.data)}. Se for o mesmo, toque em Ignorar.</div>` : ''}
        <div class="cx-campos">
          <label><span>Onde</span><select data-cx="cart" data-id="${c.id}"><option value="">Escolha…</option>${D.carteiras.map((k) => `<option value="${k.id}" ${k.id === c.carteiraId ? 'selected' : ''}>${esc(k.nome)}</option>`).join('')}</select></label>
          ${ent ? '' : `<label><span>Categoria</span><select data-cx="cat" data-id="${c.id}">${optsCategorias(c.categoria || 'Outros')}</select></label>`}
        </div>
        <div class="cx-acoes"><button class="btn" data-a="cx-ign" data-id="${c.id}">Ignorar</button><button class="btn primary" data-a="cx-ok" data-id="${c.id}">Confirmar</button></div>
      </div></article>`;
  };
  const grupos = K.porDia(l);
  const cards = grupos.length > 1 || l.some((c) => c.origem === 'openfinance')
    ? grupos.map(([d, cs]) => `<h3 class="cx-dia">${d === C.hojeISO() ? 'Hoje' : C.dataBR(d)}</h3>${cs.map(card).join('')}`).join('')
    : l.map(card).join('');
  const prontos = cxProntos();
  return `${subTopo('Hoje · Caixa de entrada', 'inicio')}
  <div class="pl-topo"><span class="cap">${l.length ? plural(l.length, 'gasto', 'gastos') + ' para revisar' : 'Tudo revisado'}</span><h1>${l.length ? 'Confirme o que o banco avisou' : 'Nada esperando por você'}</h1></div>
  ${prontos.length > 1 ? `<div class="grp-acoes"><button class="btn primary" data-a="cx-todos">Confirmar todos (${prontos.length})</button></div>` : ''}
  ${l.length ? `<p class="vazio-txt cx-dica">Deslize para a direita para confirmar e para a esquerda para ignorar. Mudar a categoria ensina o bot para a próxima vez.${prontos.length > 1 && prontos.length < l.length ? ' "Confirmar todos" deixa de fora os que parecem repetidos ou estão sem conta.' : ''}</p>${cards}`
    : '<p class="vazio-txt">Os gastos lidos das notificações do banco (MacroDroid ou Atalhos do iPhone) aparecem aqui até você confirmar, aqui ou no Telegram. Para ligar, mande /captura para o bot.</p>'}`;
}

function cxMudou(sel) {
  const c = D.capturas.find((x) => x.id === sel.dataset.id); if (!c) return;
  if (sel.dataset.cx === 'cart') { store.atualizar('capturas', c.id, { carteiraId: sel.value || null }); return; }
  store.atualizar('capturas', c.id, { categoria: sel.value });
  const chave = K.chaveLoja(c.descricao);
  if (chave) { store.definir('regras', K.idRegra(chave), { chave, categoria: sel.value }); toast(`Vou lembrar: ${chave} → ${sel.value}`); }
}

async function cxConfirmar(id) {
  const c = D.capturas.find((x) => x.id === id); if (!c) return;
  const r = K.lancamentoDaCaptura(c, D.carteiras);
  if (r.erro) { toast(r.erro); cxVoltar(id); return; }
  const { id: _, ...dados } = c;
  const novo = await store.adicionar(r.col, r.doc);
  store.remover('capturas', id);
  toast(`${r.doc.descricao} · ${fmt(r.doc.valor)} lançado ✓`, () => { store.remover(r.col, novo); store.definir('capturas', id, dados); });
}

// Prontos para "Confirmar todos": com conta escolhida e sem cara de repetido.
const cxProntos = () => D.capturas.filter((c) => !K.lancamentoDaCaptura(c, D.carteiras).erro && !(c.origem === 'openfinance' && K.repetidoDe(c, D)));

async function cxConfirmarTodos() {
  const l = cxProntos(); if (!l.length) return;
  const feitos = [];
  for (const c of l) {
    const r = K.lancamentoDaCaptura(c, D.carteiras);
    const { id: _, ...dados } = c;
    feitos.push({ col: r.col, novo: await store.adicionar(r.col, r.doc), id: c.id, dados });
    store.remover('capturas', c.id);
  }
  toast(`${plural(feitos.length, 'lançamento confirmado', 'lançamentos confirmados')} ✓`, () => feitos.forEach((f) => { store.remover(f.col, f.novo); store.definir('capturas', f.id, f.dados); }));
}

function cxIgnorar(id) {
  const c = D.capturas.find((x) => x.id === id); if (!c) return;
  const { id: _, ...dados } = c;
  store.remover('capturas', id);
  toast('Ignorado', () => store.definir('capturas', id, dados));
}

function cxVoltar(id) {
  const f = $(`.cx-card[data-id="${id}"] .cx-frente`);
  if (f) { f.style.transition = ''; f.style.transform = ''; f.parentElement.dataset.dir = ''; }
}

// Deslizar o cartão: passou de 35% da largura confirma (direita) ou ignora (esquerda).
function cxLigarDeslize() {
  let alvo = null; let x0 = 0; let y0 = 0; let dx = 0; let horiz = null;
  document.addEventListener('pointerdown', (e) => {
    const f = e.target.closest && e.target.closest('.cx-frente');
    if (!f || e.target.closest('select, button, label')) return;
    alvo = f; x0 = e.clientX; y0 = e.clientY; dx = 0; horiz = null;
  });
  document.addEventListener('pointermove', (e) => {
    if (!alvo) return;
    dx = e.clientX - x0;
    if (horiz === null && (Math.abs(dx) > 8 || Math.abs(e.clientY - y0) > 8)) horiz = Math.abs(dx) > Math.abs(e.clientY - y0);
    if (!horiz) return;
    alvo.style.transition = 'none';
    alvo.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
    alvo.parentElement.dataset.dir = dx > 0 ? 'ok' : 'ign';
  });
  const soltar = () => {
    if (!alvo) return;
    const f = alvo; alvo = null;
    const id = f.parentElement.dataset.id;
    f.style.transition = '';
    if (horiz && Math.abs(dx) > f.offsetWidth * 0.35) {
      f.style.transform = `translateX(${dx > 0 ? 120 : -120}%)`;
      setTimeout(() => (dx > 0 ? cxConfirmar(id) : cxIgnorar(id)), 180);
    } else { f.style.transform = ''; f.parentElement.dataset.dir = ''; }
  };
  document.addEventListener('pointerup', soltar);
  document.addEventListener('pointercancel', soltar);
}

// ----- Open Finance (v5.7): Meu Pluggy pelo bot; só o dono -----
// O bot grava ofItens/{item} (status) e ofContas/{conta} (saldo); aqui o dono liga cada conta a uma carteira
// (carteiraId + desde = dia do vínculo). Daí em diante, cada transação nova chega em capturas/ com origem 'openfinance'.
const OF_DONO = 'eKcRXnGu6FbpMVUTkHOqMptwDPX2';
const ofDono = () => modoLocal || (usuario && usuario.uid === OF_DONO);
let ofBuscando = false;
const ofContaDe = (carteiraId) => D.ofContas.find((x) => x.carteiraId === carteiraId);
const quando = (ms) => { if (!ms) return 'nunca'; const d = new Date(ms); const iso = C.hojeISO(); const di = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return `${di === iso ? 'hoje' : C.dataBR(di)} às ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

function ofResumo() {
  if (!D.ofItens.length) return 'Conectar';
  const erro = D.ofItens.some((i) => i.ativo !== false && i.erro);
  const n = D.ofContas.filter((c) => c.carteiraId).length;
  return erro ? 'Com erro' : `${plural(n, 'conta vinculada', 'contas vinculadas')}`;
}

// Linha de conferência para uma carteira bancária vinculada (lista de carteiras e tela do Open Finance).
function ofConferenciaHTML(cart) {
  const oc = ofContaDe(cart.id);
  if (!oc || oc.tipo !== 'conta') return '';
  const cf = K.conferencia(oc.saldo, C.saldoCarteira(D, cart));
  // Data do último dado que o Meu Pluggy trouxe do banco; antigo demais, não sugere ajustar.
  const it = D.ofItens.find((i) => i.id === oc.itemId) || {};
  const t = Date.parse(it.atualizado || '') || 0;
  const de = t ? `${C.dataBR(new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10))} ${new Date(t).toTimeString().slice(0, 5)}` : 'data desconhecida';
  if (cf.ok) return `<span class="of-ok">✓ bate com o banco</span> <span class="of-data">· dado de ${de}</span>`;
  if (K.dadoVelho(it.atualizado)) return `<span class="of-velho">banco ${fmt(oc.saldo)} em ${de} · dado antigo: atualize a conexão no Meu Pluggy</span>`;
  return `<span class="of-dif">banco ${fmt(oc.saldo)} (${de}) · diferença de ${fmt(cf.diferenca)}</span> <button class="of-aj" data-a="of-ajustar" data-id="${cart.id}">Ajustar</button>`;
}

function telaOF() {
  const itens = [...D.ofItens].sort((a, b) => String(a.banco).localeCompare(String(b.banco)));
  const blocos = itens.map((it) => {
    const contas = D.ofContas.filter((c) => c.itemId === it.id).sort((a, b) => (a.tipo > b.tipo ? -1 : 1));
    const ligado = it.ativo !== false;
    const st = !ligado ? 'Desligado' : it.erro ? `⚠ ${esc(it.erro)}` : `✓ Atualizado ${quando(it.atualizado ? Date.parse(it.atualizado) : it.buscadoEm)}`;
    return `<section class="card g of-banco">
      <div class="of-h"><div><div class="t-st">${esc(it.banco || 'Banco')}</div><div class="m ${it.erro && ligado ? 'neg' : ''}">${st}</div></div>
        <button class="sw ${ligado ? 'on' : ''}" data-a="of-ligar" data-id="${it.id}" aria-label="${ligado ? 'Desligar' : 'Ligar'} ${esc(it.banco || 'banco')}"></button></div>
      ${contas.map((c) => {
        const opts = K.carteirasPara(c, D.carteiras);
        const cart = c.carteiraId && carteira(c.carteiraId);
        return `<div class="of-conta">
          <div class="info"><div class="t">${esc(c.nome || (c.tipo === 'cartao' ? 'Cartão' : 'Conta'))}${c.final ? ` <span class="m">•• ${esc(c.final)}</span>` : ''}</div>
          <div class="m">${c.tipo === 'cartao' ? `Cartão · fatura no banco ${fmt(c.saldo)}` : `${c.subtipo === 'SAVINGS_ACCOUNT' ? 'Poupança' : 'Conta'} · saldo no banco ${fmt(c.saldo)}`}</div>
          ${cart ? `<div class="m">${ofConferenciaHTML(cart)}</div>` : ''}</div>
          <label class="of-vinc"><span>Vincular a</span><select data-of="${c.id}" aria-label="Carteira para ${esc(c.nome || 'esta conta')}">
            <option value="">Não importar</option>${opts.map((k) => `<option value="${k.id}" ${k.id === c.carteiraId ? 'selected' : ''}>${esc(k.nome)}</option>`).join('')}</select></label>
        </div>`;
      }).join('') || '<p class="vazio-txt">Nenhuma conta encontrada neste banco.</p>'}
    </section>`;
  }).join('');
  const ult = Math.max(0, ...D.ofItens.map((i) => Number(i.buscadoEm) || 0));
  return `<div class="of-pagina">${subTopo('Perfil · Open Finance', 'conta')}
  <div class="pl-topo"><span class="cap">Meu Pluggy · última busca ${quando(ult)}</span><h1>Seus bancos</h1></div>
  <p class="vazio-txt">Uma vez por dia, de manhã, eu busco o que mudou nos bancos. Cada gasto novo de uma conta vinculada vai para a caixa de entrada para você confirmar. Só entra o que acontecer a partir do dia do vínculo. ${A.botao('openFinance')}</p>
  <div class="grp-acoes of-acoes"><button class="btn primary" data-a="of-buscar" ${ofBuscando ? 'disabled' : ''}>${ofBuscando ? 'Buscando…' : 'Buscar agora'}</button></div>
  ${blocos || '<div class="vazio g"><span class="big">🏦</span>Nenhum banco ainda. Toque em Buscar agora para trazer as contas do Meu Pluggy.</div>'}
  </div>`;
}

function ofVincular(sel) {
  const c = D.ofContas.find((x) => x.id === sel.dataset.of); if (!c) return;
  const v = sel.value || null;
  store.atualizar('ofContas', c.id, { carteiraId: v, desde: v ? (c.carteiraId && c.desde ? c.desde : C.hojeISO()) : '' });
  toast(v ? `Vinculado a ${carteira(v)?.nome || 'carteira'}: gastos novos vão para a caixa de entrada` : 'Não vou mais importar esta conta');
}

function ofAjustar(id) {
  const cart = carteira(id); const oc = ofContaDe(id); if (!cart || !oc) return;
  const antes = Number(cart.saldoInicial || 0);
  const novo = C.r2(antes + (Number(oc.saldo) - C.saldoCarteira(D, cart)));
  store.atualizar('carteiras', id, { saldoInicial: novo });
  toast(`Saldo de ${cart.nome} ajustado para ${fmt(oc.saldo)}`, () => store.atualizar('carteiras', id, { saldoInicial: antes }));
}

async function ofBuscar() {
  if (ofBuscando) return;
  ofBuscando = true; render();
  try {
    let j;
    if (modoLocal) j = await ofDemo();
    else {
      const token = await comTempo(store.tokenId(), 10000, 'Open Finance');
      const r = await buscar(IA_URL, { method: 'POST', body: JSON.stringify({ of: 'buscar', token }) }, 90000, 'Open Finance');
      j = await r.json().catch(() => ({}));
    }
    if (j.erro && !j.novas) toast(`Open Finance: ${j.erro}`);
    else toast(j.novas ? `${plural(j.novas, 'lançamento novo', 'lançamentos novos')} na caixa de entrada` : 'Nada novo nos bancos');
  } catch (e) { console.warn('OF', e); toast('Não consegui falar com os bancos agora. Tente mais tarde.'); }
  ofBuscando = false; render();
}

// Modo local: um banco de mentira para ver a tela funcionando.
async function ofDemo() {
  await new Promise((r) => setTimeout(r, 300));
  const agora = Date.now();
  await store.definir('ofItens', 'demo-item', { banco: 'Banco Demo', status: 'UPDATED', atualizado: new Date(agora).toISOString(), buscadoEm: agora, erro: '', contas: 2 });
  const cc = D.ofContas.find((x) => x.id === 'demo-cc') || {};
  const banco = D.carteiras.find((c) => c.tipo !== 'cartao');
  await store.definir('ofContas', 'demo-cc', { ...cc, itemId: 'demo-item', banco: 'Banco Demo', nome: 'Conta corrente', tipo: 'conta', subtipo: 'CHECKING_ACCOUNT', saldo: banco ? C.r2(C.saldoCarteira(D, banco) - 12.5) : 1000, final: '1234', atualizadoEm: agora });
  await store.definir('ofContas', 'demo-cart', { ...(D.ofContas.find((x) => x.id === 'demo-cart') || {}), itemId: 'demo-item', banco: 'Banco Demo', nome: 'Cartão Demo', tipo: 'cartao', subtipo: 'CREDIT_CARD', saldo: 830.4, final: '9876', atualizadoEm: agora });
  if (!cc.carteiraId) return { ok: true, novas: 0 };
  const hoje = C.hojeISO();
  await store.definir('capturas', 'of_demo1', { tipo: 'conta', valor: 12.5, descricao: 'Padaria pao quente', data: hoje, categoria: 'Alimentação', carteiraId: cc.carteiraId, origem: 'openfinance', app: 'Banco Demo', ofId: 'demo1', parcelas: 1, criadoEm: agora });
  await store.definir('capturas', 'of_demo2', { tipo: 'entrada', valor: 250, descricao: 'Pix recebido', data: hoje, carteiraId: cc.carteiraId, origem: 'openfinance', app: 'Banco Demo', ofId: 'demo2', parcelas: 1, criadoEm: agora });
  return { ok: true, novas: 2 };
}

// ----- Regras de categoria (v5.2): o que o bot aprendeu com "Mudar categoria" -----
function telaRegras() {
  const l = K.listarRegras(D.regras);
  return `${subTopo('Mais · Regras de categoria', 'mais')}
  <div class="pl-topo"><span class="cap">${l.length ? plural(l.length, 'regra', 'regras') : 'Nenhuma regra ainda'}</span><h1>O que eu já aprendi</h1></div>
  <p class="vazio-txt">Quando você muda a categoria de um gasto, no Telegram ou na caixa de entrada, eu uso a mesma categoria na próxima vez que esse lugar aparecer.</p>
  ${l.length ? `<div class="list g rg-lista">${l.map((r) => `<div class="row rg-row">
    <div class="info"><div class="t">${esc(r.chave)}</div></div>
    <select data-rg="${r.id}" aria-label="Categoria de ${esc(r.chave)}">${optsCategorias(r.categoria)}</select>
    <button class="rg-del" data-a="rg-del" data-id="${r.id}" aria-label="Apagar regra ${esc(r.chave)}">✕</button></div>`).join('')}</div>` : ''}
  <div class="grp-acoes"><button class="btn primary" data-a="rg-nova">Nova regra</button></div>`;
}

// ----- IA (v5.3): insight do dia e "Pergunte", pelo porteiro e o app da Web do bot (a chave do Gemini fica no Apps Script) -----
// Porteiro (Worker da ponte, bot/ponte.js): confere o login e o limite por minuto e repassa ao bot.
const IA_URL = `${PORTEIRO}/app`;
const IA_AVISO = 'Só totais (sem nomes de lugares, pessoas ou contas) vão para o Gemini, do Google. No plano grátis o Google pode usar esses dados para melhorar o produto. Dá para desligar em Mais.';
let iaCarregando = false;
let iaFora = ''; // dia em que a IA não respondeu: o card some até amanhã (ou até recarregar o app)

// Os mesmos números do app, só agregados.
function iaTotais() {
  const r = C.resumoMes(D, ym);
  const p = P.projecao(D, 60, { comissoes: modCom() });
  const casc = H.cascata(D, p, prefs().reserva || 0);
  return {
    mes: C.nomeMes(ym), diaHoje: C.hojeISO(),
    entrouNoMes: r.entrou, jaPagoNoMes: r.pago, aindaAPagarNoMes: r.aPagar, sobraAteAgora: r.sobra, fimDoMesPrevisto: r.previsao,
    podeGastarHoje: casc.reserva > 0 ? casc.porDia : p.podeGastar, reserva: casc.reserva,
    proximaEntrada: p.prox ? { data: p.prox.d, emDias: C.diasAte(p.prox.d) } : null,
    menorSaldoPrevisto60dias: { valor: p.min.s, data: p.min.d },
    contasVencidas: r.vencidas.length,
    categorias: H.categoriasVsMedia(D, ym).slice(0, 10).map((c) => ({ categoria: c.cat, noMes: c.valor, media3meses: c.media })),
  };
}

async function iaPedir(tipo, pergunta = '', totais = null) {
  if (modoLocal) { await new Promise((r) => setTimeout(r, 400)); if (tipo !== 'insight' && tipo !== 'pergunta') return `Modo local: texto de teste para "${tipo}".`; return tipo === 'insight' ? 'Modo local: Restaurantes está 40% acima da média. Segurar o delivery até sexta deixa R$ 60 a mais por dia.' : `Modo local: resposta de teste para "${pergunta}".`; }
  const token = await comTempo(store.tokenId(), 10000, 'IA');
  // O Apps Script tem partida a frio e o Gemini às vezes tenta de novo: 25 s de limite.
  const r = await buscar(IA_URL, { method: 'POST', body: JSON.stringify({ ia: tipo, token, totais: totais || iaTotais(), pergunta }) }, 25000, 'IA');
  const j = await r.json().catch(() => ({}));
  if (!j.ok || !j.texto) throw new Error(j.erro || 'IA indisponível agora');
  return j.texto;
}

function iaCardHTML() {
  if (prefs().iaDesligada) return '';
  const ins = D.insights.find((x) => x.id === C.hojeISO());
  if (!ins && iaFora === C.hojeISO()) return '';
  return `<section class="card g ia-card">
    <div class="pl-h"><span class="cap">Insight do dia</span><span class="ia-tag">IA</span></div>
    ${ins ? `<p class="ia-txt">${esc(ins.texto)}</p>`
      : `<p class="ia-txt ia-vazio">${iaCarregando ? 'Pensando…' : 'Uma leitura rápida dos seus números de hoje.'}</p>
         ${iaCarregando ? '' : '<button class="btn" data-a="ia-insight">Ver o insight de hoje</button>'}`}
    <button class="btn primary ia-pergunte" data-a="ia-pergunte">Pergunte</button>
  </section>`;
}

async function iaInsight() {
  if (iaCarregando) return;
  if (!prefs().iaAviso) { salvarPrefs({ iaAviso: true }); toast(IA_AVISO); }
  iaCarregando = true; render();
  try {
    const texto = await iaPedir('insight');
    await store.definir('insights', C.hojeISO(), { texto, criadoEm: Date.now() });
  } catch (e) { console.warn('IA', e); iaFora = C.hojeISO(); toast('Insight indisponível agora'); }
  iaCarregando = false; render();
}

const IA_SUGESTOES = ['Posso pedir um iFood hoje?', 'Onde gastei mais que o normal?', 'Como estou este mês?', 'Quanto posso gastar por dia até a próxima entrada?'];
function iaPergunte() {
  abrirModal('Pergunte', `<form id="f-ia" class="ia-form">
    <label class="cap" for="ia-q">Sobre os seus números</label>
    <input id="ia-q" name="q" maxlength="300" autocomplete="off" placeholder="Posso pedir um iFood hoje?">
    <div class="lz-sug">${IA_SUGESTOES.map((t) => `<button type="button" class="lz-s" data-iaq="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <div id="ia-resp" class="ia-resp" aria-live="polite"></div>
    <div class="acoes"><button class="btn primary">Perguntar</button></div>
    <p class="ia-aviso">${IA_AVISO}</p></form>`);
  const f = $('#f-ia');
  f.querySelectorAll('[data-iaq]').forEach((b) => b.addEventListener('click', () => { $('#ia-q').value = b.dataset.iaq; f.requestSubmit(); }));
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const q = $('#ia-q').value.trim(); if (!q) return;
    const out = $('#ia-resp'); const bt = f.querySelector('.btn.primary');
    out.textContent = 'Pensando…'; out.classList.add('on'); bt.disabled = true;
    try { out.textContent = await iaPedir('pergunta', q); } catch (e) { console.warn('IA', e); out.textContent = 'Indisponível agora. Tente de novo daqui a pouco.'; }
    bt.disabled = false;
  });
  setTimeout(() => $('#ia-q').focus(), 50);
}

// ----- Lançar em uma linha (item 02) -----
const ABAS_LANCAR = [['gasto', 'Gasto'], ['entrada', 'Entrada'], ['apagar', 'Conta a pagar'], ['transf', 'Transferir']];
// Sugestões tocáveis: os 3 textos mais frequentes dos últimos lançamentos (valor mais recente + descrição + onde).
function sugestoesLancar(aba) {
  const col = aba === 'entrada' ? D.entradas : aba === 'apagar' ? D.contas.filter((c) => !c.pago) : [...D.compras, ...D.contas.filter((c) => c.pago)];
  const cont = new Map();
  [...col].filter((x) => x.descricao && !x.recorrenteId).sort((x, y) => (y.data || '').localeCompare(x.data || '')).slice(0, 80).forEach((x) => {
    const k = x.descricao.trim().toLowerCase(); if (k.length > 24) return;
    const c = cont.get(k) || { n: 0, x }; c.n++; cont.set(k, c);
  });
  return [...cont.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 3).map(([k, { x }]) => {
    const onde = carteira(x.carteiraId);
    return `${String(C.r2(x.valor)).replace('.', ',')} ${k}${onde ? ' ' + onde.nome.split(' ')[0].toLowerCase() : ''}`;
  });
}

const BTN_LANCAR = { gasto: 'Lançar gasto', entrada: 'Lançar entrada', apagar: 'Lançar conta' };
function abrirLancar(aba = 'gasto') {
  if (aba === 'transf') { formTransf(); return; }
  const cats = optsCategorias('Outros');
  const sug = sugestoesLancar(aba);
  abrirModal('Lançar', `<div class="lz" id="lz">
    <div class="chips" role="tablist">${ABAS_LANCAR.map(([k, t]) => `<button type="button" class="chip" role="tab" aria-selected="${k === aba}" aria-pressed="${k === aba}" data-a="lancar-aba" data-id="${k}">${t}</button>`).join('')}</div>
    <label class="cap lz-rot" for="lz-txt">Escreva do seu jeito</label>
    <div class="lz-campo"><div class="lz-espelho" aria-hidden="true"></div>
      <input id="lz-txt" autocomplete="off" spellcheck="false" placeholder="${aba === 'entrada' ? '1.200 salário itaú' : aba === 'apagar' ? '119,90 internet 10/12' : '45,90 mercado ontem'}"></div>
    ${sug.length ? `<div class="lz-sug">${sug.map((t) => `<button type="button" class="lz-s" data-sug="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
    <details class="lz-previa"><summary>Conferir campos</summary><div class="lz-grid">
      <label><span>Valor</span><input id="lz-valor" inputmode="decimal" placeholder="—"></label>
      <label><span>Onde</span><select id="lz-cart"><option value="">—</option>${D.carteiras.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select><small id="lz-fat"></small></label>
      <label><span id="lz-cat-lbl">Categoria</span><select id="lz-cat">${cats}</select></label>
      <label><span>Data</span><input id="lz-data" type="date" value="${C.hojeISO()}"></label>
    </div>
    </details>
    ${aba === 'gasto' && alvosDividir().length ? `<label class="lz-div"><span>🤝 Dividir</span><select id="lz-div"><option value="">Não dividir</option>${alvosDividir().map((g) => `<option value="${g.id}">${esc(nomeAlvo(g))}${G.eh11(g) ? ' · meio a meio' : ' · igual entre todos'}</option>`).join('')}</select></label>` : ''}
    <p class="lz-impacto" id="lz-imp"></p>
    <button type="button" class="btn primary big lz-ok" id="lz-ok" disabled>${BTN_LANCAR[aba]}</button>
    <div class="lz-links"><button type="button" class="link" data-a="novo-boleto">Ler boleto</button><button type="button" class="link" data-a="form-completo">Formulário completo</button></div>
  </div>`);
  ligarLancar(aba);
}

function ligarLancar(aba) {
  const txt = $('#lz-txt'), esp = $('.lz-espelho'), ok = $('#lz-ok');
  const campos = { valor: $('#lz-valor'), cart: $('#lz-cart'), cat: $('#lz-cat'), data: $('#lz-data') };
  const mexido = {};  // campos que a pessoa ajustou à mão não são sobrescritos pela leitura do texto
  Object.entries(campos).forEach(([k, el]) => el.addEventListener('input', () => { mexido[k] = true; atualizar(false); }));
  let x = null;
  const lido = () => {
    const valor = C.parseValor(campos.valor.value);
    const cart = carteira(campos.cart.value) || null;
    let tipo = aba === 'entrada' ? 'entrada' : aba === 'apagar' ? 'apagar' : cart && cart.tipo === 'cartao' ? 'compra' : 'conta';
    return { tipo, valor, cart, categoria: campos.cat.value, data: campos.data.value, descricao: (x && !x.erro && x.descricao) || campos.cat.value, parcelas: (x && x.parcelas) || 1, divGid: ($('#lz-div') || {}).value || '' };
  };
  function atualizar(doTexto = true) {
    if (doTexto) {
      x = txt.value.trim() ? interpretar(txt.value, D.carteiras) : null;
      esp.innerHTML = marcar(txt.value, x).map((p) => (p.c ? `<span class="${p.c}">${esc(p.t)}</span>` : esc(p.t))).join('');
      if (x && !x.erro) {
        if (!mexido.valor) campos.valor.value = x.valor.toFixed(2).replace('.', ',');
        if (!mexido.cart) campos.cart.value = x.cart ? x.cart.id : (aba === 'apagar' || aba === 'entrada' ? carteiraPadrao() || '' : campos.cart.value || carteiraPadrao() || '');
        if (!mexido.cat && aba !== 'entrada') campos.cat.value = x.categoria;
        if (!mexido.data) campos.data.value = x.data;
      } else if (!mexido.valor) campos.valor.value = '';  // texto sem valor: Lançar fica desativado
    }
    const l = lido();
    if (doTexto && l.valor > 0) $('.lz-previa').open = true;
    $('#lz-cat-lbl').textContent = mexido.cat ? 'Categoria' : 'Categoria · sugerida';
    const fat = l.cart && l.cart.tipo === 'cartao' && l.data ? C.parcelasDe({ data: l.data, valor: l.valor || 0, parcelas: 1 }, l.cart)[0] : null;
    $('#lz-fat').textContent = fat ? `fatura ${C.nomeMes(fat.ym, true).toLowerCase()}` : '';
    ok.disabled = !(l.valor > 0) || (aba !== 'entrada' && !l.cart);
    $('#lz-imp').innerHTML = l.valor > 0 ? impactoLancamento(l) : '';
    const cheio = { valor: l.valor > 0, cart: !!l.cart, cat: aba !== 'entrada' && (!!x || mexido.cat), data: !!l.data };
    Object.entries(campos).forEach(([k, el]) => {
      const lb = el.closest('label'); const era = lb.classList.contains('cheio');
      lb.classList.toggle('cheio', !!cheio[k]);
      if (cheio[k] && !era) { el.classList.remove('pop-agora'); void el.offsetWidth; el.classList.add('pop-agora'); }
    });
  }
  txt.addEventListener('input', () => atualizar(true));
  $$('#lz [data-sug]').forEach((b) => b.addEventListener('click', () => { txt.value = b.dataset.sug; atualizar(true); txt.focus(); }));
  txt.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !ok.disabled) ok.click(); });
  ok.addEventListener('click', () => salvarLancamento(lido()));
  txt.focus({ preventScroll: true });
  atualizar(true);
}

const docLancamento = (l) => {
  if (l.tipo === 'compra') return ['compras', { carteiraId: l.cart.id, descricao: l.descricao, valor: l.valor, data: l.data, parcelas: l.parcelas, categoria: l.categoria }];
  if (l.tipo === 'entrada') return ['entradas', { descricao: l.descricao === 'Outros' ? 'Entrada' : l.descricao, valor: l.valor, data: l.data, carteiraId: l.cart ? l.cart.id : null }];
  const pago = l.tipo === 'conta';
  return ['contas', { descricao: l.descricao, valor: l.valor, data: l.data, categoria: l.categoria, carteiraId: l.cart.id, pago, pagoEm: pago ? l.data : null }];
};

// "Depois disso, hoje cai de X para Y/dia", simulando o lançamento na projeção.
// "Pode gastar hoje R$ X → R$ Y", simulando o lançamento na projeção (Y em âmbar quando cai).
function podeAntesDepois(l) {
  const op = { comissoes: modCom() };
  const antes = P.projecao(D, 60, op).podeGastar;
  const [col, doc] = docLancamento(l);
  const depois = P.projecao({ ...D, [col]: [...D[col], { ...doc, id: '_sim' }] }, 60, op).podeGastar;
  return [antes, depois];
}
function impactoLancamento(l) {
  const [antes, depois] = podeAntesDepois(l);
  return `<span>Pode gastar hoje</span><span>${fmt(antes)} <i>→</i> <b class="${depois < antes - 0.005 ? 'warn' : ''}">${fmt(depois)}</b></span>`;
}

// Depois de lançar, a folha mostra o sucesso (✓ que se desenha e anel que expande) com "Lançar outro" e "Desfazer".
async function salvarLancamento(l) {
  const [, depois] = podeAntesDepois(l);
  const [col, doc] = docLancamento(l);
  let id;
  const g = l.divGid && l.tipo !== 'entrada' ? grupo(l.divGid) : null;
  if (g) {
    // Dividido igual entre todos do 1:1 ou do grupo (para escolher quem e como, use o formulário completo).
    id = store.novoId();
    const dados = { ...doc, origem: 'app' };
    Object.assign(dados, camposDividir(col, id, dados, null, { gid: g.id, modo: 'igual', pesos: {}, partes: G.calcularPartes(l.valor, 'igual', participantes(g)) }));
    store.definir(col, id, dados);
    doc.divGid = dados.divGid; doc.divGasto = dados.divGasto;
  } else id = await store.adicionar(col, { ...doc, origem: 'app' });
  if (l.cart) localStorage.setItem('fin-ultima-carteira', l.cart.id);
  const aba = l.tipo === 'entrada' ? 'entrada' : l.tipo === 'apagar' ? 'apagar' : 'gasto';
  const box = $('#lz'); if (!box) { toast(`${doc.descricao} · ${fmt(doc.valor)} lançado`, () => store.remover(col, id)); return; }
  box.innerHTML = `<div class="lz-feito" role="status">
    <span class="lz-ok-ic"><span class="lz-anel" aria-hidden="true"></span><span class="lz-circ"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1"/></svg></span></span>
    <div class="lz-res">${fmt(doc.valor)} em ${esc(l.tipo === 'entrada' ? doc.descricao : l.categoria)}</div>
    <div class="lz-res2">${g ? `🤝 Dividido com ${esc(nomeAlvo(g))} · ` : ''}Agora você pode gastar ${fmt(depois)} hoje</div>
    <div class="lz-fbtns"><button type="button" class="btn primary" data-a="lancar-aba" data-id="${aba}">Lançar outro</button><button type="button" class="btn" id="lz-desf">Desfazer</button></div>
  </div>`;
  $('#lz-desf').addEventListener('click', () => { if (doc.divGid) store.removerGasto(doc.divGid, doc.divGasto); store.remover(col, id); abrirLancar(aba); toast('Lançamento desfeito'); });
}

// Grade de 2 colunas sem buracos: itens na ordem de uso; se sobrar um sozinho no fim, ele ocupa a linha (classe .so).
function menuNovo() {
  const itens = [
    ['nova-conta', '🧾', 'Conta a pagar', 'Aluguel, luz…'],
    ['nova-compra', '💳', 'Compra no cartão', 'À vista ou parcelada'],
    ['nova-entrada', '💰', 'Entrada', 'Salário, Pix…'],
    ['nova-transf', '🔁', 'Transferência', 'Entre suas contas'],
    ['novo-boleto', '🧾', 'Boleto', 'Cole ou escaneie'],
    ['novo-financiamento', '🏠', 'Financiamento', 'Parcelas fixas'],
    ['importar-extrato', '📥', 'Importar extrato', 'CSV ou OFX do banco'],
    ...(modCom() ? [['nova-comissao', '💼', 'Venda / comissão', 'Uma venda fechada']] : []),
  ];
  abrirModal('Adicionar', `<div class="acao-grid">${itens.map(([a, e, t, sub], i) => `<button data-a="${a}"${i === itens.length - 1 && itens.length % 2 ? ' class="so"' : ''}><span>${e}</span><b>${t}</b><small>${sub}</small></button>`).join('')}</div>`);
}

function formConta(c) {
  const novo = !c;
  c = c || { descricao: '', valor: null, data: dataPadrao(), categoria: 'Outros', pago: false, carteiraId: carteiraPadrao() };
  const rec = c.recorrenteId ? D.recorrentes.find((r) => r.id === c.recorrenteId) : null;
  abrirModal(novo ? 'Nova conta a pagar' : 'Editar conta', `<form id="f">
    ${campoValor(c.valor)}
    <label>Descrição</label><input name="descricao" required maxlength="80" list="dl-hist" autocomplete="off" placeholder="Ex.: Aluguel, Luz, Internet" value="${esc(c.descricao)}">${datalistHistorico()}${c.codigo ? `<div class="aviso">🧾 Código do boleto: <code style="word-break:break-all">${esc(c.codigo)}</code><br><button type="button" class="btn" style="margin-top:8px;width:100%" data-a="copiar-codigo" data-id="${esc(c.codigo)}">Copiar código</button></div>` : ''}
    <div class="linha">
      <div><label>Vencimento</label><input name="data" type="date" required value="${c.data}"></div>
      <div><label>Categoria</label><select name="categoria">${optsCategorias(c.categoria)}</select></div>
    </div>
    ${C.contasBancarias(D).length ? `<label>Pagar com</label><select name="carteiraId">${optsCarteiras(c.carteiraId)}</select>` : ''}
    <label class="chk-l"><input type="checkbox" name="pago" ${c.pago ? 'checked' : ''}> Já está paga</label>
    ${novo ? '<label class="chk-l"><input type="checkbox" name="repetir"> Repetir todo mês</label>' : ''}
    ${blocoDividir(c)}
    ${blocoRecorrente(rec)}
    ${botoes(!novo)}
  </form>`);
  ligarSugestoes($('#f'));
  ligarDividir($('#f'), novo ? null : c);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const valor = lerValor(f); if (valor === null) return;
    const div = lerDividir(f, valor); if (div === false) return;
    const pago = f.get('pago') === 'on';
    const carteiraId = f.get('carteiraId') || null;
    if (carteiraId) localStorage.setItem('fin-ultima-carteira', carteiraId);
    const dados = { descricao: f.get('descricao').trim(), valor, data: f.get('data'), categoria: f.get('categoria'), carteiraId, pago, pagoEm: pago ? (c.pagoEm || C.hojeISO()) : null };
    const repetir = novo && f.get('repetir') === 'on';
    const recId = repetir ? store.novoId() : null; const mes = C.mesDe(dados.data);
    const id = repetir ? `${recId}_${mes}` : novo ? store.novoId() : c.id;
    // A divisão vale só para este lançamento (não para os próximos meses da recorrência).
    Object.assign(dados, camposDividir('contas', id, dados, novo ? null : c, div));
    if (repetir) {
      store.definir('recorrentes', recId, { tipo: 'conta', descricao: dados.descricao, valor, categoria: dados.categoria, carteiraId, dia: Number(dados.data.slice(8, 10)), inicio: mes, fim: null });
      store.definir('contas', id, { ...dados, recorrenteId: recId });
      geradosNestaSessao.add(id);
    } else if (novo) store.definir('contas', id, dados);
    else store.atualizar('contas', c.id, dados);
    fecharModal();
    toast(C.mesDe(dados.data) !== ym ? `Salva em ${C.rotuloMes(C.mesDe(dados.data))}` : novo ? 'Conta adicionada' : 'Conta atualizada');
  });
  ligarExcluir(() => { desfazerDivisao(c); return c.recorrenteId ? store.atualizar('contas', c.id, { excluida: true }) : store.remover('contas', c.id); });
  ligarParar();
}

function formEntrada(e) {
  const novo = !e;
  e = e || { descricao: '', valor: null, data: dataPadrao(), carteiraId: carteiraPadrao() };
  const rec = e.recorrenteId ? D.recorrentes.find((r) => r.id === e.recorrenteId) : null;
  abrirModal(novo ? 'Nova entrada' : 'Editar entrada', `<form id="f">
    ${campoValor(e.valor)}
    <label>Descrição</label><input name="descricao" required maxlength="80" placeholder="Ex.: Salário, Freela, Pix" value="${esc(e.descricao)}">
    <div class="linha">
      <div><label>Data</label><input name="data" type="date" required value="${e.data}"></div>
      ${C.contasBancarias(D).length ? `<div><label>Recebido em</label><select name="carteiraId">${optsCarteiras(e.carteiraId)}</select></div>` : ''}
    </div>
    ${novo ? '<label class="chk-l"><input type="checkbox" name="repetir"> Repetir todo mês (ex.: salário)</label>' : ''}
    ${blocoRecorrente(rec)}
    ${botoes(!novo)}
  </form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const valor = lerValor(f); if (valor === null) return;
    const carteiraId = f.get('carteiraId') || null;
    const dados = { descricao: f.get('descricao').trim(), valor, data: f.get('data'), carteiraId };
    if (novo && f.get('repetir') === 'on') {
      const recId = store.novoId(); const mes = C.mesDe(dados.data);
      store.definir('recorrentes', recId, { tipo: 'entrada', descricao: dados.descricao, valor, carteiraId, dia: Number(dados.data.slice(8, 10)), inicio: mes, fim: null });
      store.definir('entradas', `${recId}_${mes}`, { ...dados, recorrenteId: recId });
      geradosNestaSessao.add(`${recId}_${mes}`);
    } else if (novo) store.adicionar('entradas', dados);
    else store.atualizar('entradas', e.id, dados);
    fecharModal(); toast(novo ? 'Entrada registrada' : 'Entrada atualizada');
  });
  ligarExcluir(() => (e.recorrenteId ? store.atualizar('entradas', e.id, { excluida: true }) : store.remover('entradas', e.id)));
  ligarParar();
}

function formCompra(cp, cardId) {
  const cards = C.cartoes(D);
  if (!cards.length) { formCarteira(null, 'cartao'); toast('Cadastre um cartão primeiro'); return; }
  const novo = !cp;
  cp = cp || { descricao: '', valor: null, data: C.hojeISO(), parcelas: 1, categoria: 'Compras', carteiraId: cardId || cards[0].id };
  abrirModal(novo ? 'Compra no cartão' : 'Editar compra', `<form id="f">
    ${campoValor(cp.valor, 'Valor total')}
    <label>Descrição</label><input name="descricao" required maxlength="80" list="dl-hist" autocomplete="off" placeholder="Ex.: Mercado, Tênis, iFood" value="${esc(cp.descricao)}">${datalistHistorico()}
    <div class="linha">
      <div><label>Data da compra</label><input name="data" type="date" required value="${cp.data}"></div>
      <div><label>Parcelas ${A.botao('parcelas')}</label><select name="parcelas">${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}" ${i + 1 === Number(cp.parcelas) ? 'selected' : ''}>${i === 0 ? 'À vista' : `${i + 1}x`}</option>`).join('')}</select></div>
    </div>
    <div class="linha">
      <div><label>Cartão</label><select name="carteiraId">${cards.map((c) => `<option value="${c.id}" ${c.id === cp.carteiraId ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></div>
      <div><label>Categoria</label><select name="categoria">${optsCategorias(cp.categoria)}</select></div>
    </div>
    ${novo ? '<label class="chk-l"><input type="checkbox" name="repetir"> Assinatura: repetir todo mês neste cartão</label>' : ''}
    <div class="aviso" id="prev-parc"></div>
    ${blocoDividir(cp)}
    ${blocoRecorrente(cp.recorrenteId ? D.recorrentes.find((r) => r.id === cp.recorrenteId) : null)}
    ${botoes(!novo)}
  </form>`);
  const form = $('#f');
  const prev = () => {
    const f = new FormData(form);
    const v = C.parseValor(f.get('valor')); const card = carteira(f.get('carteiraId'));
    if (!(v > 0) || !card || !f.get('data')) { $('#prev-parc').textContent = 'Informe valor e data para ver as parcelas.'; return; }
    const ps = C.parcelasDe({ valor: v, parcelas: f.get('parcelas'), data: f.get('data') }, card);
    $('#prev-parc').innerHTML = `${ps.length > 1 ? `${ps.length}x de <b>${fmt(ps[ps.length - 1].valor)}</b>` : `<b>${fmt(v)}</b> à vista`} · primeira na fatura de <b>${C.rotuloMes(ps[0].ym).toLowerCase()}</b>${ps.length > 1 ? `, última em ${C.rotuloMes(ps[ps.length - 1].ym).toLowerCase()}` : ''}.`;
  };
  form.addEventListener('input', prev); prev();
  ligarSugestoes(form);
  ligarDividir(form, novo ? null : cp);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const valor = lerValor(f); if (valor === null) return;
    const div = lerDividir(f, valor); if (div === false) return;
    const dados = { descricao: f.get('descricao').trim(), valor, data: f.get('data'), parcelas: Number(f.get('parcelas')), carteiraId: f.get('carteiraId'), categoria: f.get('categoria') };
    if (novo && f.get('repetir') === 'on') {
      if (dados.parcelas > 1) { toast('Assinatura precisa ser à vista'); return; }
      const recId = store.novoId(); const mes = C.mesDe(dados.data);
      Object.assign(dados, camposDividir('compras', `${recId}_${mes}`, dados, null, div));
      store.definir('recorrentes', recId, { tipo: 'compra', descricao: dados.descricao, valor, categoria: dados.categoria, carteiraId: dados.carteiraId, dia: Number(dados.data.slice(8, 10)), inicio: mes, fim: null });
      store.definir('compras', `${recId}_${mes}`, { ...dados, recorrenteId: recId });
      geradosNestaSessao.add(`${recId}_${mes}`);
      fecharModal(); toast('🔁 Assinatura criada: lança todo mês neste cartão'); return;
    }
    const id = novo ? store.novoId() : cp.id;
    Object.assign(dados, camposDividir('compras', id, dados, novo ? null : cp, div));
    if (novo) store.definir('compras', id, dados); else store.atualizar('compras', cp.id, dados);
    fecharModal(); toast(novo ? 'Compra registrada' : 'Compra atualizada');
  });
  ligarExcluir(() => { desfazerDivisao(cp); return cp.recorrenteId ? store.atualizar('compras', cp.id, { excluida: true }) : store.remover('compras', cp.id); });
  ligarParar();
}

function verFatura(cardId) {
  const card = carteira(cardId); if (!card) return;
  const f = C.faturaDe(D, card, ym);
  abrirModal(`Fatura ${card.nome}`, `
    <div class="ccard" style="--c:${card.cor || '#8b5cf6'};margin-top:4px">
      <div class="cc-lbl" style="margin-top:0">${C.rotuloMes(ym)}</div><div class="cc-val">${fmt(f.valor)}</div>
      <div class="cc-meta">Fecha ${C.dataBR(f.fecha)} · vence ${C.dataBR(f.data)} ${f.pago ? `<span class="tag green">Paga em ${C.dataBR(f.pagoEm)}</span>` : f.valor ? tagVenc(f) : ''}</div>
    </div>
    ${f.saldoAnterior > 0 ? `<div class="list g" style="margin-top:14px">
      <div class="row"><div class="ic" style="--c:#fb7185">⏳</div><div class="info"><div class="t">Saldo da fatura de ${C.nomeMes(f.mesAnterior).toLowerCase()} (não paga)</div><div class="m">Venceu sem pagamento e foi somada a esta fatura</div></div><div class="v">${fmt(f.saldoAnterior)}</div></div>
      ${f.jurosEst ? `<div class="row"><div class="ic" style="--c:#fbbf24">📈</div><div class="info"><div class="t">Juros, multa e imposto (IOF), estimativa</div><div class="m">≈${C.taxaAtraso(f.card).toFixed(1).replace('.', ',')}% sobre o saldo em atraso · o valor real vem na fatura do banco</div></div><div class="v">${fmt(f.jurosEst)}</div></div>` : `<div class="row"><div class="ic" style="--c:#fbbf24">📈</div><div class="info"><div class="t">+ juros do banco</div><div class="m">Cadastre a taxa de juros do cartão (editar cartão) para o app estimar</div></div></div>`}
    </div>` : ''}
    ${f.rolada ? '<div class="aviso">⚠️ Esta fatura venceu sem pagamento. O valor já está somado à fatura do mês seguinte, com juros. Pagando a próxima fatura, esta também fica quitada.</div>' : ''}
    <div class="sec" style="margin-top:16px">
      ${f.itens.length ? `<div class="list g">${f.itens.map((p) => {
        const ci = C.catInfo(p.compra.categoria);
        return `<div class="row"><div class="ic" style="--c:${ci.c}">${icone(ci.e)}</div>
          <div class="info" data-a="editar-compra" data-id="${p.compra.id}"><div class="t">${esc(p.compra.descricao)}</div>
          <div class="m">${C.dataBR(p.compra.data)}${p.n > 1 ? ` · parcela ${p.i}/${p.n}` : ''}${p.compra.recorrenteId ? ' · 🔁 assinatura' : ''}</div></div>
          <div class="v">${fmt(p.valor)}</div></div>`;
      }).join('')}</div>` : '<div class="vazio g">Nenhuma compra nesta fatura.</div>'}
    </div>
    ${f.valor > 0 || f.pago ? `<form id="f">
      ${f.pago ? '' : C.contasBancarias(D).length ? `<label>Pagar com</label><select name="carteiraId">${optsCarteiras(carteiraPadrao())}</select>` : ''}
      <button type="button" class="btn big" data-a="conferir-fatura" data-id="${f.id}">🔍 Conferir com o valor do banco</button>
      ${f.pago ? '' : `<button type="button" class="btn big" data-a="renegociar-fatura" data-id="${f.id}">Renegociei esta fatura</button>`}
      <div class="acoes"><button type="button" class="btn" data-a="nova-compra" data-id="${card.id}">+ Compra</button>
      <button class="btn ${f.pago ? '' : 'primary'}">${f.pago ? 'Desfazer pagamento' : 'Pagar fatura'}</button></div>
    </form>` : `<div class="acoes"><button type="button" class="btn primary" data-a="nova-compra" data-id="${card.id}">+ Compra</button></div>`}`);
  const form = $('#f');
  if (form) form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const cid = new FormData(form).get('carteiraId') || null;
    pagarFatura(f, cid);
    fecharModal();
  });
}

// Fatura renegociada com o banco: ela (e o atraso que já estava dentro dela) é quitada sem sair dinheiro de conta,
// e o acordo vira uma compra parcelada no mesmo cartão. O nome "Refinanciamento" faz o acordo aparecer em Dívidas.
function renegociarFatura(f) {
  const card = f.card;
  const prox = C.somarMes(f.ym, 1);
  abrirModal(`Renegociar fatura de ${C.nomeMes(f.ym).toLowerCase()}`, `<form id="f">
    <p class="sub" style="margin-top:0">A fatura de ${fmt(f.valor)} sai de "a pagar" sem descontar de nenhuma conta, e as parcelas do acordo entram nas próximas faturas do ${esc(card.nome)}.</p>
    <div class="linha">
      <div><label>Parcelas</label><input name="n" type="number" min="1" max="48" required value="6" inputmode="numeric"></div>
      <div><label>Valor da parcela</label><input name="parcela" required inputmode="decimal" placeholder="R$ 0,00"></div>
    </div>
    <label>Primeira parcela na fatura de</label><input name="ym" type="month" required value="${prox}">
    <label>Descrição</label><input name="descricao" required maxlength="80" value="Refinanciamento da fatura de ${C.nomeMes(f.ym).toLowerCase()}">
    <div class="acoes"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn primary">Salvar acordo</button></div>
  </form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const g = new FormData(ev.target);
    const n = Number(g.get('n')); const parcela = C.parseValor(g.get('parcela')); const ym1 = g.get('ym');
    if (!(n >= 1)) { erroCampo(ev.target.n, 'Informe quantas parcelas'); return; }
    if (!(parcela > 0)) { erroCampo(ev.target.parcela, g.get('parcela') ? MSG_VALOR : 'Informe o valor da parcela'); return; }
    // Data da compra que faz a 1ª parcela cair na fatura escolhida (pela regra de fechamento do cartão).
    const base = new Date(`${C.hojeISO()}T12:00`);
    let data = null;
    for (let k = -45; k <= 75 && !data; k++) {
      const d = new Date(base); d.setDate(d.getDate() + k);
      const iso = `${d.getFullYear()}-${C.pad(d.getMonth() + 1)}-${C.pad(d.getDate())}`;
      if (C.parcelasDe({ data: iso, valor: parcela * n, parcelas: n }, card)[0]?.ym === ym1) data = iso;
    }
    if (!data) { toast('Não consegui encaixar a 1ª parcela nessa fatura'); return; }
    store.definir('faturas', f.id, { pago: true, pagoEm: C.hojeISO(), carteiraId: null, valor: 0, renegociada: true });
    (f.anteriores || []).forEach((id) => store.definir('faturas', id, { pago: true, pagoEm: C.hojeISO(), carteiraId: null, valor: 0, quitadaPor: f.id }));
    store.adicionar('compras', { carteiraId: card.id, descricao: g.get('descricao').trim(), valor: C.r2(parcela * n), parcelas: n, data, categoria: 'Cartão de crédito', origem: 'renegociacao' });
    fecharModal();
    toast(`Acordo salvo: ${n}x de ${fmt(parcela)}`);
  });
}

function pagarFatura(f, carteiraId) {
  if (f.pago) {
    store.definir('faturas', f.id, { pago: false, pagoEm: null, carteiraId: null, valor: 0 });
    // Reabre as faturas anteriores que tinham sido quitadas junto com esta.
    D.faturas.filter((x) => x.quitadaPor === f.id).forEach((x) => store.definir('faturas', x.id, { pago: false, pagoEm: null, carteiraId: null, valor: 0 }));
    toast('Fatura voltou para "a pagar"');
  } else {
    store.definir('faturas', f.id, { pago: true, pagoEm: C.hojeISO(), carteiraId: carteiraId ?? carteiraPadrao(), valor: f.valor });
    // O saldo das faturas atrasadas estava dentro desta: marca-as como quitadas, sem descontar de novo da conta.
    (f.anteriores || []).forEach((id) => store.definir('faturas', id, { pago: true, pagoEm: C.hojeISO(), carteiraId: null, valor: 0, quitadaPor: f.id }));
    toast(`${f.descricao} paga${f.anteriores?.length ? ' (inclui o atraso)' : ''}`);
  }
}

function formTransf(t) {
  const bancos = C.contasBancarias(D);
  if (bancos.length < 2) { toast('Cadastre pelo menos 2 contas para transferir'); formCarteira(); return; }
  const novo = !t;
  t = t || { valor: null, data: C.hojeISO(), de: bancos[0].id, para: bancos[1].id };
  const opts = (sel) => bancos.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
  abrirModal(novo ? 'Transferência' : 'Editar transferência', `<form id="f">
    ${campoValor(t.valor)}
    <div class="linha"><div><label>De</label><select name="de">${opts(t.de)}</select></div><div><label>Para</label><select name="para">${opts(t.para)}</select></div></div>
    <label>Data</label><input name="data" type="date" required value="${t.data}">
    ${botoes(!novo)}
  </form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const valor = lerValor(f); if (valor === null) return;
    if (f.get('de') === f.get('para')) { toast('Escolha contas diferentes'); return; }
    const dados = { valor, de: f.get('de'), para: f.get('para'), data: f.get('data') };
    if (novo) store.adicionar('transferencias', dados); else store.atualizar('transferencias', t.id, dados);
    fecharModal(); toast('Transferência salva');
  });
  ligarExcluir(() => store.remover('transferencias', t.id));
}

function formCarteira(c, tipoPadrao) {
  const novo = !c;
  c = c || { nome: '', tipo: tipoPadrao || 'conta', cor: C.CORES[D.carteiras.length % C.CORES.length], saldoInicial: 0, limite: '', fechamento: 1, vencimento: 10 };
  const tipos = [['conta', '🏦 Conta'], ['dinheiro', '💵 Dinheiro'], ['cartao', '💳 Cartão']];
  abrirModal(novo ? 'Nova carteira' : 'Editar carteira', `<form id="f">
    <label>Tipo</label>
    <div class="seg">${tipos.map(([k, t]) => `<label><input type="radio" name="tipo" value="${k}" ${c.tipo === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
    <label>Nome</label><input name="nome" required maxlength="40" placeholder="Ex.: Nubank, Itaú, Carteira" value="${esc(c.nome)}">
    <label>Cor</label>
    <div class="cores">${C.CORES.map((k) => `<label style="background:${k}"><input type="radio" name="cor" value="${k}" ${c.cor === k ? 'checked' : ''}></label>`).join('')}</div>
    <div id="campos-conta">
      <label>Saldo inicial ${A.botao('saldoInicial')}</label>
      <div class="seg" style="margin-bottom:8px">
        <label><input type="radio" name="sinal" value="1" ${Number(c.saldoInicial || 0) >= 0 ? 'checked' : ''}>➕ Positivo</label>
        <label><input type="radio" name="sinal" value="-1" ${Number(c.saldoInicial || 0) < 0 ? 'checked' : ''}>➖ Negativo (devendo)</label>
      </div>
      <input name="saldoInicial" inputmode="decimal" placeholder="0,00" value="${Math.abs(Number(c.saldoInicial || 0)).toFixed(2).replace('.', ',')}">
      ${novo ? '' : `<label>🔍 Conferir saldo: quanto o banco mostra hoje? (opcional)</label><input name="saldoReal" inputmode="decimal" placeholder="Saldo no app: ${fmt(C.saldoCarteira(D, c))}">`}
      <label>Juros da conta no negativo (cheque especial), % ao mês, opcional ${A.botao('chequeEspecial')}</label><input name="jurosNegativo" inputmode="decimal" placeholder="Padrão: 8" value="${c.jurosNegativo ? String(c.jurosNegativo).replace('.', ',') : ''}">
      <div class="aviso">Quanto havia nesta conta ao começar a usar o app. Use <b>Negativo</b> se a conta está no negativo (cheque especial) ou devendo ao banco. Entradas, contas pagas e transferências ligadas a ela atualizam o saldo, que também pode ficar negativo.</div>
    </div>
    <div id="campos-cartao">
      <label>Limite (opcional) ${A.botao('limite')}</label><input name="limite" inputmode="decimal" placeholder="0,00" value="${c.limite ? Number(c.limite).toFixed(2).replace('.', ',') : ''}">
      <div class="linha">
        <div><label>Dia do fechamento ${A.botao('fechamento')}</label><input name="fechamento" type="number" min="1" max="31" value="${c.fechamento || 1}"></div>
        <div><label>Dia do vencimento</label><input name="vencimento" type="number" min="1" max="31" value="${c.vencimento || 10}"></div>
      </div>
      <label>Juros da fatura paga em parte ou atrasada (rotativo), % ao mês, opcional ${A.botao('rotativo')}</label><input name="jurosAtraso" inputmode="decimal" placeholder="Ex.: 15,99" value="${c.jurosAtraso ? String(c.jurosAtraso).replace('.', ',') : ''}">
      <div class="aviso">Está na fatura do banco ("Juros do rotativo" ou "Juros máximos do contrato"). Serve para o app estimar os juros quando uma fatura atrasa e passa para o mês seguinte.</div>
    </div>
    ${botoes(!novo)}
  </form>`);
  const form = $('#f');
  const alternar = () => {
    const t = new FormData(form).get('tipo');
    $('#campos-conta').classList.toggle('hidden', t === 'cartao');
    $('#campos-cartao').classList.toggle('hidden', t !== 'cartao');
  };
  form.addEventListener('change', alternar); alternar();
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const tipo = f.get('tipo');
    const dados = { nome: f.get('nome').trim(), tipo, cor: f.get('cor') || C.CORES[0] };
    if (tipo === 'cartao') {
      const fe = Number(f.get('fechamento')); const ve = Number(f.get('vencimento'));
      if (!(fe >= 1 && fe <= 31 && ve >= 1 && ve <= 31)) { toast('Dias de fechamento e vencimento entre 1 e 31'); return; }
      Object.assign(dados, { limite: C.parseValor(f.get('limite')) || 0, fechamento: fe, vencimento: ve, jurosAtraso: C.parseValor(f.get('jurosAtraso')) || 0 });
    } else {
      // Aceita o sinal pelo seletor ou digitado ("-1.200,00").
      const v = C.parseValor(f.get('saldoInicial')) || 0;
      dados.saldoInicial = C.r2(Math.abs(v) * (v < 0 || f.get('sinal') === '-1' ? -1 : 1));
      dados.jurosNegativo = C.parseValor(f.get('jurosNegativo')) || 0;
      // Conferência: ajusta o saldo inicial para o saldo atual bater com o banco.
      const real = String(f.get('saldoReal') || '').trim();
      if (!novo && real) {
        const rv = (real.includes('-') ? -1 : 1) * Math.abs(C.parseValor(real.replace('-', '')) || 0);
        dados.saldoInicial = C.r2(Number(c.saldoInicial || 0) + (rv - C.saldoCarteira(D, c)));
        toast(`Saldo conferido: ${fmt(rv)}`);
      }
    }
    if (novo) store.adicionar('carteiras', dados); else store.definir('carteiras', c.id, dados);
    fecharModal(); toast(novo ? 'Carteira criada' : 'Carteira atualizada');
  });
  ligarExcluir(() => store.remover('carteiras', c.id));
  // Transferências desta conta (as 10 mais recentes), tocáveis para editar ou excluir.
  const trs = novo || c.tipo === 'cartao' ? [] : D.transferencias.filter((t) => t.de === c.id || t.para === c.id).sort((a, b) => b.data.localeCompare(a.data));
  if (trs.length) {
    $('#modal-corpo').insertAdjacentHTML('beforeend', `<div class="sec"><div class="sec-h"><h3>Transferências</h3></div>
      <div class="list g">${trs.slice(0, 10).map((t) => linhaTransf(t, c.id)).join('')}</div></div>`);
  }
  if (!novo && c.tipo === 'cartao' && D.compras.some((x) => x.carteiraId === c.id)) {
    form.insertAdjacentHTML('beforeend', '<div class="aviso">Excluir o cartão esconde as compras dele dos cálculos.</div>');
  }
}

function formOrcamento(o) {
  const novo = !o;
  const usados = new Set(D.orcamentos.map((x) => x.categoria));
  const livres = C.listaCategorias().filter((k) => !usados.has(k) || (o && o.categoria === k));
  if (novo && !livres.length) { toast('Todas as categorias já têm orçamento'); return; }
  o = o || { categoria: livres[0], limite: null };
  const gasto = Object.fromEntries(C.gastosPorCategoria(D, ym))[o.categoria] || 0;
  abrirModal(novo ? 'Novo orçamento' : `Orçamento · ${o.categoria}`, `<form id="f">
    ${novo ? `<label>Categoria</label><select name="categoria">${livres.map((k) => `<option value="${esc(k)}">${C.catInfo(k).e} ${esc(k)}</option>`).join('')}</select>` : ''}
    ${campoValor(o.limite, 'Limite por mês')}
    ${novo ? '' : `<div class="aviso">Gasto em ${C.nomeMes(ym).toLowerCase()}: <b>${fmt(gasto)}</b></div>`}
    ${botoes(!novo)}
  </form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const limite = lerValor(f); if (limite === null) return;
    const cat = novo ? f.get('categoria') : o.categoria;
    store.definir('orcamentos', novo ? C.slug(cat) : o.id, { categoria: cat, limite });
    fecharModal(); toast('Orçamento salvo');
  });
  ligarExcluir(() => store.remover('orcamentos', o.id));
}

// "guarde R$ X/mês até nov/27" (vazio sem prazo ou já atingida).
function cxRitmo(m, h = C.ymAtual()) {
  const v = CX.porMes(m, h);
  return v ? `guarde ${fmt(v)}/mês até ${C.nomeMes(m.prazo, true).toLowerCase()}/${m.prazo.slice(2, 4)}` : '';
}
// Guarda (sinal 1) ou retira (-1) numa caixinha; com conta, vira transferência e sai/volta do saldo.
function cxMover(m, v, sinal, carteiraId) {
  const mv = CX.movimento(m, v, sinal, carteiraId, C.hojeISO());
  if (!mv) return null;
  if (mv.transf) store.adicionar('transferencias', mv.transf);
  store.atualizar('metas', m.id, { guardado: mv.guardado });
  if (carteiraId) try { localStorage.setItem('fin-cx-conta', carteiraId); } catch (e) { /* sem armazenamento */ }
  return mv;
}

function formMeta(m) {
  const novo = !m;
  m = m || { nome: '', emoji: '🎯', alvo: null, guardado: 0, prazo: '', cor: '#bed0f6' };
  const emojis = ['🎯', '🏝️', '🚗', '🏠', '🛟', '🎓', '💍', '📱', '✈️', '🐶'];
  const pct = m.alvo > 0 ? Math.round((m.guardado / m.alvo) * 100) : 0;
  const bancos = C.contasBancarias(D);
  const ultCx = localStorage.getItem('fin-cx-conta');
  const contaSel = (bancos.find((b) => b.id === ultCx) || bancos.find((b) => b.id === carteiraPadrao()) || {}).id;
  abrirModal(novo ? 'Nova caixinha' : m.nome, `
    ${novo ? '' : `<div style="display:flex;align-items:center;gap:16px;margin:6px 0 4px">${anel(pct, m.cor, esc(m.emoji))}
      <div><div class="val t-t">${fmt(m.guardado)}</div><div class="sub" style="color:var(--muted)">de ${fmt(m.alvo)} · ${pct}%${cxRitmo(m) ? `<br>${cxRitmo(m).replace(/^g/, 'G')}` : ''}</div></div></div>
      <form id="fm"><label>Guardar ou retirar</label><input name="mov" inputmode="decimal" placeholder="R$ 0,00">
      <label>Conta</label><select name="conta">${bancos.map((b) => `<option value="${b.id}" ${b.id === contaSel ? 'selected' : ''}>${esc(b.nome)}</option>`).join('')}<option value="">Não mexer no saldo</option></select>
      <div class="acoes" style="margin-top:10px"><button type="button" class="btn" data-mov="-1">− Retirar</button><button type="button" class="btn primary" data-mov="1">+ Guardar</button></div></form>
      <div class="lbl-f" style="margin-top:22px;color:var(--text)">Editar caixinha</div>`}
    <form id="f">
      <label>Ícone</label>
      <div class="seg" style="flex-wrap:wrap">${emojis.map((e) => `<label style="flex:0 0 calc(20% - 4px)"><input type="radio" name="emoji" value="${e}" ${m.emoji === e ? 'checked' : ''}>${e}</label>`).join('')}</div>
      <label>Nome</label><input name="nome" required maxlength="40" placeholder="Ex.: Viagem, Reserva de emergência" value="${esc(m.nome)}">
      <div class="linha">
        <div><label>Quanto quer juntar</label><input name="alvo" required inputmode="decimal" placeholder="0,00" value="${m.alvo ? Number(m.alvo).toFixed(2).replace('.', ',') : ''}"></div>
        <div><label>Prazo (opcional)</label><input name="prazo" type="month" value="${m.prazo || ''}"></div>
      </div>
      ${novo ? '<label>Já guardado (fora das contas do app)</label><input name="guardado" inputmode="decimal" placeholder="0,00"><div class="aviso">Depois, use Guardar para tirar dinheiro de uma conta: ele sai do saldo e do "pode gastar".</div>' : ''}
      ${botoes(!novo)}
    </form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const alvo = C.parseValor(f.get('alvo'));
    if (!(alvo > 0)) { erroCampo(ev.target.alvo, f.get('alvo') ? MSG_VALOR : 'Informe quanto quer juntar'); return; }
    const cor = ['#bed0f6', '#ff7a45', '#a78bfa', '#22d3ee', '#f472b6'][D.metas.length % 5];
    const dados = { nome: f.get('nome').trim(), emoji: f.get('emoji') || '🎯', alvo, prazo: f.get('prazo') || '' };
    if (novo) store.adicionar('metas', { ...dados, cor, guardado: C.parseValor(f.get('guardado')) || 0 });
    else store.atualizar('metas', m.id, dados);
    fecharModal(); toast('Caixinha salva');
  });
  $$('#modal-corpo [data-mov]').forEach((b) => b.addEventListener('click', () => {
    const v = C.parseValor($('#fm [name=mov]').value);
    if (!(v > 0)) { erroCampo($('#fm [name=mov]'), 'Informe quanto guardar ou tirar'); return; }
    const sinal = Number(b.dataset.mov);
    const conta = $('#fm [name=conta]')?.value || null;
    const mv = cxMover(m, v, sinal, conta);
    if (!mv) { erroCampo($('#fm [name=mov]'), 'Não há nada guardado para retirar'); return; }
    fecharModal();
    const onde = conta ? ` ${sinal > 0 ? 'de' : 'para'} ${carteira(conta)?.nome || 'a conta'}` : '';
    toast(mv.guardado >= m.alvo && sinal > 0 ? `🎉 Caixinha "${m.nome}" completa!` : sinal > 0 ? `Guardado ${fmt(mv.valor)}${onde}` : `Retirado ${fmt(mv.valor)}${onde}`);
  }));
  // Apagar a caixinha devolve às contas o que entrou por elas (as transferências ligadas somem junto).
  ligarExcluir(() => { D.transferencias.filter((t) => t.metaId === m.id).forEach((t) => store.remover('transferencias', t.id)); store.remover('metas', m.id); });
}

function gerenciarRecorrencias() {
  const h = C.ymAtual();
  const ativas = D.recorrentes.filter((r) => !r.fim || r.fim >= h);
  abrirModal('Repete todo mês', ativas.length ? `<div class="list g">${ativas.map((r) => `<div class="row">
      <div class="ic" style="--c:${r.tipo === 'entrada' ? '#4ade80' : C.catInfo(r.categoria).c}">${icone(r.tipo === 'entrada' ? '💰' : C.catInfo(r.categoria).e)}</div>
      <div class="info"><div class="t">${esc(r.descricao)}</div><div class="m">Todo dia ${r.dia}${r.tipo === 'compra' ? ` · 💳 ${esc(carteira(r.carteiraId)?.nome || 'cartão removido')}` : ''}${r.fim ? ' · até ' + C.rotuloMes(r.fim).toLowerCase() : ''}</div></div>
      <div class="v ${r.tipo === 'entrada' ? 'pos' : ''}">${fmt(r.valor)}</div>
      ${r.fim ? '' : `<button class="btn danger t-r" style="flex:0;padding:8px 12px" data-encerrar="${r.id}">Encerrar</button>`}
    </div>`).join('')}</div>
    <div class="aviso">Encerrar mantém o que já foi lançado e para de criar depois de ${C.rotuloMes(ym).toLowerCase()}. Para mudar o valor, encerre e crie de novo.</div>`
    : `<div class="vazio g">Nada se repetindo todo mês. Ao criar uma conta ou entrada, marque "Repetir todo mês".${vazioBtn('Nova conta fixa', 'passo-fixa')}</div>`);
  $$('#modal-corpo [data-encerrar]').forEach((b) => b.addEventListener('click', () => {
    store.atualizar('recorrentes', b.dataset.encerrar, { fim: ym }); fecharModal(); toast('Não vai mais se repetir');
  }));
}

function atualizarOlho() {
  $('#btn-olho').innerHTML = ocultar ? ICON_OLHO_OFF : ICON_OLHO;
}

function mudarMes(n) {
  if (n) dirMes = n;
  ym = C.somarMes(ym, n);
  gerarRecorrentes();
  entrar = true;
  render();
}

// ---------------- Conta ----------------
function linhaConta(acao, ic, cor, titulo, direita = '<span class="seta">›</span>', extra = '') {
  return `<div class="row clic ${extra}" data-a="${acao}"><div class="ic" style="--c:${cor}">${ic}</div>
    <div class="info"><div class="t">${titulo}</div></div>${direita}</div>`;
}

function telaConta() {
  const lk = L.config();
  const p = prefs();
  const tempo = lk ? (lk.minutos === 0 ? 'ao sair do app' : `após ${lk.minutos ?? 1} min`) : '';
  const nCats = (p.categorias || []).length;
  const ocAbrir = localStorage.getItem('fin-ocultar-abrir') === '1';
  const seta = (txt) => `<span class="val-d">${txt}</span><span class="seta">›</span>`;
  return `${subTopo('Mais · Perfil', 'mais')}
  <div class="card g perfil">
    <div class="avatar">${avatarHTML()}</div>
    <div style="min-width:0">
      <div class="nome">${esc(usuario.displayName || 'Você')}</div>
      <div class="mail">${esc(usuario.email || '')}</div>
      <div class="via">${modoLocal ? '🧪 Modo local de teste' : '<b style="color:var(--text)">G</b> Conectado com Google'}</div>
    </div>
  </div>

  <div class="sec"><div class="sec-h"><h3>Segurança</h3></div><div class="list g">
    ${linhaConta('cfg-bloqueio', '🔒', '#a78bfa', 'Bloqueio do app', seta(lk ? (bioOk(lk) ? 'PIN + biometria' : 'PIN') : 'Desligado'))}
    ${lk ? linhaConta('cfg-tempo', '⏱️', '#60a5fa', 'Bloquear', seta(tempo)) : ''}
    ${linhaConta('cfg-ocultar', '👁️', '#22d3ee', 'Ocultar valores ao abrir', `<span class="sw ${ocAbrir ? 'on' : ''}"></span>`)}
    <a class="row clic" href="https://myaccount.google.com/security" target="_blank" rel="noopener" style="color:inherit;text-decoration:none">
      <div class="ic" style="--c:#4ade80">🛡️</div><div class="info"><div class="t">Senha e segurança da conta Google</div></div><span class="seta">↗</span></a>
  </div></div>

  <div class="sec"><div class="sec-h"><h3>Preferências</h3></div><div class="list g">
    ${linhaConta('cfg-apelido', '👋', '#facc15', 'Como quer ser chamado', seta(esc(p.apelido || (usuario.displayName || '').split(' ')[0] || '—')))}
    ${linhaConta('cfg-inicio', '📅', '#ff8a4c', 'Início do mês financeiro', seta(`Dia ${C.diaInicio()}`))}
    ${linhaConta('cfg-categorias', '🏷️', '#f472b6', 'Categorias', seta(nCats ? `${nCats} ${nCats === 1 ? 'personalizada' : 'personalizadas'}` : 'Padrão'))}
    ${linhaConta('recorrencias', '🔁', '#818cf8', 'Repete todo mês (recorrências)', seta(String(D.recorrentes.filter((r) => !r.fim || r.fim >= C.ymAtual()).length)))}
  </div></div>

  <div class="sec"><div class="sec-h"><h3>Pessoas</h3></div><div class="list g">
    ${linhaConta('ir-dividir', '🤝', '#2dd4bf', 'Dividir contas', seta(conexao() ? esc(nomeOutro()) + (novosDiv(Number(localStorage.getItem(vistoKey(conexao().id))) || 0).length ? ' · <span class="tag amber">novo</span>' : '') : grupos.length ? plural(grupos.length, 'divisão', 'divisões') : 'Convidar'))}
  </div></div>

  <div class="sec"><div class="sec-h"><h3>Módulos</h3></div><div class="list g">
    ${linhaConta('cfg-mod-comissoes', '💼', '#fbbf24', 'Comissões de vendas', `<span class="sw ${modCom() ? 'on' : ''}"></span>`)}
    ${modCom() ? linhaConta('cfg-percentual', '％', '#fbbf24', 'Comissão padrão', seta(`${String(Number(p.percentualComissao) || 1).replace('.', ',')}%`)) : ''}
    ${ofDono() ? linhaConta('ir-of', '🏦', '#60a5fa', 'Open Finance', seta(ofResumo())) : ''}
    ${linhaConta('cfg-telegram', '✈️', '#38bdf8', 'Bot do Telegram', seta((D.config.find((x) => x.id === 'telegram') || {}).conectado ? 'Conectado' : 'Conectar'))}
  </div></div>

  <div class="sec"><div class="sec-h"><h3>Seus dados</h3></div><div class="list g">
    ${linhaConta('exportar-planilha', '📊', '#4ade80', 'Exportar planilha do Excel', seta('.xlsx'))}
    ${linhaConta('exportar', '💾', '#60a5fa', 'Exportar backup completo')}
    ${linhaConta('importar', '📥', '#2dd4bf', 'Importar backup')}
    ${linhaConta('apagar-tudo', '🗑️', '#fb7185', 'Apagar todos os dados', '<span class="seta">›</span>', 'perigo')}
  </div></div>

  <div class="sec"><div class="list g">
    ${linhaConta('sair', '↪️', '#a1a1aa', 'Sair da conta', '')}
    ${linhaConta('excluir-conta', '⚠️', '#fb7185', 'Excluir conta', '', 'perigo')}
  </div></div>

  <div class="rodape">Moss · versão ${VERSAO}<br>${esc(syncStatus)}</div>`;
}

function configTelegram() {
  const tg = D.config.find((x) => x.id === 'telegram') || {};
  abrirModal('Bot do Telegram', `
    <div class="aviso" style="margin-top:4px">Lance gastos escrevendo no Telegram (ex.: <b>50 mercado nubank</b>), mande foto de comprovante e consulte saldo e faturas com <b>/saldo</b>, <b>/fatura</b> e <b>/hoje</b>. Tudo cai no <b>seu</b> perfil.</div>
    ${tg.conectado ? `<div class="aviso">✅ Conectado desde ${C.dataBR(tg.desde || '')}. Para desconectar, mande <b>/sair</b> no bot.</div>` : ''}
    <div class="aviso" style="opacity:.8">O bot roda na conta Google do dono do app, que tem acesso técnico ao banco de dados.</div>
    <div class="acoes"><button class="btn primary" id="tg-ir">${tg.conectado ? 'Conectar de novo' : 'Conectar Telegram'}</button></div>
    <div class="aviso" id="tg-st" style="display:none"></div>`);
  $('#tg-ir').addEventListener('click', async (ev) => {
    const b = ev.currentTarget; b.disabled = true; b.textContent = 'Gerando código…';
    // Abre a janela já no clique (o navegador bloqueia popups abertos depois de um await).
    const w = window.open('', '_blank');
    try {
      const cod = await store.criarVinculo();
      const url = `https://t.me/violinhabot?start=${cod}`;
      if (w) w.location.href = url; else location.href = url;
      const st = $('#tg-st'); st.style.display = '';
      st.innerHTML = `No Telegram, toque em <b>Iniciar</b>. O bot responde em até 1 minuto.<br>Não abriu? <a href="${url}" target="_blank" rel="noopener">Abrir @violinhabot</a> (código vale 10 min).`;
      b.textContent = 'Código gerado';
    } catch (e) {
      if (w) w.close();
      b.disabled = false; b.textContent = 'Conectar Telegram';
      toast('Não deu para gerar o código: ' + (e.message || e));
    }
  });
}

function configApelido() {
  abrirModal('Como quer ser chamado', `<form id="f">
    <label>Nome na saudação</label><input name="apelido" maxlength="30" placeholder="${esc((usuario.displayName || '').split(' ')[0])}" value="${esc(prefs().apelido || '')}">
    <div class="acoes"><button class="btn primary">Salvar</button></div></form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    salvarPrefs({ apelido: new FormData(ev.target).get('apelido').trim() });
    fecharModal(); toast('Salvo');
  });
}

function configInicio() {
  abrirModal('Início do mês financeiro', `<form id="f">
    <div class="aviso" style="margin-top:4px">Se seu salário cai no dia 5, por exemplo, use <b>dia 5</b>: o "mês de novembro" vai de 05/11 a 04/12, e o resumo, os orçamentos e as contas fixas seguem esse período.</div>
    <label>Dia em que o mês começa ${A.botao('mesFinanceiro')}</label><input name="dia" type="number" min="1" max="28" required value="${C.diaInicio()}">
    <div class="aviso" id="prev-dia"></div>
    <div class="acoes"><button class="btn primary">Salvar</button></div></form>`);
  const form = $('#f');
  const prev = () => {
    const d = Math.min(28, Math.max(1, Number(new FormData(form).get('dia')) || 1));
    const atual = C.diaInicio();
    C.configurar({ ...prefs(), diaInicio: d });
    const m = C.ymAtual(); const [i, f] = C.periodo(m);
    $('#prev-dia').innerHTML = `Mês atual: <b>${C.nomeMes(m)}</b>, de ${C.dataBR(i)} a ${C.dataBR(f)}`;
    C.configurar({ ...prefs(), diaInicio: atual });
  };
  form.addEventListener('input', prev); prev();
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const d = Math.min(28, Math.max(1, Number(new FormData(form).get('dia')) || 1));
    salvarPrefs({ diaInicio: d });
    fecharModal(); toast(`O mês agora começa no dia ${d}`);
  });
}

function configCategorias() {
  const extras = prefs().categorias || [];
  abrirModal('Categorias', `
    ${extras.length ? `<div class="list g">${extras.map((c, i) => `<div class="row">
      <div class="ic" style="--c:${c.c}">${esc(c.e)}</div><div class="info"><div class="t">${esc(c.nome)}</div></div>
      <button class="btn danger t-r" style="flex:0;padding:8px 12px" data-del-cat="${i}">Remover</button></div>`).join('')}</div>`
      : '<div class="aviso" style="margin-top:4px">Você ainda não criou categorias. As padrão são: ' + C.listaCategorias().join(', ') + '.</div>'}
    <form id="f">
      <div class="lbl-f" style="margin-top:22px;color:var(--text)">Nova categoria</div>
      <div class="linha">
        <div style="flex:0 0 76px"><label>Ícone</label><input name="e" maxlength="4" value="🏷️" class="t-st" style="text-align:center"></div>
        <div><label>Nome</label><input name="nome" required maxlength="24" placeholder="Ex.: Pets, Filhos, Beleza"></div>
      </div>
      <label>Cor</label>
      <div class="cores">${C.CORES.map((k, i) => `<label style="background:${k}"><input type="radio" name="c" value="${k}" ${i === 2 ? 'checked' : ''}></label>`).join('')}</div>
      <div class="acoes"><button class="btn primary">Adicionar</button></div>
    </form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const nome = f.get('nome').trim();
    if (C.listaCategorias().some((k) => k.toLowerCase() === nome.toLowerCase())) { toast('Essa categoria já existe'); return; }
    salvarPrefs({ categorias: [...extras, { nome, e: f.get('e').trim() || '🏷️', c: f.get('c') || C.CORES[2] }] });
    toast(`Categoria "${nome}" criada`);
    setTimeout(configCategorias, 150);
  });
  $$('#modal-corpo [data-del-cat]').forEach((b) => b.addEventListener('click', () => {
    salvarPrefs({ categorias: extras.filter((_, i) => i !== Number(b.dataset.delCat)) });
    toast('Categoria removida. Lançamentos antigos continuam com o nome.');
    setTimeout(configCategorias, 150);
  }));
}

// ----- Bloqueio -----
let pinDigitado = '';
let escondidoEm = null;

function desenharPin() {
  const n = L.config()?.pinLen || 4;
  $('#pin-dots').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < pinDigitado.length ? 'on' : ''}"></i>`).join('');
}
const bioOk = (c) => L.bioValida(c, location.hostname);
let esperaTimer = null;
// Mostra quanto falta quando errou o PIN demais; devolve true enquanto estiver esperando.
function mostrarEspera() {
  clearTimeout(esperaTimer);
  const falta = L.tentativas().ate - Date.now();
  if (falta <= 0) return false;
  const s = Math.ceil(falta / 1000);
  $('#lock-msg').textContent = `Muitas tentativas. Tente de novo em ${s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`}${bioOk(L.config()) ? ' ou use a biometria' : ''}`;
  esperaTimer = setTimeout(() => { if (!mostrarEspera() && document.body.classList.contains('travado')) msgTrava(); }, Math.min(falta, 1000));
  return true;
}
function msgTrava() {
  const c = L.config();
  $('#lock-msg').textContent = bioOk(c) ? 'Use a biometria ou digite seu PIN'
    : c.credId ? 'Digite seu PIN (reative a biometria no Perfil)' : 'Digite seu PIN';
}
function travar() {
  const c = L.config(); if (!c) return;
  const ja = document.body.classList.contains('travado');
  pinDigitado = ''; desenharPin();
  if (!mostrarEspera()) msgTrava();
  $('#pin-bio').style.visibility = bioOk(c) ? 'visible' : 'hidden';
  document.body.classList.add('travado');
  $('#lock').classList.remove('hidden');
  fecharModal();
  // Com o app em segundo plano o navegador recusa a biometria: tenta quando ele volta.
  if (bioOk(c) && !document.hidden && !ja) tentarBio(true);
}
function destravar() {
  clearTimeout(esperaTimer);
  document.body.classList.remove('travado');
  $('#lock').classList.add('hidden');
  pinDigitado = '';
}
// Alguns celulares mandam o app para segundo plano enquanto pedem a digital: não travar de novo por isso.
let bioEmCurso = false;
async function tentarBio(auto) {
  if (bioEmCurso) return;
  bioEmCurso = true;
  try { if (await L.verificarBio()) destravar(); } catch (e) { if (!auto) $('#lock-msg').textContent = 'Biometria não confirmada. Use o PIN.'; }
  setTimeout(() => { bioEmCurso = false; }, 800);
}
async function teclaPin(k) {
  const c = L.config(); if (!c) return;
  if (k === 'bio') { tentarBio(false); return; }
  if (k === 'del') { pinDigitado = pinDigitado.slice(0, -1); desenharPin(); return; }
  if (mostrarEspera()) { pinDigitado = ''; desenharPin(); return; }
  if (pinDigitado.length >= c.pinLen) return;
  pinDigitado += k; desenharPin();
  if (pinDigitado.length < c.pinLen) return;
  if (await L.conferePin(pinDigitado)) { destravar(); return; }
  const d = $('#pin-dots'); d.classList.remove('erro'); void d.offsetWidth; d.classList.add('erro');
  if (!mostrarEspera()) { const n = L.tentativas().n; $('#lock-msg').textContent = n >= 3 ? `PIN incorreto · ${5 - n} ${5 - n === 1 ? 'tentativa' : 'tentativas'} antes de esperar` : 'PIN incorreto'; }
  pinDigitado = ''; setTimeout(desenharPin, 400);
}

function formNovoPin(titulo, aoSalvar) {
  abrirModal(titulo, `<form id="f">
    <label>Novo PIN (4 a 6 números)</label><input name="p1" class="pin-in" type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" required autocomplete="off">
    <label>Repita o PIN</label><input name="p2" class="pin-in" type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" required autocomplete="off">
    <label class="chk-l hidden" id="l-bio"><input type="checkbox" name="bio" checked> Desbloquear também com biometria (digital / Face ID)</label>
    <div class="aviso">O bloqueio vale só para este aparelho. Se esquecer o PIN, basta sair e entrar de novo com o Google.</div>
    <div class="acoes"><button class="btn primary">Ativar</button></div></form>`);
  L.bioDisponivel().then((ok) => { if (ok) $('#l-bio')?.classList.remove('hidden'); else { const cb = $('#f [name=bio]'); if (cb) cb.checked = false; } });
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const p1 = f.get('p1'); const p2 = f.get('p2');
    if (!/^\d{4,6}$/.test(p1)) { toast('Use de 4 a 6 números'); return; }
    if (p1 !== p2) { toast('Os PINs não conferem'); return; }
    const cfg = { ...(await L.criarPin(p1)), minutos: L.config()?.minutos ?? 1 };
    if (f.get('bio') === 'on') {
      try { Object.assign(cfg, await L.criarBio(usuario.email || usuario.displayName)); } catch (e) { toast('Biometria não ativada; ficou só o PIN'); }
    }
    aoSalvar(cfg);
  });
}

function configBloqueio() {
  const c = L.config();
  if (!c) {
    formNovoPin('Ativar bloqueio', (cfg) => { L.salvar(cfg); fecharModal(); render(); toast(cfg.credId ? '🔒 Bloqueio com PIN e biometria ativado' : '🔒 Bloqueio com PIN ativado'); });
    return;
  }
  abrirModal('Bloqueio do app', `<form id="f">
    <div class="aviso" style="margin-top:4px">Ativo neste aparelho: <b>${bioOk(c) ? 'PIN + biometria' : 'PIN'}</b>. Confirme seu PIN atual para alterar.</div>
    <label>PIN atual</label><input name="pin" class="pin-in" type="password" inputmode="numeric" maxlength="6" required autocomplete="off">
    <div class="acoes" style="flex-direction:column">
      <button type="button" class="btn" data-op="trocar">Trocar PIN</button>
      <button type="button" class="btn" data-op="bio">${bioOk(c) ? 'Remover biometria' : 'Ativar biometria'}</button>
      <button type="button" class="btn danger" data-op="off">Desligar bloqueio</button>
    </div></form>`);
  $$('#modal-corpo [data-op]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await L.conferePin($('#f [name=pin]').value))) { erroCampo($('#f [name=pin]'), L.tentativas().ate > Date.now() ? 'Muitas tentativas. Espere um pouco.' : 'PIN incorreto'); return; }
    const op = b.dataset.op;
    if (op === 'off') { L.salvar(null); fecharModal(); render(); toast('Bloqueio desligado'); }
    if (op === 'trocar') formNovoPin('Trocar PIN', (cfg) => { L.salvar(cfg); fecharModal(); render(); toast('PIN alterado'); });
    if (op === 'bio') {
      const novo = { ...c };
      if (bioOk(c)) { delete novo.credId; delete novo.rpId; }
      else {
        if (!(await L.bioDisponivel())) { toast('Este aparelho não tem biometria disponível'); return; }
        try { Object.assign(novo, await L.criarBio(usuario.email || usuario.displayName)); } catch (e) { toast('Biometria não ativada'); return; }
      }
      L.salvar(novo); fecharModal(); render(); toast(novo.credId ? 'Biometria ativada' : 'Biometria removida');
    }
  }));
}

function configTempo() {
  const c = L.config(); if (!c) return;
  const ops = [[0, 'Na hora'], [1, '1 min'], [5, '5 min'], [15, '15 min'], [30, '30 min']];
  abrirModal('Bloquear o app', `<form id="f">
    <label>Pedir PIN/biometria depois que o app ficar em segundo plano por</label>
    <div class="seg">${ops.map(([v, t]) => `<label><input type="radio" name="m" value="${v}" ${(c.minutos ?? 1) === v ? 'checked' : ''}>${t}</label>`).join('')}</div>
    <div class="acoes"><button class="btn primary">Salvar</button></div></form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    L.salvar({ ...c, minutos: Number(new FormData(ev.target).get('m')) });
    fecharModal(); render(); toast('Salvo');
  });
}

// ----- Dados -----
function baixar(nome, conteudo, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// A planilha do Excel fica em planilha.js e só é carregada quando o usuário pede.
let gerandoPlanilha = false;
async function exportarPlanilha() {
  if (gerandoPlanilha) return;
  gerandoPlanilha = true;
  toast('Gerando planilha…');
  try {
    const X = await import('./planilha.js?v=5.31.1');
    const { blob, lancamentos } = await X.gerarPlanilha({ D, ym, nomeCarteira: (id) => (CX.ehCaixinha(id) ? nomeConta(id) : carteira(id)?.nome || ''), usuario: prefs().apelido || (usuario.displayName || '').split(' ')[0] });
    baixar(`financas-${ym}.xlsx`, blob, blob.type);
    toast(`Planilha de ${C.rotuloMes(ym).toLowerCase()} pronta · ${plural(lancamentos, 'lançamento', 'lançamentos')}`);
  } catch (e) {
    console.error(e);
    toast(e.message || 'Não foi possível gerar a planilha');
  } finally { gerandoPlanilha = false; }
}

async function exportar() {
  const dados = await store.exportarTudo();
  baixar(`financas-backup-${C.hojeISO()}.json`, JSON.stringify(dados, null, 2), 'application/json');
}

function importar() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    const arq = inp.files[0]; if (!arq) return;
    let dados;
    try { dados = JSON.parse(await arq.text()); } catch (e) { toast('Arquivo inválido'); return; }
    const itens = [];
    for (const col of COLECOES) {
      const v = dados[col];
      if (!v) continue;
      const pares = Array.isArray(v) ? v.map(({ id, ...r }) => [id, r]) : Object.entries(v);
      pares.forEach(([id, r]) => { if (id && r && typeof r === 'object') itens.push([col, id, r]); });
    }
    if (!itens.length) { toast('Nenhum dado encontrado no arquivo'); return; }
    abrirModal('Importar backup', `<div class="aviso" style="margin-top:4px">Encontrei <b>${itens.length}</b> registros em <b>${esc(arq.name)}</b>. Itens que já existem com o mesmo identificador serão substituídos; o resto fica como está.</div>
      <div class="acoes"><button class="btn" data-x>Cancelar</button><button class="btn primary" data-ok>Importar</button></div>`);
    $('#modal-corpo [data-x]').onclick = fecharModal;
    $('#modal-corpo [data-ok]').onclick = () => {
      itens.forEach(([col, id, r]) => store.definir(col, id, r));
      fecharModal(); toast(`${itens.length} registros importados`);
    };
  };
  inp.click();
}

function confirmarDigitando(titulo, aviso, palavra, botao, acao) {
  abrirModal(titulo, `<form id="f">
    <div class="aviso" style="margin-top:4px">${aviso}</div>
    <button type="button" class="btn big" data-a="exportar">💾 Baixar backup antes</button>
    <label>Para confirmar, digite <b>${palavra}</b></label><input name="w" autocomplete="off" autocapitalize="characters">
    <div class="acoes"><button class="btn danger">${botao}</button></div></form>`);
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (new FormData(ev.target).get('w').trim().toUpperCase() !== palavra) { toast(`Digite ${palavra} para confirmar`); return; }
    const b = ev.target.querySelector('.btn.danger'); b.disabled = true; b.textContent = 'Aguarde…';
    try { await acao(); } catch (e) { b.disabled = false; b.textContent = botao; toast('Não foi possível concluir: ' + (e.code || e.message)); }
  });
}

function apagarTudo() {
  confirmarDigitando('Apagar todos os dados', 'Isso apaga <b>todas</b> as contas, entradas, cartões, metas, orçamentos e preferências desta conta, em todos os aparelhos. <b>Não dá para desfazer.</b>', 'APAGAR', 'Apagar tudo', async () => {
    apagando = true;
    try { await store.apagarTudo(); } finally { apagando = false; }
    geradosNestaSessao.clear();
    fecharModal(); trocarTela('inicio'); toast('Todos os dados foram apagados');
  });
}

function excluirConta() {
  confirmarDigitando('Excluir conta', 'Isso apaga todos os seus dados e remove sua conta do app. Sua conta Google não é afetada. <b>Não dá para desfazer.</b> O Google pode pedir para você confirmar o login.', 'EXCLUIR', 'Excluir minha conta', async () => {
    apagando = true;
    try { await store.apagarTudo(); await store.excluirConta(); } finally { apagando = false; }
    L.salvar(null);
    fecharModal(); toast('Conta excluída');
  });
}

// ---------------- v2.6: fluxo, dívidas, boletos, financiamentos, importação ----------------
function datalistHistorico() {
  const vistos = new Set(); const ops = [];
  [...C.vis(D.compras), ...C.vis(D.contas)].sort((x, y) => (y.data || '').localeCompare(x.data || '')).forEach((x) => {
    const d = (x.descricao || '').replace(/\s*\(parcela.*$|\s*·\s*parcela.*$/i, '').trim();
    if (d && !vistos.has(d.toLowerCase()) && ops.length < 80) { vistos.add(d.toLowerCase()); ops.push(d); }
  });
  return `<datalist id="dl-hist">${ops.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>`;
}
// Ao escolher uma descrição já usada, repete categoria e cartão/conta da última vez.
function ligarSugestoes(form) {
  const campo = form.querySelector('[name=descricao]'); if (!campo) return;
  campo.addEventListener('change', () => {
    const d = campo.value.trim().toLowerCase(); if (!d) return;
    const ult = [...C.vis(D.compras), ...C.vis(D.contas)].filter((x) => (x.descricao || '').toLowerCase().startsWith(d)).sort((x, y) => (y.data || '').localeCompare(x.data || ''))[0];
    const cat = ult ? ult.categoria : P.categorizar(campo.value, []);
    if (cat && form.categoria) form.categoria.value = cat;
    if (ult && ult.carteiraId && form.carteiraId && [...form.carteiraId.options].some((o) => o.value === ult.carteiraId)) form.carteiraId.value = ult.carteiraId;
    if (ult && form.valor && !form.valor.value) form.valor.value = Number(ult.valor).toFixed(2).replace('.', ',');
    form.dispatchEvent(new Event('input', { bubbles: true }));
  });
}



function miniGrafico(serie, alto = 46) {
  const vs = serie.map((x) => x.s); const max = Math.max(0, ...vs); const min = Math.min(0, ...vs); const amp = max - min || 1;
  const W = 300; const pts = serie.map((x, i) => `${(i / (serie.length - 1)) * W},${alto - ((x.s - min) / amp) * alto}`).join(' ');
  const z = alto - ((0 - min) / amp) * alto;
  return `<svg viewBox="0 0 ${W} ${alto}" preserveAspectRatio="none" class="mini" style="width:100%;height:${alto}px;margin-top:8px;display:block">
    <line x1="0" x2="${W}" y1="${z}" y2="${z}" stroke="rgba(255,255,255,.18)" stroke-dasharray="3 3" stroke-width="1"/>
    <polyline points="${pts}" fill="none" stroke="${Math.min(...vs) < 0 ? 'var(--red)' : 'var(--text)'}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

// ----- Quantos meses eu aguento (v4.2) -----
// Cenário só da sessão (vaga e corte); o salário esperado fica nas preferências.
let fgVaga = null;
let fgCorte = 0;
let fgSel = null;
let fgExtra = 0;
let fgCarregado = false; // o plano salvo (prefs.folegoPlano) entra uma vez por sessão
let fgSalario = null; // rascunho do campo enquanto digita (salva ao sair do campo)
const fgMes = (m, longo) => (longo ? `${C.nomeMes(m).toLowerCase()} de ${m.slice(0, 4)}` : C.nomeMes(m, true).toLowerCase());
const fgSal = () => (fgSalario ?? (Number(prefs().salarioEsperado) || 0));
const fgCalc = (cen = {}) => F.folego(D, { comissoes: modCom(), salario: fgSal(), vaga: fgVaga, corte: fgCorte, extra: fgExtra, ...cen });
// Cabeçalho de todas as subtelas: botão de voltar redondo (seta em SVG centrada) + rótulo. Único componente de voltar.
const SETA_VOLTA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const subTopo = (rot, volta = 'planejar') => `<div class="sub-topo"><button class="ico-volta" data-a="ir" data-id="${volta}" aria-label="Voltar">${SETA_VOLTA}</button><span class="cap">${rot}</span></div>`;
const fgCap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const fgDura = (r) => (r.acaba === -1 ? `mais de ${F.HORIZONTE} meses` : r.acaba === 0 ? 'falta já neste mês' : plural(r.acaba, 'mês', 'meses'));

// Linha tocável na Hoje e card na Planejar: sempre o cenário real (sem vaga e sem corte).
function fgResumo() {
  const r = fgCalc({ vaga: null, corte: 0, extra: 0 });
  const quando = r.acaba === -1 ? `O saldo não fica negativo até ${fgMes(r.meses[F.HORIZONTE - 1].ym, true)}`
    : r.acaba === 0 ? `Faltam ${fmt(-r.meses[0].fim)} no fim de ${fgMes(r.meses[0].ym)}` : `Até ${fgMes(r.meses[r.acaba - 1].ym, true)}`;
  return { r, quando };
}
function fgLinhaHoje() {
  const { r, quando } = fgResumo();
  return `<button class="fg-linha" data-a="ir" data-id="folego"><span><small>Seu dinheiro dura</small><b class="${r.acaba === 0 ? 'neg' : ''}">${fgCap(fgDura(r))}</b><small>${quando}</small></span>${hjSeta}</button>`;
}

function telaFolego() {
  if (!fgCarregado) {
    fgCarregado = true;
    const pl = prefs().folegoPlano;
    if (pl) { fgVaga = pl.vaga ?? null; fgCorte = Number(pl.corte) || 0; fgExtra = Number(pl.extra) || 0; }
  }
  const r = fgCalc();
  const sal = fgSal();
  const chips = [['', 'sem vaga'], ...Array.from({ length: F.HORIZONTE }, (_, k) => [String(k), k === 0 ? 'já' : String(k)])];
  const maxCorte = Math.ceil(Math.max(r.diaADiaBase, 1000) / 100) * 100;
  return `${subTopo('Planejar · Fôlego')}
  <div id="fg-vivo">${fgVivoHTML(r)}</div>
  <section class="fg-ctl">
    <div class="cap">E se…</div>
    <div class="fg-c">
      <div class="fg-ch"><b>A vaga demorar</b><output id="fg-o-vaga">${fgVagaTxt(r)}</output></div>
      <small>A partir desse mês entra o salário e o seguro-desemprego para.</small>
      <div class="fg-chips" role="group" aria-label="Em quantos meses começa a vaga">${chips.map(([v, t]) => `<button data-a="fg-vaga" data-id="${v}" aria-pressed="${String(fgVaga ?? '') === v}" aria-label="${v === '' ? 'Sem vaga' : v === '0' ? 'Vaga já neste mês' : `Vaga em ${plural(Number(v), 'mês', 'meses')}`}">${t}</button>`).join('')}</div>
      <label class="fg-sal" ${fgVaga === null ? 'hidden' : ''}><span>Salário líquido</span><input id="fg-sal" inputmode="decimal" autocomplete="off" value="${sal ? sal.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}" placeholder="0,00"></label>
      <div class="fg-ef" id="fg-ef-vaga">${fgEfeito(r, 'vaga')}</div>
    </div>
    <div class="fg-c">
      <div class="fg-ch"><b>Eu gastar menos por mês</b><output id="fg-o-corte">${fmt(fgCorte)}</output></div>
      <small>Hoje o dia a dia fica em ${fmt(r.diaADiaBase)}/mês (média de 3 meses). Vale também cancelar uma assinatura.</small>
      <input type="range" id="fg-corte" min="0" max="${maxCorte}" step="50" value="${fgCorte}" aria-label="Quanto gastar a menos por mês">
      <div class="fg-ef" id="fg-ef-corte">${fgEfeito(r, 'corte')}</div>
    </div>
    <div class="fg-c">
      <div class="fg-ch"><b>Entrar um dinheiro extra</b><output id="fg-o-extra">${fmt(fgExtra)}</output></div>
      <small>Uma vez só, neste mês: um bico, uma venda, a restituição.</small>
      <input type="range" id="fg-extra" min="0" max="5000" step="250" value="${fgExtra}" aria-label="Dinheiro extra que entra uma vez">
      <div class="fg-ef" id="fg-ef-extra">${fgEfeito(r, 'extra')}</div>
    </div>
    <button class="btn primary big" data-a="fg-salvar">Salvar como meu plano</button>
    <p class="fg-salvo" id="fg-salvo">${fgSalvoTxt()}</p>
  </section>
  <section class="card g fg-expl">
    <h3>De onde vem a conta</h3>
    <p>Começa com o <b>saldo das carteiras hoje</b>. Cada mês soma as <b>entradas previstas</b> (o seguro-desemprego até a última parcela e o salário, se você marcar a vaga) e tira as <b>contas em aberto e fixas</b>, as <b>faturas</b> com as parcelas e assinaturas, e o <b>dia a dia</b> pela média dos 3 meses anteriores. Dívidas parceladas saem da conta quando a última parcela passa.</p>
  </section>`;
}

const fgSalvoTxt = () => {
  const pl = prefs().folegoPlano; if (!pl) return '';
  const p = [pl.vaga !== null && pl.vaga !== undefined ? `vaga em ${plural(pl.vaga, 'mês', 'meses')}` : 'sem vaga', pl.corte ? `${fmt(pl.corte)} a menos/mês` : '', pl.extra ? `${fmt(pl.extra)} extra` : ''].filter(Boolean);
  return `Seu plano salvo: ${p.join(' · ')}. Ele abre aqui da próxima vez.`;
};

function fgVagaTxt(r) {
  if (fgVaga === null) return 'sem vaga';
  return fgVaga === 0 ? `já em ${fgMes(r.meses[0].ym)}` : `${plural(fgVaga, 'mês', 'meses')} · ${fgMes(r.meses[fgVaga].ym)}`;
}

// "Sem isso: 3 meses. Com isso: 5 meses." Compara com o mesmo cenário sem aquele controle.
function fgEfeito(r, qual) {
  if (qual === 'vaga' && fgVaga === null) return '';
  if (qual === 'corte' && !fgCorte) return '';
  if (qual === 'extra' && !fgExtra) return '';
  if (qual === 'vaga' && !fgSal()) return '<span class="fraco">Informe o salário para ver o efeito.</span>';
  const sem = fgCalc(qual === 'vaga' ? { vaga: null } : qual === 'extra' ? { extra: 0 } : { corte: 0 });
  if (sem.acaba === r.acaba) {
    if (r.volta >= 0 && r.volta !== sem.volta) return `Ainda falta em ${fgMes(r.meses[r.acaba].ym)}, mas o saldo <b>volta ao positivo em ${fgMes(r.meses[r.volta].ym)}</b>${sem.volta >= 0 ? ` (sem isso, em ${fgMes(sem.meses[sem.volta].ym)})` : ''}.`;
    const k = F.HORIZONTE - 1;
    const d = C.r2(r.meses[k].fim - sem.meses[k].fim);
    return d > 0 ? `<span class="fraco">${r.acaba >= 0 ? 'Ainda falta no mesmo mês' : 'Já não faltava'}, mas em ${fgMes(r.meses[k].ym)} o saldo fica ${fmt(d)} maior.</span>` : '';
  }
  return `Sem isso: ${fgDura(sem)}. Com isso: <b>${fgDura(r)}</b>.`;
}

function fgVivoHTML(r) {
  const n = r.meses.length;
  const k0 = fgSel ?? (r.acaba >= 0 ? r.acaba : 0);
  // Número gigante (odômetro) + "meses, até o fim de <mês>"
  const val = r.acaba === -1 ? `${F.HORIZONTE}+` : String(r.acaba);
  const cls = r.acaba === 0 ? 'neg' : '';
  let sub = r.acaba === -1 ? `sem faltar até ${fgMes(r.meses[F.HORIZONTE - 1].ym, true)}` : r.acaba === 0 ? `<span class="neg">já falta em ${fgMes(r.meses[0].ym)}</span>` : `até o fim de ${fgMes(r.meses[r.acaba - 1].ym, true)}`;
  if (r.acaba >= 0 && r.volta >= 0) sub += `; volta ao positivo em ${fgMes(r.meses[r.volta].ym)}`;
  const aviso = r.seguroSemFim
    ? '<div class="aviso fg-aviso">O seguro-desemprego está cadastrado sem data de fim, então a conta supõe que ele não para. <button class="link" data-a="recorrencias">Encerrar na última parcela</button></div>' : '';
  // Régua: barras do saldo no fim de cada mês; o zero sobe quando há falta
  const H0 = 136;
  const mx = Math.max(1, ...r.meses.map((x) => x.fim));
  const mn = Math.min(0, ...r.meses.map((x) => x.fim));
  const z = H0 * (mn < 0 ? Math.min(0.45, -mn / (mx - mn)) : 0);
  const eP = (H0 - z) / mx; const eN = mn < 0 ? z / -mn : 0;
  const barras = r.meses.map((x, k) => {
    const h = x.fim >= 0 ? Math.max(2, x.fim * eP) : Math.max(2, -x.fim * eN);
    const rot = x.fim >= 0 ? (x.fim >= 1000 ? `${(x.fim / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(x.fim))) : 'falta';
    const bar = x.fim >= 0 ? `<i class="p cresce-y" style="--d:${k * 50}ms;bottom:${z.toFixed(1)}px;height:${h.toFixed(1)}px"></i><em style="bottom:${(z + h + 3).toFixed(1)}px">${ocultar ? '•' : rot}</em>` : `<i class="n cresce-y" style="--d:${k * 50}ms;bottom:${(z - h).toFixed(1)}px;height:${h.toFixed(1)}px"></i><em class="neg" style="bottom:${(z + 3).toFixed(1)}px">falta</em>`;
    return `<button class="fg-mes ${k === k0 ? 'sel' : ''}" data-a="fg-mes" data-id="${k}" aria-pressed="${k === k0}" aria-label="${fgMes(x.ym, true)}: saldo de ${fmt(x.fim)} no fim do mês">${bar}</button>`;
  }).join('');
  const rot = r.meses.map((x) => (x.ym.endsWith('-01') ? `<span class="ano ${x.fim < 0 ? 'neg' : ''}">jan<small>'${x.ym.slice(2, 4)}</small></span>` : `<span class="${x.fim < 0 ? 'neg' : ''}">${C.nomeMes(x.ym, true).slice(0, 3).toLowerCase()}</span>`)).join('');
  // Marcas acima das barras; quando ficam a menos de 3 meses uma da outra, a seguinte sobe um degrau.
  const marcas = [];
  if (r.acaba > 0) marcas.push([r.acaba, 'fim', 'acaba']);
  if (fgVaga !== null) marcas.push([fgVaga, 'vaga', 'vaga']);
  if (r.ultimoSeguro >= 0 && !r.seguroSemFim) marcas.push([r.ultimoSeguro, 'seg', 'último seguro']);
  const usados = [];
  const pinos = marcas.map(([k, c, t]) => {
    const nivel = usados.filter((u) => Math.abs(u - k) < 3).length; usados.push(k);
    const pos = k <= 1 ? `left:${((k / n) * 100).toFixed(2)}%;transform:none` : k >= n - 2 ? `right:${(((n - 1 - k) / n) * 100).toFixed(2)}%;left:auto;transform:none` : `left:${(((k + 0.5) / n) * 100).toFixed(2)}%`;
    return `<span class="fg-pin ${c}" style="${pos};bottom:${nivel * 16}px">${t}</span>`;
  });
  const altPinos = 30 + 16 * Math.max(0, ...pinos.map((_, i) => usados.slice(0, i).filter((u) => Math.abs(u - usados[i]) < 3).length));
  // Conta do mês escolhido
  const x = r.meses[k0];
  const lin = (t, v, sinal) => `<div><span>${sinal} ${t}</span><span>${fmt(v)}</span></div>`;
  const lista = (l) => l.map((e) => `<div class="fg-sub"><span>${esc(e.t)} · ${C.dataBR(e.d)}</span><span>${fmt(e.v)}</span></div>`).join('');
  const det = `<div class="fg-det">
    <div class="fg-dt">${fgMes(x.ym, true)}${fgSel === null ? ' · toque num mês para trocar' : ''}</div>
    <div><span>Saldo no começo${k0 === 0 ? ' (hoje)' : ''}</span><span>${fmt(x.ini)}</span></div>
    ${x.seguro ? lin('Seguro-desemprego', x.seguro, '+') : ''}
    ${x.salario ? lin('Salário', x.salario, '+') : ''}
    ${x.totalEntradas ? lin('Outras entradas', x.totalEntradas, '+') + lista(x.entradas) : ''}
    ${x.totalContas ? lin('Contas', x.totalContas, '−') + lista(x.contas) : ''}
    ${x.totalFaturas ? lin('Faturas', x.totalFaturas, '−') + lista(x.faturas) : ''}
    ${x.diaADia ? lin(`Dia a dia${k0 === 0 ? ' (resto do mês)' : ''}`, x.diaADia, '−') : ''}
    ${x.corte ? lin('Gastando menos', x.corte, '+') : ''}
    <div class="fg-tot"><span>Saldo no fim</span><span class="${x.fim < 0 ? 'neg' : ''}">${fmt(x.fim)}</span></div>
  </div>`;
  const b0 = fgCalc({ vaga: null, corte: 0, extra: 0 });
  const dif = F.mesesQueDura(r) - F.mesesQueDura(b0);
  const ajustes = fgVaga === null && !fgCorte && !fgExtra ? 'nenhum' : dif === 0 ? '±0' : `${dif > 0 ? '+' : '−'}${plural(Math.abs(dif), 'mês', 'meses')}`;
  return `<div class="fg-hero" aria-live="polite">
    <h1>Sem renda nova, seu dinheiro dura</h1>
    <div class="fg-dura"><span class="hero-val fg-n ${cls}" data-count="0" data-texto="${val}" data-odo="fg-meses">${val}</span><span class="fg-suf">${val === '1' ? 'mês' : 'meses'}<small>${sub}</small></span></div>
  </div>
  ${aviso}
  <section class="fg-card">
    <div class="fg-regua">
      <div class="fg-pinos" style="height:${altPinos}px">${pinos.join('')}</div>
      <div class="fg-barras" style="grid-template-columns:repeat(${n},1fr)" role="group" aria-label="Saldo no fim de cada mês">${barras}<span class="fg-zero" style="bottom:${z.toFixed(1)}px"></span></div>
      <div class="fg-rot" style="grid-template-columns:repeat(${n},1fr)">${rot}</div>
    </div>
  </section>
  <div class="fg-tres">
    <div class="mini-card"><b>${fmt(r.saldo0).replace(',00', '')}</b><span>guardado hoje</span></div>
    <div class="mini-card"><b>${r.ultimoSeguro >= 0 && !r.seguroSemFim ? fgMes(r.meses[r.ultimoSeguro].ym) : '—'}</b><span>última parcela do seguro</span></div>
    <div class="mini-card"><b class="${dif > 0 ? 'pos' : dif < 0 ? 'neg' : ''}">${ajustes}</b><span>com os ajustes</span></div>
  </div>
  <section class="card g fg-detcard">${det}</section>`;
}

// Atualiza só a parte de cima e os textos dos controles, para não perder o arrasto do controle nem o foco do campo.
function fgAtualizar() {
  const v = $('#fg-vivo'); if (!v) return;
  const r = fgCalc();
  v.innerHTML = fgVivoHTML(r);
  animarHero();
  $('#fg-o-vaga').textContent = fgVagaTxt(r);
  $('#fg-o-corte').textContent = fmt(fgCorte);
  $('#fg-o-extra').textContent = fmt(fgExtra);
  $('#fg-ef-extra').innerHTML = fgEfeito(r, 'extra');
  $('#fg-ef-vaga').innerHTML = fgEfeito(r, 'vaga');
  $('#fg-ef-corte').innerHTML = fgEfeito(r, 'corte');
  $$('[data-a="fg-vaga"]').forEach((b) => b.setAttribute('aria-pressed', String(String(fgVaga ?? '') === b.dataset.id)));
  const s = $('.fg-sal'); if (s) s.hidden = fgVaga === null;
}

function telaFluxo() {
  const p = P.projecao(D, 60, { comissoes: modCom() });
  const ent = p.ev.filter((e) => e.v > 0).reduce((t, e) => t + e.v, 0); const sai = p.ev.filter((e) => e.v < 0).reduce((t, e) => t - e.v, 0);
  return `${subTopo('Planejar · Fluxo')}
  <div class="card g">
    <div class="lbl">Fluxo de caixa · próximos 60 dias</div>
    <div class="stats" style="margin-top:8px">
      <div><div class="lbl">Saldo hoje</div><div class="val ${p.saldo0 < 0 ? 'neg' : ''}">${fmt(p.saldo0)}</div></div>
      <div><div class="lbl">Entradas</div><div class="val pos">${fmt(ent)}</div></div>
      <div><div class="lbl">Saídas</div><div class="val warn">${fmt(sai)}</div></div>
    </div>
    ${miniGrafico(p.serie, 120)}
    <div class="barra-lbl"><span>hoje</span><span>+30 dias</span><span>+60 dias</span></div>
    <div class="aviso">${p.min.s < 0 ? `⚠️ <b>Vai faltar dinheiro:</b> o saldo chega a ${fmt(p.min.s)} em ${C.dataBR(p.min.d)}. Antecipe uma entrada, negocie um vencimento ou corte gastos antes dessa data.` : `✅ O saldo não fica negativo nos próximos 60 dias. Menor ponto: ${fmt(p.min.s)} em ${C.dataBR(p.min.d)}.`}
      <br>💸 Pode gastar <b>${fmt(p.podeGastar)}/dia</b>${p.prox ? ` até a próxima entrada (${C.dataBR(p.prox.d)}: ${esc(p.prox.t)})` : ' nos próximos 30 dias'}.</div>
  </div>
  <div class="sec"><div class="sec-h"><h3>Próximos lançamentos</h3></div>
    ${p.ev.length ? `<div class="list g">${p.ev.slice(0, 40).map((e) => `<div class="row">
      <div class="ic" style="--c:${e.v > 0 ? '#4ade80' : e.k === 'fatura' ? '#a78bfa' : e.k === 'vencida' ? '#fb7185' : '#fbbf24'}">${e.v > 0 ? '💰' : e.k === 'fatura' ? '💳' : e.k === 'vencida' ? '⚠️' : '🧾'}</div>
      <div class="info"><div class="t">${esc(e.t)}</div><div class="m">${C.dataBR(e.d)}${e.k === 'vencida' ? ' · vencida (contada para hoje)' : ''} · saldo depois: <span class="${e.saldo < 0 ? 'neg' : ''}">${fmt(e.saldo)}</span></div></div>
      <div class="v ${e.v > 0 ? 'pos' : ''}">${e.v > 0 ? '+' : '−'} ${fmt(Math.abs(e.v))}</div></div>`).join('')}</div>` : '<div class="vazio g">Nada previsto para os próximos 60 dias.</div>'}
  </div>
  <p class="rodape">A previsão usa o saldo das suas contas, contas a pagar, entradas, contas fixas, faturas (com assinaturas) e comissões. Mantenha os saldos conferidos para ela ficar precisa.</p>`;
}

const DICAS_DIV = {
  'Fatura em atraso': 'Os juros da fatura atrasada (rotativo) são os mais caros. Peça ao banco o parcelamento da fatura: costuma ter juro bem menor, e por lei esses juros não passam de 100% da dívida.',
  'Cheque especial': 'Cheque especial cobra até 8% ao mês. Se não der para cobrir logo, troque por um empréstimo pessoal ou consignado com taxa menor e use o dinheiro para zerar a conta.',
  acordo: 'Acordo em dia não gera juro novo. Coloque as parcelas no débito automático ou num lembrete, e não use o cartão renegociado enquanto o acordo durar.',
  'Conta vencida': 'Conta vencida tem multa de até 2% e juros de cerca de 1% ao mês. Pague antes das que têm corte de serviço ou negativação.',
};
const dicaDe = (d) => DICAS_DIV[d.tipo.startsWith('Parcelado') ? 'acordo' : d.tipo] || '';

// "Seu plano, passo a passo": a ordem prática para sair das dívidas, com os números de hoje.
function guiaDividas(ds, sim, aporte, minimo) {
  const r = C.resumoMes(D, C.ymAtual());
  const saldo = C.saldoTotal(D);
  const rot = ds.filter((d) => !d.parcela).sort((a, b) => b.taxa - a.taxa);
  const par = ds.filter((d) => d.parcela > 0);
  const parcelasMes = C.r2(par.reduce((t, d) => t + Math.min(d.parcela, d.saldo), 0));
  const ultimo = par.reduce((m, d) => Math.max(m, d.restantes || 0), 0);
  const passos = [];
  passos.push(saldo >= r.aPagar
    ? { t: 'Garanta as contas do mês', d: `Faltam ${fmt(r.aPagar)} em contas de ${C.nomeMes(C.ymAtual()).toLowerCase()} e você tem ${fmt(saldo)} nas contas. Pague-as primeiro: atrasar uma conta gera multa e juros novos.` }
    : { t: 'Garanta as contas do mês', d: `Faltam ${fmt(r.aPagar)} em contas de ${C.nomeMes(C.ymAtual()).toLowerCase()}, mas o saldo é ${fmt(saldo)}. Priorize as que têm multa maior ou cortam serviço (luz, internet, financiamento) e veja o que dá para adiar sem juros.` });
  if (rot.length) {
    const d = rot[0]; const j = C.r2((d.saldo * d.taxa) / 100);
    passos.push({ t: `Ataque o juro mais caro: ${d.nome}`, d: `${fmt(d.saldo)} a ≈${String(d.taxa).replace('.', ',')}% ao mês custam cerca de ${fmt(j)} por mês só de juros. Todo real extra vai para cá primeiro${rot.length > 1 ? `; depois, ${rot.slice(1).map((x) => esc(x.nome)).join(', ')}` : ''}.` });
  }
  if (par.length) passos.push({ t: 'Mantenha os acordos em dia', d: `${plural(par.length, 'acordo soma', 'acordos somam')} ${fmt(parcelasMes)} por mês, sem juros novos se pagos no vencimento${ultimo ? `; o último termina em ${C.rotuloMes(C.somarMes(C.ymAtual(), ultimo)).toLowerCase()}` : ''}. Atrasar uma parcela pode cancelar o acordo e trazer a dívida cheia de volta.` });
  passos.push(sim.viavel
    ? { t: 'Siga o plano', d: `Separando ${fmt(aporte)} por mês, você fica livre das dívidas em ${plural(sim.meses, 'mês', 'meses')} (${C.rotuloMes(C.somarMes(C.ymAtual(), sim.meses)).toLowerCase()}), pagando ${fmt(sim.juros)} de juros até lá.` }
    : { t: 'Ajuste o valor mensal', d: `Com ${fmt(aporte)} por mês a dívida cresce. O mês mais pesado exige ${fmt(minimo)}: aumente o valor no simulador ou negocie a fatura atrasada (rotativo) com o banco.` });
  const mesDe = (n) => C.rotuloMes(C.somarMes(C.ymAtual(), n));
  const nomeDe = (id) => esc(ds.find((d) => d.id === id)?.nome || id);
  // Comparação das estratégias com o mesmo valor mensal, e o cenário de pagar só o mínimo.
  const cenarios = [
    ['Juro mais caro primeiro', 'método avalanche', P.simular(ds, aporte, 'avalanche'), aporte],
    ['Menor dívida primeiro', 'método bola de neve', P.simular(ds, aporte, 'bola'), aporte],
    ['Só o mínimo', `${fmt(minimo)} por mês`, P.simular(ds, minimo, prefs().planoEstrategia || 'avalanche'), minimo],
  ];
  const cmp = cenarios.map(([n, d, s]) => `<div class="row"><div class="info"><div class="t">${n}</div><div class="m">${d}</div></div>
    <div class="v" style="text-align:right">${s.viavel ? `${plural(s.meses, 'mês', 'meses')}<div class="m">${fmt(s.juros)} de juros</div>` : '<span class="neg">não fecha</span>'}</div></div>`).join('');
  const linhas = (sim.linhas || []).slice(0, 24).map((l) => {
    const itens = Object.entries(l.pg).filter(([, v]) => Math.abs(v) > 0.005);
    const total = C.r2(itens.reduce((t, [, v]) => t + v, 0));
    return `<div class="mes-plano"><div class="mp-h"><b>${mesDe(l.mes)}</b><span>${fmt(total)}</span></div>
      ${itens.map(([id, v]) => `<div class="mp-l"><span>${nomeDe(id)}${l.quitadas.includes(id) ? ' <b class="pos">quitada</b>' : ''}</span><span>${fmt(v)}</span></div>`).join('')}
      ${l.juros > 0 ? `<div class="mp-l m"><span>Juros do mês</span><span>${fmt(l.juros)}</span></div>` : ''}</div>`;
  }).join('');
  // "E se...": quanto muda o prazo e os juros com um esforço extra.
  const est = prefs().planoEstrategia || 'avalanche';
  const eSe = [['Separar R$ 200 a mais por mês', P.simular(ds, aporte + 200, est)], ['Antecipar R$ 500 no 1º mês', P.simular(ds, aporte, est, 500)]]
    .filter(([, s]) => s.viavel && sim.viavel)
    .map(([t, s]) => {
      const dm = sim.meses - s.meses; const dj = C.r2(sim.juros - s.juros);
      return `<div class="row"><div class="info"><div class="t">${t}</div><div class="m">${dm > 0 ? `${plural(dm, 'mês', 'meses')} antes` : 'mesmo prazo'} · ${dj > 0 ? `${fmt(dj)} a menos de juros` : 'juros quase iguais'}</div></div></div>`;
    }).join('');
  // Dicas só para os tipos de dívida que existem.
  const tipos = new Set(ds.map((d) => (d.tipo.startsWith('Parcelado') ? 'acordo' : d.tipo)));
  const dicas = Object.keys(DICAS_DIV).filter((k) => tipos.has(k)).map((k) => `<div class="row"><div class="info"><div class="m">${DICAS_DIV[k]}</div></div></div>`).join('');
  const extras = `${eSe ? `<div class="sec"><div class="sec-h"><h3>E se…</h3></div><div class="list g guia">${eSe}</div></div>` : ''}
  ${dicas ? `<div class="sec"><div class="sec-h"><h3>Dicas para as suas dívidas</h3></div><div class="list g guia">${dicas}</div></div>` : ''}`;
  return `<div class="sec"><div class="sec-h"><h3>Seu plano, passo a passo</h3></div>
    <div class="list g guia">${passos.map((p, i) => `<div class="row"><div class="ic" style="--c:#bed0f6">${i + 1}</div><div class="info"><div class="t">${esc(p.t)}</div><div class="m">${p.d}</div></div></div>`).join('')}</div></div>
  <div class="sec"><div class="sec-h"><h3>Comparar estratégias</h3></div><div class="list g guia">${cmp}</div>
    <p class="vazio-txt" style="margin-top:8px">Mesmo valor mensal nas duas primeiras. Os juros da fatura atrasada (rotativo) param de crescer quando os juros chegam a 100% da dívida, como manda a lei.</p></div>
  ${extras}
  ${linhas ? `<div class="sec"><details class="dicas plano-mes"><summary>Mês a mês: quanto pagar em cada dívida</summary>${linhas}</details></div>` : ''}`;
}

// ---------------- Dívidas interativas (v4.3) ----------------
// Barra empilhada que encolhe mês a mês (uma cor por dívida), extra mensal com a nova data e a economia, e comemoração.
let dvExtra = 0;
let dvModo = null;   // aba de estratégia: null = a salva (avalanche/bola); 'minimo' só para ver
let dvAberta = null; // dívida aberta na lista
let dvQuandoAnt = '';
const DV_MODOS = [['avalanche', 'Juro maior', 'Paga primeiro o juro mais caro (método avalanche). É o que economiza mais.'], ['bola', 'Menor dívida', 'Paga primeiro a menor dívida (método bola de neve). Vitórias rápidas que motivam.'], ['minimo', 'Só mínimo', 'Só as parcelas e o mínimo de cada mês: o custo de não acelerar.']];
let dvSel = null;
let dvTocando = null;
const dvReduz = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const dvMes = (n, longo) => fgMes(C.somarMes(C.ymAtual(), n), longo);
const dvCtx = () => {
  const ds = P.listaDividas(D);
  const p = prefs();
  const est = p.planoEstrategia || 'avalanche';
  const aporte = Number(p.planoValor) || Math.ceil((P.simular(ds, 0, est).minimo * 1.3) / 50) * 50;
  return { ds, aporte, est, ef: V.efeitoExtra(ds, aporte, dvExtra, est), cores: V.coresDe(ds) };
};

// Esqueleto do bloco; as alturas e os textos vêm de dvAtualizar(), chamado logo depois do render.
function dvBlocoHTML(ds, aporte, est) {
  const ef = V.efeitoExtra(ds, aporte, dvExtra, est);
  const cores = V.coresDe(ds);
  const cols = V.colunas(ds, ef.base, ef.com);
  const n = cols.length;
  const barras = cols.map((c) => `<button class="dv-col" data-a="dv-mes" data-id="${c.k}">
      <span class="dv-fant"></span>${ds.map((d) => `<span class="dv-seg" data-d="${esc(d.id)}" style="background:${cores[d.id]}"></span>`).join('')}
      <svg class="dv-ok" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>`).join('');
  const rot = cols.map((c) => { const m = C.somarMes(C.ymAtual(), c.k); return `<span class="${c.k === 0 || m.endsWith('-01') ? 'ano' : ''}">${c.k === 0 ? 'hoje' : C.nomeMes(m, true).slice(0, 3).toLowerCase()}</span>`; }).join('');
  const maxExtra = Math.max(1000, Math.ceil(aporte / 100) * 100);
  return `<section class="card g dv-card" data-topo="${Math.max(1, cols[0].total)}">
    <h3>Como a dívida encolhe</h3>
    <div class="fg-s">Uma cor por dívida; cada barra é o que falta no fim do mês. Toque num mês para ver o detalhe.</div>
    <div class="dv-graf">
      <div class="dv-pinos" id="dv-pinos"></div>
      <div class="dv-barras" style="grid-template-columns:repeat(${n},1fr)" role="group" aria-label="O que falta das dívidas mês a mês">${barras}</div>
      <div class="fg-rot dv-rot" style="grid-template-columns:repeat(${n},1fr)">${rot}</div>
      ${ef.base.meses + 1 > n ? `<div class="fg-s" style="margin-top:6px">Mostrando os primeiros ${n - 1} meses de ${ef.base.meses}.</div>` : ''}
    </div>
    <div class="dv-leg" id="dv-leg"><i></i>sem o extra</div>
    <div class="fg-det dv-det" id="dv-det"></div>
    <button class="dv-play" data-a="dv-tocar" id="dv-play"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg><span>Ver mês a mês</span></button>
  </section>
  <section class="card g fg-ctl dv-ctl">
    <div class="fg-c">
      <div class="fg-ch"><b>Extra por mês</b><output id="dv-o-extra"></output></div>
      <small>Além dos ${fmt(aporte)} que você separa hoje. Vai primeiro para ${est === 'avalanche' ? 'o juro mais caro' : 'a menor dívida'}.</small>
      <input type="range" id="dv-extra" min="0" max="${maxExtra}" step="50" value="${dvExtra}" aria-label="Quanto separar a mais por mês para as dívidas">
      <div class="fg-chips" role="group" aria-label="Valores rápidos">${[0, 100, 200, 300, 500].map((v) => `<button data-a="dv-extra" data-id="${v}" aria-pressed="${v === dvExtra}">${v ? '+' + v : 'nada'}</button>`).join('')}</div>
      <div class="dv-ef" id="dv-ef"></div>
      <button class="dv-usar" data-a="dv-usar" id="dv-usar" hidden></button>
    </div>
  </section>`;
}

// Atualiza o gráfico no lugar (as barras animam a altura) e reescreve os textos.
function dvAtualizar() {
  const card = $('.dv-card'); if (!card) return;
  const x = dvCtx();
  const { ds, ef, cores } = x; const com = ef.com;
  if (!ds.length || !com.viavel) return;
  const cols = V.colunas(ds, ef.base, com);
  const escala = (170 - 6) / Number(card.dataset.topo || 1);
  const k0 = Math.min(dvSel ?? 0, cols.length - 1);
  $$('.dv-col').forEach((el, k) => {
    const c = cols[k]; if (!c) return;
    el.querySelectorAll('.dv-seg').forEach((sg) => { const v = c.saldos[sg.dataset.d] || 0; sg.style.height = `${v > 0.005 ? Math.max(3, v * escala).toFixed(1) : 0}px`; sg.classList.toggle('zero', v <= 0.005); });
    el.querySelector('.dv-fant').style.height = `${dvExtra ? (c.totalBase * escala).toFixed(1) : 0}px`;
    el.classList.toggle('livre', k > 0 && c.total < 0.01);
    el.classList.toggle('sel', k === k0);
    el.setAttribute('aria-pressed', String(k === k0));
    el.setAttribute('aria-label', `${k === 0 ? 'Hoje' : `Fim de ${dvMes(k, true)}`}: faltam ${fmt(c.total)}${c.quitadas.length ? `; quita ${c.quitadas.map((id) => ds.find((d) => d.id === id)?.nome).join(' e ')}` : ''}`);
  });
  $('#dv-leg').style.visibility = dvExtra ? 'visible' : 'hidden';
  // Hero
  const modo = dvModo || x.est;
  const minimo = P.simular(ds, 0, x.est).minimo;
  const simH = modo === 'minimo' ? P.simular(ds, minimo, x.est) : modo === x.est ? com : P.simular(ds, x.aporte + dvExtra, modo);
  const porMes = modo === 'minimo' ? minimo : x.aporte + dvExtra;
  const quando = simH.viavel ? `${C.nomeMes(C.somarMes(C.ymAtual(), simH.meses), true).toLowerCase()}/${C.somarMes(C.ymAtual(), simH.meses).slice(2, 4)}` : 'não fecha';
  const novo = quando !== dvQuandoAnt; dvQuandoAnt = quando;
  $('#dv-hero').innerHTML = `<div class="dv-topo" aria-live="polite"><span class="dv-lbl">Livre de dívidas em</span>
    <span class="dv-janela"><span class="dv-quando ${novo ? 'troca' : ''}">${quando}</span></span>
    <span class="dv-nums"><span><b>${fmt(porMes)}</b> por mês</span><span><b class="${modo === 'minimo' ? 'neg' : ''}">${fmt(simH.juros)}</b> em juros</span></span></div>`;
  // Marcas: onde cada dívida zera. Próximas umas das outras, empilham.
  const n = cols.length; const usados = []; const niveis = [];
  const pinos = ds.filter((d) => com.quitacao[d.id] && com.quitacao[d.id] < n).sort((a, b) => com.quitacao[a.id] - com.quitacao[b.id]).map((d) => {
    const k = com.quitacao[d.id]; const nivel = usados.filter((u) => Math.abs(u - k) < 2).length; usados.push(k); niveis.push(nivel);
    const pos = k >= n - 2 ? `right:${(((n - 1 - k) / n) * 100).toFixed(2)}%;left:auto;transform:none` : `left:${(((k + 0.5) / n) * 100).toFixed(2)}%`;
    return `<span class="dv-pin" style="${pos};bottom:${nivel * 15}px">${esc(V.curto(d.nome))}</span>`;
  });
  $('#dv-pinos').style.height = `${30 + 15 * Math.max(0, ...niveis)}px`;
  $('#dv-pinos').innerHTML = pinos.join('');
  // Detalhe do mês escolhido (no "hoje" funciona como legenda das cores)
  const c = cols[k0]; const ln = com.linhas[k0 - 1];
  const linhas = ds.map((d) => {
    const v = c.saldos[d.id] || 0; const zerou = c.quitadas.includes(d.id); const feita = v < 0.005 && !zerou;
    const pago = ln ? ln.pg[d.id] || 0 : 0;
    const m = k0 === 0 ? (d.parcela ? `${d.restantes || Math.ceil(d.saldo / d.parcela)}x de ${fmt(d.parcela)}` : `juros ≈${String(d.taxa).replace('.', ',')}% ao mês`) : pago ? `pagou ${fmt(pago)}` : 'quitada';
    return `<div class="dv-lin ${zerou ? 'zerou' : ''} ${feita ? 'feita' : ''}"><i style="background:${cores[d.id]}"></i>
      <span class="n">${esc(d.nome)}<small>${m}</small></span>
      <span class="v">${zerou ? 'quitada!' : feita ? '—' : fmt(v)}<small>${zerou || feita ? '' : `zera em ${dvMes(com.quitacao[d.id])}`}</small></span></div>`;
  }).join('');
  $('#dv-det').innerHTML = `<div class="fg-dt">${k0 === 0 ? 'Hoje' : `Fim de ${dvMes(k0, true)}`} · ${c.total < 0.01 ? 'livre!' : `faltam ${fmt(c.total)}`}</div>${linhas}
    ${ln && ln.juros > 0 ? `<div class="dv-lin"><i></i><span class="n">Juros do mês</span><span class="v">${fmt(ln.juros)}</span></div>` : ''}`;
  // Controle
  $('#dv-o-extra').textContent = `+${fmt(dvExtra)}/mês`;
  $$('[data-a="dv-extra"]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.id) === dvExtra)));
  const efEl = $('#dv-ef');
  efEl.classList.toggle('fraco', !dvExtra);
  efEl.innerHTML = !dvExtra
    ? `Hoje: livre em ${dvMes(ef.base.meses)}, com ${fmt(ef.base.juros)} de juros. Arraste para ver o que muda.`
    : `Livre em <b>${dvMes(com.meses)}</b> em vez de ${dvMes(ef.base.meses)}${ef.meses > 0 ? ` (<b>${plural(ef.meses, 'mês', 'meses')} antes</b>)` : ' (mesmo mês)'} · <b>${ef.juros >= 0.5 ? `${fmt(ef.juros)} a menos de juros` : 'juros quase iguais'}</b>.${ef.adiantadas.map((a) => `<br>${esc(ds.find((d) => d.id === a.id).nome)}: ${dvMes(a.de)} → <b>${dvMes(a.para)}</b>`).join('')}`;
  const usar = $('#dv-usar');
  usar.hidden = !dvExtra;
  usar.textContent = `Usar ${fmt(x.aporte + dvExtra)} por mês no plano`;
}

// Comemoração: aviso com o nome da dívida e confete nas cores dela (sem confete com movimento reduzido).
function dvFesta(titulo, sub, cores, origem, muito) {
  let f = $('#dv-festa');
  if (!f) {
    f = document.createElement('div'); f.id = 'dv-festa'; f.className = 'dv-festa'; f.setAttribute('role', 'status'); f.setAttribute('aria-live', 'polite');
    f.innerHTML = '<span class="dv-festa-ic"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span><b></b><small></small></span>';
    document.body.append(f);
  }
  f.querySelector('b').textContent = titulo; f.querySelector('small').textContent = sub;
  f.classList.add('on'); clearTimeout(dvFesta.t); dvFesta.t = setTimeout(() => f.classList.remove('on'), 2800);
  if (dvReduz() || !origem) return;
  const r = origem.getBoundingClientRect(); const x0 = r.left + r.width / 2; const y0 = r.top + r.height * 0.6;
  for (let i = 0; i < (muito ? 60 : 26); i++) {
    const p = document.createElement('i'); p.className = 'dv-confete'; p.style.background = cores[i % cores.length];
    p.style.left = `${x0}px`; p.style.top = `${y0}px`; document.body.append(p);
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.6; const vel = 140 + Math.random() * 160;
    const dx = Math.cos(ang) * vel; const dy = Math.sin(ang) * vel;
    p.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: 0.55 }, { transform: `translate(${dx * 1.3}px,${dy + 260}px) rotate(${Math.random() * 900}deg)`, opacity: 0 }],
      { duration: 1300 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => p.remove();
  }
}

// Comemora o mês k da simulação, se alguma dívida zera nele.
function dvFestejarMes(k) {
  const { ds, ef, cores } = dvCtx(); const ln = ef.com.linhas[k - 1];
  if (!ln || !ln.quitadas.length) return;
  const nomes = ln.quitadas.map((id) => ds.find((d) => d.id === id)?.nome || id);
  const restam = ds.filter((d) => (ln.saldos[d.id] || 0) > 0.005).length;
  dvFesta(`${nomes.join(' e ')} ${nomes.length > 1 ? 'quitadas' : 'quitada'}!`,
    `Em ${dvMes(k, true)}. ${restam ? (restam === 1 ? 'Falta 1 dívida.' : `Faltam ${restam} dívidas.`) : 'Você fica livre das dívidas.'}`,
    [...ln.quitadas.map((id) => cores[id]), '#bed0f6'], $(`.dv-col[data-id="${k}"]`), !restam);
}

function dvParar() { clearInterval(dvTocando); dvTocando = null; const b = $('#dv-play span'); if (b) b.textContent = 'Ver mês a mês'; }
function dvTocar() {
  if (dvTocando) { dvParar(); return; }
  const meses = Math.min(dvCtx().ef.com.meses, V.MAX_COLUNAS - 1);
  let k = 0; dvSel = 0; dvAtualizar();
  $('#dv-play span').textContent = 'Parar';
  dvTocando = setInterval(() => {
    if (!$('.dv-card')) { dvParar(); return; }
    k++; if (k > meses) { dvParar(); return; }
    dvSel = k; dvAtualizar(); dvFestejarMes(k);
  }, dvReduz() ? 1400 : 900);
}

// Quitação de verdade: uma dívida que estava na lista da última visita e sumiu ganha a comemoração, uma vez só.
function dvConferirQuitadas() {
  const ds = P.listaDividas(D);
  const vistas = prefs().dividasVistas;
  const { sumiram, agora } = V.quitadasDesde(ds, vistas);
  if (V.mesmaLista(agora, vistas)) return;
  salvarPrefs({ dividasVistas: agora });
  if (!sumiram.length) return;
  setTimeout(() => dvFesta(`${sumiram.map((d) => d.nome).join(' e ')} ${sumiram.length > 1 ? 'quitadas' : 'quitada'}!`,
    ds.length ? (ds.length === 1 ? 'Falta 1 dívida. Continue assim.' : `Faltam ${ds.length} dívidas. Continue assim.`) : 'Você está livre das dívidas!',
    ['#bed0f6', ...V.CORES], $('.dv-card') || $('#conteudo'), !ds.length), 400);
}

// Abas de estratégia com sublinhado que desliza; a lista na ordem de ataque abre a dica de cada dívida.
function dvAbasHTML(modo) {
  const i = DV_MODOS.findIndex(([k]) => k === modo);
  return `<div class="dv-abas" role="tablist" aria-label="Estratégia">${DV_MODOS.map(([k, t]) => `<button role="tab" data-a="dv-modo" data-id="${k}" aria-selected="${k === modo}">${t}</button>`).join('')}<span class="dv-sub" style="transform:translateX(${i * 100}%)" aria-hidden="true"></span></div>
    <p class="dv-explica" id="dv-explica">${DV_MODOS[i][2]}</p>`;
}

function dvListaHTML(ds, sim, modo) {
  const mx = Math.max(1, ...ds.map((d) => d.saldo));
  const ordem = [...sim.ordem, ...ds.map((d) => d.id).filter((id) => !sim.ordem.includes(id))];
  return `<div class="dv-lista">${ordem.map((id, i) => {
    const d = ds.find((x) => x.id === id); if (!d) return '';
    const ab = dvAberta === id; const q = sim.quitacao[id];
    const info = d.parcela ? `${d.restantes}x de ${fmt(d.parcela)}` : `${String(d.taxa).replace('.', ',')}% ao mês`;
    return `<button class="dv-item" data-a="dv-abrir" data-id="${esc(id)}" aria-expanded="${ab}">
      <span class="dv-i1"><span class="dv-n">${String(i + 1).padStart(2, '0')}</span><span class="dv-nome">${esc(d.nome)}</span><span class="dv-saldo">${fmt(d.saldo)}</span></span>
      <span class="dv-barra"><span class="cresce-x ${i === 0 && modo !== 'minimo' ? 'primeira' : ''}" style="--d:${250 + i * 80}ms;width:${((d.saldo / mx) * 100).toFixed(1)}%"></span></span>
      <span class="dv-i3"><span>${info}</span><span>${q ? `quita em <b>${C.nomeMes(C.somarMes(C.ymAtual(), q), true).toLowerCase()}/${C.somarMes(C.ymAtual(), q).slice(2, 4)}</b>` : ''}</span></span>
      ${ab ? `<span class="dv-dica">${esc(dicaDe(d) || 'Mantenha em dia e siga a ordem do plano.')}<span data-a="dv-ver-plano">Ver plano →</span></span>` : ''}
    </button>`;
  }).join('')}</div>`;
}

// Dica da IA no plano de dívidas: 1 frase sobre qual pagar primeiro, guardada em insights/div_{dia}.
let dvIaCarregando = false;
let dvIaFora = '';
function dvIaHTML(ds, aporte, estrategia) {
  if (prefs().iaDesligada || ds.length < 2) return '';
  const id = `div_${C.hojeISO()}`;
  const ins = D.insights.find((x) => x.id === id);
  if (!ins) {
    if (dvIaFora === C.hojeISO()) return '';
    if (!dvIaCarregando) dvIaPedir(id, ds, aporte, estrategia);
  }
  return `<section class="card g ia-card dv-ia"><div class="pl-h"><span class="cap">Dica do dia</span><span class="ia-tag">IA</span></div>
    <p class="ia-txt ${ins ? '' : 'ia-vazio'}">${ins ? esc(ins.texto) : 'Pensando…'}</p></section>`;
}
async function dvIaPedir(id, ds, aporte, estrategia) {
  dvIaCarregando = true;
  const totais = {
    valorMensalParaDividas: aporte, metodoEscolhido: estrategia === 'avalanche' ? 'maior juro primeiro' : 'menor dívida primeiro',
    dividas: ds.slice(0, 12).map((d) => ({ nome: String(d.nome).slice(0, 40), tipo: d.tipo, saldo: d.saldo, jurosAoMesPct: d.taxa, parcela: d.parcela, parcelasRestantes: d.restantes ?? null })),
  };
  try {
    const texto = await iaPedir('dividas', '', totais);
    await store.definir('insights', id, { texto, criadoEm: Date.now() });
  } catch (e) { console.warn('IA dívidas', e); dvIaFora = C.hojeISO(); }
  dvIaCarregando = false;
  if (tela === 'dividas') agendarRender();
}

function telaDividas() {
  const ds = P.listaDividas(D);
  const p = prefs();
  const estrategia = p.planoEstrategia || 'avalanche';
  const modo = dvModo || estrategia;
  const base = P.simular(ds, 0, estrategia);
  const aporte = Number(p.planoValor) || Math.ceil((base.minimo * 1.3) / 50) * 50;
  const sim = P.simular(ds, aporte, estrategia);
  const simL = modo === 'minimo' ? P.simular(ds, base.minimo, estrategia) : modo === estrategia ? sim : P.simular(ds, aporte, modo);
  const fins = D.recorrentes.filter((r) => r.financiamento);
  const jurosMes = ds.reduce((t, d) => t + (d.parcela ? 0 : (d.saldo * d.taxa) / 100), 0);
  return `${subTopo('Planejar · Dívidas')}
  ${ds.length ? `${sim.viavel ? '<div id="dv-hero"></div>' : `<div class="dv-topo"><span class="dv-lbl">Livre de dívidas em</span><span class="dv-janela"><span class="dv-quando neg">não fecha</span></span><span class="dv-nums"><span>${fmt(aporte)} por mês não cobre as parcelas e os juros. O mês mais pesado exige <b>${fmt(base.minimo)}</b>.</span></span></div>`}
  ${dvAbasHTML(modo)}
  ${dvListaHTML(ds, simL, modo)}
  ${jurosMes > 0 ? `<p class="dv-perde">Hoje você perde cerca de <b>${fmt(jurosMes)} por mês</b> só com juros das dívidas rotativas.</p>` : ''}
  ${dvIaHTML(ds, aporte, estrategia)}
  ${sim.viavel ? dvBlocoHTML(ds, aporte, estrategia) : ''}
  <div class="sec"><div class="sec-h"><h3>Quanto separo por mês</h3></div><div class="card g">
    <form id="f-plano">
      <label>Valor mensal para as dívidas</label>
      <input name="aporte" data-plano inputmode="decimal" value="${String(aporte).replace('.', ',')}" class="dv-aporte">
      <input type="hidden" name="estrategia" value="${estrategia}">
    </form>
    <div class="sub" style="margin-top:8px">O mês mais pesado exige cerca de ${fmt(base.minimo)}; com menos que isso, a dívida aumenta.</div>
  </div></div>
  <div id="dv-guia">${guiaDividas(ds, sim, aporte, base.minimo)}</div>` : '<div class="dv-topo"><span class="dv-lbl">Livre de dívidas</span><span class="dv-janela"><span class="dv-quando pos">já!</span></span><span class="dv-nums"><span>Nenhuma dívida cadastrada. Continue assim.</span></span></div>'}

  <div class="sec"><div class="sec-h"><h3>Financiamentos</h3><button data-a="novo-financiamento">+ Novo</button></div>
    ${fins.length ? fins.map((r) => { const i = P.infoFinanciamento(D, r); return `<button class="meta g" data-a="editar-financiamento" data-id="${r.id}">
      ${anel(i.pct, '#60a5fa', '🏠')}
      <div class="info"><div class="t">${esc(r.descricao)}</div>
      <div class="v">${fmt(r.valor)} <span class="t-r" style="color:var(--faint)">por mês</span></div>
      <div class="m">${i.pagas} de ${i.total} pagas · termina em ${C.rotuloMes(r.fim).toLowerCase()} · faltam ${fmt(i.saldo)}</div></div></button>`; }).join('')
      : `<div class="vazio g">Cadastre financiamentos (carro, casa, crediário) para acompanhar quanto falta pagar (saldo devedor) e quando termina.${vazioBtn('Novo financiamento', 'novo-financiamento')}</div>`}
  </div>`;
}

function formFinanciamento(r) {
  const novo = !r;
  r = r || { descricao: '', valor: null, dia: 10, totalParcelas: 48, parcelaInicial: 1, juros: '', categoria: 'Transporte', carteiraId: carteiraPadrao() };
  const pagas = (Number(r.parcelaInicial) || 1) - 1;
  abrirModal(novo ? 'Novo financiamento' : 'Editar financiamento', `<form id="f">
    ${campoValor(r.valor, 'Valor da parcela')}
    <label>Descrição</label><input name="descricao" required maxlength="60" placeholder="Ex.: Financiamento do carro" value="${esc(r.descricao)}">
    <div class="linha">
      <div><label>Total de parcelas</label><input name="total" type="number" min="1" max="480" required value="${r.totalParcelas}"></div>
      <div><label>Já pagas</label><input name="pagas" type="number" min="0" max="480" required value="${pagas}"></div>
    </div>
    <div class="linha">
      <div><label>Dia do vencimento</label><input name="dia" type="number" min="1" max="31" required value="${r.dia}"></div>
      <div><label>Juros (% ao mês, opcional)</label><input name="juros" inputmode="decimal" placeholder="Ex.: 1,49" value="${r.juros ? String(r.juros).replace('.', ',') : ''}"></div>
    </div>
    <div class="linha">
      <div><label>Categoria</label><select name="categoria">${optsCategorias(r.categoria)}</select></div>
      ${C.contasBancarias(D).length ? `<div><label>Pagar com</label><select name="carteiraId">${optsCarteiras(r.carteiraId)}</select></div>` : ''}
    </div>
    <div class="aviso" id="prev-fin"></div>
    ${novo ? '' : '<div class="aviso">Mudanças valem para as próximas parcelas. As já lançadas continuam como estão.</div>'}
    ${botoes(!novo)}
  </form>`);
  const form = $('#f');
  const prev = () => {
    const f = new FormData(form); const v = C.parseValor(f.get('valor')); const tot = Number(f.get('total')); const pg = Number(f.get('pagas'));
    const rest = Math.max(0, tot - pg);
    $('#prev-fin').innerHTML = v > 0 && tot ? `Faltam <b>${rest} parcelas</b> · falta pagar <b>${fmt(rest * v)}</b> · termina em <b>${C.rotuloMes(C.somarMes(C.ymAtual(), rest - 1)).toLowerCase()}</b>.` : 'Preencha valor e parcelas.';
  };
  form.addEventListener('input', prev); prev();
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(form); const valor = lerValor(f); if (valor === null) return;
    const tot = Number(f.get('total')); const pg = Number(f.get('pagas'));
    if (!(tot > 0) || pg < 0 || pg >= tot) { toast('Confira o total e as parcelas pagas'); return; }
    const dados = { tipo: 'conta', financiamento: true, descricao: f.get('descricao').trim(), valor, dia: Number(f.get('dia')), totalParcelas: tot, juros: C.parseValor(f.get('juros')) || 0, categoria: f.get('categoria'), carteiraId: f.get('carteiraId') || null };
    if (novo) {
      const inicio = C.ymAtual();
      Object.assign(dados, { inicio, parcelaInicial: pg + 1, fim: C.somarMes(inicio, tot - pg - 1) });
      store.definir('recorrentes', store.novoId(), dados);
    } else {
      // Mantém o início; recalcula o fim a partir das parcelas pagas informadas.
      const jaGeradas = P.mesesEntre(r.inicio, C.ymAtual());
      Object.assign(dados, { inicio: r.inicio, parcelaInicial: pg + 1 - jaGeradas, fim: C.somarMes(C.ymAtual(), tot - pg - 1) });
      store.atualizar('recorrentes', r.id, dados);
    }
    fecharModal(); toast(novo ? '🏠 Financiamento cadastrado' : 'Financiamento atualizado');
  });
  ligarExcluir(() => store.atualizar('recorrentes', r.id, { fim: C.somarMes(C.ymAtual(), -1) }));
}

function formBoleto() {
  abrirModal('Boleto', `<form id="f">
    <label>Código do boleto (linha digitável)</label>
    <div class="linha"><div style="flex:3"><input name="codigo" inputmode="numeric" autocomplete="off" placeholder="Cole aqui os números do boleto"></div>
    ${'BarcodeDetector' in window ? '<div style="flex:1"><button type="button" class="btn" style="width:100%;padding:14px 4px" data-escanear>📷 Ler</button></div>' : ''}</div>
    <video id="cam" playsinline muted style="display:none;width:100%;border-radius:16px;margin-top:10px"></video>
    <div class="aviso" id="info-bol">Cole a linha digitável: o app preenche valor e vencimento sozinho.</div>
    ${campoValor(null)}
    <label>Descrição</label><input name="descricao" required maxlength="80" list="dl-hist" placeholder="Ex.: Condomínio, IPVA, Parcela da moto">${datalistHistorico()}
    <div class="linha">
      <div><label>Vencimento</label><input name="data" type="date" required value="${dataPadrao()}"></div>
      <div><label>Categoria</label><select name="categoria">${optsCategorias('Outros')}</select></div>
    </div>
    ${C.contasBancarias(D).length ? `<label>Pagar com</label><select name="carteiraId">${optsCarteiras(carteiraPadrao())}</select>` : ''}
    <div class="acoes"><button class="btn primary">Salvar boleto</button></div>
  </form>`);
  const form = $('#f');
  ligarSugestoes(form);
  const aplicar = () => {
    const b = P.lerBoleto(form.codigo.value);
    if (!b) { $('#info-bol').textContent = form.codigo.value.replace(/\D/g, '').length ? 'Código incompleto: são 47 ou 48 números.' : 'Cole a linha digitável: o app preenche valor e vencimento sozinho.'; return; }
    if (b.valor) form.valor.value = b.valor.toFixed(2).replace('.', ',');
    if (b.vencimento) form.data.value = b.vencimento;
    $('#info-bol').innerHTML = `✅ ${b.tipo === 'bancario' ? 'Boleto bancário' : 'Conta de consumo / convênio'}${b.valor ? ` · ${fmt(b.valor)}` : ''}${b.vencimento ? ` · vence ${C.dataBR(b.vencimento)}` : ' · confira o vencimento'}`;
  };
  form.codigo.addEventListener('input', aplicar);
  const bt = form.querySelector('[data-escanear]');
  if (bt) bt.addEventListener('click', async () => {
    const v = $('#cam');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      v.srcObject = stream; v.style.display = 'block'; await v.play();
      const det = new BarcodeDetector({ formats: ['itf', 'code_128'] });
      const fim = Date.now() + 20000;
      const loop = async () => {
        if (!document.body.contains(v) || Date.now() > fim) { stream.getTracks().forEach((t) => t.stop()); v.style.display = 'none'; return; }
        const r = await det.detect(v).catch(() => []);
        const cod = r.map((x) => x.rawValue.replace(/\D/g, '')).find((x) => x.length === 44);
        if (cod) { form.codigo.value = cod; aplicar(); stream.getTracks().forEach((t) => t.stop()); v.style.display = 'none'; toast('Código lido ✓'); return; }
        requestAnimationFrame(loop);
      };
      loop();
    } catch (e) { toast('Não consegui abrir a câmera'); }
  });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(form); const valor = lerValor(f); if (valor === null) return;
    store.adicionar('contas', { descricao: f.get('descricao').trim(), valor, data: f.get('data'), categoria: f.get('categoria'), carteiraId: f.get('carteiraId') || null, pago: false, pagoEm: null, codigo: f.get('codigo').replace(/\D/g, '') || null });
    fecharModal(); toast('🧾 Boleto salvo em contas a pagar');
  });
}

function conferirFatura(id) {
  const [cardId] = id.split('_'); const card = carteira(cardId); if (!card) return;
  const f = C.faturaDe(D, card, id.slice(cardId.length + 1));
  abrirModal('Conferir fatura', `<form id="f">
    <div class="aviso" style="margin-top:4px">No app: <b>${fmt(f.valor)}</b>. Digite o total que aparece no app do banco para esta fatura (${C.rotuloMes(f.ym).toLowerCase()}).</div>
    ${campoValor(null, 'Total no banco')}
    <div class="aviso" id="dif"></div>
    <div class="acoes"><button class="btn primary">Ajustar</button></div>
  </form>`);
  const form = $('#f');
  form.addEventListener('input', () => { const v = C.parseValor(form.valor.value); $('#dif').innerHTML = v > 0 ? `Diferença: <b>${fmt(v - f.valor)}</b>. Será lançado um ajuste nesta fatura.` : ''; });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = C.parseValor(form.valor.value); if (!(v >= 0)) { erroCampo(form.valor, form.valor.value ? MSG_VALOR : 'Informe o valor'); return; }
    const dif = C.r2(v - f.valor); if (Math.abs(dif) < 0.01) { fecharModal(); toast('✅ Já está igual ao banco'); return; }
    const [y, m, d] = f.fecha.split('-').map(Number); const x = new Date(y, m - 1, d - 1);
    const data = `${x.getFullYear()}-${C.pad(x.getMonth() + 1)}-${C.pad(x.getDate())}`;
    store.adicionar('compras', { carteiraId: card.id, descricao: `Ajuste de conferência (${C.nomeMes(f.ym, true).toLowerCase()})`, valor: dif, data, parcelas: 1, categoria: 'Cartão de crédito' });
    fecharModal(); toast(`Fatura ajustada para ${fmt(v)}`);
  });
}

function importarExtrato() {
  const destinos = D.carteiras;
  if (!destinos.length) { toast('Cadastre uma conta ou cartão primeiro'); return; }
  abrirModal('Importar extrato ou fatura', `<form id="f">
    <label>Para onde vão os lançamentos?</label>
    <select name="destino">${destinos.map((c) => `<option value="${c.id}">${c.tipo === 'cartao' ? '💳' : '🏦'} ${esc(c.nome)}</option>`).join('')}</select>
    <label>Arquivo (CSV ou OFX exportado do banco) ${A.botao('extrato')}</label>
    <input name="arq" type="file" accept=".csv,.ofx,.txt,text/csv">
    <div class="aviso">Nada é enviado para fora: o arquivo é lido no seu aparelho. Você revisa tudo antes de importar.</div>
  </form><div id="prev-imp"></div>`);
  const form = $('#f');
  form.arq.addEventListener('change', async () => {
    const arq = form.arq.files[0]; if (!arq) return;
    const dest = carteira(form.destino.value);
    const itens = P.analisarExtrato(await arq.text(), arq.name, dest, D);
    if (!itens.length) { $('#prev-imp').innerHTML = '<div class="aviso">Não reconheci lançamentos neste arquivo. Ele precisa ter colunas de data, descrição e valor (ou ser OFX).</div>'; return; }
    const sel = itens.map((x) => !x.ignorar && !x.duplicado);
    const desenhar = () => {
      const n = sel.filter(Boolean).length;
      $('#prev-imp').innerHTML = `<div class="sec-h" style="margin-top:16px"><h3>${itens.length} lançamentos</h3></div>
        <div class="list g">${itens.map((x, i) => `<label class="row imp" style="cursor:pointer">
          <input type="checkbox" data-imp="${i}" ${sel[i] ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)">
          <div class="info"><div class="t">${esc(x.descricao)}</div><div class="m">${C.dataBR(x.data)} · ${C.catInfo(x.categoria).e} ${esc(x.categoria)}${x.duplicado ? ' · <span class="tag amber">já existe</span>' : ''}${x.ignorar ? ' · <span class="tag green">pagamento/crédito</span>' : ''}</div></div>
          <div class="v ${x.gasto ? '' : 'pos'}">${x.gasto ? '' : '+ '}${fmt(x.restantes > 1 ? x.valor * x.restantes : x.valor)}</div></label>`).join('')}</div>
        <div class="acoes"><button type="button" class="btn primary" data-importar>Importar ${n} ${n === 1 ? 'lançamento' : 'lançamentos'}</button></div>`;
      $$('#prev-imp [data-imp]').forEach((c) => c.addEventListener('change', () => { sel[Number(c.dataset.imp)] = c.checked; desenhar(); }));
      $('#prev-imp [data-importar]').addEventListener('click', () => {
        let n2 = 0;
        itens.forEach((x, i) => {
          if (!sel[i]) return; n2++;
          if (dest.tipo === 'cartao') store.adicionar('compras', { carteiraId: dest.id, descricao: x.descricao, valor: C.r2(x.valor * x.restantes), data: x.data, parcelas: x.restantes, categoria: x.categoria });
          else if (x.gasto) store.adicionar('contas', { descricao: x.descricao, valor: x.valor, data: x.data, categoria: x.categoria, carteiraId: dest.id, pago: true, pagoEm: x.data });
          else store.adicionar('entradas', { descricao: x.descricao, valor: x.valor, data: x.data, carteiraId: dest.id });
        });
        fecharModal(); toast(`📥 ${n2} lançamentos importados em ${dest.nome}`);
      });
    };
    desenhar();
  });
}

// Atalhos do ícone do app (?acao=...)
// ---------------- Dividir contas ----------------
// Duas contas Google conectadas por convite. Os itens ficam em conexoes/{id}/itens, que os dois leem.
// "parte" de um item = quanto quem não pagou deve a quem pagou.
let conexoes = [];
let divItens = [];
let divAcertos = [];
let divCid = null;
let pararDiv = null;
let divVistoAntes = 0;
let divVoltar = 'conta';
const meuNome = () => (prefs().apelido || (usuario.displayName || '').split(' ')[0] || 'Alguém').slice(0, 40);
// Conexão migrada para um 1:1 de grupo (D1) sai de cena: o histórico segue no grupo.
const conexao = () => conexoes.find((c) => !c.migradoPara) || null;
const conexaoAtiva = () => { const c = conexao(); return c && c.membros.length === 2 ? c : null; };
const outroDe = (c) => c.membros.find((x) => x !== usuario.uid) || c.saiu;
const nomeOutro = (c = conexao()) => (c && c.nomes && c.nomes[outroDe(c)]) || 'a outra pessoa';
const vistoKey = (cid) => 'fin-div-visto-' + cid;
const novosDiv = (desde) => divItens.filter((x) => x.criadoPor !== usuario.uid && !x.pago && (x.criadoEm || 0) > desde);

function ouvirConexoes() {
  const parar = store.assinarConexoes((lista) => {
    conexoes = lista.sort((a, b) => (a.criadoEm || 0) - (b.criadoEm || 0));
    const c = conexao();
    if ((c ? c.id : null) !== divCid) {
      if (pararDiv) pararDiv();
      pararDiv = null; divItens = []; divAcertos = []; divCid = c ? c.id : null;
      if (c) pararDiv = store.assinarDivisao(c.id, (itens, acertos) => { divItens = itens; divAcertos = acertos; atualizarDivGastos(); agendarRender(); });
      const pend = conviteSalvo();
      if (c && pend && pend.cod === c.id) { localStorage.removeItem('fin-convite'); toast(`🤝 ${nomeOutro(c)} aceitou o convite`); }
    }
    atualizarDivGastos(); agendarRender(); migrarConexoes(); religarLancamentos();
  });
  return () => { parar(); if (pararDiv) pararDiv(); pararDiv = null; divCid = null; conexoes = []; divItens = []; divAcertos = []; atualizarDivGastos(); };
}

// D1: a conexão antiga (com as duas pessoas) vira um 1:1 de grupo uma vez só, com id fixo cx{conexão}.
// Itens viram gastos e acertos viram acertos (G.migrarConexao, com o mesmo saldo); a conexão fica marcada com migradoPara.
let migrando = false;
async function migrarConexoes() {
  const c = conexoes.find((x) => !x.migradoPara && x.membros.length === 2);
  if (!c || migrando || !usuario) return;
  migrando = true;
  try {
    const eu = usuario.uid; const outro = outroDe(c);
    const { itens, acertos } = await store.lerDivisao(c.id);
    const m = G.migrarConexao(itens, acertos, eu, outro);
    const grupo = { nome: (c.nomes && c.nomes[outro]) || 'Pessoa', membros: [eu, outro], nomes: { ...(c.nomes || {}) }, pix: {}, criadoPor: eu, criadoEm: Date.now(), origem: c.id, tipo: '1:1' };
    const feito = await store.migrarConexao(c, `cx${c.id}`, grupo, m.gastos, m.acertos);
    if (feito) toast(`🤝 A divisão com ${nomeOutro(c)} foi atualizada: agora tem Pix, categorias e resumo`);
  } catch (e) { console.warn('migrar conexão', e); }
  migrando = false;
}

// Lançamentos ligados a um item da conexão migrada passam a apontar para o gasto do grupo (cada pessoa religa os seus).
function religarLancamentos() {
  const mig = Object.fromEntries(conexoes.filter((c) => c.migradoPara).map((c) => [c.id, c.migradoPara]));
  if (!Object.keys(mig).length || !srv.contas || !srv.compras) return;
  for (const col of ['contas', 'compras']) {
    D[col].filter((x) => x.divItem && mig[x.divCid]).forEach((x) => store.atualizar(col, x.id, { divGid: mig[x.divCid], divGasto: `cx_${x.divItem}`, divItem: null, divCid: null }));
  }
}

// A minha parte dos itens que não são um lançamento meu entra nos gastos dos relatórios (ver C.minhaFracao).
function atualizarDivGastos() {
  const eu = usuario && usuario.uid;
  D.divGastos = divItens.filter((x) => !(x.criadoPor === eu && x.lancado))
    .map((x) => ({ data: x.data, valor: C.minhaParteItem(x, eu), categoria: x.categoria || 'Outros' }))
    .filter((x) => x.valor > 0);
  // Grupos: a minha parte de cada gasto entra nos relatórios (com data de acerto, o que devo já é conta a pagar).
  // O gasto que espelha um lançamento meu (lancadoPor) já conta pelo próprio lançamento (C.minhaFracao).
  Object.values(grpDados).forEach((x) => x.gastos.forEach((g) => { if (g.lancadoPor === eu) return; const v = G.minhaParteRelatorio(g, eu); if (v > 0) D.divGastos.push({ data: g.data, valor: v, categoria: g.categoria || 'Outros' }); }));
}

// Gasto dividido com data de acerto (v5.6): o que muda de mão vira conta a pagar (eu devo) ou entrada (me devem)
// no dia do acerto, com id fixo ac_{grupo}_{gasto} (G.lancamentosAcerto). Editar ou excluir o gasto atualiza ou apaga;
// acerto registrado (Pix ou "Já paguei") marca a conta como paga. "Paguei" feito à mão na conta não é desfeito.
function sincronizarAcertos() {
  religarLancamentos();
  if (apagando || !usuario || !srv.contas || !srv.entradas) return;
  const eu = usuario.uid;
  for (const [gid, x] of Object.entries(grpDados)) {
    if (!x.carregado) continue;
    const g = grupos.find((y) => y.id === gid);
    const nome = g ? G.tituloGrupo(g, eu) : 'grupo';
    const ls = G.lancamentosAcerto(gid, x.gastos, x.acertos, eu);
    const ids = new Set(ls.map((l) => l.id));
    // Some o lançamento quando o gasto sai, perde a data de acerto ou troca de lado (conta ↔ entrada).
    for (const col of ['contas', 'entradas']) {
      D[col].filter((d) => d.grpId === gid && (!ids.has(d.id) || ls.find((l) => l.id === d.id).tipo !== (col === 'contas' ? 'conta' : 'entrada'))).forEach((d) => store.remover(col, d.id));
    }
    ls.forEach((l) => {
      const col = l.tipo === 'conta' ? 'contas' : 'entradas';
      const atual = D[col].find((d) => d.id === l.id);
      const base = { descricao: `${l.descricao} · ${nome}`, valor: l.valor, data: l.data, categoria: l.categoria, grpId: gid, grpItem: l.gastoId, carteiraId: atual ? atual.carteiraId || null : null };
      let doc;
      if (col === 'contas') {
        const manual = atual && atual.pago && !atual.pagoPorAcerto;
        doc = { ...base, pago: manual || l.acertado, pagoEm: manual ? atual.pagoEm : l.acertado ? l.acertadoEm : null, pagoPorAcerto: !manual && l.acertado };
      } else doc = { ...base, acertado: l.acertado };
      const mudou = !atual || Object.keys(doc).some((k) => (atual[k] ?? null) !== (doc[k] ?? null));
      if (mudou) store.definir(col, l.id, doc);
    });
  }
}

function conviteSalvo() {
  try {
    const p = JSON.parse(localStorage.getItem('fin-convite') || 'null');
    if (p && p.expira > Date.now()) return p;
  } catch (e) { /* ignora */ }
  localStorage.removeItem('fin-convite');
  return null;
}
const linkConvite = (cod) => `${location.origin}${location.pathname}?convite=${cod}${modoLocal && new URLSearchParams(location.search).has('local') ? '&local' : ''}`;

async function compartilharConvite(cod) {
  const url = linkConvite(cod);
  const texto = `${meuNome()} te convidou para dividir contas no Moss. Abra o link e entre com a sua conta Google (código ${cod}):`;
  if (navigator.share) {
    try { await navigator.share({ title: 'Dividir contas', text: texto, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  navigator.clipboard?.writeText(`${texto} ${url}`).then(() => toast('Link do convite copiado ✓'), () => toast('Código: ' + cod));
}

async function gerarConvite() {
  if (conexaoAtiva()) { toast(`Você já está conectado com ${nomeOutro()}`); return; }
  try {
    const cod = await store.criarConvite(meuNome());
    localStorage.setItem('fin-convite', JSON.stringify({ cod, expira: Date.now() + 47 * 3600000 }));
    render();
    compartilharConvite(cod);
  } catch (e) { toast('Não deu para gerar o convite: ' + (e.message || e)); }
}

function digitarCodigo() {
  abrirModal('Tenho um código', `<form id="f">
    <label>Código ou link do convite</label><input name="cod" required autocomplete="off" autocapitalize="off" placeholder="Ex.: k7m2x9qpaz">
    <div class="acoes"><button class="btn primary">Continuar</button></div></form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const txt = String(new FormData(ev.target).get('cod') || '').trim();
    const cod = (txt.match(/convite=([a-z0-9]+)/i) || [null, txt])[1].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cod.length < 6) { toast('Código inválido'); return; }
    abrirConvite(cod);
  });
}

async function abrirConvite(cod) {
  if (conexaoAtiva()) { toast(`Você já está conectado com ${nomeOutro()}. Desfaça a conexão antes.`); return; }
  if (!(await humanoNoModal())) return;
  let conv = null;
  try { conv = await store.lerConvite(cod); } catch (e) { console.warn(e); }
  if (!conv || !(conv.expira > Date.now())) { toast('Convite não encontrado, vencido ou já usado'); return; }
  if (conv.uid === usuario.uid) { toast('Esse convite é seu: mande o link para a outra pessoa'); return; }
  abrirModal('Dividir contas', `
    <div class="aviso" style="margin-top:4px"><b>${esc(conv.nome)}</b> te convidou para dividir contas.<br>Vocês vão ver os itens divididos e o saldo de quem deve a quem. O resto das suas finanças continua só seu.</div>
    <div class="acoes"><button class="btn" data-a="fechar-modal">Agora não</button><button class="btn primary" id="div-aceitar">Conectar</button></div>`);
  $('#div-aceitar').addEventListener('click', async (ev) => {
    ev.currentTarget.disabled = true;
    try {
      await store.aceitarConvite(cod, conv, meuNome());
      fecharModal(); toast(`🤝 Conectado com ${conv.nome}`);
      divVoltar = 'inicio'; trocarTela('dividir');
    } catch (e) { ev.currentTarget.disabled = false; toast('Não deu para conectar: ' + (e.code || e.message || e)); }
  });
}

function blocoConvite() {
  const pend = conviteSalvo();
  const ate = pend ? new Date(pend.expira) : null;
  return `<div class="card g">
    <div class="lbl">🤝 Dividir contas</div>
    <div class="val t-st">Conecte com outra pessoa ${A.botao('convite')}</div>
    <div class="aviso">Cada um usa a própria conta Google. O que um lança como dividido aparece para o outro, com o saldo de quem deve a quem. O resto das finanças de cada um continua separado.</div>
    ${pend ? `<div class="aviso">⏳ Convite aguardando: <b class="cod">${esc(pend.cod)}</b><br>Vale até ${C.pad(ate.getDate())}/${C.pad(ate.getMonth() + 1)} às ${C.pad(ate.getHours())}:${C.pad(ate.getMinutes())}. A outra pessoa abre o link no celular, entra com a conta Google e toca em Conectar.</div>
      <div class="acoes"><button class="btn" data-a="div-cancelar-convite">Cancelar</button><button class="btn primary" data-a="div-compartilhar">Enviar link</button></div>
      ${modoLocal ? '<button class="btn big" data-a="div-sim-aceite">🧪 Simular: a outra pessoa aceitou</button>' : ''}`
    : '<div class="acoes"><button class="btn" data-a="div-tenho-codigo">Tenho um código</button><button class="btn primary" data-a="div-convidar">Gerar convite</button></div>'}
  </div>`;
}

function linhaDiv(x, c, ativa) {
  const eu = usuario.uid; const nome = esc(nomeOutro(c));
  const euPaguei = x.pagou === eu;
  const ci = C.catInfo(x.categoria);
  const novo = !x.pago && x.criadoPor !== eu && (x.criadoEm || 0) > divVistoAntes;
  const como = Number(x.parte) >= Number(x.valor) ? `tudo é ${euPaguei ? 'de ' + nome : 'seu'}` : x.divisao === 'metade' ? 'metade' : `parte ${euPaguei ? 'de ' + nome : 'sua'} ${fmt(x.parte)}`;
  return `<div class="row ${novo ? 'div-novo' : ''}">
    <div class="ic" style="--c:${ci.c}">${icone(ci.e)}</div>
    <div class="info" data-a="div-item" data-id="${x.id}">
      <div class="t">${esc(x.descricao)}${novo ? ' <span class="tag amber">novo</span>' : ''}</div>
      <div class="m">${C.dataBR(x.data)} · ${euPaguei ? 'você' : nome} pagou ${fmt(x.valor)}, ${como} · lançado por ${x.criadoPor === eu ? 'você' : nome}${x.pago ? ` <span class="tag green">Acertado ${C.dataBR(x.pagoEm)}</span>` : ''}</div>
    </div>
    <div class="v ${euPaguei ? 'pos' : 'neg'}">${euPaguei ? '+' : '−'} ${fmt(x.parte)}</div>
    ${ativa ? `<button class="chk ${x.pago ? 'on' : ''}" data-a="div-pagar" data-id="${x.id}" aria-label="${x.pago ? 'Voltar para em aberto' : 'Marcar como acertado'}">✓</button>` : ''}
  </div>`;
}

function telaDividir() {
  const voltar = subTopo('Dividir · 1:1', divVoltar);
  const c = conexao();
  if (!c) return voltar + blocoConvite();
  localStorage.setItem(vistoKey(c.id), String(Date.now()));
  const eu = usuario.uid; const nome = esc(nomeOutro(c));
  const ativa = c.membros.length === 2;
  const saldo = C.saldoDivisao(divItens, eu);
  const abertos = divItens.filter((x) => !x.pago).sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0));
  const pagos = divItens.filter((x) => x.pago).sort((a, b) => (b.pagoEm || '').localeCompare(a.pagoEm || '') || (b.data || '').localeCompare(a.data || '')).slice(0, 30);
  const acertos = [...divAcertos].sort((a, b) => (b.em || 0) - (a.em || 0));
  const titulo = saldo > 0 ? `${nome} te deve` : saldo < 0 ? `Você deve a ${nome}` : `Tudo acertado com ${nome}`;
  return `${voltar}
  ${ativa ? '' : `<div class="aviso" style="margin-top:0">⚠️ ${nome} desfez a conexão. Os itens abaixo ficam só para consulta.</div>`}
  <div class="card g div-hero">
    <div class="lbl">🤝 ${titulo}</div>
    <div class="val ${saldo > 0 ? 'pos' : saldo < 0 ? 'neg' : ''}">${saldo ? fmt(Math.abs(saldo)) : '✓'}</div>
    <div class="sub">${abertos.length ? plural(abertos.length, 'item em aberto', 'itens em aberto') : 'Nenhum item em aberto'}</div>
    ${ativa ? `<div class="div-acoes"><button class="btn" data-a="div-novo" data-id="me-deve">＋ ${nome} me deve</button><button class="btn" data-a="div-novo" data-id="devo">＋ Eu devo</button></div>
    ${abertos.length ? '<button class="btn primary big" data-a="div-acertar">Acertar tudo</button>' : ''}` : ''}
  </div>

  <div class="sec"><div class="sec-h"><h3>Em aberto</h3></div>
    ${abertos.length ? `<div class="list g">${abertos.map((x) => linhaDiv(x, c, ativa)).join('')}</div>`
      : `<div class="vazio g"><span class="big">🤝</span>Nada em aberto.${ativa ? `<br>Use os botões acima ou marque <b>Dividir com ${nome}</b> ao lançar uma conta ou compra.` : ''}</div>`}
  </div>

  ${acertos.length ? `<div class="sec"><div class="sec-h"><h3>Acertos</h3></div><div class="list g">${acertos.map((a) => `<div class="row">
    <div class="ic" style="--c:#2dd4bf">🤝</div>
    <div class="info"><div class="t">${!a.valor ? 'Acerto sem valor (os itens se anularam)' : a.de === eu ? `Você pagou ${nome}` : `${nome} pagou você`}</div>
    <div class="m">${C.dataBR(a.data)} · ${plural(a.n || (a.itens || []).length, 'item', 'itens')} · registrado por ${a.criadoPor === eu ? 'você' : nome}</div></div>
    <div class="v">${fmt(a.valor)}</div></div>`).join('')}</div></div>` : ''}

  ${pagos.length ? `<div class="sec"><div class="sec-h"><h3>Acertados</h3></div><div class="list g">${pagos.map((x) => linhaDiv(x, c, ativa)).join('')}</div></div>` : ''}

  ${modoLocal ? `<div class="sec"><div class="list g">
    ${ativa ? linhaConta('div-sim-item', '🧪', '#a1a1aa', `Simular: ${nome} lançou um item`, '') : ''}
    ${ativa ? linhaConta('div-sim-sair', '🧪', '#a1a1aa', `Simular: ${nome} desfez a conexão`, '') : ''}
  </div></div>` : ''}

  <div class="sec"><div class="list g">${linhaConta('div-sair', ativa ? '✂️' : '🗑️', '#fb7185', ativa ? `Desfazer conexão com ${nome}` : 'Apagar histórico', '', 'perigo')}</div></div>
  <p class="rodape">Nos seus relatórios conta só a sua parte de cada item. O pagamento do acerto (Pix, dinheiro) é feito fora do app.</p>`;
}


// Campos de divisão (usados no item dividido e no bloco "Dividir com" de conta/compra).
const camposDivisao = (modo = 'metade', parte = null) => `<label>Divisão</label><select name="divisao">
    <option value="metade" ${modo === 'metade' ? 'selected' : ''}>Metade para cada (50/50)</option>
    <option value="valor" ${modo === 'valor' ? 'selected' : ''}>Um valor específico</option>
    <option value="tudo" ${modo === 'tudo' ? 'selected' : ''}>Tudo é de quem não pagou</option></select>
  <div data-div-valor><label data-div-lbl>Parte de quem não pagou</label><input name="parte" inputmode="decimal" placeholder="R$ 0,00" value="${modo === 'valor' && parte ? Number(parte).toFixed(2).replace('.', ',') : ''}"></div>
  <div class="aviso" data-div-prev></div>`;

// devedor(f) => { nome, euDevo }: quem fica devendo, para os textos.
function ligarDivisao(form, devedor) {
  const sel = form.querySelector('[name=divisao]'); if (!sel) return;
  const at = () => {
    const f = new FormData(form);
    const chk = form.querySelector('[name=dividir]');
    const campos = form.querySelector('[data-div-campos]');
    if (campos) campos.style.display = chk && !chk.checked ? 'none' : '';
    const dev = devedor(f);
    sel.querySelector('[value=tudo]').textContent = dev.euDevo ? 'Tudo é meu (só eu uso)' : `Tudo é de ${dev.nome}`;
    form.querySelector('[data-div-lbl]').textContent = dev.euDevo ? 'Quanto é seu' : `Parte de ${dev.nome}`;
    form.querySelector('[data-div-valor]').style.display = sel.value === 'valor' ? '' : 'none';
    const v = C.parseValor(f.get('valor')) || 0;
    const parte = sel.value === 'metade' ? v / 2 : sel.value === 'tudo' ? v : C.parseValor(f.get('parte')) || 0;
    form.querySelector('[data-div-prev]').innerHTML = v > 0 && parte > 0
      ? `${dev.euDevo ? `Você fica devendo <b>${fmt(parte)}</b> a ${esc(dev.nome)}.` : `${esc(dev.nome)} fica devendo <b>${fmt(parte)}</b> para você.`}${parte > v ? ' <span class="neg">Maior que o total!</span>' : ''}`
      : 'Informe o valor para ver a divisão.';
  };
  form.addEventListener('input', at); form.addEventListener('change', at); at();
}

function lerDivisao(f, valor) {
  const divisao = f.get('divisao') || 'metade';
  const parte = C.r2(divisao === 'metade' ? valor / 2 : divisao === 'tudo' ? valor : C.parseValor(f.get('parte')));
  if (!(parte > 0) || parte > valor) { toast('A parte dividida precisa ser maior que zero e até o valor total'); return null; }
  return { divisao, parte };
}

function formDivItem(x, tipo) {
  const c = conexaoAtiva(); if (!c) return;
  const eu = usuario.uid; const outro = outroDe(c); const nome = nomeOutro(c);
  const novo = !x;
  x = x || { descricao: '', valor: null, data: C.hojeISO(), categoria: 'Outros', pagou: tipo === 'devo' ? outro : eu, divisao: 'metade', parte: null };
  abrirModal(novo ? (tipo === 'devo' ? `Eu devo a ${nome}` : `${nome} me deve`) : 'Editar item dividido', `<form id="f">
    ${campoValor(x.valor, 'Valor total')}
    <label>Descrição</label><input name="descricao" required maxlength="80" autocomplete="off" placeholder="Ex.: Mercado, Pizza, Conta de luz" value="${esc(x.descricao)}">
    <div class="linha">
      <div><label>Data</label><input name="data" type="date" required value="${x.data}"></div>
      <div><label>Categoria</label><select name="categoria">${optsCategorias(x.categoria)}</select></div>
    </div>
    <label>Quem pagou</label><select name="pagou"><option value="${eu}" ${x.pagou === eu ? 'selected' : ''}>Eu</option><option value="${esc(outro)}" ${x.pagou === outro ? 'selected' : ''}>${esc(nome)}</option></select>
    ${camposDivisao(x.divisao, x.parte)}
    ${botoes(!novo)}
  </form>`);
  const form = $('#f');
  ligarDivisao(form, (f) => ({ nome, euDevo: f.get('pagou') !== eu }));
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const valor = lerValor(f); if (valor === null) return;
    const div = lerDivisao(f, valor); if (!div) return;
    const pagou = f.get('pagou') === eu ? eu : outro;
    store.definirItem(c.id, x.id || store.novoId(), {
      descricao: f.get('descricao').trim(), valor, data: f.get('data'), categoria: f.get('categoria'), pagou, ...div,
      criadoPor: eu, criadoEm: x.criadoEm || Date.now(), pago: false, pagoEm: null, lancado: false,
    });
    fecharModal(); toast(novo ? '🤝 Item dividido lançado' : 'Item atualizado');
  });
  ligarExcluir(() => store.removerItem(c.id, x.id), () => { store.definirItem(c.id, x.id, semId(x)); toast('Exclusão desfeita'); });
}

function abrirDivItem(id) {
  const x = divItens.find((i) => i.id === id); if (!x) return;
  const eu = usuario.uid; const meu = x.criadoPor === eu;
  const c = conexao(); const ativa = !!conexaoAtiva(); const nome = esc(nomeOutro(c));
  // Item que nasceu de um lançamento meu: edita pelo próprio lançamento.
  if (meu && ativa && !x.pago && x.lancado && x.origem) {
    const l = (D[x.origem.col] || []).find((y) => y.id === x.origem.id && !y.excluida);
    if (l) { (x.origem.col === 'compras' ? formCompra : formConta)(l); return; }
  }
  if (meu && ativa && !x.pago) { formDivItem(x); return; }
  abrirModal(x.descricao, `<div class="aviso" style="margin-top:4px">
    ${C.dataBR(x.data)} · ${C.catInfo(x.categoria).e} ${esc(x.categoria || 'Outros')}<br>
    Total <b>${fmt(x.valor)}</b>, pago por <b>${x.pagou === eu ? 'você' : nome}</b><br>
    ${x.pagou === eu ? `${nome} deve` : 'Você deve'} <b>${fmt(x.parte)}</b> · lançado por ${meu ? 'você' : nome}
    ${x.pago ? `<br>✅ Acertado em ${C.dataBR(x.pagoEm)}` : ''}</div>
    ${meu && ativa ? '<div class="acoes"><button type="button" class="btn danger" data-excluir>Excluir</button></div>' : ''}`);
  ligarExcluir(() => store.removerItem(c.id, x.id), () => { store.definirItem(c.id, x.id, semId(x)); toast('Exclusão desfeita'); });
}

function acertarTudo() {
  const c = conexaoAtiva(); if (!c) return;
  const eu = usuario.uid; const outro = outroDe(c); const nome = esc(nomeOutro(c));
  const abertos = divItens.filter((x) => !x.pago);
  if (!abertos.length) { toast('Nada em aberto'); return; }
  const saldo = C.saldoDivisao(divItens, eu);
  abrirModal('Acertar tudo', `<div class="aviso" style="margin-top:4px">${saldo > 0 ? `<b>${nome}</b> paga <b>${fmt(saldo)}</b> para você` : saldo < 0 ? `Você paga <b>${fmt(-saldo)}</b> para <b>${nome}</b>` : 'Os valores se anulam: ninguém precisa pagar nada'}, e ${plural(abertos.length, 'item fica acertado', 'itens ficam acertados')}.<br>O pagamento em si (Pix, dinheiro) é feito fora do app.</div>
    <div class="acoes"><button class="btn" data-a="fechar-modal">Cancelar</button><button class="btn primary" id="div-ok">Registrar acerto</button></div>`);
  $('#div-ok').addEventListener('click', () => {
    store.acertar(c.id, { valor: Math.abs(saldo), de: saldo > 0 ? outro : eu, para: saldo > 0 ? eu : outro, itens: abertos.map((x) => x.id), n: abertos.length, data: C.hojeISO(), em: Date.now(), criadoPor: eu });
    fecharModal(); toast('🤝 Acerto registrado');
  });
}

function sairDivisao() {
  const c = conexao(); if (!c) return;
  const nome = esc(nomeOutro(c)); const ativa = c.membros.length === 2;
  abrirModal(ativa ? 'Desfazer conexão' : 'Apagar histórico', `<div class="aviso" style="margin-top:4px">${ativa
    ? `Você deixa de ver os itens com <b>${nome}</b>, e ${nome} deixa de ver o que você lançar. O histórico continua com ${nome} até ser apagado. Para dividir de novo, é preciso um convite novo.`
    : `Apaga todos os itens e acertos com <b>${nome}</b>. Não dá para desfazer.`}</div>
    <div class="acoes"><button class="btn" data-a="fechar-modal">Cancelar</button><button class="btn danger" id="div-sair-ok">${ativa ? 'Desfazer' : 'Apagar'}</button></div>`);
  $('#div-sair-ok').addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Toque de novo para confirmar'; return; }
    b.disabled = true;
    try {
      if (ativa) await store.sairConexao(c); else await store.apagarConexao(c.id);
      fecharModal(); toast(ativa ? 'Conexão desfeita' : 'Histórico apagado');
    } catch (e) { b.disabled = false; toast('Não deu certo: ' + (e.code || e.message || e)); }
  });
}

// Bloco "Dividir" nos formulários de conta e compra (D1): quem pagou é sempre você; escolhe a pessoa (1:1) ou o grupo
// e quem participa. O lançamento ganha divGid/divGasto e parteOutro (o que não é seu); o grupo ganha um gasto
// com origem e lancadoPor, que nos relatórios conta só pelo lançamento.
const alvosDividir = () => grupos.filter((g) => ativo(g) && participantes(g).length >= 2);
const gastoLigado = (x) => (x && x.divGid ? (grpDados[x.divGid]?.gastos || []).find((s) => s.id === x.divGasto) || null : null);
const nomeAlvo = (g) => G.tituloGrupo(g, usuario.uid);
function blocoDividir(x) {
  const alvos = alvosDividir(); if (!alvos.length) return '';
  const gl = gastoLigado(x);
  const sel = gl ? x.divGid : (alvos.find((g) => g.id === (x && x.divGid)) || alvos[0]).id;
  return `<label class="chk-l"><input type="checkbox" name="dividir" ${gl ? 'checked' : ''}> 🤝 Dividir</label>
    <div data-div-campos>
      ${alvos.length > 1 ? `<label>Com</label><select name="divGid">${alvos.map((g) => `<option value="${g.id}" ${g.id === sel ? 'selected' : ''}>${esc(nomeAlvo(g))}${G.eh11(g) ? '' : ` (grupo, ${g.membros.length})`}</option>`).join('')}</select>` : `<input type="hidden" name="divGid" value="${sel}">`}
      <label>Categoria no grupo</label><select name="divCat"><option value="">Automática (pela categoria)</option>${Object.entries(G.CATS_GRUPO).map(([k, ci]) => `<option value="${esc(k)}" ${gl && gl.catGrupo === k ? 'selected' : ''}>${ci.e} ${esc(k)}</option>`).join('')}</select>
      <label>Como</label><div class="chips" id="d-modo">${[['igual', 'Igual'], ['valor', 'Valores']].map(([k, t]) => `<button type="button" class="chip" data-dmodo="${k}" aria-pressed="${(gl ? gl.modo === 'valor' ? 'valor' : 'igual' : 'igual') === k}">${t}</button>`).join('')}</div>
      <div class="grp-parts" id="d-parts"></div>
      <div class="aviso" id="d-prev"></div>
    </div>`;
}
// Lista de quem participa (do 1:1 ou do grupo escolhido); refaz quando troca o "Com".
function ligarDividir(form, x) {
  if (!form.querySelector('[name=dividir]')) return;
  const eu = usuario.uid; const gl = gastoLigado(x);
  let modo = gl && gl.modo === 'valor' ? 'valor' : 'igual';
  let gidAtual = null;
  const montar = () => {
    const g = grupo(form.querySelector('[name=divGid]').value); if (!g) return;
    gidAtual = g.id;
    const doGasto = gl && x.divGid === g.id;
    $('#d-parts').innerHTML = participantes(g).map((u) => `<label class="grp-linha"><input type="checkbox" data-dpart="${u}" ${!doGasto || (gl.partes || {})[u] !== undefined ? 'checked' : ''}><span>${esc(nomeEm(g, u))}</span><input data-dpeso="${u}" inputmode="decimal" placeholder="0,00" value="${doGasto && gl.modo === 'valor' && gl.partes[u] ? String(gl.partes[u]).replace('.', ',') : ''}"></label>`).join('');
  };
  const at = () => {
    const chk = form.querySelector('[name=dividir]');
    form.querySelector('[data-div-campos]').style.display = chk.checked ? '' : 'none';
    if (form.querySelector('[name=divGid]').value !== gidAtual) montar();
    $$('#d-modo [data-dmodo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dmodo === modo)));
    $$('#d-parts [data-dpeso]').forEach((i) => { i.hidden = modo !== 'valor'; });
    const valor = C.parseValor(new FormData(form).get('valor')) || 0;
    const d = lerPartes(form, valor, modo);
    const g = grupo(gidAtual);
    $('#d-prev').innerHTML = !(valor > 0) ? 'Informe o valor para ver a divisão.'
      : !d.partes ? `<span class="neg">${modo === 'valor' ? `Os valores precisam somar ${fmt(valor)}.` : 'Marque quem divide.'}</span>`
      : Object.entries(d.partes).filter(([u]) => u !== eu).map(([u, v]) => `${esc(nomeEm(g, u))} fica devendo <b>${fmt(v)}</b>`).join(' · ') + (d.partes[eu] ? ` · sua parte ${fmt(d.partes[eu])}` : ' · nada é seu');
  };
  $$('#d-modo [data-dmodo]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.dmodo; at(); }));
  form.addEventListener('input', at); form.addEventListener('change', at); at();
  form._dmodo = () => modo;
}
function lerPartes(form, valor, modo) {
  const part = $$('#d-parts [data-dpart]').filter((c) => c.checked).map((c) => c.dataset.dpart);
  const pesos = Object.fromEntries($$('#d-parts [data-dpeso]').map((i) => [i.dataset.dpeso, C.parseValor(i.value) || 0]));
  return { part, pesos: modo === 'valor' ? Object.fromEntries(part.map((u) => [u, pesos[u] || 0])) : {}, partes: valor > 0 ? G.calcularPartes(valor, modo, part, pesos) : null };
}
// null = não divide; false = divisão com erro (o formulário não salva).
function lerDividir(f, valor) {
  const form = $('#f');
  if (!form || f.get('dividir') !== 'on') return null;
  const modo = form._dmodo ? form._dmodo() : 'igual';
  const d = lerPartes(form, valor, modo);
  if (!d.partes) { toast(modo === 'valor' ? 'Os valores da divisão precisam somar o total' : 'Marque quem divide'); return false; }
  if (!Object.keys(d.partes).some((u) => u !== usuario.uid)) { toast('Marque mais alguém na divisão'); return false; }
  return { gid: f.get('divGid'), modo, pesos: d.pesos, partes: d.partes, cat: f.get('divCat') || '' };
}
// Grava (ou desfaz) o gasto no grupo e devolve os campos que vão no lançamento.
function camposDividir(col, id, dados, antigo, div) {
  const eu = usuario.uid;
  const ant = gastoLigado(antigo);
  if (ant && (!div || div.gid !== antigo.divGid)) store.removerGasto(antigo.divGid, ant.id);
  if (!div) return antigo && antigo.divGid ? { parteOutro: null, divGid: null, divGasto: null } : {};
  const gastoId = ant && div.gid === antigo.divGid ? ant.id : store.novoId();
  if (!ant) atividade(div.gid, `dividiu ${dados.descricao} · ${fmt(dados.valor)}`);
  store.definirGasto(div.gid, gastoId, {
    descricao: dados.descricao, valor: dados.valor, data: dados.data, categoria: dados.categoria || 'Outros', catGrupo: div.cat || G.catDePessoal(dados.categoria),
    pagadores: { [eu]: dados.valor }, partes: div.partes, modo: div.modo, pesos: div.pesos,
    criadoPor: ant ? ant.criadoPor : eu, criadoEm: ant ? ant.criadoEm : Date.now(), origem: { col, id }, lancadoPor: eu,
    parcelas: Math.max(1, Number(dados.parcelas) || 1),
  });
  return { parteOutro: C.r2(dados.valor - (div.partes[eu] || 0)), divGid: div.gid, divGasto: gastoId, divItem: null, divCid: null };
}
function desfazerDivisao(x) { const s = gastoLigado(x); if (s) store.removerGasto(x.divGid, s.id); }

function abrirAtalho() {
  const acao = new URLSearchParams(location.search).get('acao'); if (!acao) return;
  history.replaceState(null, '', location.pathname);
  ({ compra: () => formCompra(), conta: () => formConta(), boleto: formBoleto, dividas: () => trocarTela('dividas') }[acao] || (() => {}))();
}

// ---------------- Grupos (Fase 5) ----------------
// Várias pessoas num grupo (grupos/{gid}), gastos divididos de vários jeitos, "quem deve para quem" e acerto por Pix.
// A conta (partes, saldos, mínimo de transferências, BR Code) fica em grupos.js; aqui só a tela.
let grupos = [];
const grpDados = {};   // gid → { gastos, acertos, parar }
let grpAtual = null;
let grpSimples = true; // "quem deve para quem": simplificado (mínimo de Pix) ou por pessoa
const grpPublicado = {}; // último resumo publicado no link de leitura, para só gravar quando muda
const QR_LIB = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
const QR_SRI = 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k';
const grupo = (id = grpAtual) => grupos.find((g) => g.id === id) || null;
const nomeEm = (g, u) => (u === usuario.uid ? 'Você' : (g.nomes && g.nomes[u]) || (g.convidados && g.convidados[u]) || 'Alguém');
// D3: tipo do grupo (estilo), atividade e encerrar.
const ESTILOS = { viagem: ['✈️', 'Viagem'], casa: ['🏠', 'Casa'], casal: ['💞', 'Casal'], outro: ['👥', 'Outro'] };
const estiloDe = (g) => ESTILOS[g.estilo] || (G.eh11(g) ? ESTILOS.casal : ESTILOS.outro);
const ativo = (g) => !g.encerrado;
function atividade(gid, texto) {
  if (!gid || !usuario) return;
  store.registrarAtividade(gid, { quem: usuario.uid, texto: String(texto).slice(0, 160), em: Date.now() });
}
// Quem pode entrar num gasto: os membros e os participantes sem conta (convidados, D3).
const participantes = (g) => [...g.membros, ...Object.entries(g.convidados || {}).filter(([, n]) => n).map(([k]) => k)];
const tokenNovo = () => { const b = new Uint8Array(15); crypto.getRandomValues(b); return Array.from(b, (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };

function ouvirGrupos() {
  const parar = store.assinarGrupos((lista) => {
    grupos = lista.sort((a, b) => (a.criadoEm || 0) - (b.criadoEm || 0));
    const ids = new Set(grupos.map((g) => g.id));
    Object.keys(grpDados).forEach((id) => { if (!ids.has(id)) { grpDados[id].parar?.(); delete grpDados[id]; } });
    grupos.forEach((g) => {
      if (grpDados[g.id]) return;
      const x = grpDados[g.id] = { gastos: [], acertos: [] };
      x.parar = store.assinarGrupo(g.id, (gs, as) => { x.gastos = gs; x.acertos = as; x.carregado = true; gerarRecorrenciasGrupo(g.id); atualizarDivGastos(); sincronizarAcertos(); agendarRender(); publicarGrupo(g.id); });
    });
    grupos.forEach((g) => publicarGrupo(g.id));
    atualizarDivGastos(); agendarRender();
  });
  return () => { parar(); Object.values(grpDados).forEach((x) => x.parar?.()); Object.keys(grpDados).forEach((k) => delete grpDados[k]); grupos = []; };
}

// D5: gastos que se repetem todo mês ganham a cópia do mês quando alguém do grupo abre o app (id fixo, sem duplicar).
const recGeradas = new Set();
function gerarRecorrenciasGrupo(gid) {
  const g = grupo(gid); const x = grpDados[gid]; if (!g || !x || g.encerrado) return;
  G.recorrenciasFaltando(x.gastos, C.hojeISO().slice(0, 7)).forEach(([id, d]) => {
    if (recGeradas.has(gid + id)) return;
    recGeradas.add(gid + id);
    store.definirGasto(gid, id, { ...d, criadoPor: usuario.uid }); // a regra pede que quem cria seja quem grava
  });
}

function grpInfo(g) {
  const x = grpDados[g.id] || { gastos: [], acertos: [] };
  const sal = G.saldos(x.gastos, x.acertos, participantes(g));
  const transf = grpSimples ? G.simplificar(sal) : G.porPar(x.gastos, x.acertos);
  return { ...x, sal, transf, meu: sal[usuario.uid] || 0 };
}

// Resumo do grupo no link de leitura (publicos/{token}): só nomes, saldos e os últimos gastos.
function publicarGrupo(gid) {
  const g = grupo(gid); if (!g || !g.publico) return;
  const x = grpDados[gid]; if (!x) return;
  const sal = G.saldos(x.gastos, x.acertos, participantes(g));
  const nome = (u) => (g.nomes && g.nomes[u]) || (g.convidados && g.convidados[u]) || 'Alguém';
  const dados = {
    gid, nome: g.nome,
    pessoas: Object.entries(sal).map(([u, v]) => ({ nome: nome(u), saldo: v })),
    transf: G.simplificar(sal).map((t) => ({ de: nome(t.de), para: nome(t.para), valor: t.valor })),
    gastos: [...x.gastos].sort((a, b) => (b.data || '').localeCompare(a.data || '')).slice(0, 15)
      .map((s) => ({ descricao: s.descricao, valor: s.valor, data: s.data, quem: Object.keys(s.pagadores || {}).map(nome).join(' e ') })),
  };
  const chave = JSON.stringify(dados);
  if (grpPublicado[g.publico] === chave) return;
  grpPublicado[g.publico] = chave;
  store.publicar(g.publico, { ...dados, atualizado: Date.now() });
}

const saldoTxt = (v) => (v > 0.005 ? `te devem ${fmt(v)}` : v < -0.005 ? `você deve ${fmt(-v)}` : 'tudo acertado');

// Dividir contas: aba 1:1 (uma pessoa: conexão antiga + grupos de 2 com tipo '1:1') e aba Grupos (casa, viagem, rolê).
let divAba = null; // null = escolhe sozinho (Grupos se só houver grupos)
// Visão geral (D2): quanto cada pessoa me deve ou eu devo, somando todos os grupos, os 1:1 e a conexão antiga.
function divVisao() {
  const eu = usuario.uid; const c = conexao();
  const fontes = grupos.map((g) => ({ id: g.id, ...(grpDados[g.id] || {}) }));
  const extras = c && outroDe(c) ? [{ id: 'conexao', uid: outroDe(c), valor: C.saldoDivisao(divItens, eu) }] : [];
  return G.visaoGeral(fontes, eu, extras);
}
function nomePessoa(uid) {
  const c = conexao();
  if (c && outroDe(c) === uid) return nomeOutro(c);
  const g = grupos.find((y) => (y.nomes && y.nomes[uid]) || (y.convidados && y.convidados[uid]));
  return (g && ((g.nomes || {})[uid] || g.convidados[uid])) || 'Alguém';
}
const nomeFonte = (id) => (id === 'conexao' ? 'Conexão 1:1' : grupo(id) ? G.tituloGrupo(grupo(id), usuario.uid) : 'Grupo');
function visaoGeralHTML() {
  const v = divVisao();
  if (!v.pessoas.length) return '';
  const lin = (p) => `<button class="grp-p grp-pv" data-a="div-pessoa" data-id="${esc(p.uid)}">
    <span>${esc(nomePessoa(p.uid))}${p.onde.length > 1 ? ` <small>· ${p.onde.length} divisões</small>` : ` <small>· ${esc(nomeFonte(p.onde[0].id))}</small>`}</span>
    <b class="${p.total < 0 ? 'neg' : 'pos'}">${p.total > 0 ? 'te deve ' : 'você deve '}${fmt(Math.abs(p.total))}</b></button>`;
  return `<div class="card g grp-visao">
    <div class="grp-vt"><div><span class="cap">Te devem</span><b class="pos">${fmt(v.meDevem)}</b></div><div><span class="cap">Você deve</span><b class="${v.devo > 0.005 ? 'neg' : ''}">${fmt(v.devo)}</b></div></div>
    <div class="grp-pessoas">${v.pessoas.map(lin).join('')}</div></div>`;
}
// Tocar numa pessoa: vai direto se ela só aparece num lugar; senão, lista onde.
function abrirPessoaDiv(uid) {
  const p = divVisao().pessoas.find((x) => x.uid === uid); if (!p) return;
  const ir = (id) => { if (id === 'conexao') ACOES['ir-dividir'](); else ACOES['ir-grupo'](id); };
  if (p.onde.length === 1) { ir(p.onde[0].id); return; }
  abrirModal(nomePessoa(uid), `<p class="fech-frase">${p.total > 0 ? `${esc(nomePessoa(uid))} te deve <b>${fmt(p.total)}</b> no total.` : `Você deve <b>${fmt(-p.total)}</b> a ${esc(nomePessoa(uid))} no total.`}</p>
    <div class="list g">${p.onde.map((o) => `<button class="row" data-a="div-pessoa-ir" data-id="${esc(o.id)}"><div class="info"><div class="t">${esc(nomeFonte(o.id))}</div><div class="m">${o.valor > 0 ? 'te deve' : 'você deve'}</div></div><div class="v ${o.valor < 0 ? 'neg' : ''}">${fmt(Math.abs(o.valor))}</div></button>`).join('')}</div>`);
}

function telaGrupos() {
  const c = conexao();
  const uns = grupos.filter((g) => G.eh11(g) && ativo(g)); const gs = grupos.filter((g) => !G.eh11(g) && ativo(g));
  const fechados = grupos.filter((g) => !ativo(g));
  const aba = divAba || (gs.length && !uns.length && !c ? 'grupos' : '11');
  const cards = gs.map((g) => {
    const i = grpInfo(g);
    return `<button class="card g grp-card" data-a="ir-grupo" data-id="${g.id}">
      <span class="pl-h"><span>${estiloDe(g)[0]} ${plural(participantes(g).length, 'pessoa', 'pessoas')} · ${plural(i.gastos.length, 'gasto', 'gastos')}${g.inicio ? ` · ${C.dataBR(g.inicio)}${g.fim ? `–${C.dataBR(g.fim)}` : ''}` : ''}</span><span>→</span></span>
      <span class="grp-nome">${esc(g.nome)}</span>
      <span class="grp-saldo ${i.meu < -0.005 ? 'neg' : ''}">${saldoTxt(i.meu)}</span></button>`;
  }).join('');
  const sal11 = (v) => (v > 0.005 ? `te deve ${fmt(v)}` : v < -0.005 ? `você deve ${fmt(-v)}` : 'tudo acertado');
  const pessoas = [
    ...(c ? [(() => { const v = C.saldoDivisao(divItens, usuario.uid); return `<button class="card g grp-card" data-a="ir-dividir">
      <span class="pl-h"><span>Conexão · itens e acertos</span><span>→</span></span>
      <span class="grp-nome">${esc(nomeOutro(c))}</span><span class="grp-saldo ${v < -0.005 ? 'neg' : ''}">${sal11(v)}</span></button>`; })()] : []),
    ...uns.map((g) => {
      const i = grpInfo(g); const so = g.membros.length < 2;
      return `<button class="card g grp-card" data-a="ir-grupo" data-id="${g.id}">
      <span class="pl-h"><span>${so ? 'Aguardando entrar' : plural(i.gastos.length, 'gasto', 'gastos')}</span><span>→</span></span>
      <span class="grp-nome">${esc(G.tituloGrupo(g, usuario.uid))}</span><span class="grp-saldo ${i.meu < -0.005 ? 'neg' : ''}">${so && !i.gastos.length ? 'Convide pelo link' : sal11(i.meu)}</span></button>`;
    }),
  ].join('');
  const n11 = (c ? 1 : 0) + uns.length;
  return `${subTopo('Mais · Dividir contas', 'mais')}
  <div class="pl-topo"><span class="cap">Dividir contas ${A.botao('convite')}</span><h1>${aba === '11' ? 'Com uma pessoa' : 'Em grupo'}</h1></div>
  ${visaoGeralHTML()}
  ${U.chips([['11', `1:1${n11 ? ` · ${n11}` : ''}`], ['grupos', `Grupos${gs.length ? ` · ${gs.length}` : ''}`]], aba, 'div-aba', 'Tipo de divisão')}
  ${aba === '11' ? `${pessoas || '<p class="vazio-txt grp-vazio">Divida as contas com uma pessoa (namorada, amigo, quem mora com você): meio a meio ou por valor, e cada um vê quanto deve.</p>'}
    <div class="grp-acoes"><button class="btn primary" data-a="grp-11-novo">Nova pessoa</button><button class="btn" data-a="grp-codigo">Entrar com código</button></div>`
  : `${cards || '<p class="vazio-txt grp-vazio">Crie um grupo para a casa, a viagem ou o rolê. Cada um entra com a própria conta Google, e quem não tem conta pode acompanhar por um link só de leitura.</p>'}
    <div class="grp-acoes"><button class="btn primary" data-a="grp-novo">Novo grupo</button><button class="btn" data-a="grp-codigo">Entrar com código</button></div>`}
  ${fechados.length ? `<details class="sec grp-fech"><summary class="sec-h"><h3>Encerrados · ${fechados.length}</h3></summary><div class="list g">${fechados.map((g) => `<button class="row" data-a="ir-grupo" data-id="${g.id}"><div class="ic">${icone(estiloDe(g)[0])}</div><div class="info"><div class="t">${esc(G.tituloGrupo(g, usuario.uid))}</div><div class="m">${plural(grpInfo(g).gastos.length, 'gasto', 'gastos')} · total ${fmt(G.resumoGrupo(grpInfo(g).gastos, participantes(g)).total)}</div></div></button>`).join('')}</div></details>` : ''}`;
}

// Resumo do grupo (D2): total, minha parte, por categoria e por pessoa (pagou × consumiu).
let grpAba = 'gastos';
function resumoGrupoHTML(g, gastos) {
  const eu = usuario.uid;
  const r = G.resumoGrupo(gastos, participantes(g), eu);
  const cats = r.porCategoria.map((x) => { const ci = G.CATS_GRUPO[x.categoria]; return `<div class="grp-cat"><div class="grp-cat1"><span>${icone(ci.e)} ${esc(x.categoria)}</span><b>${fmt(x.valor)} <small>${Math.round(x.pct * 100)}%</small></b></div>
    <div class="barra"><div style="width:${Math.max(2, x.pct * 100).toFixed(1)}%;background:${ci.c}"></div></div></div>`; }).join('');
  const pes = r.porPessoa.map((x) => { const d = C.r2(x.pagou - x.consumiu); return `<div class="grp-p"><span>${esc(nomeEm(g, x.uid))}<small class="grp-pm">pagou ${fmt(x.pagou)} · consumiu ${fmt(x.consumiu)}</small></span><b class="${d < -0.005 ? 'neg' : d > 0.005 ? 'pos' : ''}">${d > 0.005 ? '+' : d < -0.005 ? '−' : ''}${fmt(Math.abs(d))}</b></div>`; }).join('');
  const orc = Number(g.orcamento) || 0; const pc = orc ? r.total / orc : 0;
  return `<div class="card g grp-visao"><div class="grp-vt"><div><span class="cap">Total do grupo</span><b>${fmt(r.total)}</b></div><div><span class="cap">Sua parte</span><b>${fmt(r.minha)}</b></div></div>
    ${orc ? `<div class="barra ${pc > 1 ? 'red' : pc > 0.85 ? 'amber' : ''}"><div style="width:${Math.min(100, pc * 100).toFixed(1)}%"></div></div><div class="barra-lbl"><span>Orçamento ${fmt(orc)}</span><span>${pc > 1 ? `passou ${fmt(r.total - orc)}` : `sobram ${fmt(orc - r.total)}`}</span></div>` : ''}</div>
    <div class="card g grp-cats">${cats}</div>
    <div class="card g grp-pessoas">${pes}</div>
    <p class="vazio-txt grp-nota">Pagou × consumiu: quem pagou mais do que consumiu tem a receber. Os acertos não entram nesta conta.</p>`;
}

function telaGrupo() {
  const g = grupo(); if (!g) return telaGrupos();
  const eu = usuario.uid;
  const i = grpInfo(g);
  const rot = i.meu > 0.005 ? 'Te devem' : i.meu < -0.005 ? 'Você deve' : 'Tudo acertado';
  const pessoas = Object.entries(i.sal).sort((a, b) => b[1] - a[1]).map(([u, v]) => `<div class="grp-p"><span>${esc(nomeEm(g, u))}${g.membros.includes(u) ? '' : g.convidados && g.convidados[u] ? ' <small>(sem conta)</small>' : ' <small>(saiu)</small>'}${g.pix && g.pix[u] ? ' <small>· Pix</small>' : ''}</span><b class="${v < -0.005 ? 'neg' : v > 0.005 ? 'pos' : ''}">${v > 0.005 ? '+' : v < -0.005 ? '−' : ''}${fmt(Math.abs(v))}</b></div>`).join('');
  const transf = i.transf.map((t, k) => `<div class="grp-t rise" style="--d:${k * 60}ms">
    <div class="grp-t1"><span>${esc(nomeEm(g, t.de))} <i>→</i> ${esc(nomeEm(g, t.para))}</span><b>${fmt(t.valor)}</b></div>
    <div class="grp-t2">${t.de === eu ? `<button class="pg branco" data-a="grp-pix" data-id="${k}">Pagar com Pix →</button>` : t.para === eu ? `<button class="pg branco" data-a="grp-cobrar" data-id="${k}">Cobrar →</button>` : ''}<button class="pg" data-a="grp-parcial" data-id="${k}">${t.de === eu ? 'Paguei uma parte' : t.para === eu ? 'Recebi uma parte' : 'Pagou uma parte'}</button><button class="pg" data-a="grp-acertar" data-id="${k}">Acertado</button></div></div>`).join('');
  const gastos = [...i.gastos].sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0));
  const lin = (s) => {
    const quem = Object.keys(s.pagadores || {}).map((u) => nomeEm(g, u)).join(' e ');
    const minha = (s.partes || {})[eu];
    const cg = G.CATS_GRUPO[G.catGrupo(s)];
    return `<div class="row" data-a="grp-gasto" data-id="${s.id}" style="cursor:pointer"><div class="ic" style="--c:${cg.c}">${icone(cg.e)}</div>
      <div class="info"><div class="t">${esc(s.descricao)}</div>${s.obs ? `<div class="m grp-obs">${esc(s.obs)}</div>` : ''}${parcelasHTML(g, s)}<div class="m">${C.dataBR(s.data)} · ${esc(quem)} pagou ${fmt(s.valor)}${G.nParcelas(s) > 1 ? ` em ${G.nParcelas(s)}x` : ''}${s.acertoEm && s.acertoEm !== s.data ? ` · acerto ${C.dataBR(s.acertoEm)}` : ''} · ${s.modo === 'igual' ? `${plural(Object.keys(s.partes || {}).length, 'pessoa', 'pessoas')}` : { valor: 'por valor', pct: 'por %', cotas: 'por cotas' }[s.modo] || ''}</div>${progressoGasto(g, s).length ? progressoHTML(g, s, false) : ''}</div>
      <div class="v">${minha ? fmt(minha) : '—'}</div></div>`;
  };
  const acertos = [...i.acertos].sort((a, b) => (b.em || 0) - (a.em || 0));
  const um = G.eh11(g); const titulo = G.tituloGrupo(g, eu);
  return `${subTopo(`Dividir · ${esc(titulo)}`, 'grupos')}
  <div class="hero2">
    <span class="h2-lbl">${rot}</span>
    <span class="h2-linha"><span class="hero-val ${i.meu < -0.005 ? 'neg' : ''}" data-count="${Math.abs(i.meu)}">${fmt(Math.abs(i.meu))}</span></span>
    <span class="h2-sub">${um ? `Você e ${esc(titulo)}${g.membros.length < 2 ? ' (ainda não entrou)' : ''}` : `${esc(g.nome)} · ${plural(g.membros.length, 'pessoa', 'pessoas')}`} · ${plural(i.gastos.length, 'gasto', 'gastos')}</span>
    ${g.encerrado ? '<div class="aviso">🏁 Encerrado. Os gastos ficam só para consulta; toque em Reabrir lá embaixo para lançar de novo.</div>' : ''}
    <div class="grp-acoes">${g.encerrado ? '' : '<button class="btn primary" data-a="grp-gasto">Gasto</button>'}${um && g.membros.length >= 2 ? '' : '<button class="btn" data-a="grp-convidar">Convidar</button>'}<button class="btn" data-a="grp-whats" aria-label="Mandar resumo no WhatsApp">Resumo</button></div>
  </div>
  <div class="sec"><div class="sec-h"><h3>Quem deve para quem</h3></div>
    ${um ? '' : U.chips([['1', 'Simplificado'], ['0', 'Por pessoa']], grpSimples ? '1' : '0', 'grp-simples', 'Como mostrar')}
    <div class="grp-transf">${transf || '<p class="vazio-txt">Ninguém deve nada. ✓</p>'}</div>
    ${grpSimples && !um && i.transf.length ? `<p class="vazio-txt grp-nota">${plural(i.transf.length, 'Pix resolve', 'Pix resolvem')} tudo (o mínimo possível).</p>` : ''}
  </div>
  <div class="sec"><div class="sec-h"><h3>Saldo de cada um</h3></div><div class="card g grp-pessoas">${pessoas}</div></div>
  <div class="sec"><div class="sec-h"><h3>${grpAba === 'resumo' ? 'Resumo' : 'Gastos'}</h3>${gastos.length && grpAba !== 'resumo' ? `<span class="cont">${gastos.length}</span>` : ''}</div>
    ${gastos.length ? U.chips([['gastos', 'Gastos'], ['resumo', 'Resumo']], grpAba, 'grp-aba', 'Ver gastos ou resumo') : ''}
    ${!gastos.length ? '<p class="vazio-txt">Nenhum gasto ainda. Toque em Gasto para lançar o primeiro.</p>'
      : grpAba === 'resumo' ? resumoGrupoHTML(g, i.gastos) : `<div class="list g">${gastos.slice(0, 40).map(lin).join('')}</div>`}</div>
  ${acertos.length ? `<div class="sec"><div class="sec-h"><h3>Acertos</h3></div><div class="list g">${acertos.slice(0, 20).map((a) => `<div class="row"><div class="info"><div class="t">${esc(nomeEm(g, a.de))} pagou ${esc(nomeEm(g, a.para))}</div><div class="m">${C.dataBR(a.data)}${a.pix ? ' · Pix' : ''}${a.ajuste ? ' · ajuste da atualização' : ''}${a.compensacao ? ' · compensação (abate o que um deve ao outro)' : ''}${a.compensado ? ` · inclui ${fmt(a.compensado)} compensados` : ''}${a.gastoId ? ` · ${esc(((grpDados[g.id]?.gastos || []).find((y) => y.id === a.gastoId) || {}).descricao || 'gasto apagado')}` : ''}</div></div><div class="v">${fmt(a.valor)}</div>${a.criadoPor === eu ? `<button class="pg" data-a="grp-desacertar" data-id="${a.id}" aria-label="Desfazer acerto">×</button>` : ''}</div>`).join('')}</div></div>` : ''}
  <div class="sec"><div class="sec-h"><h3>Ajustes</h3></div><div class="list g">
    ${linhaConta('grp-pixmeu', '🔑', '#a1a1aa', 'Minha chave Pix', `<span class="val-d">${g.pix && g.pix[eu] ? esc(g.pix[eu]) : 'cadastrar'}</span>`)}
    ${linhaConta('grp-config', estiloDe(g)[0], '#a1a1aa', um ? 'Divisão padrão' : 'Tipo, datas e divisão padrão', `<span class="val-d">${um ? (g.padrao && g.padrao.modo !== 'igual' ? 'personalizada' : 'meio a meio') : estiloDe(g)[1]}</span>`)}
    ${um ? '' : linhaConta('grp-convidados', '👤', '#a1a1aa', 'Pessoas sem conta', `<span class="val-d">${Object.values(g.convidados || {}).filter(Boolean).length || 'adicionar'}</span>`)}
    ${Object.values(g.convidados || {}).some(Boolean) && g.criadoPor !== eu ? linhaConta('grp-assumir', '🙋', '#a1a1aa', 'Sou uma das pessoas sem conta') : ''}
    ${linhaConta('grp-ativ', '🕘', '#a1a1aa', 'Atividade', '<span class="val-d">quem mudou o quê</span>')}
    ${linhaConta('grp-encerrar', g.encerrado ? '🔓' : '🏁', '#a1a1aa', g.encerrado ? 'Reabrir' : 'Encerrar', `<span class="val-d">${g.encerrado ? 'volta para a lista' : 'quando tudo estiver acertado'}</span>`)}
    ${um && g.membros.length >= 2 ? '' : linhaConta('grp-renomear', '✏️', '#a1a1aa', um ? 'Nome da pessoa' : 'Nome do grupo', `<span class="val-d">${esc(g.nome)}</span>`)}
    ${linhaConta('grp-link', '🔗', '#a1a1aa', 'Link para quem não tem conta', `<span class="val-d">${g.publico ? 'ligado' : 'desligado'}</span>`)}
    ${modoLocal ? linhaConta('grp-sim', '🧪', '#a1a1aa', um ? 'Simular: Ana entrou' : 'Simular: Ana e Bia entraram') : ''}
    ${linhaConta('grp-sair', '🚪', '#fb7185', g.membros.length > 1 ? (um ? 'Sair desta divisão' : 'Sair do grupo') : (um ? 'Apagar esta divisão' : 'Apagar o grupo'), '', 'perigo')}
  </div></div>`;
}

// ---------- D3: grupo novo com tipo, ajustes, pessoas sem conta, atividade e encerrar ----------
function novoGrupo() {
  let estilo = 'viagem';
  abrirModal('Novo grupo', `<form id="f">
    <label>Nome do grupo</label><input name="nome" required maxlength="40" autocomplete="off" placeholder="Ex.: Viagem para Floripa, Casa, Futebol">
    <label>Tipo</label><div class="chips grp-catchips" id="g-est">${Object.entries(ESTILOS).map(([k, [e, t]]) => `<button type="button" class="chip" data-est="${k}" aria-pressed="${k === estilo}">${icone(e)} ${t}</button>`).join('')}</div>
    <div class="aviso">Depois é só convidar quem tem o app ou adicionar as pessoas sem conta (só com o nome).</div>
    <div class="acoes"><button class="btn primary">Criar</button></div></form>`);
  $$('#g-est [data-est]').forEach((b) => b.addEventListener('click', () => { estilo = b.dataset.est; $$('#g-est [data-est]').forEach((y) => y.setAttribute('aria-pressed', String(y === b))); }));
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const n = String(new FormData(ev.target).get('nome') || '').trim(); if (!n) return;
    try { grpAtual = await store.criarGrupo(n.slice(0, 40), meuNome(), null, undefined, estilo); fecharModal(); divAba = 'grupos'; trocarTela('grupo'); atividade(grpAtual, `criou o grupo ${n}`); }
    catch (e) { toast('Não deu para criar: ' + (e.code || e.message || e)); }
  });
}

// Tipo, datas, orçamento e divisão padrão (o gasto novo já começa com ela; ex.: casal 60/40).
function configGrupo() {
  const g = grupo(); if (!g) return;
  const um = G.eh11(g); const ps = participantes(g);
  const pad = g.padrao && g.padrao.modo ? g.padrao : { modo: 'igual', pesos: {} };
  let estilo = g.estilo || (um ? 'casal' : 'outro'); let modo = pad.modo;
  abrirModal(um ? 'Divisão padrão' : 'Tipo, datas e divisão padrão', `<form id="f">
    ${um ? '' : `<label>Tipo</label><div class="chips grp-catchips" id="g-est">${Object.entries(ESTILOS).map(([k, [e, t]]) => `<button type="button" class="chip" data-est="${k}" aria-pressed="${k === estilo}">${icone(e)} ${t}</button>`).join('')}</div>
    <div class="linha"><div><label>Começa</label><input name="inicio" type="date" value="${g.inicio || ''}"></div><div><label>Termina</label><input name="fim" type="date" value="${g.fim || ''}"></div></div>
    <label>Orçamento total <small>(opcional)</small></label><input name="orcamento" inputmode="decimal" placeholder="R$ 0,00" value="${g.orcamento ? String(g.orcamento).replace('.', ',') : ''}">`}
    <label>Divisão padrão dos gastos novos</label>
    <div class="chips" id="g-pmodo">${[['igual', um ? 'Meio a meio' : 'Igual'], ['pct', '%'], ['cotas', 'Cotas']].map(([k, t]) => `<button type="button" class="chip" data-pm="${k}" aria-pressed="${k === modo}">${t}</button>`).join('')}</div>
    <div id="g-ppesos">${ps.map((u) => `<div class="grp-linha"><span>${esc(nomeEm(g, u))}</span><input data-pp="${u}" inputmode="decimal" value="${(pad.pesos || {})[u] ?? ''}" placeholder="0"></div>`).join('')}</div>
    <div class="aviso" id="g-pprev"></div>
    <div class="acoes"><button class="btn primary">Salvar</button></div></form>`);
  const form = $('#f');
  const pesos = () => Object.fromEntries($$('#f [data-pp]').map((i) => [i.dataset.pp, C.parseValor(i.value) || 0]));
  const at = () => {
    $$('#g-pmodo [data-pm]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pm === modo)));
    $('#g-ppesos').hidden = modo === 'igual';
    const pr = modo === 'igual' ? null : G.calcularPartes(100, modo, ps, pesos());
    $('#g-pprev').innerHTML = modo === 'igual' ? 'Todo gasto novo começa dividido igual (dá para mudar em cada um).'
      : pr ? `Num gasto de R$ 100: ${Object.entries(pr).map(([u, v]) => `${esc(nomeEm(g, u))} ${fmt(v)}`).join(' · ')}` : `<span class="neg">${modo === 'pct' ? 'As porcentagens precisam somar 100%.' : 'Informe as cotas.'}</span>`;
  };
  $$('#g-est [data-est]').forEach((b) => b.addEventListener('click', () => { estilo = b.dataset.est; $$('#g-est [data-est]').forEach((y) => y.setAttribute('aria-pressed', String(y === b))); }));
  $$('#g-pmodo [data-pm]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.pm; at(); }));
  form.addEventListener('input', at); at();
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    if (modo !== 'igual' && !G.calcularPartes(100, modo, ps, pesos())) { toast('Confira a divisão padrão'); return; }
    const mud = { padrao: { modo, pesos: modo === 'igual' ? {} : pesos() } };
    if (!um) Object.assign(mud, { estilo, inicio: f.get('inicio') || null, fim: f.get('fim') || null, orcamento: C.parseValor(f.get('orcamento')) || null });
    store.atualizarGrupo(g.id, mud).then(() => { atividade(g.id, 'mudou o tipo, as datas ou a divisão padrão'); toast('Grupo atualizado'); }, (e) => toast('Não salvou: ' + (e.code || e.message)));
    fecharModal();
  });
}

// Pessoas sem conta (convidados): entram nos gastos só com o nome; qualquer membro lança por elas.
function convidadosGrupo() {
  const g = grupo(); if (!g) return;
  const lista = Object.entries(g.convidados || {}).filter(([, n]) => n);
  abrirModal('Pessoas sem conta', `<p class="fech-frase">Quem não usa o app entra só com o nome. Qualquer pessoa do grupo lança gastos por ela e registra os acertos. Se ela entrar depois, toca em <b>Sou uma das pessoas sem conta</b> e assume o lugar com tudo junto.</p>
    ${lista.length ? `<div class="list g">${lista.map(([k, n]) => `<div class="row"><div class="info"><div class="t">${esc(n)}</div></div><button class="pg" data-a="grp-conv-ren" data-id="${k}">Renomear</button><button class="pg" data-a="grp-conv-del" data-id="${k}" aria-label="Tirar ${esc(n)}">×</button></div>`).join('')}</div>` : ''}
    <form id="f"><label>Adicionar pessoa</label><input name="nome" maxlength="30" autocomplete="off" placeholder="Ex.: Pedro">
    <div class="acoes"><button class="btn primary">Adicionar</button></div></form>`);
  $('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const n = String(new FormData(ev.target).get('nome') || '').trim().slice(0, 30); if (!n) return;
    const k = 'p_' + store.novoId().slice(0, 10);
    store.atualizarGrupo(g.id, { [`convidados.${k}`]: n }).then(() => { atividade(g.id, `adicionou ${n} (sem conta)`); toast(`${n} entrou no grupo`); convidadosGrupo(); }, (e) => toast('Não salvou: ' + (e.code || e.message)));
  });
}
function tirarConvidado(k) {
  const g = grupo(); if (!g) return;
  const usado = (grpDados[g.id]?.gastos || []).some((s) => k in (s.pagadores || {}) || k in (s.partes || {})) || (grpDados[g.id]?.acertos || []).some((a) => a.de === k || a.para === k);
  if (usado) { toast('Essa pessoa está em gastos ou acertos: tire dela antes, ou renomeie'); return; }
  const n = g.convidados[k];
  store.atualizarGrupo(g.id, { [`convidados.${k}`]: null }).then(() => { atividade(g.id, `tirou ${n}`); fecharModal(); toast(`${n} saiu do grupo`); });
}

// Quem entrou no app assume o lugar de uma pessoa sem conta: gastos e acertos dela passam para o seu nome.
function perguntaAssumir() {
  const g = grupo(); if (!g) return;
  const lista = Object.entries(g.convidados || {}).filter(([, n]) => n); if (!lista.length) return;
  abrirModal('Você é uma destas pessoas?', `<p class="fech-frase">Alguém do grupo já lançou gastos para estas pessoas. Se uma delas é você, toque no nome: os gastos e acertos dela passam para você.</p>
    <div class="list g">${lista.map(([k, n]) => `<button class="row" data-a="grp-assumir-ok" data-id="${k}"><div class="info"><div class="t">${esc(n)}</div><div class="m">${plural((grpDados[g.id]?.gastos || []).filter((s) => k in (s.partes || {}) || k in (s.pagadores || {})).length, 'gasto', 'gastos')}</div></div></button>`).join('')}</div>
    <div class="acoes"><button class="btn" data-a="fechar-modal">Não sou nenhuma</button></div>`);
}
async function assumirConvidado(pid) {
  const g = grupo(); if (!g) return;
  const eu = usuario.uid; const x = grpDados[g.id] || { gastos: [], acertos: [] }; const nome = g.convidados[pid];
  const troca = (m) => { if (!m || !(pid in m)) return m; const o = { ...m }; o[eu] = C.r2((Number(o[eu]) || 0) + (Number(o[pid]) || 0)); delete o[pid]; return o; };
  x.gastos.filter((s) => pid in (s.pagadores || {}) || pid in (s.partes || {})).forEach((s) => {
    store.definirGasto(g.id, s.id, { ...semId(s), pagadores: troca(s.pagadores), partes: troca(s.partes), pesos: troca(s.pesos || {}) || {} });
  });
  x.acertos.filter((a) => a.de === pid || a.para === pid).forEach((a) => {
    const n = { ...semId(a), de: a.de === pid ? eu : a.de, para: a.para === pid ? eu : a.para, criadoPor: eu };
    store.removerAcertoGrupo(g.id, a.id);
    if (n.de !== n.para) store.acertarGrupo(g.id, n);
  });
  await store.atualizarGrupo(g.id, { [`convidados.${pid}`]: null });
  atividade(g.id, `assumiu o lugar de ${nome}`);
  fecharModal(); toast(`Pronto: o que era de ${nome} agora é seu`);
}

async function verAtividade() {
  const g = grupo(); if (!g) return;
  abrirModal('Atividade', '<div id="ativ-l"><p class="vazio-txt">Carregando…</p></div>');
  let l = [];
  try { l = await store.lerAtividade(g.id, 40); } catch (e) { console.warn(e); }
  const corpo = $('#ativ-l'); if (!corpo) return;
  corpo.innerHTML = l.length ? `<div class="list g">${l.map((a) => `<div class="row"><div class="info"><div class="t">${esc(nomeEm(g, a.quem))} ${esc(a.texto)}</div><div class="m">${new Date(a.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div></div></div>`).join('')}</div>`
    : '<p class="vazio-txt">Nada registrado ainda. Daqui pra frente, cada gasto lançado, mudado ou apagado e cada acerto aparecem aqui.</p>';
}

function encerrarGrupo() {
  const g = grupo(); if (!g) return;
  if (g.encerrado) { store.atualizarGrupo(g.id, { encerrado: false }).then(() => { atividade(g.id, 'reabriu'); toast('Reaberto'); }); return; }
  const aberto = Object.values(grpInfo(g).sal).some((v) => Math.abs(v) > 0.005);
  abrirModal('Encerrar', `<div class="aviso" style="margin-top:4px">${aberto ? '⚠️ Ainda tem saldo em aberto. Encerrando assim mesmo, ele continua aparecendo para quem deve, mas o grupo sai da lista principal.' : 'Tudo acertado. O grupo vai para "Encerrados", com os gastos e o resumo guardados.'}</div>
    <div class="acoes"><button class="btn" data-a="fechar-modal">Cancelar</button><button class="btn primary" id="enc-ok">Encerrar</button></div>`);
  $('#enc-ok').addEventListener('click', () => { store.atualizarGrupo(g.id, { encerrado: true }).then(() => { atividade(g.id, 'encerrou'); fecharModal(); toast('Encerrado 🏁'); trocarTela('grupos'); }); });
}

// Gasto parcelado: quantas parcelas da parte entre mim e a outra pessoa já foram pagas e quando vence a próxima.
function parcelasHTML(g, s) {
  if (G.nParcelas(s) < 2) return '';
  const eu = usuario.uid; const x = grpDados[g.id] || { gastos: [], acertos: [] };
  const pares = Object.keys(s.pagadores || {}).flatMap((p) => Object.keys(s.partes || {}).map((d) => [d, p])).filter(([d, p]) => d !== p && (d === eu || p === eu) && G.devidoNoGasto(s, d, p) > 0.005);
  return pares.map(([d, p]) => {
    const y = G.emAbertoPorGasto(x.gastos, x.acertos, d, p).find((z) => z.gasto.id === s.id); if (!y) return '';
    const st = G.situacaoParcelas(s, y.devido, y.falta); if (!st) return '';
    const quem = d === eu ? `você paga ${esc(nomeEm(g, p))}` : `${esc(nomeEm(g, d))} te paga`;
    return `<div class="m grp-parc">${st.n}x de ${fmt(st.valor)} (${quem}) · <b>${st.pagas} de ${st.n} pagas</b>${st.proxima ? ` · próxima ${C.dataBR(st.proxima)}` : ' · quitado ✓'}</div>`;
  }).join('');
}

function blocoPagamentosGasto(g, s) {
  const temDivida = Object.keys(s.pagadores || {}).some((p) => Object.keys(s.partes || {}).some((d) => d !== p && G.devidoNoGasto(s, d, p) > 0.005));
  if (!temDivida || g.encerrado) return '';
  const prog = progressoHTML(g, s, true);
  return `<div class="grp-pag">${prog ? `<div class="cap">Pagamentos deste gasto</div>${prog}` : ''}
    <button type="button" class="btn" data-a="grp-parcial-gasto" data-id="${s.id}">${Object.keys(s.pagadores || {}).includes(usuario.uid) && !Object.keys(s.partes || {}).every((u) => u === usuario.uid) ? 'Recebi uma parte deste' : 'Paguei uma parte deste'}</button></div>`;
}

// Tocar num gasto (D1): o que espelha um lançamento meu abre o lançamento; o lançado por outra pessoa no app dela
// só mostra (ela edita pela conta ou compra dela); o resto qualquer membro edita.
function abrirGasto(id) {
  if (!id) { formGasto(null); return; }
  const g = grupo(); const s = (grpDados[grpAtual]?.gastos || []).find((x) => x.id === id); if (!g || !s) return;
  const eu = usuario.uid;
  if (s.lancadoPor === eu && s.origem) {
    const l = (D[s.origem.col] || []).find((y) => y.id === s.origem.id && !y.excluida);
    if (l) { (s.origem.col === 'compras' ? formCompra : formConta)(l); return; }
  }
  if (s.lancadoPor && s.lancadoPor !== eu && s.origem) {
    const quem = Object.keys(s.pagadores || {}).map((u) => nomeEm(g, u)).join(' e ');
    abrirModal(s.descricao, `<div class="aviso" style="margin-top:4px">${C.dataBR(s.data)} · ${esc(G.catGrupo(s))}<br>Total <b>${fmt(s.valor)}</b>, pago por <b>${esc(quem)}</b><br>
      ${Object.entries(s.partes || {}).map(([u, v]) => `${esc(nomeEm(g, u))}: <b>${fmt(v)}</b>`).join(' · ')}<br>
      Veio de um lançamento de ${esc(nomeEm(g, s.lancadoPor))}: só essa pessoa muda, pela conta ou compra dela.</div>${blocoPagamentosGasto(g, s)}`);
    return;
  }
  formGasto(s);
}

// Gasto do grupo: quem pagou (uma ou várias pessoas), entre quem divide e como (igual, valor, % ou cotas).
function formGasto(x) {
  const g = grupo(); if (!g) return;
  const eu = usuario.uid; const novo = !x;
  // Gasto novo começa pela divisão padrão do grupo (ex.: casal 60/40), se houver.
  const pad = g.padrao && g.padrao.modo ? g.padrao : { modo: 'igual', pesos: {} };
  x = x || { descricao: '', valor: null, data: C.hojeISO(), categoria: 'Outros', pagadores: { [eu]: 0 }, partes: Object.fromEntries(participantes(g).map((u) => [u, 0])), modo: pad.modo, pesos: { ...(pad.pesos || {}) } };
  const pags = Object.keys(x.pagadores || {});
  const varios = pags.length > 1;
  const quem = (u) => esc(nomeEm(g, u));
  const um = G.eh11(g); // 1:1: um pagador, meio a meio ou por valor
  let catSel = novo ? (um ? 'Casa' : 'Alimentação') : G.catGrupo(x);
  const modos = um ? [['igual', 'Meio a meio'], ['valor', 'Valor'], ['itens', 'Itens']] : [['igual', 'Igual'], ['valor', 'Valor'], ['pct', '%'], ['cotas', 'Cotas'], ['itens', 'Itens']];
  // D5: conta por itens (cada item com quem consumiu; 10% e gorjeta proporcionais).
  const todos = participantes(g);
  let itens = (x.itens || []).map((i) => ({ ...i, quem: [...(i.quem || [])] }));
  if (!itens.length) itens = [{ descricao: '', valor: '', quem: [...todos] }];
  const base = !x.recDe; // cópia gerada de uma recorrência não repete de novo
  abrirModal(novo ? `Gasto · ${G.tituloGrupo(g, eu)}` : 'Editar gasto', `${novo ? '' : blocoPagamentosGasto(g, x)}<form id="f">
    ${campoValor(x.valor, 'Valor total')}
    <label>Descrição</label><input name="descricao" required maxlength="80" autocomplete="off" placeholder="Ex.: Mercado, Aluguel, Pizza" value="${esc(x.descricao)}">
    <label>Observação <small>(opcional)</small></label><input name="obs" maxlength="140" autocomplete="off" placeholder="Ex.: mesa do aniversário, pago em dinheiro" value="${esc(x.obs || '')}">
    <label>Categoria</label>
    <div class="chips grp-catchips" id="g-cat">${Object.entries(G.CATS_GRUPO).map(([k, ci]) => `<button type="button" class="chip" data-cat="${esc(k)}" aria-pressed="${k === catSel}">${icone(ci.e)} ${esc(k)}</button>`).join('')}</div>
    <div class="linha linha-vencimentos"><div><label>Pago em ${A.botao('pagoAcerto')}</label><input name="data" type="date" required value="${x.data}"></div>
      <div><label id="g-ac-lbl">${G.nParcelas(x) > 1 ? 'Vencimento da 1ª parcela' : 'Acerto em'}</label><input name="acertoEm" type="date" required value="${x.acertoEm || x.data}"></div></div>
    <label>Parcelas</label><select name="parcelas">${Array.from({ length: 24 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${n === G.nParcelas(x) ? 'selected' : ''}>${n === 1 ? 'À vista (uma vez só)' : `${n}x`}</option>`).join('')}</select>
    <p class="vazio-txt grp-nota" id="g-acerto"></p>
    <label>Quem pagou</label>
    <select name="pagou">${participantes(g).map((u) => `<option value="${u}" ${!varios && pags[0] === u ? 'selected' : ''}>${quem(u)}</option>`).join('')}${um ? '' : `<option value="*" ${varios ? 'selected' : ''}>Várias pessoas</option>`}</select>
    <div id="g-pags" ${varios ? '' : 'hidden'}>${participantes(g).map((u) => `<div class="grp-linha"><span>${quem(u)}</span><input data-pag="${u}" inputmode="decimal" placeholder="0,00" value="${x.pagadores[u] ? String(x.pagadores[u]).replace('.', ',') : ''}"></div>`).join('')}</div>
    <label>Dividir</label>
    <div class="chips" id="g-modo">${modos.map(([k, t]) => `<button type="button" class="chip" data-modo="${k}" aria-pressed="${x.modo === k}">${t}</button>`).join('')}</div>
    <div class="grp-parts">${participantes(g).map((u) => `<label class="grp-linha"><input type="checkbox" data-part="${u}" ${(x.partes || {})[u] !== undefined ? 'checked' : ''}><span>${quem(u)}</span><input data-peso="${u}" inputmode="decimal" value="${(x.pesos || {})[u] ?? ''}" placeholder="0"></label>`).join('')}</div>
    <div id="g-itens" hidden>
      <div id="g-itl"></div>
      <button type="button" class="btn" id="g-it-mais">＋ Item</button>
      <label class="chk-l"><input type="checkbox" name="servico" ${x.servico ? 'checked' : ''}> 10% de serviço</label>
      <label>Gorjeta ou extra <small>(opcional, dividido na proporção)</small></label><input name="extra" inputmode="decimal" placeholder="R$ 0,00" value="${x.extra ? String(x.extra).replace('.', ',') : ''}">
    </div>
    <div class="aviso" id="g-prev"></div>
    ${base ? `<label class="chk-l"><input type="checkbox" name="repete" ${x.repete ? 'checked' : ''}> 🔁 Repetir todo mês (aluguel, internet da casa)</label>` : '<p class="vazio-txt grp-nota">🔁 Gerado por um gasto que se repete todo mês.</p>'}
    ${botoes(!novo)}
  </form>`);
  const form = $('#f'); let modo = x.modo || 'igual';
  const rItens = () => {
    $('#g-itl').innerHTML = itens.map((it, k) => `<div class="grp-item">
      <div class="grp-item1"><input data-itd="${k}" maxlength="40" placeholder="Item ${k + 1}" value="${esc(it.descricao || '')}"><input data-itv="${k}" inputmode="decimal" placeholder="R$ 0,00" value="${it.valor ? String(it.valor).replace('.', ',') : ''}">${itens.length > 1 ? `<button type="button" class="pg" data-itx="${k}" aria-label="Tirar item">×</button>` : ''}</div>
      <div class="chips grp-catchips">${todos.map((u) => `<button type="button" class="chip" data-itq="${k}" data-u="${u}" aria-pressed="${it.quem.includes(u)}">${quem(u)}</button>`).join('')}</div></div>`).join('');
    $$('#g-itl [data-itd]').forEach((i) => i.addEventListener('input', () => { itens[i.dataset.itd].descricao = i.value; }));
    $$('#g-itl [data-itv]').forEach((i) => i.addEventListener('input', () => { itens[i.dataset.itv].valor = C.parseValor(i.value) || 0; }));
    $$('#g-itl [data-itx]').forEach((b) => b.addEventListener('click', () => { itens.splice(Number(b.dataset.itx), 1); rItens(); at(); }));
    $$('#g-itl [data-itq]').forEach((b) => b.addEventListener('click', () => {
      const it = itens[b.dataset.itq]; const u = b.dataset.u;
      it.quem = it.quem.includes(u) ? it.quem.filter((y) => y !== u) : [...it.quem, u];
      b.setAttribute('aria-pressed', String(it.quem.includes(u))); at();
    }));
  };
  rItens();
  $('#g-it-mais').addEventListener('click', () => { itens.push({ descricao: '', valor: '', quem: [...todos] }); rItens(); at(); });
  // "Acerto em" acompanha o "Pago em" até a pessoa mexer nele (padrão: mesmo dia).
  let acertoMexido = !!x.acertoEm && x.acertoEm !== x.data;
  form.acertoEm.addEventListener('input', () => { acertoMexido = true; });
  form.data.addEventListener('input', () => { if (!acertoMexido) form.acertoEm.value = form.data.value; });
  const ler = () => {
    const f = new FormData(form);
    if (modo === 'itens') {
      const r = G.partesPorItens(itens, { servico: f.get('servico') === 'on', extra: C.parseValor(f.get('extra')) || 0 });
      const valor = r ? r.total : 0;
      form.valor.value = valor ? valor.toFixed(2).replace('.', ',') : '';
      const pagadores = f.get('pagou') === '*'
        ? Object.fromEntries($$('#f [data-pag]').map((i) => [i.dataset.pag, C.parseValor(i.value) || 0]).filter(([, v]) => v > 0))
        : { [f.get('pagou')]: valor };
      return { valor, part: r ? Object.keys(r.partes) : [], pesos: {}, pagadores, partes: r ? r.partes : null, itens: r };
    }
    const valor = C.parseValor(f.get('valor')) || 0;
    const part = $$('#f [data-part]').filter((c) => c.checked).map((c) => c.dataset.part);
    const pesos = Object.fromEntries($$('#f [data-peso]').map((i) => [i.dataset.peso, C.parseValor(i.value) || 0]));
    const pagadores = f.get('pagou') === '*'
      ? Object.fromEntries($$('#f [data-pag]').map((i) => [i.dataset.pag, C.parseValor(i.value) || 0]).filter(([, v]) => v > 0))
      : { [f.get('pagou')]: valor };
    return { valor, part, pesos, pagadores, partes: G.calcularPartes(valor, modo, part, pesos) };
  };
  const at = () => {
    const l = ler();
    $('#g-pags').hidden = new FormData(form).get('pagou') !== '*';
    $$('#g-modo [data-modo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === modo)));
    $$('#f [data-peso]').forEach((i) => { i.hidden = modo === 'igual'; i.placeholder = modo === 'pct' ? '%' : modo === 'cotas' ? 'cotas' : '0,00'; });
    $('#g-itens').hidden = modo !== 'itens'; $('#f .grp-parts').hidden = modo === 'itens'; form.valor.readOnly = modo === 'itens';
    const somaPag = C.r2(Object.values(l.pagadores).reduce((t, v) => t + v, 0));
    $('#g-prev').innerHTML = !(l.valor > 0) ? 'Informe o valor.'
      : Math.abs(somaPag - l.valor) > 0.005 ? `<span class="neg">Os pagamentos somam ${fmt(somaPag)}, e o total é ${fmt(l.valor)}.</span>`
      : !l.partes ? `<span class="neg">${modo === 'pct' ? 'As porcentagens precisam somar 100%.' : modo === 'valor' ? 'Os valores precisam somar o total.' : modo === 'itens' ? 'Informe o valor e quem consumiu cada item.' : 'Escolha quem divide.'}</span>`
      : (l.itens ? `Itens ${fmt(l.itens.subtotal)}${l.itens.servico ? ` + 10% ${fmt(l.itens.servico)}` : ''}${l.itens.extra ? ` + extra ${fmt(l.itens.extra)}` : ''}<br>` : '') + Object.entries(l.partes).map(([u, v]) => `${quem(u)}: <b>${fmt(v)}</b>`).join(' · ');
    // O que muda de mão para mim, e em que mês pesa.
    const liq = C.r2((l.pagadores[eu] || 0) - ((l.partes || {})[eu] || 0));
    const ac = form.acertoEm.value; const np = Number(form.parcelas.value) || 1;
    $('#g-ac-lbl').textContent = np > 1 ? 'Vencimento da 1ª parcela' : 'Acerto em';
    const ult = ac && np > 1 ? G.dataParcela(ac, np - 1) : ac;
    $('#g-acerto').innerHTML = !l.partes || !ac || Math.abs(liq) < 0.005 ? 'Nada muda de mão para você neste gasto.'
      : np > 1 ? `Vira <b>${np} ${liq < 0 ? 'contas a pagar' : 'entradas'} de ${fmt(Math.abs(liq) / np)}</b>, uma por mês, de ${C.nomeMes(ac.slice(0, 7)).toLowerCase()} a ${C.nomeMes(ult.slice(0, 7)).toLowerCase()}.<br>Vencimentos: ${Array.from({ length: np }, (_, k) => C.dataBR(G.dataParcela(ac, k))).join(', ')}`
      : liq < 0 ? `Vira <b>conta a pagar de ${fmt(-liq)}</b> em ${C.dataBR(ac)} (pesa em ${C.nomeMes(ac.slice(0, 7)).toLowerCase()}).`
      : `Vira <b>entrada de ${fmt(liq)}</b> em ${C.dataBR(ac)}.`;
  };
  $$('#g-modo [data-modo]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.modo; at(); }));
  $$('#g-cat [data-cat]').forEach((b) => b.addEventListener('click', () => { catSel = b.dataset.cat; $$('#g-cat [data-cat]').forEach((y) => y.setAttribute('aria-pressed', String(y === b))); }));
  form.addEventListener('input', at); form.addEventListener('change', at); at();
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const l = ler(); const f = new FormData(form);
    if (!(l.valor > 0)) { erroCampo(form.valor, MSG_VALOR); return; }
    if (Math.abs(Object.values(l.pagadores).reduce((t, v) => t + v, 0) - l.valor) > 0.005) { toast('Os pagamentos precisam somar o total'); return; }
    if (!l.partes) { toast('Confira a divisão'); return; }
    store.definirGasto(g.id, x.id || store.novoId(), {
      descricao: f.get('descricao').trim(), obs: String(f.get('obs') || '').trim(), parcelas: Number(f.get('parcelas')) || 1, valor: l.valor, data: f.get('data'), acertoEm: f.get('acertoEm') || f.get('data'), catGrupo: catSel, categoria: G.catPessoal(catSel),
      pagadores: l.pagadores, partes: l.partes, modo, pesos: modo === 'igual' || modo === 'itens' ? {} : Object.fromEntries(Object.entries(l.pesos).filter(([u]) => l.part.includes(u))),
      ...(modo === 'itens' ? { itens: itens.filter((i) => Number(i.valor) > 0 && i.quem.length).map((i) => ({ descricao: String(i.descricao || '').trim(), valor: C.r2(Number(i.valor)), quem: i.quem })), servico: f.get('servico') === 'on', extra: C.parseValor(f.get('extra')) || 0 } : {}),
      ...(base ? { repete: f.get('repete') === 'on', ...(x.repete && f.get('repete') !== 'on' ? { ateYm: C.hojeISO().slice(0, 7) } : {}) } : { recDe: x.recDe }),
      criadoPor: x.criadoPor || eu, criadoEm: x.criadoEm || Date.now(), ...(novo ? {} : { editadoPor: eu }),
      ...(x.autor ? { autor: x.autor } : {}), ...(x.migrado ? { migrado: true } : {}),
    });
    atividade(g.id, `${novo ? 'lançou' : 'mudou'} ${f.get('descricao').trim()} · ${fmt(l.valor)}${!novo && x.valor !== l.valor ? ` (era ${fmt(x.valor)})` : ''}`);
    fecharModal(); toast(novo ? 'Gasto lançado no grupo' : 'Gasto atualizado');
  });
  ligarExcluir(() => { atividade(g.id, `apagou ${x.descricao} · ${fmt(x.valor)}`); return store.removerGasto(g.id, x.id); }, () => { store.definirGasto(g.id, x.id, semId(x)); toast('Exclusão desfeita'); });
}

function carregarQR() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  return carregarScript(QR_LIB, QR_SRI, 12000, 'QR').then(() => window.qrcode);
}

// Pagar com Pix: copia e cola com o valor já preenchido e o QR (para pagar de outro aparelho).
function pagarPix(t) {
  const g = grupo(); if (!g) return;
  const chave = g.pix && g.pix[t.para];
  const nome = (g.nomes && g.nomes[t.para]) || '';
  if (!chave) {
    abrirModal('Pagar com Pix', `<div class="aviso" style="margin-top:4px">${esc(nome || 'Essa pessoa')} ainda não cadastrou a chave Pix neste grupo. Peça para ela abrir o grupo e tocar em <b>Minha chave Pix</b>. Se já pagou por fora, registre o acerto.</div>
      <div class="acoes"><button class="btn primary" data-a="grp-acertar-t">Já paguei ${fmt(t.valor)}</button></div>`);
    grpPendente = t; return;
  }
  const cod = G.pixCopiaECola({ chave, nome, valor: t.valor, descricao: g.nome });
  grpPendente = t;
  abrirModal('Pagar com Pix', `<p class="fech-frase">Pague <b>${fmt(t.valor)}</b> para <b>${esc(nome)}</b>. Copie o código e cole no app do seu banco, em Pix → Copia e cola.</p>
    <textarea class="grp-cod" readonly rows="3">${esc(cod)}</textarea>
    <div class="acoes"><button type="button" class="btn" data-a="grp-copiar">Copiar código</button></div>
    <div class="grp-qr" id="grp-qr" aria-label="QR Code do Pix"></div>
    <div class="acoes"><button class="btn primary" data-a="grp-acertar-t">Já paguei</button></div>`);
  grpCodigo = cod;
  carregarQR().then((qr) => { const q = qr(0, 'M'); q.addData(cod); q.make(); const el = $('#grp-qr'); if (el) el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }).catch(() => { const el = $('#grp-qr'); if (el) el.textContent = 'QR indisponível agora; o código acima funciona.'; });
}
let grpPendente = null;
let grpCodigo = '';

async function compartilhar(titulo, texto) {
  if (navigator.share) { try { await navigator.share({ title: titulo, text: texto }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  navigator.clipboard?.writeText(texto).then(() => toast('Texto copiado ✓'), () => toast('Não consegui copiar'));
}

// Acerto com valor editável (D4): dá para registrar só uma parte (ex.: pagou 100 dos 247,50).
// Pagamento parcial (D4), do saldo geral ou de um gasto específico (ex.: o celular pago em parcelas, com histórico).
// Gastos em que `de` deve a `para`, com quanto falta em cada um (os pagamentos ligados ao gasto já descontados).
function gastosEmAberto(g, de, para) {
  const x = grpDados[g.id] || { gastos: [], acertos: [] };
  const lig = G.pagamentosPorGasto(x.acertos, de, para);
  return G.emAbertoPorGasto(x.gastos, x.acertos, de, para).map((y) => ({ s: y.gasto, devido: y.devido, pago: y.pago, falta: y.falta, lista: (lig[y.gasto.id] || {}).lista || [] }))
    .sort((p, q) => (q.s.data || '').localeCompare(p.s.data || ''));
}
// O que cada um já pagou deste gasto (só aparece quando há pagamento ligado a ele).
function progressoGasto(g, s) {
  const x = grpDados[g.id] || { acertos: [] };
  const pares = new Set(x.acertos.filter((a) => a.gastoId === s.id).map((a) => `${a.de}|${a.para}`));
  return [...pares].map((k) => {
    const [de, para] = k.split('|');
    const devido = G.devidoNoGasto(s, de, para); const p = G.pagamentosPorGasto(x.acertos, de, para)[s.id] || { pago: 0, lista: [] };
    const fifo = G.emAbertoPorGasto(x.gastos || [], x.acertos, de, para).find((y) => y.gasto.id === s.id);
    const falta = fifo ? fifo.falta : C.r2(Math.max(0, devido - p.pago));
    return { de, para, devido, pago: p.pago, falta, abatido: C.r2(Math.max(0, devido - p.pago - falta)), lista: p.lista };
  });
}
function progressoHTML(g, s, completo) {
  return progressoGasto(g, s).map((p) => {
    const pc = p.devido ? Math.min(1, (p.devido - p.falta) / p.devido) : 1;
    const quem = `${esc(nomeEm(g, p.de))} → ${esc(nomeEm(g, p.para))}`;
    return `<div class="grp-prog">
      <div class="grp-prog1"><span>${quem}</span><span>${p.falta <= 0.005 ? '✓ quitado' : `pago ${fmt(p.pago)} de ${fmt(p.devido)} · faltam <b>${fmt(p.falta)}</b>`}${p.abatido > 0.005 && p.falta > 0.005 ? ` <small>(${fmt(p.abatido)} pagos pelo saldo geral)</small>` : ''}</span></div>
      <div class="barra"><div style="width:${(pc * 100).toFixed(1)}%"></div></div>
      ${completo ? `<div class="grp-hist">${p.lista.map((a) => `<div><span>${C.dataBR(a.data)}</span><b>${fmt(a.valor)}</b></div>`).join('')}</div>` : ''}</div>`;
  }).join('');
}

// t: { de, para, valor } (a dívida entre os dois); gastoPre: já abre ligado a este gasto.
function acertarParcial(t, gastoPre = null) {
  const g = grupo(); if (!g || !t) return;
  const eu = usuario.uid;
  const abertos = gastosEmAberto(g, t.de, t.para).filter((y) => y.falta > 0.005 || (gastoPre && y.s.id === gastoPre));
  abrirModal(t.de === eu ? 'Paguei uma parte' : t.para === eu ? 'Recebi uma parte' : 'Pagou uma parte', `<form id="f">
    <p class="fech-frase">${t.de === eu ? `Você deve <b>${fmt(t.valor)}</b> a ${esc(nomeEm(g, t.para))}.` : t.para === eu ? `${esc(nomeEm(g, t.de))} te deve <b>${fmt(t.valor)}</b>.` : `${esc(nomeEm(g, t.de))} deve <b>${fmt(t.valor)}</b> a ${esc(nomeEm(g, t.para))}.`} Quanto foi pago agora?</p>
    ${campoValor(null, 'Valor pago')}
    ${abertos.length ? `<label>De qual gasto</label><select name="gastoId"><option value="">Do saldo geral</option>${abertos.map((y) => `<option value="${y.s.id}" ${y.s.id === gastoPre ? 'selected' : ''}>${esc(y.s.descricao)} · faltam ${fmt(y.falta)}</option>`).join('')}</select>` : ''}
    <div class="aviso" id="ac-prev"></div>
    <div class="acoes"><button type="button" class="btn" data-a="fechar-modal">Cancelar</button><button class="btn primary">Registrar</button></div></form>`);
  const form = $('#f');
  const sel = () => abertos.find((y) => form.gastoId && y.s.id === form.gastoId.value) || null;
  const teto = () => { const y = sel(); return y ? Math.min(t.valor, y.falta) : t.valor; };
  const at = () => {
    const v = C.parseValor(form.valor.value) || 0; const y = sel(); const max = teto();
    $('#ac-prev').innerHTML = !(v > 0) ? (y ? `Do ${esc(y.s.descricao)} faltam <b>${fmt(y.falta)}</b>.` : 'Informe o valor.')
      : v > max + 0.005 ? `<span class="neg">Maior que o que falta (${fmt(max)}).</span>`
      : y ? `${esc(y.s.descricao)}: depois disso ${v < y.falta - 0.005 ? `faltam <b>${fmt(C.r2(y.falta - v))}</b>` : 'fica quitado ✓'}. No total ainda faltam ${fmt(C.r2(t.valor - v))}.`
      : v < t.valor - 0.005 ? `Depois disso ainda faltam <b>${fmt(C.r2(t.valor - v))}</b>.` : 'Esse valor quita tudo (é o mesmo que tocar em Acertado).';
  };
  form.addEventListener('input', at); form.addEventListener('change', at); at();
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = C.parseValor(form.valor.value); const max = teto(); const y = sel();
    if (!(v > 0) || v > max + 0.005) { erroCampo(form.valor, `Informe um valor entre R$ 0,01 e ${fmt(max)}`); return; }
    fecharModal(); registrarAcerto({ ...t, valor: C.r2(v), gastoId: y ? y.s.id : null, gastoNome: y ? y.s.descricao : '' });
  });
}
// "Paguei uma parte deste" a partir do gasto: a dívida entre os dois vem de "quem deve para quem" por pessoa.
function parcialDoGasto(id) {
  const g = grupo(); if (!g) return;
  const s = (grpDados[g.id]?.gastos || []).find((y) => y.id === id); if (!s) return;
  const eu = usuario.uid;
  const pares = Object.keys(s.pagadores || {}).flatMap((p) => Object.keys(s.partes || {}).map((d) => [d, p])).filter(([d, p]) => d !== p && G.devidoNoGasto(s, d, p) > 0.005);
  const par = pares.find(([d, p]) => d === eu || p === eu) || pares[0]; if (!par) { toast('Ninguém deve nada neste gasto'); return; }
  // Sem compensação: o teto é o que falta nos gastos desta direção (de quem deve para quem pagou).
  const x = grpDados[g.id];
  const falta = C.r2(G.emAbertoPorGasto(x.gastos, x.acertos, par[0], par[1]).reduce((t, y) => t + y.falta, 0));
  if (!(falta > 0.005)) { toast('Este gasto já está pago'); return; }
  fecharModal(); acertarParcial({ de: par[0], para: par[1], valor: falta }, s.id);
}

// "Acertado" quita tudo entre os dois. Se a outra pessoa também tem gastos em aberto com quem paga (ex.: a Rafa deve
// as parcelas da calça e eu devo o celular), registra a compensação: ela "paga" o que deve e eu pago isso + o líquido.
// O dinheiro que muda de mão é o mesmo; os dois lados ficam quitados, gasto por gasto.
function acertarTudoGrupo(t) {
  const g = grupo(); if (!g || !t) return;
  const x = grpDados[g.id] || { gastos: [], acertos: [] };
  const direto = G.eh11(g) || !grpSimples;
  const volta = direto ? C.r2(G.emAbertoPorGasto(x.gastos, x.acertos, t.para, t.de).reduce((s, y) => s + y.falta, 0)) : 0;
  if (volta > 0.005) {
    atividade(g.id, `compensou ${fmt(volta)}: ${nomeEm(g, t.para)} → ${nomeEm(g, t.de)}`);
    store.acertarGrupo(g.id, { de: t.para, para: t.de, valor: volta, data: C.hojeISO(), em: Date.now(), criadoPor: usuario.uid, compensacao: true });
  }
  registrarAcerto({ ...t, valor: C.r2(t.valor + volta), compensado: volta });
}

function registrarAcerto(t) {
  const g = grupo(); if (!g || !t) return;
  const pix = !!(g.pix && g.pix[t.para]);
  atividade(g.id, `registrou acerto: ${nomeEm(g, t.de)} → ${nomeEm(g, t.para)} ${fmt(t.valor)}${t.gastoNome ? ` (${t.gastoNome})` : ''}`);
  store.acertarGrupo(g.id, { de: t.de, para: t.para, valor: t.valor, data: C.hojeISO(), em: Date.now(), criadoPor: usuario.uid, pix, ...(t.gastoId ? { gastoId: t.gastoId } : {}), ...(t.compensado ? { compensado: t.compensado } : {}) }).then((id) => {
    toast(`${nomeEm(g, t.de)} → ${nomeEm(g, t.para)}: ${fmt(C.r2(t.valor - (t.compensado || 0)))}${t.gastoNome ? ` do ${t.gastoNome}` : ''} registrado${t.compensado ? ' (com compensação)' : ''}`, () => store.removerAcertoGrupo(g.id, id));
  });
}

async function convidarGrupo() {
  const g = grupo(); if (!g) return;
  try {
    const um = G.eh11(g);
    const cod = await store.conviteGrupo(g.id, g.nome, meuNome(), um ? '1:1' : undefined);
    const url = `${location.origin}${location.pathname}?grupo=${cod}${modoLocal && new URLSearchParams(location.search).has('local') ? '&local' : ''}`;
    compartilhar(um ? 'Dividir contas' : `Grupo ${g.nome}`, um
      ? `${meuNome()} te chamou para dividir as contas, só vocês dois, no Moss. Abra o link e entre com a sua conta Google (código ${cod}, vale 2 dias): ${url}`
      : `${meuNome()} te chamou para o grupo "${g.nome}" no Moss, para dividir as contas. Abra o link e entre com a sua conta Google (código ${cod}, vale 2 dias): ${url}`);
  } catch (e) { toast('Não deu para gerar o convite: ' + (e.message || e)); }
}

async function abrirConviteGrupo(cod) {
  if (!(await humanoNoModal())) return true;
  let conv = null;
  try { conv = await store.lerConviteGrupo(cod); } catch (e) { console.warn(e); }
  if (!conv) return false;
  if (!(conv.expira > Date.now())) { toast('Esse convite venceu. Peça um novo.'); return true; }
  if (grupos.some((g) => g.id === conv.gid)) { grpAtual = conv.gid; trocarTela('grupo'); return true; }
  const um = conv.tipo === '1:1';
  abrirModal(um ? 'Dividir contas' : 'Entrar no grupo', `<div class="aviso" style="margin-top:4px">${um ? `<b>${esc(conv.nome)}</b> te chamou para dividir as contas, só vocês dois.<br>Os dois veem os gastos divididos e quanto cada um deve.` : `<b>${esc(conv.nome)}</b> te chamou para o grupo <b>${esc(conv.grupo)}</b>.<br>Os membros veem os gastos do grupo e o saldo de cada um.`} O resto das suas finanças continua só seu.</div>
    <div class="acoes"><button class="btn" data-a="fechar-modal">Agora não</button><button class="btn primary" id="grp-entrar">Entrar</button></div>`);
  $('#grp-entrar').addEventListener('click', async (ev) => {
    const b = ev.currentTarget; b.disabled = true;
    try { await store.entrarGrupo(cod, conv, meuNome()); fecharModal(); toast(um ? `Pronto: você e ${conv.nome} dividem as contas` : `Você entrou em ${conv.grupo}`); grpAtual = conv.gid; divAba = um ? '11' : 'grupos'; trocarTela('grupo'); setTimeout(() => { if (grpAtual === conv.gid) perguntaAssumir(); }, 1500); }
    catch (e) { b.disabled = false; toast(um && (e.code === 'permission-denied' || /duas pessoas/.test(e.message || '')) ? 'Essa divisão já tem duas pessoas.' : 'Não deu para entrar: ' + (e.code || e.message || e)); }
  });
  return true;
}

function codigoQualquer() {
  abrirModal('Entrar com código', `<form id="f">
    <label>Código ou link do convite</label><input name="cod" required autocomplete="off" autocapitalize="off" placeholder="Ex.: k7m2x9qpaz">
    <div class="acoes"><button class="btn primary">Continuar</button></div></form>`);
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const txt = String(new FormData(ev.target).get('cod') || '').trim();
    const cod = (txt.match(/(?:grupo|convite)=([a-z0-9]+)/i) || [null, txt])[1].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cod.length < 6) { toast('Código inválido'); return; }
    if (!(await abrirConviteGrupo(cod))) abrirConvite(cod);
  });
}

function campoTexto(titulo, rot, valor, aoSalvar, dica = '') {
  abrirModal(titulo, `<form id="f"><label>${rot}</label><input name="v" maxlength="77" autocomplete="off" value="${esc(valor || '')}">${dica ? `<div class="aviso">${dica}</div>` : ''}
    <div class="acoes"><button class="btn primary">Salvar</button></div></form>`);
  $('#f').addEventListener('submit', (ev) => { ev.preventDefault(); aoSalvar(String(new FormData(ev.target).get('v') || '').trim()); fecharModal(); });
}

// Página só de leitura (?ver=token), para quem não tem conta: abre sem login.
// Turnstile antes de abrir um convite (1:1 ou grupo); fecha o modal se não passar.
async function humanoNoModal() {
  if (modoLocal) return true;
  let abriu = false;
  const ok = await verificarHumano(() => { abriu = true; abrirModal('Convite', '<div class="ts"></div>'); return $('#modal-corpo .ts'); });
  if (abriu) fecharModal();
  if (!ok) toast('Não deu para confirmar que você não é um robô. Tente de novo.');
  return ok;
}

async function mostrarPublico(tok) {
  $('#login').classList.add('hidden'); $('#app').classList.add('hidden');
  const el = $('#publico'); el.classList.remove('hidden');
  const topo = (t) => `<main><div class="pl-topo"><span class="cap">Moss</span><h1>${t}</h1></div><div class="ts"></div></main>`;
  if (!modoLocal && !(await verificarHumano(() => { el.innerHTML = topo('Link do grupo'); return el.querySelector('.ts'); }))) {
    el.innerHTML = topo('Não deu para confirmar'); el.querySelector('.ts').innerHTML = '<p class="vazio-txt">Recarregue a página para tentar de novo.</p>'; return;
  }
  let d = null;
  try { d = await store.lerPublico(tok); } catch (e) { console.warn(e); }
  if (!d) { el.innerHTML = '<main><div class="pl-topo"><span class="cap">Moss</span><h1>Link indisponível</h1></div><p class="vazio-txt">Este link foi desligado ou não existe.</p></main>'; return; }
  const f = (v) => brl.format(v || 0);
  el.innerHTML = `<main>
    <div class="pl-topo"><span class="cap">Grupo · só leitura</span><h1>${esc(d.nome)}</h1></div>
    <div class="sec"><div class="sec-h"><h3>Quem deve para quem</h3></div>
      ${d.transf.length ? `<div class="grp-transf">${d.transf.map((t) => `<div class="grp-t"><div class="grp-t1"><span>${esc(t.de)} <i>→</i> ${esc(t.para)}</span><b>${f(t.valor)}</b></div></div>`).join('')}</div>` : '<p class="vazio-txt">Tudo acertado. ✓</p>'}</div>
    <div class="sec"><div class="sec-h"><h3>Saldo de cada um</h3></div><div class="card g grp-pessoas">${d.pessoas.map((p) => `<div class="grp-p"><span>${esc(p.nome)}</span><b class="${p.saldo < -0.005 ? 'neg' : p.saldo > 0.005 ? 'pos' : ''}">${p.saldo > 0.005 ? '+' : p.saldo < -0.005 ? '−' : ''}${f(Math.abs(p.saldo))}</b></div>`).join('')}</div></div>
    <div class="sec"><div class="sec-h"><h3>Últimos gastos</h3></div><div class="list g">${d.gastos.map((s) => `<div class="row"><div class="info"><div class="t">${esc(s.descricao)}</div><div class="m">${C.dataBR(s.data)} · ${esc(s.quem)} pagou</div></div><div class="v">${f(s.valor)}</div></div>`).join('') || '<div class="row"><div class="info"><div class="m">Nenhum gasto.</div></div></div>'}</div></div>
    <p class="rodape">Atualizado em ${new Date(d.atualizado || Date.now()).toLocaleString('pt-BR')}. Para lançar gastos, entre no app com uma conta Google.</p>
  </main>`;
}

// ---------------- Eventos ----------------
const ACOES = {
  'ia-insight': () => iaInsight(),
  'ia-pergunte': () => iaPergunte(),
  'ia-toggle': () => {
    const off = !prefs().iaDesligada;
    salvarPrefs({ iaDesligada: off });
    toast(off ? 'Insights com IA desligados. Nada mais vai para o Gemini.' : 'Insights com IA ligados');
  },
  'as-ver': (id) => asVer(id),
  'as-ocultar': (id) => asOcultar(id),
  'as-ano': (id) => { asAno = Number(id); entrar = true; render(); },
  'cx-ok': (id) => cxConfirmar(id),
  'cx-ign': (id) => cxIgnorar(id),
  'cx-todos': () => cxConfirmarTodos(),
  'of-buscar': () => ofBuscar(),
  'ir-of': () => trocarTela('openfinance'),
  'of-ajustar': (id) => ofAjustar(id),
  'of-ligar': (id) => { const it = D.ofItens.find((x) => x.id === id); if (it) store.atualizar('ofItens', id, { ativo: it.ativo === false }); },
  'rg-del': (id) => {
    const r = D.regras.find((x) => x.id === id); if (!r) return;
    store.remover('regras', id);
    toast(`Regra "${r.chave}" apagada`, () => store.definir('regras', id, { chave: r.chave, categoria: r.categoria }));
  },
  'rg-nova': () => campoTexto('Nova regra', 'Nome do lugar (como aparece no banco)', '', (n) => {
    const chave = K.chaveLoja(n); if (!chave) return;
    store.definir('regras', K.idRegra(chave), { chave, categoria: 'Outros' });
    toast('Regra criada. Escolha a categoria na lista.');
  }, 'Ex.: ifood, padaria pao quente. Vale quando a descrição do gasto for exatamente essa.'),
  'ir-grupos': () => trocarTela('grupos'),
  'ir-grupo': (id) => { grpAtual = id; divAba = G.eh11(grupo(id)) ? '11' : 'grupos'; trocarTela('grupo'); },
  'div-aba': (id) => { divAba = id; render(); },
  'div-pessoa': (id) => abrirPessoaDiv(id),
  'div-pessoa-ir': (id) => { fecharModal(); if (id === 'conexao') ACOES['ir-dividir'](); else ACOES['ir-grupo'](id); },
  'grp-aba': (id) => { grpAba = id; render(); },
  'grp-11-novo': () => campoTexto('Nova pessoa', 'Com quem você divide?', '', async (n) => {
    if (!n) return;
    try { grpAtual = await store.criarGrupo(n.slice(0, 40), meuNome(), null, '1:1'); divAba = '11'; trocarTela('grupo'); setTimeout(convidarGrupo, 300); } catch (e) { toast('Não deu para criar: ' + (e.code || e.message || e)); }
  }, 'Ex.: Rafa, Pedro. Depois mande o convite: a pessoa entra com a conta Google dela e o nome dela aparece aqui.'),
  'grp-novo': () => novoGrupo(),
  'grp-de-conexao': async () => {
    const c = conexaoAtiva(); if (!c) return;
    try { grpAtual = await store.criarGrupo(`Eu e ${nomeOutro(c)}`.slice(0, 40), meuNome(), c); trocarTela('grupo'); } catch (e) { toast('Não deu para criar: ' + (e.code || e.message || e)); }
  },
  'grp-codigo': () => codigoQualquer(),
  'grp-gasto': (id) => abrirGasto(id),
  'grp-simples': (id) => { grpSimples = id === '1'; render(); },
  'grp-config': () => configGrupo(),
  'grp-convidados': () => convidadosGrupo(),
  'grp-conv-del': (k) => tirarConvidado(k),
  'grp-conv-ren': (k) => { const g = grupo(); if (!g) return; campoTexto('Renomear', 'Nome', g.convidados[k], (v) => { if (v) store.atualizarGrupo(g.id, { [`convidados.${k}`]: v.slice(0, 30) }); }); },
  'grp-assumir': () => perguntaAssumir(),
  'grp-assumir-ok': (k) => assumirConvidado(k),
  'grp-ativ': () => verAtividade(),
  'grp-encerrar': () => encerrarGrupo(),
  'grp-pix': (k) => { const t = grpInfo(grupo()).transf[Number(k)]; if (t) pagarPix(t); },
  'grp-cobrar': (k) => {
    const g = grupo(); const t = grpInfo(g).transf[Number(k)]; if (!t) return;
    const chave = g.pix && g.pix[usuario.uid];
    const cod = chave ? G.pixCopiaECola({ chave, nome: meuNome(), valor: t.valor, descricao: g.nome }) : '';
    compartilhar('Pix', `Oi, ${nomeEm(g, t.de)}! Do grupo "${g.nome}", ficou ${brl.format(t.valor)} para mim.${cod ? ` Pix copia e cola:\n${cod}` : ''}`);
    if (!chave) toast('Cadastre sua chave Pix no grupo para mandar o código junto');
  },
  'grp-acertar': (k) => acertarTudoGrupo(grpInfo(grupo()).transf[Number(k)]),
  'grp-parcial-gasto': (id) => parcialDoGasto(id),
  'grp-parcial': (k) => acertarParcial(grpInfo(grupo()).transf[Number(k)]),
  'grp-acertar-t': () => { fecharModal(); registrarAcerto(grpPendente); grpPendente = null; },
  'grp-copiar': () => { navigator.clipboard?.writeText(grpCodigo).then(() => toast('Código Pix copiado ✓'), () => toast('Não consegui copiar')); },
  'grp-desacertar': (id) => {
    const gid = grpAtual; const a = (grpDados[gid]?.acertos || []).find((x) => x.id === id);
    store.removerAcertoGrupo(gid, id);
    toast('Acerto desfeito', a ? () => store.acertarGrupo(gid, semId(a)) : undefined);
  },
  'grp-convidar': () => convidarGrupo(),
  'grp-whats': () => {
    const g = grupo(); const i = grpInfo(g);
    const nomes = Object.fromEntries(Object.keys(i.sal).map((u) => [u, (g.nomes || {})[u] || (g.convidados || {})[u] || 'Alguém']));
    const txt = G.textoResumo(g.nome, G.simplificar(i.sal), nomes, (v) => brl.format(v)) + (g.publico ? `\n\nAcompanhe: ${location.origin}${location.pathname}?ver=${g.publico}` : '');
    if (navigator.share) compartilhar(g.nome, txt); else window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
  },
  'grp-pixmeu': () => {
    const g = grupo(); if (!g) return;
    campoTexto('Minha chave Pix', 'Chave (CPF, celular, e-mail ou aleatória)', g.pix && g.pix[usuario.uid], (v) => {
      store.atualizarGrupo(g.id, { [`pix.${usuario.uid}`]: v || null }).then(() => toast(v ? 'Chave Pix salva' : 'Chave removida'), (e) => toast('Não salvou: ' + (e.code || e.message)));
    }, 'Só os membros deste grupo veem a chave. Ela entra no código Pix que eles geram para te pagar.');
  },
  'grp-renomear': () => {
    const g = grupo(); if (!g) return;
    campoTexto('Nome do grupo', 'Nome', g.nome, (v) => { if (v) store.atualizarGrupo(g.id, { nome: v.slice(0, 40) }); });
  },
  'grp-link': () => {
    const g = grupo(); if (!g) return;
    const url = (t) => `${location.origin}${location.pathname}?ver=${t}${modoLocal && new URLSearchParams(location.search).has('local') ? '&local' : ''}`;
    if (!g.publico) {
      const tok = tokenNovo();
      store.atualizarGrupo(g.id, { publico: tok }).then(() => { g.publico = tok; publicarGrupo(g.id); compartilhar(`Grupo ${g.nome}`, `Acompanhe o grupo "${g.nome}" (só leitura, sem precisar de conta): ${url(tok)}`); render(); });
      return;
    }
    abrirModal('Link para quem não tem conta', `<div class="aviso" style="margin-top:4px">Quem tem o link vê os nomes, o saldo de cada um e os últimos gastos do grupo, sem entrar no app. Não dá para lançar nem mudar nada.</div>
      <div class="acoes"><button class="btn danger" id="lk-off">Desligar link</button><button class="btn primary" id="lk-env">Enviar link</button></div>`);
    $('#lk-env').addEventListener('click', () => { fecharModal(); compartilhar(`Grupo ${g.nome}`, `Acompanhe o grupo "${g.nome}" (só leitura): ${url(g.publico)}`); });
    $('#lk-off').addEventListener('click', () => { const t = g.publico; store.atualizarGrupo(g.id, { publico: null }).then(() => store.despublicar(t)); delete grpPublicado[t]; fecharModal(); toast('Link desligado'); });
  },
  'grp-sim': () => { if (store.simular?.grupo) { store.simular.grupo(grpAtual); toast('🧪 Ana e Bia entraram e a Bia lançou um churrasco'); } },
  'grp-sair': () => {
    const g = grupo(); if (!g) return;
    const sozinho = g.membros.length === 1;
    abrirModal(sozinho ? 'Apagar o grupo' : 'Sair do grupo', `<div class="aviso" style="margin-top:4px">${sozinho ? 'Você é a última pessoa do grupo: os gastos e acertos serão apagados. Não dá para desfazer.' : `Você deixa de ver o grupo ${esc(g.nome)}. Os gastos e o seu saldo continuam lá para os outros. Para voltar, é preciso um convite novo.`}</div>
      <div class="acoes"><button class="btn" data-a="fechar-modal">Cancelar</button><button class="btn danger" id="gs-ok">${sozinho ? 'Apagar' : 'Sair'}</button></div>`);
    $('#gs-ok').addEventListener('click', async (ev) => {
      const b = ev.currentTarget;
      if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Toque de novo para confirmar'; return; }
      b.disabled = true;
      try { if (g.publico && sozinho) await store.despublicar(g.publico); await store.sairGrupo(g); fecharModal(); toast(sozinho ? 'Grupo apagado' : 'Você saiu do grupo'); trocarTela('grupos'); }
      catch (e) { b.disabled = false; toast('Não deu certo: ' + (e.code || e.message || e)); }
    });
  },
  'hj-casc': () => { hjCasc = !hjCasc; hjCascAnim = hjCasc; render(); },
  'hj-periodo': (id) => { hjPeriodo = id; render(); },
  'pl-orc': () => $('#pl-orcamentos')?.scrollIntoView({ behavior: U.reduz() ? 'auto' : 'smooth' }),
  'hj-passo': (id) => { if (hjAbertos.has(id)) hjAbertos.delete(id); else hjAbertos.add(id); render(); },
  'hj-reserva': (id) => { salvarPrefs({ reserva: Math.max(0, (Number(prefs().reserva) || 0) + Number(id)) }); },
  'hj-todas': () => { hjTodas = !hjTodas; render(); },
  'fg-vaga': (id) => { fgVaga = id === '' ? null : Number(id); fgAtualizar(); if (fgVaga !== null && !fgSal()) $('#fg-sal')?.focus(); },
  'fg-salvar': () => {
    const antes = prefs().folegoPlano || null;
    salvarPrefs({ folegoPlano: { vaga: fgVaga, corte: fgCorte, extra: fgExtra } });
    setTimeout(() => { const e = $('#fg-salvo'); if (e) e.textContent = fgSalvoTxt(); }, 50);
    toast('Plano salvo', () => salvarPrefs({ folegoPlano: antes }));
  },
  'fg-mes': (id) => { fgSel = fgSel === Number(id) ? null : Number(id); fgAtualizar(); },
  'dv-mes': (id) => { dvParar(); dvSel = Number(id); dvAtualizar(); dvFestejarMes(Number(id)); },
  'dv-extra': (id) => { dvExtra = Number(id); const r = $('#dv-extra'); if (r) r.value = dvExtra; dvAtualizar(); },
  'dv-tocar': () => dvTocar(),
  'dv-modo': (id, el) => {
    const i = DV_MODOS.findIndex(([k]) => k === id); if (i < 0) return;
    dvModo = id; dvAberta = null;
    $$('.dv-abas [role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.id === id)));
    const sub = $('.dv-sub'); if (sub) sub.style.transform = `translateX(${i * 100}%)`;
    $('#dv-explica').textContent = DV_MODOS[i][2];
    dvAtualizar();
    // Depois que o sublinhado desliza: avalanche e bola de neve ficam salvas no plano; "só mínimo" é só para ver.
    setTimeout(() => { if (id !== 'minimo' && id !== (prefs().planoEstrategia || 'avalanche')) salvarPrefs({ planoEstrategia: id }); else render(); }, U.reduz() ? 0 : 420);
  },
  'dv-abrir': (id, el) => { if (el && el.closest && el !== el.closest('[data-a="dv-abrir"]')) return; dvAberta = dvAberta === id ? null : id; render(); },
  'dv-ver-plano': () => $('#dv-guia')?.scrollIntoView({ behavior: U.reduz() ? 'auto' : 'smooth' }),
  'dv-usar': () => {
    const { aporte } = dvCtx(); const antes = prefs().planoValor; const novo = aporte + dvExtra;
    dvExtra = 0; salvarPrefs({ planoValor: novo });
    const r = $('#dv-extra'); if (r) r.value = 0;
    dvAtualizar();
    toast(`Plano com ${fmt(novo)} por mês`, () => salvarPrefs({ planoValor: antes || 0 }));
  },
  'novo-boleto': () => formBoleto(),
  'novo-financiamento': () => formFinanciamento(),
  'editar-financiamento': (id) => { const r = D.recorrentes.find((x) => x.id === id); if (r) formFinanciamento(r); },
  'importar-extrato': () => importarExtrato(),
  'conferir-fatura': (id) => conferirFatura(id),
  'copiar-codigo': (id) => { navigator.clipboard?.writeText(id).then(() => toast('Código copiado ✓'), () => toast('Não consegui copiar')); },
  hoje: () => { if (ym !== C.ymAtual()) { ym = C.ymAtual(); mudarMes(0); } },
  'mes-picker': () => seletorMes(),
  ano: (id) => seletorMes(Number(id)),
  'escolher-mes': (id) => { fecharModal(); if (id !== ym) { dirMes = id > ym ? 1 : -1; ym = id; diaSel = null; mudarMes(0); } },
  dia: (id) => { diaSel = diaSel === id ? null : id; render(); },
  recorrencias: gerenciarRecorrencias,
  exportar: () => exportar(),
  'exportar-planilha': () => exportarPlanilha(),
  importar: () => importar(),
  'apagar-tudo': () => apagarTudo(),
  'excluir-conta': () => excluirConta(),
  sair: () => store.sair(),
  'cfg-bloqueio': () => configBloqueio(),
  'cfg-tempo': () => configTempo(),
  'cfg-ocultar': () => {
    const on = localStorage.getItem('fin-ocultar-abrir') !== '1';
    localStorage.setItem('fin-ocultar-abrir', on ? '1' : '0'); render();
  },
  'cfg-mod-comissoes': () => {
    const on = !modCom();
    salvarPrefs({ modComissoes: on });
    toast(on ? '💼 Módulo de comissões ativado. Veja em Contas → Comissões' : 'Módulo de comissões desligado (seus dados continuam salvos)');
  },
  'cfg-percentual': () => configPercentual(),
  'nova-comissao': () => formComissao(),
  'editar-comissao': (id) => { const x = D.comissoes.find((c) => c.id === id); if (x) formComissao(x); },
  receber: (id, el) => receberComissao(id, Number(el.dataset.i)),
  'ir-comissoes': () => { sub = 'comissoes'; trocarTela('lanc'); },
  'cfg-apelido': () => configApelido(),
  'cfg-telegram': () => configTelegram(),
  'fechar-modal': () => fecharModal(),
  'ir-dividir': () => {
    if (tela !== 'dividir') divVoltar = tela === 'mais' ? 'mais' : tela;
    const c = conexao();
    if (!c) { trocarTela('grupos'); return; } // sem conexão antiga, tudo fica em Dividir contas (1:1 e grupos)
    divVistoAntes = Number(localStorage.getItem(vistoKey(c.id))) || 0;
    trocarTela('dividir');
  },
  'div-convidar': () => gerarConvite(),
  'div-compartilhar': () => { const p = conviteSalvo(); if (p) compartilharConvite(p.cod); else render(); },
  'div-cancelar-convite': () => { const p = conviteSalvo(); if (p) store.cancelarConvite(p.cod).catch(() => {}); localStorage.removeItem('fin-convite'); render(); },
  'div-tenho-codigo': () => digitarCodigo(),
  'div-novo': (id) => formDivItem(null, id),
  'div-item': (id) => abrirDivItem(id),
  'div-pagar': (id) => {
    const c = conexaoAtiva(); const x = divItens.find((i) => i.id === id); if (!c || !x) return;
    const p = !x.pago;
    store.atualizarItem(c.id, id, { pago: p, pagoEm: p ? C.hojeISO() : null, pagoPor: p ? usuario.uid : null, acertoId: null });
    toast(p ? `"${x.descricao}" acertado ✓` : 'Voltou para em aberto');
  },
  'div-acertar': () => acertarTudo(),
  'div-sair': () => sairDivisao(),
  'div-sim-aceite': () => { const p = conviteSalvo(); if (p && store.simular) store.simular.aceite(p.cod); },
  'div-sim-item': () => { const c = conexaoAtiva(); if (c && store.simular) { store.simular.item(c.id); toast(`🧪 ${nomeOutro(c)} lançou um item`); } },
  'div-sim-sair': () => { const c = conexaoAtiva(); if (c && store.simular) store.simular.sair(c.id); },
  'cfg-inicio': () => configInicio(),
  'cfg-categorias': () => configCategorias(),
  ir: (id) => trocarTela(id),
  sub: (id, el) => {
    const focado = document.activeElement === el;
    sub = id;
    render();
    if (focado) $('.extrato-filtros [aria-pressed="true"]')?.focus();
  },
  novo: () => abrirLancar(),
  'lancar-aba': (id) => abrirLancar(id),
  'form-completo': menuNovo,
  'nova-conta': () => formConta(),
  'passo-fixa': () => { formConta(); const f = $('#f'); if (f && f.repetir) f.repetir.checked = true; },
  'passo-sem-cartao': () => salvarPrefs({ passosSemCartao: true }),
  'bv-comecar': () => comecarBV(),
  'passos-dispensar': () => { salvarPrefs({ passosOk: true }); toast('Primeiros passos dispensados', () => salvarPrefs({ passosOk: false })); },
  'nova-entrada': () => formEntrada(),
  'nova-compra': (id) => formCompra(null, id),
  'nova-transf': () => formTransf(),
  'nova-carteira': (id) => formCarteira(null, id),
  'novo-orcamento': () => formOrcamento(),
  'nova-meta': () => formMeta(),
  'editar-conta': (id) => { const x = D.contas.find((c) => c.id === id); if (x) formConta(x); },
  'editar-entrada': (id) => { const x = D.entradas.find((c) => c.id === id); if (x) formEntrada(x); },
  'editar-compra': (id) => { const x = D.compras.find((c) => c.id === id); if (x) formCompra(x); },
  'editar-transf': (id) => { const x = D.transferencias.find((c) => c.id === id); if (x) formTransf(x); },
  'editar-carteira': (id) => { const x = carteira(id); if (x) formCarteira(x); },
  'editar-orcamento': (id) => { const x = D.orcamentos.find((c) => c.id === id); if (x) formOrcamento(x); },
  'editar-meta': (id) => { const x = D.metas.find((c) => c.id === id); if (x) formMeta(x); },
  'ver-fatura': (id) => verFatura(id),
  fechar: () => fecharModal(),
  fechamento: () => abrirFechamento(),
  'fech-guardar': (id, el) => {
    const x = D.metas.find((m) => m.id === id); if (!x) return;
    const mv = cxMover(x, Number(el.dataset.v), 1, carteiraPadrao()); if (!mv) return;
    el.disabled = true; el.textContent = 'Guardado'; toast(`${fmt(mv.valor)} guardado em ${x.nome}`);
  },
  'fech-orc': (id, el) => {
    store.atualizar('orcamentos', id, { limite: Number(el.dataset.v) });
    el.disabled = true; el.textContent = 'Ajustado';
  },
  'fech-concluir': () => {
    const m = mesAFechar();
    if (m) {
      // Guarda o total das dívidas para o próximo fechamento mostrar quanto baixou.
      const tot = C.r2(P.listaDividas(D).reduce((t, x) => t + x.saldo, 0));
      const rd = Object.fromEntries(Object.entries({ ...(prefs().retroDiv || {}), [m]: tot }).sort().slice(-12));
      salvarPrefs({ fechados: [...(prefs().fechados || []), m].slice(-24), retroDiv: rd });
    }
    fecharModal(); toast('Mês fechado');
  },
  'renegociar-fatura': (id) => {
    const [cardId] = id.split('_');
    const card = carteira(cardId); if (card) renegociarFatura(C.faturaDe(D, card, id.slice(cardId.length + 1)));
  },
  'pagar-pendente': (id, el) => {
    if (el.dataset.tipo === 'fatura') { ACOES.pagar(id, el); return; }
    const c = D.contas.find((x) => x.id === id); if (!c) return;
    const antes = { pago: c.pago, pagoEm: c.pagoEm || null, carteiraId: c.carteiraId || null };
    const linha = el.closest('.pend');
    const posicao = [...linha.parentElement.children].indexOf(linha);
    hjPagos.set(c.id, { t: c.descricao, v: c.valor, categoria: c.categoria, posicao });
    clearTimeout(hjPagos.t); hjPagos.t = setTimeout(() => { hjPagos.clear(); agendarRender(); }, 5000);
    store.atualizar('contas', c.id, { pago: true, pagoEm: C.hojeISO(), carteiraId: c.carteiraId || carteiraPadrao() });
    toast(`${c.descricao} marcada como paga`, () => { hjPagos.delete(c.id); store.atualizar('contas', c.id, antes); });
  },
  saude: () => abrirModal('Saúde financeira', cardSaude()),
  pendentes: () => {
    const r = C.resumoMes(D, ym);
    const l = itensPendentes(r, P.projecao(D, 60, { comissoes: modCom() }), modCom() ? C.resumoComissoes(D, ym) : null);
    abrirModal('Precisa de você', `<div class="pend-lista">${l.map(linhaPendente).join('')}</div>`);
  },
  pagar: (id, el) => {
    if (el.dataset.tipo === 'fatura') {
      const [cardId] = id.split('_');
      const card = carteira(cardId); if (!card) return;
      pagarFatura(C.faturaDe(D, card, id.slice(cardId.length + 1)));
      return;
    }
    const c = D.contas.find((x) => x.id === id); if (!c) return;
    const pagar = !c.pago;
    store.atualizar('contas', c.id, { pago: pagar, pagoEm: pagar ? C.hojeISO() : null, carteiraId: c.carteiraId || (pagar ? carteiraPadrao() : null) });
    toast(pagar ? `"${c.descricao}" paga ✓` : 'Voltou para "a pagar"');
  },
};

function ligarEventos() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-a]');
    if (!el) return;
    const fn = ACOES[el.dataset.a];
    if (fn) { e.preventDefault(); fn(el.dataset.id, el); }
  });
  $$('.dock [data-tela]').forEach((b) => b.addEventListener('click', () => trocarTela(b.dataset.tela)));
  document.addEventListener('pointerdown', (e) => {
    const svg = e.target.closest && e.target.closest('#hj-chart');
    if (!svg) return;
    hjArrasto = true; svg.setPointerCapture(e.pointerId); hjMoverCursor(hjDiaDoPonteiro(e));
  });
  document.addEventListener('pointermove', (e) => {
    if (hjArrasto || (e.pointerType === 'mouse' && e.target.closest && e.target.closest('#hj-chart'))) hjMoverCursor(hjDiaDoPonteiro(e));
  });
  document.addEventListener('pointerup', () => { hjArrasto = false; });
  cxLigarDeslize();
  document.addEventListener('keydown', (e) => {
    if (!e.target.matches || !e.target.matches('#hj-chart') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault(); hjMoverCursor(hjCursor + (e.key === 'ArrowRight' ? 1 : -1));
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'fg-corte') { fgCorte = Number(e.target.value) || 0; fgAtualizar(); }
    if (e.target.id === 'fg-extra') { fgExtra = Number(e.target.value) || 0; fgAtualizar(); }
    if (e.target.id === 'dv-extra') { dvExtra = Number(e.target.value) || 0; dvAtualizar(); }
    if (e.target.id === 'fg-sal') { const v = C.parseValor(e.target.value); fgSalario = v > 0 ? v : 0; fgAtualizar(); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'fg-sal') { salvarPrefs({ salarioEsperado: fgSalario || 0 }); fgSalario = null; return; }
    if (e.target.matches('[data-plano]')) {
      const f = new FormData($('#f-plano'));
      salvarPrefs({ planoValor: C.parseValor(f.get('aporte')) || 0, planoEstrategia: f.get('estrategia') || 'avalanche' });
      return;
    }
    if (e.target.matches('[data-filtro-emp]')) { filtroEmpresa = e.target.value; render(); }
    if (e.target.matches('[data-cx]')) cxMudou(e.target);
    if (e.target.matches('[data-of]')) ofVincular(e.target);
    if (e.target.matches('[data-rg]')) store.atualizar('regras', e.target.dataset.rg, { categoria: e.target.value });
  });
  $('#mes-ant').addEventListener('click', () => mudarMes(-1));
  $('#mes-prox').addEventListener('click', () => mudarMes(1));
  $('#btn-olho').addEventListener('click', () => {
    ocultar = !ocultar; localStorage.setItem('fin-ocultar', ocultar ? '1' : '0');
    atualizarOlho(); render();
  });
  // Bloqueio
  $$('#lock [data-pin]').forEach((b) => b.addEventListener('click', () => teclaPin(b.dataset.pin)));
  $('#lock-sair').addEventListener('click', () => { L.salvar(null); destravar(); store.sair(); });
  document.addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('travado')) return;
    if (/^\d$/.test(e.key)) teclaPin(e.key);
    else if (e.key === 'Backspace') teclaPin('del');
  });
  document.addEventListener('visibilitychange', () => {
    const c = L.config();
    if (!c || !usuario) return;
    // "Na hora": trava já ao sair, para a tela de apps recentes não mostrar os valores.
    if (document.hidden) { if (bioEmCurso) return; escondidoEm = Date.now(); if ((c.minutos ?? 1) === 0) travar(); }
    else if (document.body.classList.contains('travado')) { if (bioOk(c) && !mostrarEspera()) tentarBio(true); }
    else if (bioEmCurso) return;
    else if (escondidoEm && Date.now() - escondidoEm >= (c.minutos ?? 1) * 60000) travar();
  });
  // Voltar pelo histórico (bfcache) também pede a trava.
  window.addEventListener('pageshow', (e) => { if (e.persisted && L.config() && usuario) travar(); });

  window.addEventListener('popstate', aoVoltar);
  // Qualquer toque rearma a guarda (depois de "Volte de novo para sair" ou de um replaceState dos links).
  document.addEventListener('click', () => { if (usuario) armarVoltar(); }, true);
  $('#modal-fechar').addEventListener('click', fecharModal);
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') fecharModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharModal(); });
  window.addEventListener('scroll', () => $('.top').classList.toggle('scrolled', window.scrollY > 10), { passive: true });

  // Deslizar para os lados troca o mês.
  let x0 = null; let y0 = null;
  const main = $('#conteudo');
  main.addEventListener('touchstart', (e) => {
    if (e.target.closest('.scroll-x, .pills, .cx-card')) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  main.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; const dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) mudarMes(dx < 0 ? 1 : -1);
    x0 = null;
  }, { passive: true });
}

// Emojis da interface viram ícones de linha em qualquer coisa que entre na página (icons.js).
vigiarEmojis();
// Rede de segurança: gravação recusada, servidor fora do ar ou tempo esgotado em qualquer ação não trava o app.
window.addEventListener('unhandledrejection', (ev) => {
  console.warn('sem tratamento:', ev.reason);
  ev.preventDefault();
  if (typeof store !== 'undefined' && store) toast('Indisponível agora. Tente de novo daqui a pouco.');
});
iniciar();
