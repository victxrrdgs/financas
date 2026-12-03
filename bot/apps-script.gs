// Bot do Telegram · Moss (@violinhabot) — Google Apps Script
// Acessa o Firestore com a sua própria conta Google (sem chave secreta).
// Configuração: abra a URL do app da Web, cole o token do @BotFather e toque no link de /start.

var PROJETO = 'minhas-financas-1ed86';
var UID_DONO = 'eKcRXnGu6FbpMVUTkHOqMptwDPX2';
var UID = UID_DONO; // trocado a cada mensagem para o perfil de quem escreveu
var BOT_USER = 'violinhabot';
var PROPS = PropertiesService.getScriptProperties();

var CATS = ['Alimentação', 'Restaurantes', 'Transporte', 'Saúde', 'Educação', 'Lazer', 'Compras', 'Assinaturas', 'Água/Luz/Internet', 'Moradia', 'Impostos', 'Outros'];
var REGRAS = [
  [/uber|99|cabify|posto|gasolina|combust|estacion|pedagio|onibus|metro|bilhete/, 'Transporte'],
  [/ifood|restaurante|lanche|lanchonete|burger|mc ?donald|pizza|salgado|coxinha|pastel|cafe|acai|sorvete|\bbar\b|cerveja|almoco|janta|marmita|sushi/, 'Restaurantes'],
  [/mercado|supermerc|padaria|feira|hortifruti|acougue|atacad|assai|carrefour|\bpao\b/, 'Alimentação'],
  [/netflix|spotify|youtube|disney|hbo|prime|deezer|apple|google one|icloud|claude|chatgpt|duolingo|meli|globoplay/, 'Assinaturas'],
  [/farmacia|remedio|drogaria|medico|consulta|exame|dentista|hospital|academia|petlove/, 'Saúde'],
  [/aluguel|condominio|iptu|\bluz\b|\bagua\b|\bgas\b/, 'Moradia'],
  [/vivo|claro|\btim\b|internet|celular|telefone/, 'Água/Luz/Internet'],
  [/curso|livro|escola|faculdade|udemy|alura/, 'Educação'],
  [/cinema|show|ingresso|jogo|steam|viagem|hotel|airbnb|passeio/, 'Lazer'],
  [/roupa|tenis|camisa|shopee|amazon|mercado ?livre|shein|loja|presente|riachuelo|renner/, 'Compras']
];
var PARADAS = ['no', 'na', 'do', 'da', 'de', 'em', 'com', 'cartao', 'credito', 'debito', 'pix', 'paguei', 'gastei', 'comprei', 'recebi', 'entrada', 'ganhei', 'reais', 'r', 'hoje', 'ontem', 'conta', 'pelo', 'pela', 'um', 'uma', 'o', 'a', 'mp'];
var GENERICAS = ['linha', 'credito', 'gold', 'platinum', 'conta', 'cartao', 'de', 'do', 'da'];
var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function pad(n) { return ('0' + n).slice(-2); }
function brl(v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function hojeSP(delta) { return Utilities.formatDate(new Date(Date.now() + (delta || 0) * 86400000), 'America/Sao_Paulo', 'yyyy-MM-dd'); }
function mesFatura(card, data) {
  var fech = Number(card.fechamento) || 1, venc = Number(card.vencimento) || 10;
  var y = Number(data.slice(0, 4)), m = Number(data.slice(5, 7)), d = Number(data.slice(8, 10));
  if (d >= fech) m++;
  if (venc <= fech) m++;
  while (m > 12) { m -= 12; y++; }
  return MESES[m - 1] + '/' + String(y).slice(2);
}

// ---------------- Firestore (com a sua conta) ----------------
function fsReq(metodo, caminho, corpo) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + PROJETO + '/databases/(default)/documents/usuarios/' + UID + '/' + caminho;
  var op = { method: metodo, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJETO } };
  if (corpo) { op.contentType = 'application/json'; op.payload = JSON.stringify(corpo); }
  var r = UrlFetchApp.fetch(url, op);
  if (r.getResponseCode() >= 300) throw new Error('Firestore ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 250));
  return metodo === 'delete' ? null : JSON.parse(r.getContentText() || '{}');
}
function paraFS(obj) {
  var f = {};
  Object.keys(obj).forEach(function (k) {
    var v = obj[k];
    if (v === null || v === undefined) f[k] = { nullValue: null };
    else if (typeof v === 'boolean') f[k] = { booleanValue: v };
    else if (typeof v === 'number') f[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    else f[k] = { stringValue: String(v) };
  });
  return { fields: f };
}
function deFS(doc) {
  var o = { id: doc.name.split('/').pop() };
  var fl = doc.fields || {};
  Object.keys(fl).forEach(function (k) {
    var v = fl[k];
    o[k] = v.stringValue !== undefined ? v.stringValue : v.doubleValue !== undefined ? Number(v.doubleValue) : v.integerValue !== undefined ? Number(v.integerValue) : v.booleanValue !== undefined ? v.booleanValue : null;
  });
  return o;
}
function listar(col) { return (fsReq('get', col + '?pageSize=300').documents || []).map(deFS); }

// ---------------- Telegram ----------------
function tg(metodo, dados) {
  var r = UrlFetchApp.fetch('https://api.telegram.org/bot' + PROPS.getProperty('BOT_TOKEN') + '/' + metodo, { method: 'post', contentType: 'application/json', payload: JSON.stringify(dados), muteHttpExceptions: true });
  return JSON.parse(r.getContentText() || '{}');
}
function responder(chat, texto, botoes) {
  var d = { chat_id: chat, text: texto, parse_mode: 'HTML' };
  if (botoes) d.reply_markup = { inline_keyboard: botoes };
  return tg('sendMessage', d);
}

var AJUDA = '<b>Como lançar</b> (é só escrever):\n' +
  '• <code>5,50 salgado nubank</code> → compra no cartão\n' +
  '• <code>120 tênis inter 3x</code> → R$ 120 em 3x\n' +
  '• <code>pix 50 mercado itaú</code> → pago da conta\n' +
  '• <code>débito 30 padaria nubank</code> → pago da conta\n' +
  '• <code>recebi 1800 seguro nubank</code> → entrada\n' +
  '• <code>ontem 40 ifood nubank</code> ou <code>12/11 ...</code> → outra data\n\n' +
  'Depois é só tocar em <b>Mudar categoria</b> ou <b>Desfazer</b>.\n\n<b>Perguntas</b>: <code>quanto gastei com mercado</code> · <code>quanto gastei essa semana</code> · <code>qual a maior despesa do mês</code>\n<b>Dividir</b>: <code>/dividir 120 pizza rafa</code> (você pagou, divide igual) · /devo (quem deve a quem)\nComandos: /ajuda · /contas';

// ---------------- Interpretação ----------------
// Manter em sincronia com parser.js do app (mesmas regras de leitura).
function interpretar(texto, carteiras) {
  var t = norm(texto).replace(/r\$\s*/g, '');
  var tipo = 'compra';
  if (/^(recebi|entrada|ganhei|caiu|salario)\b/.test(t)) tipo = 'entrada';
  else if (/\b(pix|debito|boleto)\b/.test(t)) tipo = 'conta';
  var data = hojeSP(0);
  if (/\bontem\b/.test(t)) data = hojeSP(-1);
  var resto = t;
  var dm = t.match(/\b(\d{1,2})\/(\d{1,2})\b(?!\d)/);
  if (dm) { data = hojeSP(0).slice(0, 4) + '-' + pad(dm[2]) + '-' + pad(dm[1]); resto = resto.replace(dm[0], ' '); }
  var pm = resto.match(/\b(\d{1,2})\s*x\b/); var parcelas = pm ? Number(pm[1]) : 1; if (pm) resto = resto.replace(pm[0], ' ');
  var vm = resto.match(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  if (!vm) return { erro: 'Não achei o valor. Ex.: <code>5,50 salgado nubank</code>' };
  var vs = vm[1];
  vs = vs.indexOf(',') >= 0 ? vs.replace(/\./g, '').replace(',', '.') : (/^\d{1,3}(\.\d{3})+$/.test(vs) ? vs.replace(/\./g, '') : vs);
  var valor = Math.round(parseFloat(vs) * 100) / 100;
  if (!(valor > 0)) return { erro: 'Valor inválido.' };
  resto = resto.replace(vm[1], ' ');
  var tokens = resto.split(/[^a-z0-9+]+/).filter(Boolean);
  var quer = tipo === 'compra' ? 'cartao' : 'conta';
  var cands = carteiras.map(function (c) {
    var pal = norm(c.nome).split(/[^a-z0-9+]+/).filter(function (w) { return w.length >= 2 && GENERICAS.indexOf(w) < 0; });
    var hits = pal.filter(function (w) { return tokens.indexOf(w) >= 0 || (w === 'mercado' && tokens.indexOf('mp') >= 0); });
    return { c: c, score: hits.length };
  }).filter(function (x) { return x.score > 0; });
  cands.sort(function (a, b) { return b.score - a.score || ((b.c.tipo === quer) - (a.c.tipo === quer)); });
  var cart = cands.length ? cands[0].c : null;
  if (cart && tipo === 'compra' && cart.tipo !== 'cartao') tipo = 'conta';
  if (cart && tipo === 'conta' && cart.tipo === 'cartao') tipo = 'compra';
  var usados = cart ? norm(cart.nome).split(/[^a-z0-9+]+/).filter(Boolean) : [];
  var desc = tokens.filter(function (w) { return usados.indexOf(w) < 0 && PARADAS.indexOf(w) < 0; });
  var descricao = texto.split(/\s+/).filter(function (w) { return desc.indexOf(norm(w).replace(/[^a-z0-9+]/g, '')) >= 0; }).join(' ').trim();
  var nd = norm(descricao + ' ' + texto);
  var categoria = aprendidas()[chaveLoja(descricao)] || 'Outros';
  for (var i = 0; categoria === 'Outros' && i < REGRAS.length; i++) if (REGRAS[i][0].test(nd)) { categoria = REGRAS[i][1]; break; }
  if (!descricao) descricao = categoria;
  descricao = descricao.charAt(0).toUpperCase() + descricao.slice(1);
  return { tipo: tipo, valor: valor, data: data, parcelas: parcelas, cart: cart, descricao: descricao, categoria: categoria };
}

function lancar(chat, texto) {
  var carteiras = listar('carteiras');
  var x = interpretar(texto, carteiras);
  if (x.erro) return responder(chat, x.erro + '\n\n/ajuda');
  if (!x.cart && x.tipo !== 'entrada') {
    return responder(chat, 'Não identifiquei o cartão ou a conta. Escreva o nome junto, ex.: <code>' + texto + ' nubank</code>\n\nSeus cartões e contas:\n' + carteiras.map(function (c) { return '• ' + c.nome; }).join('\n'));
  }
  return gravar(chat, x);
}

var COLS = { p: 'compras', c: 'contas', e: 'entradas' };
function callback(q) {
  var p = q.data.split(':'); var acao = p[0], col = COLS[p[1]], id = p[2];
  if (['ok', 'no', 'tc', 'pc'].indexOf(acao) >= 0) return callbackFoto(q, p);
  var chat = q.message.chat.id, msg = q.message.message_id;
  if (callbackAviso(acao, p, chat, msg)) { }
  else if (acao === 'del') {
    fsReq('delete', col + '/' + id);
    tg('editMessageText', { chat_id: chat, message_id: msg, text: '↩️ Lançamento desfeito.' });
  } else if (acao === 'cat') {
    var linhas = [];
    for (var i = 0; i < CATS.length; i += 3) linhas.push(CATS.slice(i, i + 3).map(function (c, j) { return { text: c, callback_data: 'set:' + p[1] + ':' + id + ':' + (i + j) }; }));
    tg('editMessageReplyMarkup', { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: linhas } });
  } else if (acao === 'set') {
    var cat = CATS[Number(p[3])];
    fsReq('patch', col + '/' + id + '?updateMask.fieldPaths=categoria', paraFS({ categoria: cat }));
    try { aprender(deFS(fsReq('get', col + '/' + id)).descricao, cat); } catch (e) { console.log('aprender: ' + e.message); }
    tg('editMessageText', { chat_id: chat, message_id: msg, text: q.message.text.replace(/🏷️ .*$/m, '🏷️ ' + cat), reply_markup: { inline_keyboard: [[{ text: '🏷️ Mudar categoria', callback_data: 'cat:' + p[1] + ':' + id }, { text: '↩️ Desfazer', callback_data: 'del:' + p[1] + ':' + id }]] } });
  }
  tg('answerCallbackQuery', { callback_query_id: q.id });
}

// Botões do aviso diário: pg (paguei), tr/tx (trocar conta), up (desfazer), ad/am (adiar), vf (ver fatura), av (ver tudo).
// Devolve true se tratou.
function callbackAviso(acao, p, chat, msg) {
  var id = p[2];
  var semBotoes = function () { tg('editMessageReplyMarkup', { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: [] } }); };
  if (acao === 'pg') { pagarPeloBot(chat, id); return true; }
  if (acao === 'tr') {
    var bancos = CALC.contasBancarias(carregarD());
    tg('editMessageReplyMarkup', { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: bancos.slice(0, 8).map(function (b) { return [{ text: b.nome, callback_data: 'tx:c:' + id + ':' + b.id }]; }) } });
    return true;
  }
  if (acao === 'tx') { semBotoes(); pagarPeloBot(chat, id, p[3]); return true; }
  if (acao === 'up') {
    var c = deFS(fsReq('get', 'contas/' + id));
    fsReq('patch', 'contas/' + id + '?updateMask.fieldPaths=pago&updateMask.fieldPaths=pagoEm', paraFS({ pago: false, pagoEm: null }));
    tg('editMessageText', { chat_id: chat, message_id: msg, text: '↩️ Desfeito. ' + nomeCurto(c.descricao) + ' voltou para a pagar.' });
    return true;
  }
  if (acao === 'ad') {
    tg('editMessageReplyMarkup', { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: [[1, 3, 7].map(function (n) { return { text: '+' + n + (n === 1 ? ' dia' : ' dias'), callback_data: 'am:c:' + id + ':' + n }; })] } });
    return true;
  }
  if (acao === 'am') {
    var conta = deFS(fsReq('get', 'contas/' + id));
    var d = new Date(conta.data + 'T12:00:00'); d.setDate(d.getDate() + Number(p[3]));
    var nova = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    fsReq('patch', 'contas/' + id + '?updateMask.fieldPaths=data', paraFS({ data: nova }));
    semBotoes();
    responder(chat, 'Adiado: ' + esc(nomeCurto(conta.descricao)) + ' agora vence em ' + nova.slice(8) + '/' + nova.slice(5, 7) + '.');
    return true;
  }
  if (acao === 'vf') {
    var card = CALC.cartoes(carregarD()).filter(function (k) { return k.id === p[1]; })[0];
    responder(chat, card ? cmdFatura(card.nome) : 'Não achei esse cartão.');
    return true;
  }
  if (acao === 'av') { responder(chat, textoAvisos() || '✅ Nada para avisar hoje.', botoesAvisos()); return true; }
  return false;
}

// ---------------- Web app ----------------
function pagina(corpo) {
  return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width,initial-scale=1"><div style="font-family:system-ui;max-width:440px;margin:24px auto;padding:0 16px;line-height:1.5">' + corpo + '</div>').setTitle('Bot Moss');
}
function codigoPareamento() {
  var c = PROPS.getProperty('PAREAMENTO');
  if (!c) { c = String(Math.floor(100000 + Math.random() * 900000)); PROPS.setProperty('PAREAMENTO', c); }
  return c;
}
function doGet(e) {
  var voltar = e && e.parameter && e.parameter.voltar;
  if (voltar && voltar === PROPS.getProperty('PONTE_VOLTAR')) {
    voltarAoPoll();
    return pagina('<h2>↩️ Bot de volta ao modo de 1 minuto</h2><p>A ponte foi desligada. As mensagens pendentes chegam em até 1 minuto.</p>');
  }
  if (!PROPS.getProperty('BOT_TOKEN')) {
    return pagina('<h2>🤖 Configurar o bot</h2><p>1. No Telegram, abra <b>@BotFather</b> → /mybots → @' + BOT_USER + ' → <b>API Token</b> e copie.</p><p>2. Cole aqui:</p>' +
      '<form method="post" target="_top" action="' + ScriptApp.getService().getUrl() + '"><input type="hidden" name="acao" value="setup"><input name="token" placeholder="123456:ABC..." style="width:100%;padding:12px;font-size:16px" required><button style="margin-top:12px;width:100%;padding:12px;font-size:16px">Salvar e conectar</button></form>');
  }
  if (!PROPS.getProperty('ALLOWED_CHAT')) {
    return pagina('<h2>Quase lá ✅</h2><p>Toque no link abaixo e depois em <b>Iniciar</b> no Telegram para liberar o bot só para você:</p><p><a target="_blank" style="font-size:18px" href="https://t.me/' + BOT_USER + '?start=' + codigoPareamento() + '">Abrir @' + BOT_USER + '</a></p>');
  }
  return pagina('<h2>✅ Bot funcionando</h2><p>Mande gastos para @' + BOT_USER + ' no Telegram.</p>');
}
function doPost(e) {
  var ok = ContentService.createTextOutput('ok');
  if (e.parameter && e.parameter.acao === 'setup') {
    if (PROPS.getProperty('BOT_TOKEN')) return pagina('Já configurado.');
    PROPS.setProperty('BOT_TOKEN', String(e.parameter.token || '').trim());
    var segredo = Utilities.getUuid().replace(/-/g, '');
    PROPS.setProperty('SEGREDO', segredo);
    var r = tg('setWebhook', { url: ScriptApp.getService().getUrl() + '?k=' + segredo, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
    if (!r.ok) { PROPS.deleteProperty('BOT_TOKEN'); return pagina('<p>❌ Token não aceito pelo Telegram: ' + (r.description || '') + '</p><p><a href="' + ScriptApp.getService().getUrl() + '">Tentar de novo</a></p>'); }
    tg('setMyCommands', { commands: [{ command: 'ajuda', description: 'Como lançar gastos' }, { command: 'contas', description: 'Seus cartões e contas' }] });
    return pagina('<h2>Conectado ✅</h2><p>Agora toque no link e depois em <b>Iniciar</b> no Telegram:</p><p><a target="_blank" style="font-size:18px" href="https://t.me/' + BOT_USER + '?start=' + codigoPareamento() + '">Abrir @' + BOT_USER + '</a></p>');
  }
  // IA e Open Finance do app: chegam pelo porteiro (Worker, bot/ponte.js) com ?k=SEGREDO e o uid já conferido.
  // Depois do primeiro pedido pelo porteiro, o caminho direto (com token) é fechado.
  var rotaApp = e.postData && /^\{"(ia|of)"/.exec(e.postData.contents || '');
  if (rotaApp) {
    var viaPorteiro = !!(e.parameter && e.parameter.k && e.parameter.k === PROPS.getProperty('SEGREDO'));
    if (viaPorteiro && !PROPS.getProperty('PORTEIRO')) PROPS.setProperty('PORTEIRO', '1');
    if (!viaPorteiro && PROPS.getProperty('PORTEIRO')) return json({ ok: false, erro: 'Atualize o app (recarregue a página).' });
    return rotaApp[1] === 'ia' ? respostaIA(e.postData.contents, viaPorteiro) : rotaOpenFinance(e.postData.contents, viaPorteiro);
  }
  if (e.parameter && e.parameter.n) { try { receberNotificacao(e); } catch (err) { console.log('notificação: ' + err.message); } return ok; }
  console.log('doPost: tem k=' + !!(e.parameter && e.parameter.k) + ' | k confere=' + (e.parameter && e.parameter.k === PROPS.getProperty('SEGREDO')));
  if (!e.parameter || e.parameter.k !== PROPS.getProperty('SEGREDO')) return ok;
  var up; try { up = JSON.parse(e.postData.contents); } catch (err) { return ok; }
  if (!up || !up.update_id || !primeiraVez(up.update_id)) return ok; // o Telegram (ou a ponte) pode reenviar
  processar(up);
  return ok;
}
// Marca o update como visto; false se já foi processado (o teste e a marca ficam sob a trava).
function primeiraVez(id) {
  var cache = CacheService.getScriptCache(), lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return !cache.get('u' + id);
  try {
    if (cache.get('u' + id)) return false;
    cache.put('u' + id, '1', 21600);
    return true;
  } finally { lock.releaseLock(); }
}

// Rode uma vez no editor para autorizar o acesso ao Firestore e testar a leitura.
function testarAcesso() { Logger.log(listar('carteiras').map(function (c) { return c.nome; }).join(', ')); }


// Diagnóstico: mostra o estado do webhook (sem expor o token).
function diagnostico() {
  var info = tg('getWebhookInfo', {}).result || {};
  Logger.log('webhook configurado: ' + (info.url ? info.url.replace(/k=[^&]+/, 'k=***').slice(0, 60) + '...' : 'NÃO'));
  Logger.log('pendentes: ' + info.pending_update_count + ' | último erro: ' + (info.last_error_message || 'nenhum') + ' | quando: ' + (info.last_error_date ? new Date(info.last_error_date * 1000) : '-'));
  Logger.log('chat liberado: ' + (PROPS.getProperty('ALLOWED_CHAT') ? 'sim' : 'não') + ' | segredo: ' + (PROPS.getProperty('SEGREDO') ? 'ok' : 'falta') + ' | url atual: ' + ScriptApp.getService().getUrl());
}

// ---------------- Open Finance (Meu Pluggy) ----------------
// Propriedades: PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_ITEMS (ids separados por vírgula). Nunca registrar os valores.
function pluggyChave() {
  var cache = CacheService.getScriptCache(), k = cache.get('pluggyKey');
  if (k) return k;
  var r = UrlFetchApp.fetch('https://api.pluggy.ai/auth', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ clientId: PROPS.getProperty('PLUGGY_CLIENT_ID'), clientSecret: PROPS.getProperty('PLUGGY_CLIENT_SECRET') }) });
  if (r.getResponseCode() >= 300) throw new Error('Pluggy auth ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 150));
  k = JSON.parse(r.getContentText()).apiKey;
  cache.put('pluggyKey', k, 3000);
  return k;
}
function pluggyGet(caminho) {
  var r = UrlFetchApp.fetch('https://api.pluggy.ai' + caminho, { muteHttpExceptions: true, headers: { 'X-API-KEY': pluggyChave() } });
  return { code: r.getResponseCode(), body: r.getContentText() ? JSON.parse(r.getContentText()) : {} };
}
// GET /v2/transactions (o /transactions antigo responde 410): pagina pelo cursor `after` que vem em `next`.
function pluggyTransacoes(conta, desde) {
  var todas = [], after = '', paginas = 0;
  do {
    var r = pluggyGet('/v2/transactions?accountId=' + conta + (desde ? '&dateFrom=' + desde : '') + (after ? '&after=' + encodeURIComponent(after) : ''));
    if (r.code >= 300) throw new Error('erro ' + r.code + ': ' + JSON.stringify(r.body).slice(0, 120));
    todas = todas.concat(r.body.results || []);
    var m = /(?:^|[?&])after=([^&]+)/.exec(r.body.next || '');
    after = m ? decodeURIComponent(m[1]) : '';
  } while (after && ++paginas < 50);
  return todas;
}
function pluggyItens() { return String(PROPS.getProperty('PLUGGY_ITEMS') || '').split(',').map(function (s) { return s.trim(); }).filter(String); }

// Teste: conta contas e transações de cada item (só números, sem valores nem chaves).
function testarPluggy() {
  var desde = hojeSP(-30), res = { quando: new Date().toISOString(), itens: [] };
  try { pluggyChave(); res.auth = 'ok'; } catch (e) { res.auth = String(e.message).slice(0, 200); return res; }
  pluggyItens().forEach(function (id, i) {
    var it = { n: i + 1 }, item = pluggyGet('/items/' + id);
    it.item = item.code; if (item.code < 300) { it.conector = (item.body.connector || {}).name || ''; it.status = item.body.status || ''; it.atualizado = item.body.lastUpdatedAt || ''; }
    var ac = pluggyGet('/accounts?itemId=' + id);
    it.contasCode = ac.code;
    if (ac.code >= 300) { it.erro = JSON.stringify(ac.body).slice(0, 200); res.itens.push(it); return; }
    it.contas = (ac.body.results || []).map(function (a) {
      var c = { tipo: a.type + '/' + (a.subtype || ''), nome: a.name || '' };
      try {
        var ts = pluggyTransacoes(a.id), datas = ts.map(function (x) { return String(x.date || '').slice(0, 10); }).filter(String).sort();
        c.transacoes = ts.length; c.ultimos30d = datas.filter(function (d) { return d >= desde; }).length;
        c.periodo = datas.length ? datas[0] + ' a ' + datas[datas.length - 1] : '';
      } catch (e) { c.transacoes = c.ultimos30d = String(e.message); }
      return c;
    });
    res.itens.push(it);
  });
  Logger.log(JSON.stringify(res));
  return res;
}

// Sincroniza (só o dono). ofItens/{itemId} = status do banco (o app grava `ativo`);
// ofContas/{accountId} = conta ou cartão da Pluggy (o app grava `carteiraId` e `desde` ao vincular).
// Transação nova de conta vinculada, com data >= desde, vira capturas/of_{id} (origem 'openfinance').
// `vistos` guarda "id@data" dos últimos 20 dias: confirmar ou ignorar apaga a captura, mas ela não volta.
function pluggyBanco(contas) {
  var t = norm(contas.map(function (a) { return a.name + ' ' + (a.marketingName || ''); }).join(' '));
  return /nu pagamentos|nubank/.test(t) ? 'Nubank' : /\binter\b/.test(t) ? 'Inter' : /itau/.test(t) ? 'Itaú' : (contas[0] && contas[0].name) || 'Banco';
}
function pluggyMask(campos) { return '?' + campos.map(function (k) { return 'updateMask.fieldPaths=' + k; }).join('&'); }
function capturaDaPluggy(t, cartao, carteiraId, regras, banco) {
  var v = Math.abs(Number(t.amount) || 0); if (!v) return null;
  var credito = t.type ? t.type === 'CREDIT' : (cartao ? Number(t.amount) < 0 : Number(t.amount) > 0);
  var desc = String((t.merchant && (t.merchant.businessName || t.merchant.name)) || t.description || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  var nd = norm(desc + ' ' + (t.description || ''));
  if (/pagamento (de )?fatura|pgto fatura|pagamento recebido/.test(nd)) return null; // fatura paga: já é lançada no app pelo "Pagar fatura"
  var cap = { tipo: credito ? 'entrada' : (cartao ? 'compra' : 'conta'), valor: v, parcelas: 1 };
  if (cartao) {
    if (credito) return null; // estorno ou pagamento no cartão
    var cm = t.creditCardMetadata || {};
    if (Number(cm.installmentNumber) > 1) return null; // parcela seguinte: o app já gera a partir da 1ª
    if (Number(cm.totalInstallments) > 1) { cap.parcelas = Number(cm.totalInstallments); cap.valor = Math.round((Number(cm.totalAmount) || v * cap.parcelas) * 100) / 100; }
  }
  var cat = regras[chaveLoja(desc)] || 'Outros';
  for (var i = 0; cat === 'Outros' && i < REGRAS.length; i++) if (REGRAS[i][0].test(nd)) { cat = REGRAS[i][1]; break; }
  cap.descricao = desc ? desc.charAt(0).toUpperCase() + desc.slice(1).toLowerCase() : cat;
  cap.data = String(t.date).slice(0, 10); cap.categoria = cat; cap.carteiraId = carteiraId;
  cap.origem = 'openfinance'; cap.app = banco; cap.ofId = t.id; cap.criadoEm = Date.now();
  return cap;
}
function pluggySincronizar() {
  UID = UID_DONO;
  var hoje = hojeSP(0), limite = hojeSP(-20), novas = 0, erros = [];
  var itensFS = {}, contasFS = {};
  listar('ofItens').forEach(function (x) { itensFS[x.id] = x; });
  listar('ofContas').forEach(function (x) { contasFS[x.id] = x; });
  var regras = aprendidas();
  pluggyItens().forEach(function (id) {
    if ((itensFS[id] || {}).ativo === false) return;
    var st = { buscadoEm: Date.now(), erro: '' };
    try {
      var it = pluggyGet('/items/' + id);
      if (it.code >= 300) throw new Error('banco indisponível (' + it.code + ')');
      st.status = it.body.status || ''; st.atualizado = it.body.lastUpdatedAt || '';
      if (it.body.error && it.body.error.message) st.erro = String(it.body.error.message).slice(0, 120);
      var ac = pluggyGet('/accounts?itemId=' + id);
      if (ac.code >= 300) throw new Error('contas indisponíveis (' + ac.code + ')');
      var contas = ac.body.results || [];
      st.banco = pluggyBanco(contas); st.contas = contas.length;
      contas.forEach(function (a) {
        var c = contasFS[a.id] || {}, cartao = a.type === 'CREDIT';
        var dados = { itemId: id, banco: st.banco, nome: a.marketingName || a.name || '', tipo: cartao ? 'cartao' : 'conta', subtipo: a.subtype || '',
          saldo: Math.round((Number(a.balance) || 0) * 100) / 100, final: String(a.number || '').replace(/\D/g, '').slice(-4), atualizadoEm: Date.now() };
        if (cartao && a.creditData) { dados.limite = Number(a.creditData.creditLimit) || 0; dados.disponivel = Number(a.creditData.availableCreditLimit) || 0; }
        var vistos = String(c.vistos || '').split(',').filter(function (s) { return s && s.split('@')[1] >= limite; });
        if (c.carteiraId && c.desde) {
          var ja = {}; vistos.forEach(function (s) { ja[s.split('@')[0]] = 1; });
          pluggyTransacoes(a.id, c.desde > limite ? c.desde : limite).forEach(function (t) {
            var d = String(t.date || '').slice(0, 10);
            if (!d || d < c.desde || d > hoje || ja[t.id]) return;
            ja[t.id] = 1; vistos.push(t.id + '@' + d);
            var cap = capturaDaPluggy(t, cartao, c.carteiraId, regras, st.banco);
            if (cap) { fsReq('patch', 'capturas/of_' + t.id, paraFS(cap)); novas++; }
          });
        }
        dados.vistos = vistos.join(',');
        fsReq('patch', 'ofContas/' + a.id + pluggyMask(Object.keys(dados)), paraFS(dados));
      });
    } catch (e) { st.erro = String(e.message || e).slice(0, 120); erros.push(st.erro); }
    fsReq('patch', 'ofItens/' + id + pluggyMask(Object.keys(st)), paraFS(st));
  });
  return { ok: !erros.length, novas: novas, erro: erros[0] || '' };
}
// "Buscar agora" do app (Perfil → Open Finance): mesmo caminho autenticado da IA; só o dono.
function rotaOpenFinance(conteudo, viaPorteiro) {
  try {
    var j = JSON.parse(conteudo);
    if ((viaPorteiro ? j.uid : uidDoToken(j.token)) !== UID_DONO) return json({ ok: false, erro: 'Open Finance só está disponível para o dono do app.' });
    var lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) return json({ ok: false, erro: 'Já estou buscando, tente em 1 minuto.' });
    try { return json(pluggySincronizar()); } finally { lock.releaseLock(); }
  } catch (err) { console.log('of: ' + err.message); return json({ ok: false, erro: String(err.message || err).slice(0, 160) }); }
}

function processar(up) {
  var chat = up.message ? up.message.chat.id : (up.callback_query ? up.callback_query.message.chat.id : null);
  var texto = up.message && up.message.text ? up.message.text.trim() : '';
  console.log('update ' + up.update_id + ' | chat ' + chat + ' | texto: ' + texto.slice(0, 40) + ' | liberado: ' + PROPS.getProperty('ALLOWED_CHAT'));
  try {
    var permitido = PROPS.getProperty('ALLOWED_CHAT');
    if (/^\/start/.test(texto)) {
      var cod = texto.split(' ')[1];
      if (cod && /^v[a-z0-9]{12,}$/.test(cod)) { vincularChat(chat, cod, up.message.from); return; }
      if (!permitido && (!cod || cod === PROPS.getProperty('PAREAMENTO'))) { PROPS.setProperty('ALLOWED_CHAT', String(chat)); permitido = String(chat); }
      var ok = String(chat) === permitido || !!chatsVinculados()[String(chat)];
      var rr = responder(chat, ok ? '👋 Bot liberado para você!\n\n' + AJUDA : '🔒 Para usar o bot, abra o app Moss → Perfil → <b>Conectar Telegram</b>.');
      console.log('resposta do Telegram: ' + JSON.stringify(rr).slice(0, 200));
      return;
    }
    var uid = uidDoChat(chat);
    if (!uid) { if (up.message) responder(chat, '🔒 Para usar o bot, abra o app Moss → Perfil → <b>Conectar Telegram</b>.'); return; }
    UID = uid;
    if (texto === '/sair') { desvincularChat(chat); return; }
    if (up.callback_query) callback(up.callback_query);
    else if (texto === '/ajuda' || texto === '/help') responder(chat, AJUDA);
    else if (/^\/captura\b/.test(texto)) responder(chat, textoCaptura(chat, uid));
    else if (/^\/ponte\b/.test(texto) && String(chat) === PROPS.getProperty('ALLOWED_CHAT')) comandoPonte(chat, texto);
    else if (/^\/devo(@\w+)?\b/.test(texto)) responder(chat, textoDevo(uid));
    else if (/^\/dividir(@\w+)?\b/.test(texto)) cmdDividir(chat, uid, texto.replace(/^\/dividir(@\w+)?/, ''));
    else if (comandoConsulta(chat, texto)) { }
    else if (texto === '/contas') responder(chat, listar('carteiras').map(function (c) { return (c.tipo === 'cartao' ? '💳 ' : '🏦 ') + c.nome; }).join('\n') || 'Nenhuma cadastrada.');
    else if (texto && perguntar(chat, texto)) { }
    else if (texto) lancar(chat, texto);
    else if (up.message && (up.message.photo || (up.message.document && /image|pdf/.test(up.message.document.mime_type || '')))) lerFoto(chat, up.message);
    else if (up.message) responder(chat, '📷 Ainda não consigo ler fotos, áudios ou arquivos. Por enquanto, escreva o gasto em texto, por exemplo:\n<code>5,50 salgado nubank</code>\n\n/ajuda');
  } catch (err) {
    if (chat) responder(chat, '⚠️ Erro: ' + String(err.message || err).slice(0, 300));
  }
}

// ---------------- Vários usuários ----------------
// Cada pessoa conecta o próprio Telegram pelo app (Perfil → Conectar Telegram).
// O app grava vinculos/{código} = { uid, expira }; o bot liga o chat ao uid e apaga o código.
function chatsVinculados() { try { return JSON.parse(PROPS.getProperty('CHATS') || '{}'); } catch (e) { return {}; } }
function uidDoChat(chat) {
  if (String(chat) === PROPS.getProperty('ALLOWED_CHAT')) return UID_DONO;
  var v = chatsVinculados()[String(chat)];
  return v ? v.uid : null;
}
function fsRaiz(metodo, caminho, corpo) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + PROJETO + '/databases/(default)/documents/' + caminho;
  var op = { method: metodo, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJETO } };
  if (corpo) { op.contentType = 'application/json'; op.payload = JSON.stringify(corpo); }
  var r = UrlFetchApp.fetch(url, op);
  return { code: r.getResponseCode(), body: r.getContentText() ? JSON.parse(r.getContentText()) : {} };
}
function vincularChat(chat, cod, from) {
  var r = fsRaiz('get', 'vinculos/' + cod);
  if (r.code === 404) return responder(chat, '⚠️ Código inválido ou já usado. Gere outro no app: Perfil → Conectar Telegram.');
  if (r.code >= 300) return responder(chat, '⚠️ Erro ao conectar (' + r.code + '). Tente de novo.');
  var v = deFS(r.body);
  fsRaiz('delete', 'vinculos/' + cod);
  if (!v.uid || Number(v.expira || 0) < Date.now()) return responder(chat, '⌛ Código expirou. Gere outro no app: Perfil → Conectar Telegram.');
  if (String(chat) === PROPS.getProperty('ALLOWED_CHAT') && v.uid !== UID_DONO) return responder(chat, '⚠️ Este Telegram já é o dono do bot e não pode ser ligado a outra conta.');
  var lock = LockService.getScriptLock(); lock.waitLock(5000);
  try {
    var m = chatsVinculados();
    m[String(chat)] = { uid: v.uid, nome: (from && from.first_name) || '', desde: hojeSP() };
    PROPS.setProperty('CHATS', JSON.stringify(m));
  } finally { lock.releaseLock(); }
  UID = v.uid;
  try { fsReq('patch', 'config/telegram', paraFS({ conectado: true, desde: hojeSP() })); } catch (e) {}
  responder(chat, '✅ Telegram conectado ao seu perfil!\n\n' + AJUDA);
}
function desvincularChat(chat) {
  if (String(chat) === PROPS.getProperty('ALLOWED_CHAT')) return responder(chat, 'Você é o dono do bot; não dá para desconectar por aqui.');
  var m = chatsVinculados(); delete m[String(chat)]; PROPS.setProperty('CHATS', JSON.stringify(m));
  try { fsReq('patch', 'config/telegram', paraFS({ conectado: false })); } catch (e) {}
  responder(chat, '👋 Telegram desconectado. Para voltar, use Perfil → Conectar Telegram no app.');
}
function listarVinculos() { Logger.log(JSON.stringify(chatsVinculados())); }

// Busca as mensagens novas no Telegram (rodado a cada minuto por um acionador).
function poll() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return;
  try {
    tarefas_();
    if (PROPS.getProperty('MODO_BOT') === 'ponte') return; // com webhook ligado o getUpdates dá erro 409
    var offset = Number(PROPS.getProperty('OFFSET') || 0);
    var r = tg('getUpdates', { offset: offset, timeout: 0, allowed_updates: ['message', 'callback_query'] });
    (r.result || []).forEach(function (up) {
      PROPS.setProperty('OFFSET', String(up.update_id + 1));
      var cache = CacheService.getScriptCache();
      if (cache.get('u' + up.update_id)) return;
      cache.put('u' + up.update_id, '1', 21600);
      processar(up);
    });
  } finally { lock.releaseLock(); }
}

// Rode uma vez: desliga o webhook (que o Google não suporta bem) para usar a busca a cada minuto.
function migrarParaPolling() {
  Logger.log(JSON.stringify(tg('deleteWebhook', { drop_pending_updates: false })));
  poll();
  Logger.log('chat liberado: ' + (PROPS.getProperty('ALLOWED_CHAT') ? 'sim' : 'não'));
}

// Suba estes números para o bot reaplicar o perfil ou a foto no próximo acionador.
var PERFIL_V = '4';
var FOTO_V = '1';
// Tarefas que não dependem de mensagens (rodam no poll ou, com a ponte, a cada 10 min).
function tarefas_() {
  // Perfil (nome Moss Bot, descrição, comandos) e foto: até dar certo, no máximo uma tentativa por hora.
  if ((PROPS.getProperty('PERFIL_V') !== PERFIL_V || PROPS.getProperty('FOTO_V') !== FOTO_V) && Date.now() - Number(PROPS.getProperty('PERFIL_TENTOU') || 0) > 3600000) {
    PROPS.setProperty('PERFIL_TENTOU', String(Date.now()));
    try { if (PROPS.getProperty('PERFIL_V') !== PERFIL_V && configurarPerfilBot()) PROPS.setProperty('PERFIL_V', PERFIL_V); } catch (e) { console.log('perfil: ' + e.message); }
    try { if (PROPS.getProperty('FOTO_V') !== FOTO_V && fotoPerfilBot()) PROPS.setProperty('FOTO_V', FOTO_V); } catch (e) { console.log('foto: ' + e.message); }
  }
  // Open Finance: uma busca por dia a partir das 7h (o Meu Pluggy atualiza a cada 24 h).
  if (pluggyItens().length && PROPS.getProperty('OF_DIA') !== hojeSP(0) && Number(Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'H')) >= 7) {
    PROPS.setProperty('OF_DIA', hojeSP(0));
    try { pluggySincronizar(); } catch (e) { console.log('open finance: ' + e.message); }
  }
  // Backup diário no Drive, de madrugada (3h–6h), pelo mesmo acionador.
  var hora = Number(Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'H'));
  if (hora >= 3 && hora < 6 && PROPS.getProperty('BACKUP_DIA') !== hojeSP(0)) {
    PROPS.setProperty('BACKUP_DIA', hojeSP(0));
    try { backupDrive(); } catch (e) { console.log('backup: ' + e.message); }
  }
}

// ---------------- Backup no Drive ----------------
// Um JSON por dia em "Minhas Finanças - backups" com todas as coleções de usuarios/{UID_DONO}, no formato
// do Firestore (campos tipados), e apaga os com mais de 30 dias. Usa o serviço avançado Drive (escopo drive.file:
// o script só enxerga os arquivos que ele mesmo criou). Restaurar: ver bot/LEIA-ME.md.
var BACKUP_PASTA = 'Minhas Finanças - backups';
function pastaBackup() {
  var id = PROPS.getProperty('BACKUP_PASTA_ID');
  if (id) { try { var f = Drive.Files.get(id, { fields: 'id,trashed' }); if (!f.trashed) return id; } catch (e) { } }
  id = Drive.Files.create({ name: BACKUP_PASTA, mimeType: 'application/vnd.google-apps.folder' }).id;
  PROPS.setProperty('BACKUP_PASTA_ID', id);
  return id;
}
function colecoesDoDono() {
  var url = 'https://firestore.googleapis.com/v1/projects/' + PROJETO + '/databases/(default)/documents/usuarios/' + UID_DONO + ':listCollectionIds';
  var ids = [], token = '';
  do {
    var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ pageSize: 100, pageToken: token || undefined }), muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJETO } });
    if (r.getResponseCode() >= 300) throw new Error('listCollectionIds ' + r.getResponseCode());
    var j = JSON.parse(r.getContentText() || '{}');
    ids = ids.concat(j.collectionIds || []);
    token = j.nextPageToken;
  } while (token);
  return ids;
}
function backupDrive() {
  var antes = UID; UID = UID_DONO;
  try {
    var dados = { projeto: PROJETO, uid: UID_DONO, em: new Date().toISOString(), colecoes: {} }, total = 0;
    colecoesDoDono().forEach(function (col) {
      var docs = {}, token = '';
      do {
        var j = fsReq('get', col + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
        (j.documents || []).forEach(function (d) { docs[d.name.split('/').pop()] = d.fields || {}; total++; });
        token = j.nextPageToken;
      } while (token);
      dados.colecoes[col] = docs;
    });
    var pasta = pastaBackup(), nome = 'financas-' + hojeSP(0) + '.json';
    var velhos = Drive.Files.list({ q: "'" + pasta + "' in parents and trashed = false and name = '" + nome + "'", fields: 'files(id)' }).files || [];
    var blob = Utilities.newBlob(JSON.stringify(dados), 'application/json', nome);
    if (velhos.length) Drive.Files.update({}, velhos[0].id, blob);
    else Drive.Files.create({ name: nome, parents: [pasta], mimeType: 'application/json' }, blob);
    // Retenção: 30 dias.
    var limite = new Date(Date.now() - 30 * 86400000).toISOString();
    (Drive.Files.list({ q: "'" + pasta + "' in parents and trashed = false and createdTime < '" + limite + "'", fields: 'files(id,name)' }).files || [])
      .forEach(function (f) { Drive.Files.update({ trashed: true }, f.id); });
    console.log('backup: ' + nome + ' com ' + total + ' documentos em ' + Object.keys(dados.colecoes).length + ' coleções');
    return { nome: nome, documentos: total };
  } finally { UID = antes; }
}
// Rode no editor para testar o backup na hora.
function testarBackup() { Logger.log(JSON.stringify(backupDrive())); }
function tarefasDoBot() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return;
  try { tarefas_(); } finally { lock.releaseLock(); }
  if (PROPS.getProperty('MODO_BOT') === 'ponte') vigiarPonte();
}

// ---------------- Ponte (Cloudflare Worker, bot/ponte.js) ----------------
// O Telegram chama o Worker por webhook; o Worker responde 200 na hora e repassa o update ao doPost.
function urlApp() { return 'https://script.google.com/macros/s/' + DEPLOY_ID + '/exec'; }
function segredoProp(nome) {
  var s = PROPS.getProperty(nome);
  if (!s) { s = Utilities.getUuid().replace(/-/g, ''); PROPS.setProperty(nome, s); }
  return s;
}
function trocarAcionador(func, minutos) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['poll', 'tarefasDoBot'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger(func).timeBased().everyMinutes(minutos).create();
}
// Liga o webhook apontando para o Worker e troca o acionador poll (1 min) pelo tarefasDoBot (10 min).
function ligarPonte(urlWorker) {
  urlWorker = String(urlWorker || PROPS.getProperty('PONTE_URL') || '').trim();
  if (!/^https:\/\/\S+$/.test(urlWorker)) throw new Error('Informe a URL do Worker (https://....workers.dev).');
  var r = tg('setWebhook', { url: urlWorker, secret_token: segredoProp('PONTE_SEGREDO'), allowed_updates: ['message', 'callback_query'], max_connections: 5 });
  if (!r.ok) throw new Error('Telegram recusou o webhook: ' + (r.description || ''));
  PROPS.setProperty('PONTE_URL', urlWorker);
  PROPS.setProperty('MODO_BOT', 'ponte');
  trocarAcionador('tarefasDoBot', 10);
  Logger.log('Ponte ligada: ' + urlWorker);
  return true;
}
// Volta ao modo antigo: apaga o webhook e religa o poll a cada minuto (as mensagens pendentes não se perdem).
function voltarAoPoll() {
  tg('deleteWebhook', { drop_pending_updates: false });
  PROPS.setProperty('MODO_BOT', 'poll');
  trocarAcionador('poll', 1);
  Logger.log('Voltou ao poll.');
  return true;
}
// Se o Telegram não consegue entregar ao Worker (fora do ar, segredo errado), volta ao poll sozinho e avisa.
function vigiarPonte() {
  var info = tg('getWebhookInfo', {}).result || {};
  var erroRecente = info.last_error_date && Date.now() / 1000 - info.last_error_date < 15 * 60;
  if (!info.url || (erroRecente && info.pending_update_count > 0)) {
    voltarAoPoll();
    var dono = PROPS.getProperty('ALLOWED_CHAT');
    if (dono) responder(dono, '⚠️ A ponte do bot falhou (' + (info.last_error_message || 'webhook sumiu') + '). Voltei ao modo de 1 minuto. Para tentar de novo: /ponte ligar');
  }
}
// /ponte (só o dono): mostra o estado e os dados para o Cloudflare; "/ponte ligar <url>" e "/ponte desligar".
function comandoPonte(chat, texto) {
  var p = texto.split(/\s+/);
  if (p[1] === 'ligar') {
    try { ligarPonte(p[2]); } catch (e) { return responder(chat, '⚠️ ' + e.message); }
    return responder(chat, '✅ Ponte ligada. Mande /hoje para testar. Se não responder, abra o link de emergência do /ponte.');
  }
  if (p[1] === 'desligar') { voltarAoPoll(); return responder(chat, '↩️ Voltei ao modo de 1 minuto.'); }
  var info = tg('getWebhookInfo', {}).result || {};
  var modo = PROPS.getProperty('MODO_BOT') === 'ponte' ? 'ponte (webhook)' : 'poll (1 min)';
  responder(chat, '🌉 <b>Ponte do bot</b>\nModo: ' + modo +
    (info.url ? '\nPendentes: ' + info.pending_update_count + ' | último erro: ' + (info.last_error_message || 'nenhum') : '') +
    '\n\n<b>Secrets do Worker</b>\nAPPS_SCRIPT_URL:\n<code>' + urlApp() + '?k=' + segredoProp('SEGREDO') + '</code>\n\nWEBHOOK_SECRET:\n<code>' + segredoProp('PONTE_SEGREDO') + '</code>' +
    '\n\nDepois: <code>/ponte ligar https://SEU-WORKER.workers.dev</code>' +
    '\n\n🆘 Se o bot parar de responder, abra:\n' + urlApp() + '?voltar=' + segredoProp('PONTE_VOLTAR'));
}


function gravar(chat, x) {
  var col, doc, linha, cod;
  if (x.tipo === 'compra') {
    col = 'compras'; cod = 'p';
    doc = { carteiraId: x.cart.id, descricao: x.descricao, valor: x.valor, data: x.data, parcelas: x.parcelas, categoria: x.categoria, origem: 'telegram' };
    linha = '💳 <b>' + brl(x.valor) + '</b>' + (x.parcelas > 1 ? ' em ' + x.parcelas + 'x de ' + brl(x.valor / x.parcelas) : '') + ' · ' + x.descricao + '\n' + x.cart.nome + ' · fatura de ' + mesFatura(x.cart, x.data);
  } else if (x.tipo === 'conta') {
    col = 'contas'; cod = 'c';
    doc = { descricao: x.descricao, valor: x.valor, data: x.data, categoria: x.categoria, carteiraId: x.cart.id, pago: true, pagoEm: x.data, origem: 'telegram' };
    linha = '🏦 <b>' + brl(x.valor) + '</b> · ' + x.descricao + '\nPago com ' + x.cart.nome;
  } else {
    col = 'entradas'; cod = 'e';
    doc = { descricao: x.descricao, valor: x.valor, data: x.data, carteiraId: x.cart ? x.cart.id : null, origem: 'telegram' };
    linha = '💰 <b>+ ' + brl(x.valor) + '</b> · ' + x.descricao + (x.cart ? '\nEm ' + x.cart.nome : '');
  }
  var criado = fsReq('post', col, paraFS(doc));
  var id = criado.name.split('/').pop();
  var botoes = col === 'entradas' ? [[{ text: '↩️ Desfazer', callback_data: 'del:' + cod + ':' + id }]]
    : [[{ text: '🏷️ Mudar categoria', callback_data: 'cat:' + cod + ':' + id }, { text: '↩️ Desfazer', callback_data: 'del:' + cod + ':' + id }]];
  var dataTxt = x.data !== hojeSP(0) ? ' · ' + x.data.slice(8) + '/' + x.data.slice(5, 7) : '';
  return responder(chat, '✅ Lançado\n' + linha + '\n🏷️ ' + (col === 'entradas' ? 'Entrada' : x.categoria) + dataTxt, botoes);
}

// ---------------- Leitura de comprovante (OCR do Google Drive) ----------------
function ocr(blob) {
  var token = ScriptApp.getOAuthToken();
  var tipo = blob.getContentType();
  if (!tipo || tipo === 'application/octet-stream') tipo = 'image/jpeg';
  var b = 'bot' + Date.now();
  var meta = JSON.stringify({ name: 'comprovante-bot-temp', mimeType: 'application/vnd.google-apps.document' });
  var cab = Utilities.newBlob('--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + b + '\r\nContent-Type: ' + tipo + '\r\n\r\n').getBytes();
  var fim = Utilities.newBlob('\r\n--' + b + '--').getBytes();
  var r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=pt', { method: 'post', contentType: 'multipart/related; boundary=' + b, payload: cab.concat(blob.getBytes()).concat(fim), headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('OCR ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  var id = JSON.parse(r.getContentText()).id;
  try {
    return UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text/plain', { headers: { Authorization: 'Bearer ' + token } }).getContentText();
  } finally {
    UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id, { method: 'delete', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  }
}

function numBR(s) { return Math.round(parseFloat(String(s).replace(/\./g, '').replace(',', '.')) * 100) / 100; }

function analisarComprovante(t) {
  var txt = String(t || '').replace(/\r/g, '');
  var n = norm(txt);
  var linhas = txt.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
  var valor = null;
  for (var i = 0; i < linhas.length && valor === null; i++) {
    if (/total|valor|pago|quantia/.test(norm(linhas[i]))) {
      var mm = (linhas[i] + ' ' + (linhas[i + 1] || '')).match(/(\d{1,3}(?:\.\d{3})*,\d{2})/);
      if (mm) valor = numBR(mm[1]);
    }
  }
  if (valor === null) {
    var todos = txt.match(/\d{1,3}(?:\.\d{3})*,\d{2}/g) || [];
    if (todos.length) valor = Math.max.apply(null, todos.map(numBR));
  }
  var data = null;
  var dm = txt.match(/\b(\d{2})\/(\d{2})\/(\d{2,4})\b/);
  if (dm) data = (dm[3].length === 2 ? '20' + dm[3] : dm[3]) + '-' + dm[2] + '-' + dm[1];
  else {
    var ms = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
    var d2 = n.match(/\b(\d{1,2})\s*(?:de\s*)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*(?:de\s*)?(\d{4})?/);
    if (d2) data = (d2[3] || hojeSP(0).slice(0, 4)) + '-' + pad(ms[d2[2]]) + '-' + pad(d2[1]);
  }
  if (data && (data > hojeSP(0) || isNaN(new Date(data)))) data = null;
  var tipo = /\bpix\b|transferencia|\bdebito\b/.test(n) ? 'conta' : null;
  // Linha só de rótulos do papel ("Nome extrato", "Dados do recebedor") não é nome de loja.
  var ROTULOS = ['nome', 'extrato', 'descricao', 'destino', 'origem', 'para', 'de', 'do', 'da', 'dados', 'recebedor', 'pagador', 'favorecido', 'estabelecimento', 'loja', 'instituicao', 'conta', 'agencia', 'chave', 'tipo', 'identificacao', 'quem', 'recebeu', 'pagou'];
  var soRotulo = function (s) { var w = norm(s).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean); return !w.length || w.every(function (x) { return ROTULOS.indexOf(x) >= 0; }); };
  var loja = null;
  for (var k = 0; k < linhas.length && !loja; k++) {
    var nl = norm(linhas[k]);
    if (/^(para|destino|recebedor|favorecido|estabelecimento|loja|nome do recebedor|nome)\b/.test(nl)) {
      var resto = linhas[k].replace(/^[^:]*:\s*/, '');
      var cand = resto && resto !== linhas[k] ? resto : linhas[k + 1];
      if (cand && !soRotulo(cand)) loja = cand;
    }
  }
  if (!loja) loja = linhas.filter(function (l) { return /[a-zà-ú]{3}/i.test(l) && !soRotulo(l) && !/comprovante|transa|pagamento|banco|data|hora|valor|r\$|cnpj|cpf|via|autoriza|aprovad|cart[aã]o|parcela|total/i.test(l); })[0] || null;
  if (loja) loja = loja.replace(/[\d*#.\-\/]{4,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  var banco = /nubank|nu pagamentos/.test(n) ? 'nubank' : /itau/.test(n) ? 'itau' : /\binter\b/.test(n) ? 'inter' : /mercado ?pago/.test(n) ? 'mp' : /riachuelo|midway/.test(n) ? 'riachuelo' : null;
  return { valor: valor, data: data, tipo: tipo, loja: loja, banco: banco };
}

function previa(x, cab) {
  return (cab || '🧾 <b>Li o comprovante:</b>') + '\n' + (x.tipo === 'entrada' ? '💰 ' : x.tipo === 'conta' ? '🏦 ' : '💳 ') + '<b>' + brl(x.valor) + '</b> · ' + x.descricao +
    '\n📅 ' + x.data.slice(8) + '/' + x.data.slice(5, 7) + ' · ' + (x.cart ? x.cart.nome : '❓ escolha o cartão/conta') + '\n🏷️ ' + x.categoria + '\n\nEstá certo?';
}
function botoesPrevia(pid) {
  return [[{ text: '✅ Lançar', callback_data: 'ok:' + pid }, { text: '💳 Trocar conta', callback_data: 'tc:' + pid }, { text: '❌ Cancelar', callback_data: 'no:' + pid }]];
}
function botoesCarteiras(pid, carteiras) {
  var l = []; for (var i = 0; i < carteiras.length; i += 2) l.push(carteiras.slice(i, i + 2).map(function (c, j) { return { text: (c.tipo === 'cartao' ? '💳 ' : '🏦 ') + c.nome.slice(0, 22), callback_data: 'pc:' + pid + ':' + (i + j) }; }));
  return l;
}

function lerFoto(chat, msg) {
  var fid = msg.photo ? msg.photo[msg.photo.length - 1].file_id : msg.document.file_id;
  responder(chat, '🔎 Lendo o comprovante…');
  var f = tg('getFile', { file_id: fid }).result;
  var blob = UrlFetchApp.fetch('https://api.telegram.org/file/bot' + PROPS.getProperty('BOT_TOKEN') + '/' + f.file_path).getBlob();
  var info = analisarComprovante(ocr(blob));
  if (!info.valor) return responder(chat, 'Não consegui achar o valor nesse comprovante 😕\nEscreva em texto, ex.: <code>45,90 farmácia nubank</code>');
  var carteiras = listar('carteiras');
  var sint = [info.tipo === 'conta' ? 'debito' : '', String(info.valor).replace('.', ','), info.loja || '', msg.caption || '', info.banco || ''].join(' ');
  var x = interpretar(sint, carteiras);
  if (x.erro) return responder(chat, x.erro);
  if (info.data) x.data = info.data;
  var pid = Utilities.getUuid().slice(0, 8);
  CacheService.getScriptCache().put('p' + pid, JSON.stringify(x), 21600);
  return responder(chat, previa(x), x.cart ? botoesPrevia(pid) : botoesCarteiras(pid, carteiras));
}

function callbackFoto(q, p) {
  var chat = q.message.chat.id, msg = q.message.message_id, pid = p[1];
  var cache = CacheService.getScriptCache();
  var raw = cache.get('p' + pid);
  if (!raw) { tg('editMessageText', { chat_id: chat, message_id: msg, text: 'Essa leitura expirou. Mande a foto de novo.' }); return tg('answerCallbackQuery', { callback_query_id: q.id }); }
  var x = JSON.parse(raw);
  if (x.cap && (p[0] === 'ok' || p[0] === 'no')) {
    var aberta = true; try { fsReq('get', 'capturas/' + pid); } catch (e) { aberta = false; }
    if (!aberta) { cache.remove('p' + pid); tg('editMessageText', { chat_id: chat, message_id: msg, text: '✔️ Já resolvido no app.' }); return tg('answerCallbackQuery', { callback_query_id: q.id }); }
    try { fsReq('delete', 'capturas/' + pid); } catch (e) { }
  }
  if (p[0] === 'no') tg('editMessageText', { chat_id: chat, message_id: msg, text: '❌ Cancelado.' });
  else if (p[0] === 'tc') tg('editMessageReplyMarkup', { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: botoesCarteiras(pid, listar('carteiras')) } });
  else if (p[0] === 'pc') {
    var c = listar('carteiras')[Number(p[2])];
    if (c) {
      x.cart = c; x.tipo = c.tipo === 'cartao' ? 'compra' : (x.tipo === 'compra' ? 'conta' : x.tipo); cache.put('p' + pid, JSON.stringify(x), 21600);
      if (x.cap) try { fsReq('patch', 'capturas/' + pid + '?updateMask.fieldPaths=carteiraId&updateMask.fieldPaths=tipo', paraFS({ carteiraId: c.id, tipo: x.tipo })); } catch (e) { }
    }
    tg('editMessageText', { chat_id: chat, message_id: msg, parse_mode: 'HTML', text: previa(x, x.cab), reply_markup: { inline_keyboard: botoesPrevia(pid) } });
  } else if (p[0] === 'ok') {
    if (!x.cart && x.tipo !== 'entrada') { tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Escolha o cartão ou a conta primeiro' }); return; }
    cache.remove('p' + pid);
    tg('editMessageReplyMarkup', { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: [] } });
    gravar(chat, x);
  }
  return tg('answerCallbackQuery', { callback_query_id: q.id });
}

// ---------------- Categorias aprendidas ----------------
// Cada "Mudar categoria" vira regra para aquele estabelecimento (por usuário).
function chaveLoja(s) { return norm(s).replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); }
// Ficam em usuarios/{uid}/regras/{chave com "-"} = { chave, categoria }; o app mostra e edita (Mais → Regras de categoria).
function idRegra(k) { return k.replace(/ /g, '-'); }
function aprendidas() {
  var m = {};
  var velhas = PROPS.getProperty('APRENDE_' + UID);
  if (velhas) { // migra as que estavam na propriedade do script (até a v5.1)
    try { var o = JSON.parse(velhas); Object.keys(o).forEach(function (k) { fsReq('patch', 'regras/' + encodeURIComponent(idRegra(k)), paraFS({ chave: k, categoria: o[k] })); }); } catch (e) { console.log('migrar regras: ' + e.message); return {}; }
    PROPS.deleteProperty('APRENDE_' + UID);
  }
  try { listar('regras').forEach(function (r) { if (r.chave) m[r.chave] = r.categoria; }); } catch (e) { }
  return m;
}
function aprender(descricao, cat) {
  var k = chaveLoja(descricao); if (!k) return;
  fsReq('patch', 'regras/' + encodeURIComponent(idRegra(k)), paraFS({ chave: k, categoria: cat }));
}

// ---------------- Captura por notificação (MacroDroid / Atalhos do iPhone) ----------------
// O celular manda POST para <url do app>?n=<chave> com o texto da notificação do banco.
// O bot interpreta e pergunta no Telegram antes de lançar (mesmo fluxo da foto).
var BANCOS = ['nubank', 'inter', 'itau', 'santander', 'bradesco', 'caixa', 'c6', 'mercado pago', 'picpay', 'neon', 'next', 'banco do brasil', 'sicoob', 'sicredi', 'pan', 'will', 'pao de acucar', 'pagbank'];
var DEPLOY_ID = 'AKfycbxBw9hyAWU0R74u51aJYCu83IV-ezB6vBfy1r41PuceBeOpX7A4s_5nYs3czhmMfU1B'; // implantação do app da Web (clasp deployments)
function chavesCaptura() { try { return JSON.parse(PROPS.getProperty('CAPTURA') || '{}'); } catch (e) { return {}; } }
function textoCaptura(chat, uid) {
  var m = chavesCaptura(), chave = null;
  Object.keys(m).forEach(function (k) { if (m[k].chat === String(chat)) chave = k; });
  if (!chave) { chave = Utilities.getUuid().replace(/-/g, '').slice(0, 20); m[chave] = { uid: uid, chat: String(chat) }; PROPS.setProperty('CAPTURA', JSON.stringify(m)); }
  var url = 'https://script.google.com/macros/s/' + DEPLOY_ID + '/exec?n=' + chave;
  return '📲 <b>Captura automática</b>\nNo MacroDroid (Android) ou no Atalhos (iPhone), envie um <b>POST</b> para:\n<code>' + url + '</code>\n\n' +
    'Corpo (texto): <code>app|título|texto</code> da notificação.\nNo MacroDroid: <code>[app_name]|[notification_title]|[notification]</code>\n\n' +
    'Eu pergunto aqui antes de lançar. Não compartilhe esse link.';
}
// Devolve o texto "sintético" para o interpretar, ou null se não for uma transação.
function lerNotificacao(app, titulo, texto) {
  var tudo = [titulo, texto].filter(Boolean).join(' · ');
  var n = norm(app + ' ' + tudo);
  var vm = tudo.match(/R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/);
  if (!vm) return null;
  if (/fatura (fechou|fechada|disponivel|aberta)|limite (disponivel|ajustado|aumentado)|vence|vencimento|cashback|investi|rendeu|rendimento|recusad|negad|nao aprovad|estorn|cancelad|agendad/.test(n)) return null;
  var wallet = /wallet|google pay|carteira/.test(norm(app));
  var tipo = /\brecebe(u|mos)\b|recebid|caiu na|deposito|transferencia recebida/.test(n) ? 'entrada'
    : /\bpix\b|transferencia|enviou|enviad|\bdebito\b|pagamento (efetuado|realizado|de boleto)|boleto pago/.test(n) ? 'conta'
    : /compra|aprovad|pagou|pagamento/.test(n) || wallet ? 'compra' : null;
  if (!tipo) return null;
  var resto = tudo.replace(vm[0], ' ');
  var loja = '';
  if (wallet && titulo) loja = titulo;
  else {
    [/\bem\s+/, /\bno estabelecimento\s+/, /\bpara\s+/, /\bde\s+/].some(function (pre) {
      var lm = resto.match(new RegExp(pre.source + "([A-Za-zÀ-ú0-9*&'][^,.·|\\n]{1,40}?)(?=\\s+(?:para o|no cart|com o|com cart|foi|às|as|aprovad\\w*)\\b|[,.·|\\n]|$)", 'i'));
      if (lm) loja = lm[1];
      return !!lm;
    });
  }
  loja = loja.replace(/^(de|da|do)\s+/i, '').replace(/\*+/g, ' ').replace(/\b(cart[aã]o|final|cr[eé]dito|d[eé]bito)\b.*$/i, '').trim()
    .split(/\s+/).filter(function (w, i, a) { return a.indexOf(w) === i; }).slice(0, 4).join(' ');
  var achar = function (t) { return BANCOS.filter(function (b) { return new RegExp('\\b' + b + '\\b').test(t); })[0]; };
  var banco = achar(norm(app)) || achar(n) || '';
  var fm = tudo.match(/final\s*(\d{4})|[•*·]{2}\s*(\d{4})/i);
  var final = fm ? (fm[1] || fm[2]) : '';
  return [tipo === 'entrada' ? 'recebi' : '', tipo === 'conta' ? 'debito' : '', vm[1], loja, banco, final].join(' ').replace(/\s+/g, ' ').trim();
}
function receberNotificacao(e) {
  var dono = chavesCaptura()[e.parameter.n];
  if (!dono) return;
  UID = dono.uid;
  var corpo = (e.postData && e.postData.contents) || '';
  var app = e.parameter.app || '', titulo = e.parameter.titulo || '', texto = e.parameter.texto || '';
  if (!texto) {
    try { var j = JSON.parse(corpo); app = j.app || ''; titulo = j.titulo || j.title || ''; texto = j.texto || j.text || ''; }
    catch (x) { var p = corpo.split('|'); if (p.length >= 3) { app = p[0]; titulo = p[1]; texto = p.slice(2).join('|'); } else texto = corpo; }
  }
  var sint = lerNotificacao(app, titulo, texto);
  console.log('notificação de ' + app + ' → ' + (sint || 'ignorada'));
  if (!sint) return;
  var cache = CacheService.getScriptCache();
  var dk = 'n' + norm(dono.uid + sint).replace(/[^a-z0-9]/g, '').slice(0, 200);
  if (cache.get(dk)) return; // a mesma notificação chega repetida
  cache.put(dk, '1', 600);
  var carteiras = listar('carteiras');
  var x = interpretar(sint, carteiras);
  if (x.erro) return;
  x.cab = '📲 <b>Vi uma notificação' + (app ? ' do ' + esc(app) : '') + ':</b>';
  var pid = Utilities.getUuid().slice(0, 8);
  x.cap = true;
  try {
    fsReq('patch', 'capturas/' + pid, paraFS({ tipo: x.tipo, valor: x.valor, descricao: x.descricao, data: x.data, categoria: x.categoria, parcelas: x.parcelas || 1, carteiraId: x.cart ? x.cart.id : null, app: String(app).slice(0, 30), criadoEm: Date.now() }));
  } catch (err) { console.log('capturas: ' + err.message); }
  cache.put('p' + pid, JSON.stringify(x), 21600);
  responder(dono.chat, previa(x, x.cab), x.cart ? botoesPrevia(pid) : botoesCarteiras(pid, carteiras));
}
// Rode no editor para conferir o leitor com exemplos reais.
function testarNotificacoes() {
  [['Nubank', 'Compra aprovada', 'Compra de R$ 42,90 APROVADA em IFOOD *IFOOD para o cartão com final 1234.'],
   ['Inter', 'Compra aprovada', 'Compra no débito de R$ 18,50 em PADARIA SAO JOSE aprovada.'],
   ['Google Wallet', 'Uber', 'R$ 23,40 com Nubank •• 1234'],
   ['Nubank', 'Transferência recebida', 'Você recebeu uma transferência de R$ 150,00 de FULANO.'],
   ['Nubank', 'Fatura fechada', 'Sua fatura de R$ 800,00 fechou.']]
    .forEach(function (t) { Logger.log(t[0] + ': ' + lerNotificacao(t[0], t[1], t[2])); });
}

// Rode no editor depois de autorizar: testa a permissão do Google Drive (OCR).
function testarOCR() { Logger.log('OCR ok: ' + JSON.stringify(analisarComprovante('Comprovante Pix\nPara: Padaria Pão Quente\nValor: R$ 12,50\nData 22/11/2026'))); var t = ocr(Utilities.newBlob('teste', 'text/plain')); Logger.log('Drive ok'); }

// ===== Calculos copiados do app (calc.js + planos.js v2.6) =====
var CALC = (function () {
// Regras de negócio e cálculos (sem interface).

const CATS = {
  'Moradia': { e: '🏠', c: '#ff8a4c' },
  'Alimentação': { e: '🛒', c: '#4ade80' },
  'Restaurantes': { e: '🍔', c: '#facc15' },
  'Transporte': { e: '🚗', c: '#60a5fa' },
  'Saúde': { e: '💊', c: '#f87171' },
  'Educação': { e: '📚', c: '#c084fc' },
  'Lazer': { e: '🎮', c: '#f472b6' },
  'Compras': { e: '🛍️', c: '#2dd4bf' },
  'Assinaturas': { e: '📺', c: '#818cf8' },
  'Água/Luz/Internet': { e: '💡', c: '#22d3ee' },
  'Impostos': { e: '🧾', c: '#94a3b8' },
  'Cartão de crédito': { e: '💳', c: '#a78bfa' },
  'Outros': { e: '📦', c: '#a1a1aa' },
};
// Preferências do usuário que afetam os cálculos (definidas por configurar()).
let INICIO = 1;
let EXTRAS = {};
function configurar(p = {}) {
  INICIO = Math.min(28, Math.max(1, Number(p.diaInicio) || 1));
  EXTRAS = {};
  (p.categorias || []).forEach((c) => { if (c && c.nome) EXTRAS[c.nome] = { e: c.e || '🏷️', c: c.c || '#a1a1aa', custom: true }; });
}
const diaInicio = () => INICIO;
const catInfo = (k) => EXTRAS[k] || CATS[k] || CATS.Outros;
const listaCategorias = () => [...Object.keys(CATS).filter((k) => k !== 'Cartão de crédito' && k !== 'Outros'), ...Object.keys(EXTRAS), 'Outros'];
const CORES = ['#ff6b35', '#8b5cf6', '#ec4899', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#64748b'];

const pad = (n) => String(n).padStart(2, '0');
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const isoDe = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Mês financeiro de uma data: com início no dia 5, 03/12 pertence a novembro.
function mesDe(iso) {
  if (!iso) return '';
  const m = iso.slice(0, 7);
  return Number(iso.slice(8, 10)) >= INICIO ? m : somarMes(m, -1);
}
const noMes = (iso, ym) => mesDe(iso) === ym;
const ymAtual = () => mesDe(hojeISO());
function periodo(ym) {
  const ini = diaNoMes(ym, INICIO);
  if (INICIO === 1) return [ini, diaNoMes(ym, 31)];
  const [a, m, d] = diaNoMes(somarMes(ym, 1), INICIO).split('-').map(Number);
  return [ini, isoDe(new Date(a, m - 1, d - 1))];
}
function diasDoPeriodo(ym) {
  const [ini, fim] = periodo(ym);
  const out = [];
  const [a, m, d] = ini.split('-').map(Number);
  for (let x = new Date(a, m - 1, d); isoDe(x) <= fim; x.setDate(x.getDate() + 1)) out.push(isoDe(x));
  return out;
}
// Data, dentro do mês financeiro `ym`, de algo que acontece todo dia `dia`.
const dataNoPeriodo = (ym, dia) => (Number(dia) >= INICIO ? diaNoMes(ym, dia) : diaNoMes(somarMes(ym, 1), dia));
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const soma = (arr) => r2(arr.reduce((s, x) => s + (Number(x.valor) || 0), 0));
const vis = (l) => l.filter((x) => !x.excluida);
const dataBR = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const slug = (s) => String(s).normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase();

function somarMes(ym, n) {
  const [a, m] = ym.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function diaNoMes(ym, dia) {
  const [a, m] = ym.split('-').map(Number);
  return `${ym}-${pad(Math.min(Number(dia) || 1, new Date(a, m, 0).getDate()))}`;
}
function nomeMes(ym, curto = false) {
  const [a, m] = ym.split('-').map(Number);
  const s = new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: curto ? 'short' : 'long' }).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function rotuloMes(ym) {
  return `${nomeMes(ym)} ${ym.slice(0, 4)}`;
}
function diasAte(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const [ha, hm, hd] = hojeISO().split('-').map(Number);
  return Math.round((new Date(a, m - 1, d) - new Date(ha, hm - 1, hd)) / 86400000);
}
function parseValor(txt) {
  let s = String(txt ?? '').trim().replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const v = r2(parseFloat(s));
  return isFinite(v) && s !== '' ? v : NaN;
}

// ---------------- Cartão de crédito ----------------
const cartoes = (D) => D.carteiras.filter((c) => c.tipo === 'cartao');
const contasBancarias = (D) => D.carteiras.filter((c) => c.tipo !== 'cartao');

// Mês (de vencimento) da fatura em que cai uma compra feita em `data`.
function mesFatura(card, data) {
  const fech = Number(card.fechamento) || 1;
  const venc = Number(card.vencimento) || 10;
  let m = data.slice(0, 7);
  if (Number(data.slice(8, 10)) >= fech) m = somarMes(m, 1);
  if (venc <= fech) m = somarMes(m, 1);
  return m;
}

function parcelasDe(compra, card) {
  const n = Math.max(1, Number(compra.parcelas) || 1);
  const totalC = Math.round(Number(compra.valor) * 100);
  const base = Math.floor(totalC / n);
  const resto = totalC - base * n;
  const m0 = mesFatura(card, compra.data);
  return Array.from({ length: n }, (_, i) => ({ ym: somarMes(m0, i), i: i + 1, n, valor: (base + (i === 0 ? resto : 0)) / 100 }));
}

// Primeiro mês com fatura neste cartão (para saber até onde olhar saldos em atraso).
function primeiroMesCartao(D, card) {
  let m = null;
  vis(D.compras).filter((x) => x.carteiraId === card.id).forEach((cp) => { const f = mesFatura(card, cp.data); if (!m || f < m) m = f; });
  return m;
}
// Taxa mensal estimada sobre saldo em atraso: juros do rotativo do cartão + multa (2%) + mora (1%) + IOF (~0,4%).
const taxaAtraso = (card) => (Number(card.jurosAtraso) > 0 ? Number(card.jurosAtraso) + 3.4 : 0);

// Fatura do mês. Se a fatura anterior venceu sem pagamento, o saldo dela entra nesta, como faz o banco,
// mais os juros estimados (quando o cartão tem a taxa cadastrada).
function faturaDe(D, card, ym, prof = 0) {
  const itens = [];
  vis(D.compras).filter((x) => x.carteiraId === card.id).forEach((cp) => {
    parcelasDe(cp, card).filter((p) => p.ym === ym).forEach((p) => itens.push({ ...p, compra: cp }));
  });
  itens.sort((a, b) => b.compra.data.localeCompare(a.compra.data));
  const id = `${card.id}_${ym}`;
  const doc = D.faturas.find((f) => f.id === id) || {};
  let saldoAnterior = 0; let jurosEst = 0; let anteriores = []; let mesAnterior = null;
  const ini = primeiroMesCartao(D, card);
  if (ini && somarMes(ym, -1) >= ini && prof < 36) {
    const prev = faturaDe(D, card, somarMes(ym, -1), prof + 1);
    if (!prev.pago && prev.valor > 0 && diasAte(prev.data) < 0) {
      saldoAnterior = prev.valor;
      jurosEst = r2(saldoAnterior * taxaAtraso(card) / 100);
      anteriores = [prev.id, ...prev.anteriores];
      mesAnterior = prev.ym;
    }
  }
  const valorItens = soma(itens);
  const valor = r2(valorItens + saldoAnterior + jurosEst);
  const data = diaNoMes(ym, card.vencimento);
  const pago = !!doc.pago;
  return {
    tipo: 'fatura', id, card, ym, itens, valorItens, saldoAnterior, jurosEst, anteriores, mesAnterior, valor,
    data, fecha: diaNoMes(somarMes(ym, Number(card.vencimento) <= Number(card.fechamento) ? -1 : 0), card.fechamento),
    pago, pagoEm: doc.pagoEm || null, carteiraId: doc.carteiraId || null, valorPago: doc.valor || 0, quitadaPor: doc.quitadaPor || null, renegociada: !!doc.renegociada,
    rolada: !pago && valor > 0 && diasAte(data) < 0,
    descricao: `Fatura ${card.nome}`, categoria: 'Cartão de crédito',
  };
}
const faturasMes = (D, ym) => cartoes(D).map((c) => faturaDe(D, c, ym));

function limiteUsado(D, card) {
  let usado = 0;
  vis(D.compras).filter((x) => x.carteiraId === card.id).forEach((cp) => {
    parcelasDe(cp, card).forEach((p) => {
      const f = D.faturas.find((x) => x.id === `${card.id}_${p.ym}`);
      if (!f || !f.pago) usado += p.valor;
    });
  });
  return r2(usado);
}

// ---------------- Carteiras ----------------
function saldoCarteira(D, cart) {
  if (cart.tipo === 'cartao') return -limiteUsado(D, cart);
  const h = hojeISO();
  let s = Number(cart.saldoInicial) || 0;
  s += soma(vis(D.entradas).filter((e) => e.carteiraId === cart.id && e.data <= h));
  s -= soma(vis(D.contas).filter((c) => c.pago && c.carteiraId === cart.id));
  s -= D.faturas.filter((f) => f.pago && f.carteiraId === cart.id).reduce((t, f) => t + (Number(f.valor) || 0), 0);
  D.transferencias.filter((t) => t.data <= h).forEach((t) => {
    if (t.para === cart.id) s += Number(t.valor) || 0;
    if (t.de === cart.id) s -= Number(t.valor) || 0;
  });
  return r2(s);
}
const saldoTotal = (D) => r2(contasBancarias(D).reduce((t, c) => t + saldoCarteira(D, c), 0));

// ---------------- Resumo do mês ----------------
function pagaveisMes(D, ym) {
  const contas = vis(D.contas).filter((c) => noMes(c.data, ym)).map((c) => ({ ...c, tipo: 'conta' }));
  // A fatura entra no mês financeiro do seu vencimento.
  const fats = [-1, 0, 1].flatMap((k) => faturasMes(D, somarMes(ym, k)))
    .filter((f) => noMes(f.data, ym) && (f.valor > 0 || f.pago));
  return [...contas, ...fats];
}

function resumoMes(D, ym) {
  const itens = pagaveisMes(D, ym);
  const entradas = vis(D.entradas).filter((e) => noMes(e.data, ym));
  const pagos = itens.filter((x) => x.pago && !x.renegociada);
  const abertos = itens.filter((x) => !x.pago);
  const entrou = soma(entradas);
  const pago = soma(pagos);
  const aPagar = soma(abertos);
  const total = r2(pago + aPagar);
  const vencidas = abertos.filter((x) => diasAte(x.data) < 0);
  return {
    itens, entradas, pagos, abertos, vencidas, entrou, pago, aPagar, total,
    sobra: r2(entrou - pago), previsao: r2(entrou - total),
    pct: total > 0 ? Math.round((pago / total) * 100) : 0,
  };
}

function gastosPorCategoria(D, ym) {
  const m = {};
  const add = (k, v) => { k = k || 'Outros'; m[k] = r2((m[k] || 0) + (Number(v) || 0)); };
  vis(D.contas).filter((c) => noMes(c.data, ym)).forEach((c) => add(c.categoria, c.valor));
  cartoes(D).forEach((card) => {
    vis(D.compras).filter((x) => x.carteiraId === card.id).forEach((cp) => {
      parcelasDe(cp, card).filter((p) => noMes(diaNoMes(p.ym, card.vencimento), ym)).forEach((p) => add(cp.categoria, p.valor));
    });
  });
  return Object.entries(m).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

// Gastos efetivos por data (ISO): contas pagas (pela data do pagamento) e compras no cartão (pela data da compra).
function gastosPorDia(D, ym) {
  const m = {};
  const add = (iso, v) => { if (iso && noMes(iso, ym)) m[iso] = r2((m[iso] || 0) + Number(v || 0)); };
  vis(D.contas).filter((c) => c.pago).forEach((c) => add(c.pagoEm, c.valor));
  vis(D.compras).forEach((cp) => add(cp.data, cp.valor));
  return m;
}

function serieMeses(D, ym, n = 6) {
  const out = [];
  for (let k = n - 1; k >= 0; k--) {
    const m = somarMes(ym, -k);
    const r = resumoMes(D, m);
    out.push({ ym: m, entrou: r.entrou, saiu: r.total });
  }
  return out;
}

function orcamentosMes(D, ym) {
  const g = Object.fromEntries(gastosPorCategoria(D, ym));
  return D.orcamentos
    .map((o) => ({ ...o, gasto: g[o.categoria] || 0, pct: o.limite > 0 ? Math.round(((g[o.categoria] || 0) / o.limite) * 100) : 0 }))
    .sort((a, b) => b.pct - a.pct);
}

// ---------------- Comissões ----------------
// Uma venda gera a comissão em 1 ou mais parcelas: cada parcela é recebida no mês em que o cliente paga.
function dividir(total, n) {
  const c = Math.round(Number(total) * 100);
  const base = Math.floor(c / n);
  const resto = c - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i === 0 ? resto : 0)) / 100);
}

function parcelasComissao(D, { incluirCanceladas = false } = {}) {
  const out = [];
  (D.comissoes || []).forEach((com) => {
    if (com.cancelada && !incluirCanceladas) return;
    const ps = com.parcelas || [];
    ps.forEach((p, i) => out.push({ com, i, n: ps.length, ...p }));
  });
  return out;
}

function resumoComissoes(D, ym) {
  const ps = parcelasComissao(D);
  const pend = ps.filter((p) => !p.recebido);
  const vendas = (D.comissoes || []).filter((c) => !c.cancelada && noMes(c.dataVenda, ym));
  return {
    pendentes: pend,
    aReceber: soma(pend),
    previstoMes: soma(pend.filter((p) => noMes(p.data, ym))),
    atrasadas: pend.filter((p) => diasAte(p.data) < 0),
    recebidasMes: ps.filter((p) => p.recebido && noMes(p.recebidoEm, ym)),
    recebidoMes: soma(ps.filter((p) => p.recebido && noMes(p.recebidoEm, ym))),
    vendasMes: vendas,
    vendidoMes: r2(vendas.reduce((t, c) => t + (Number(c.valorVenda) || 0), 0)),
    geradoMes: r2(vendas.reduce((t, c) => t + (c.parcelas || []).reduce((s, p) => s + (Number(p.valor) || 0), 0), 0)),
  };
}

function serieComissoes(D, ym, n = 6) {
  const ps = parcelasComissao(D).filter((p) => p.recebido);
  const out = [];
  for (let k = n - 1; k >= 0; k--) {
    const m = somarMes(ym, -k);
    out.push({ ym: m, valor: soma(ps.filter((p) => noMes(p.recebidoEm, m))) });
  }
  return out;
}

function rankingComissoes(D, campo) {
  const m = {};
  (D.comissoes || []).filter((c) => !c.cancelada).forEach((c) => {
    const k = (c[campo] || '—').trim() || '—';
    const v = (c.parcelas || []).reduce((s, p) => s + (Number(p.valor) || 0), 0);
    m[k] = r2((m[k] || 0) + v);
  });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

// ---------------- Saúde financeira ----------------
const RX_ENCARGO = /juro|encargo|multa|iof|rotativo|renegocia|refinanc|pendente|financiad|ajuste/i;

// Tudo que já venceu e não foi pago, olhando até 12 meses para trás.
const addDias = (iso, n) => { const [a, m, d] = iso.split('-').map(Number); const x = new Date(a, m - 1, d + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const difDias = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
function eventosFuturos(D, dias = 60, { comissoes = false } = {}) {
  const hoje = hojeISO(); const fim = addDias(hoje, dias); const ev = [];
  vis(D.contas).filter((c) => !c.pago).forEach((c) => { const d = c.data < hoje ? hoje : c.data; if (d <= fim) ev.push({ d, v: -c.valor, t: c.descricao, k: c.data < hoje ? 'vencida' : 'conta' }); });
  vis(D.entradas).filter((e) => e.data > hoje && e.data <= fim).forEach((e) => ev.push({ d: e.data, v: +e.valor, t: e.descricao, k: 'entrada' }));
  // Recorrências de meses ainda não gerados
  for (let k = 0; k <= Math.ceil(dias / 28) + 1; k++) {
    const m = somarMes(ymAtual(), k);
    D.recorrentes.forEach((r) => {
      if (r.tipo === 'compra' || !r.inicio || r.inicio > m || (r.fim && m > r.fim)) return;
      const col = r.tipo === 'entrada' ? D.entradas : D.contas;
      if (col.some((x) => x.id === `${r.id}_${m}`)) return;
      const d = dataNoPeriodo(m, r.dia);
      if (d > hoje && d <= fim) ev.push({ d, v: r.tipo === 'entrada' ? +r.valor : -r.valor, t: r.descricao, k: r.tipo === 'entrada' ? 'entrada' : 'conta' });
    });
  }
  // Faturas a vencer (as atrasadas já estão somadas na seguinte)
  cartoes(D).forEach((card) => {
    for (let k = 0; k <= 3; k++) {
      const f = faturaDe(D, card, somarMes(ymAtual(), k));
      // Assinaturas futuras ainda não lançadas entram na estimativa da fatura
      const extra = D.recorrentes.filter((r) => r.tipo === 'compra' && r.carteiraId === card.id && (!r.fim || r.fim >= f.ym))
        .filter((r) => { const md = somarMes(f.ym, -1); return r.inicio <= md && !D.compras.some((x) => x.id === `${r.id}_${md}`) && mesFatura(card, dataNoPeriodo(md, r.dia)) === f.ym; })
        .reduce((t, r) => t + Number(r.valor || 0), 0);
      const v = r2(f.valor + extra);
      if (!f.pago && v > 0 && f.data >= hoje && f.data <= fim) ev.push({ d: f.data, v: -v, t: f.descricao, k: 'fatura' });
    }
  });
  if (comissoes) parcelasComissao(D).filter((p) => !p.recebido && p.data >= hoje && p.data <= fim).forEach((p) => ev.push({ d: p.data, v: +p.valor, t: `Comissão · ${p.com.empresa}`, k: 'entrada' }));
  return ev.sort((a, b) => a.d.localeCompare(b.d) || b.v - a.v);
}

function projecao(D, dias = 60, opts = {}) {
  const hoje = hojeISO();
  const saldo0 = saldoTotal(D);
  const ev = eventosFuturos(D, dias, opts);
  const serie = []; let s = saldo0; let i = 0;
  for (let n = 0; n <= dias; n++) {
    const d = addDias(hoje, n);
    while (i < ev.length && ev[i].d === d) { s += ev[i].v; ev[i].saldo = r2(s); i++; }
    serie.push({ d, s: r2(s) });
  }
  const min = serie.reduce((m, x) => (x.s < m.s ? x : m), serie[0]);
  const prox = ev.find((e) => e.v > 0);
  const limite = prox ? prox.d : addDias(hoje, 30);
  const janela = Math.max(1, difDias(hoje, limite));
  const ateLimite = saldo0 + ev.filter((e) => e.d < limite).reduce((t, e) => t + e.v, 0);
  return { saldo0, ev, serie, min, prox, janela, podeGastar: Math.max(0, r2(ateLimite / janela)), saldoAntesDaEntrada: r2(ateLimite) };
}
return {configurar: configurar, dataNoPeriodo: dataNoPeriodo, ymAtual: ymAtual, contasBancarias: contasBancarias, cartoes: cartoes, saldoCarteira: saldoCarteira, saldoTotal: saldoTotal, faturaDe: faturaDe, somarMes: somarMes, diasAte: diasAte, dataBR: dataBR, resumoMes: resumoMes, orcamentosMes: orcamentosMes, projecao: projecao, mesDe: mesDe};
})();

// ================= Consultas e avisos (v2) =================
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
try { AJUDA += '\n\n<b>Consultas</b>\n/saldo · saldo das contas\n/fatura · faturas abertas (/fatura nubank detalha)\n/hoje · quanto posso gastar hoje\n/avisos · vencimentos e alertas\n/semana · resumo da semana\n/sair · desconectar este Telegram'; } catch (e) {}
var COLS_D = ['contas', 'entradas', 'recorrentes', 'carteiras', 'compras', 'faturas', 'transferencias', 'orcamentos', 'config', 'comissoes'];

function carregarD() {
  var D = {};
  COLS_D.forEach(function (c) { try { D[c] = listar(c) || []; } catch (e) { D[c] = []; } });
  var prefs = D.config.filter(function (x) { return x.id === 'prefs'; })[0] || {};
  CALC.configurar(prefs);
  D._prefs = prefs;
  return D;
}

function cmdSaldo() {
  var D = carregarD();
  var linhas = CALC.contasBancarias(D).map(function (c) { return '• ' + esc(c.nome) + ': ' + brl(CALC.saldoCarteira(D, c)); });
  var p = CALC.projecao(D, 60, { comissoes: !!D._prefs.modComissoes });
  return '🏦 <b>Saldo das contas</b>\n' + linhas.join('\n') + '\n\n<b>Total: ' + brl(CALC.saldoTotal(D)) + '</b>' +
    '\n📉 Menor saldo previsto (60 dias): ' + brl(p.min.s) + ' em ' + CALC.dataBR(p.min.d);
}

function cmdFatura(arg) {
  var D = carregarD();
  var ym = CALC.ymAtual();
  var cards = CALC.cartoes(D);
  var q = norm(arg || '');
  if (q) cards = cards.filter(function (c) { return norm(c.nome).indexOf(q) >= 0; });
  if (!cards.length) return 'Não achei esse cartão. Cartões: ' + CALC.cartoes(D).map(function (c) { return c.nome; }).join(', ');
  var out = cards.map(function (card) {
    // fatura aberta = a próxima que ainda não venceu
    var f = null;
    for (var k = -1; k <= 2; k++) {
      var x = CALC.faturaDe(D, card, CALC.somarMes(ym, k));
      if (!x.pago && x.valor > 0 && CALC.diasAte(x.data) >= 0) { f = x; break; }
    }
    if (!f) return '💳 <b>' + esc(card.nome) + '</b>: nada em aberto ✅';
    var s = '💳 <b>' + esc(card.nome) + '</b>: ' + brl(f.valor) + ' · vence ' + CALC.dataBR(f.data) + ' · fecha ' + CALC.dataBR(f.fecha);
    if (f.saldoAnterior > 0) s += '\n   ⚠️ inclui ' + brl(f.saldoAnterior) + ' em atraso + ' + brl(f.jurosEst) + ' de juros estimados';
    if (q) {
      s += '\n' + f.itens.slice(0, 15).map(function (i) {
        return '   ' + CALC.dataBR(i.compra.data) + ' ' + esc(i.compra.descricao) + (i.n > 1 ? ' (' + i.i + '/' + i.n + ')' : '') + ' · ' + brl(i.valor);
      }).join('\n');
      if (f.itens.length > 15) s += '\n   … +' + (f.itens.length - 15) + ' itens';
    }
    return s;
  });
  return out.join('\n\n') + (q ? '' : '\n\nDetalhe: /fatura nubank');
}

function cmdHoje() {
  var D = carregarD();
  var p = CALC.projecao(D, 60, { comissoes: !!D._prefs.modComissoes });
  var r = CALC.resumoMes(D, CALC.ymAtual());
  var s = '💸 <b>Pode gastar hoje: ' + brl(p.podeGastar) + '/dia</b>' +
    (p.prox ? '\naté a próxima entrada (' + CALC.dataBR(p.prox.d) + ': ' + esc(p.prox.t) + ')' : '\nnos próximos 30 dias') +
    '\n\n📅 Mês: entrou ' + brl(r.entrou) + ' · pago ' + brl(r.pago) + ' · falta pagar ' + brl(r.aPagar);
  var prox = p.ev.filter(function (e) { return e.v < 0; }).slice(0, 5);
  if (prox.length) s += '\n\n<b>Próximas saídas</b>\n' + prox.map(function (e) { return '• ' + CALC.dataBR(e.d) + ' ' + esc(e.t) + ' · ' + brl(-e.v); }).join('\n');
  return s;
}

// Texto do aviso diário (vazio = nada para avisar)
function nomeCurto(s) { return String(s || '').replace(/^Fatura\s+/i, '').replace(/\s*[•·]+\s*\d{3,4}\b/g, '').replace(/\s+·\s+.*$/, '').trim(); }
// Ações do último aviso montado (viram botões em botoesAvisos).
var AVISO_ACOES = [];
function textoAvisos(auto) {
  var D = carregarD();
  var ym = CALC.ymAtual();
  var atras = [], venc = [], fech = [], orc = [], vistos = {};
  AVISO_ACOES = [];
  var acao = function (x) {
    if (x.tipo === 'fatura') AVISO_ACOES.push({ f: x.card.id, nome: nomeCurto(x.card.nome) });
    else AVISO_ACOES.push({ c: x.id, nome: nomeCurto(x.descricao) });
  };
  var abertos = CALC.resumoMes(D, ym).abertos.concat(CALC.resumoMes(D, CALC.somarMes(ym, 1)).abertos);
  abertos.forEach(function (x) {
    if (vistos[x.id]) return; vistos[x.id] = 1;
    var d = CALC.diasAte(x.data);
    var nome = esc(nomeCurto(x.descricao));
    if (d < 0) { atras.push({ v: Number(x.valor) || 0, rol: !!x.rolada, t: '• ' + nome + ' · ' + brl(x.valor) + ' · ' + (-d) + (d === -1 ? ' dia' : ' dias') }); acao(x); }
    else if (d <= 3) { venc.push('• ' + nome + ' · ' + brl(x.valor) + ' · ' + (d === 0 ? 'hoje' : d === 1 ? 'amanhã' : 'em ' + d + ' dias')); acao(x); }
  });
  CALC.cartoes(D).forEach(function (card) {
    for (var k = 0; k <= 2; k++) {
      var f = CALC.faturaDe(D, card, CALC.somarMes(ym, k));
      var d = CALC.diasAte(f.fecha);
      if (!f.pago && d >= 0 && d <= 2 && f.valor > 0) {
        fech.push('• ' + esc(nomeCurto(card.nome)) + ' · ' + (d === 0 ? 'hoje' : d === 1 ? 'amanhã' : 'em ' + d + ' dias') + ' · ' + brl(f.valor));
        if (!AVISO_ACOES.some(function (a) { return a.f === card.id; })) AVISO_ACOES.push({ f: card.id, nome: nomeCurto(card.nome) });
        break;
      }
    }
  });
  var P = PropertiesService.getScriptProperties();
  CALC.orcamentosMes(D, ym).forEach(function (o) {
    var faixa = o.pct >= 100 ? 100 : (o.pct >= 80 ? 80 : 0);
    if (!faixa) return;
    var key = 'ORC_' + UID.slice(0, 8) + '_' + ym + '_' + o.categoria;
    if (auto) { if (Number(P.getProperty(key) || 0) >= faixa) return; P.setProperty(key, String(faixa)); }
    orc.push('• ' + esc(o.categoria) + ' · ' + brl(o.gasto) + ' de ' + brl(o.limite) + (faixa === 100 ? ' 🚨' : ' (' + o.pct + '%)'));
  });
  var p = CALC.projecao(D, 30, { comissoes: !!D._prefs.modComissoes });
  if (!atras.length && !venc.length && !fech.length && !orc.length && p.min.s >= 0) return '';
  var DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var dt = new Date();
  var t = '☀️ <b>' + (auto ? 'Bom dia! Seus avisos' : 'Avisos') + '</b> · ' + DIAS[dt.getDay()] + ', ' + pad(dt.getDate()) + '/' + pad(dt.getMonth() + 1);
  if (atras.length) {
    var tot = Math.round(atras.reduce(function (a, x) { return a + x.v; }, 0) * 100) / 100;
    t += '\n\n🔴 <b>Em atraso · ' + brl(tot) + '</b>\n' + atras.map(function (x) { return x.t; }).join('\n');
    if (atras.some(function (x) { return x.rol; })) t += '\n<i>↳ faturas já somadas à próxima, com juros</i>';
  }
  if (venc.length) t += '\n\n⏰ <b>Vencendo</b>\n' + venc.join('\n');
  if (fech.length) t += '\n\n💳 <b>Fechando</b>\n' + fech.join('\n');
  if (orc.length) t += '\n\n📊 <b>Orçamento</b>\n' + orc.join('\n');
  t += '\n\n' + (p.min.s < 0 ? '📉 Saldo previsto: ' + brl(p.min.s) + ' em ' + CALC.dataBR(p.min.d) + '\n' : '') + '💸 Pode gastar hoje: <b>' + brl(p.podeGastar) + '</b>';
  return t;
}

// Cria os lançamentos das recorrências do mês (aluguel, financiamento, salário, assinaturas), como o app faz em
// gerarRecorrentes(), para o aviso das 8h vê-los mesmo se o app ainda não foi aberto no mês.
// Mesmo id do app (`<recorrência>_<mês>`): se os dois criarem, é o mesmo documento. Manter em sincronia com app.js.
function gerarRecorrentesBot() {
  var D = carregarD();
  var atual = CALC.ymAtual();
  var meses = [atual]; // só o mês atual: o anterior o app já cria ao abrir, e criar agora poderia cair numa fatura fechada
  var entre = function (a, b) { return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)); };
  var criados = 0;
  meses.forEach(function (mes) {
    D.recorrentes.forEach(function (r) {
      if (!r.inicio || r.inicio > mes || (r.fim && mes > r.fim)) return;      if (r.tipo === 'compra' && !D.carteiras.some(function (c) { return c.id === r.carteiraId; })) return;
      var col = r.tipo === 'entrada' ? 'entradas' : r.tipo === 'compra' ? 'compras' : 'contas';
      var id = r.id + '_' + mes;
      if (D[col].some(function (x) { return x.id === id; })) return;
      var desc = r.financiamento ? r.descricao + ' · parcela ' + ((Number(r.parcelaInicial) || 1) + entre(r.inicio, mes)) + '/' + r.totalParcelas : r.descricao;
      var doc = { descricao: desc, valor: Number(r.valor), data: CALC.dataNoPeriodo(mes, r.dia), recorrenteId: r.id, carteiraId: r.carteiraId || null };
      if (col === 'contas') { doc.categoria = r.categoria || 'Outros'; doc.pago = false; doc.pagoEm = null; }
      if (col === 'compras') { doc.categoria = r.categoria || 'Assinaturas'; doc.parcelas = 1; }
      fsReq('patch', col + '/' + id, paraFS(doc));
      criados++;
    });
  });
  return criados;
}

// Fechamento do mês anterior (dia 1): resultado em uma frase; no app dá para guardar a sobra numa meta.
function textoFechamento() {
  var D = carregarD();
  var m = CALC.somarMes(CALC.ymAtual(), -1);
  var r = CALC.resumoMes(D, m);
  var nome = MESES_LONGOS[Number(m.slice(5)) - 1].replace('marco', 'março');
  return '📒 <b>Fechamento de ' + nome + '</b>\nEntrou ' + brl(r.entrou) + ', você pagou ' + brl(r.pago) + ' e ' +
    (r.sobra >= 0 ? '<b>sobrou ' + brl(r.sobra) + '</b>. Abra o app para guardar numa meta.' : '<b>faltou ' + brl(-r.sobra) + '</b>. Veja no app o que pesou mais.');
}

// Botões do aviso: até 3 pendências acionáveis, depois "Ver tudo".
function botoesAvisos() {
  var curto = function (s) { s = String(s || ''); return s.length > 18 ? s.slice(0, 17) + '…' : s; };
  var linhas = AVISO_ACOES.slice(0, 3).map(function (a) {
    return a.c
      ? [{ text: '✓ Paguei ' + curto(a.nome), callback_data: 'pg:c:' + a.c }, { text: 'Adiar', callback_data: 'ad:c:' + a.c }]
      : [{ text: 'Ver fatura ' + curto(a.nome), callback_data: 'vf:' + a.f }];
  });
  if (AVISO_ACOES.length > 3) linhas.push([{ text: 'Ver tudo', callback_data: 'av' }]);
  return linhas.length ? linhas : null;
}

// Marca a conta como paga (ou desfaz) e responde com o saldo da carteira.
function pagarPeloBot(chat, id, cartId) {
  var c = deFS(fsReq('get', 'contas/' + id));
  var D = carregarD();
  var bancos = CALC.contasBancarias(D);
  var cart = bancos.filter(function (b) { return b.id === (cartId || c.carteiraId); })[0] || bancos[0];
  if (!cart) return responder(chat, 'Cadastre uma conta bancária no app para marcar pagamentos pelo bot.');
  fsReq('patch', 'contas/' + id + '?updateMask.fieldPaths=pago&updateMask.fieldPaths=pagoEm&updateMask.fieldPaths=carteiraId',
    paraFS({ pago: true, pagoEm: hojeSP(0), carteiraId: cart.id }));
  var saldo = CALC.saldoCarteira(carregarD(), cart);
  var bt = [[{ text: 'Trocar conta', callback_data: 'tr:c:' + id }, { text: '↩️ Desfazer', callback_data: 'up:c:' + id }]];
  return responder(chat, 'Feito. ' + esc(nomeCurto(c.descricao)) + ' paga com ' + esc(cart.nome) + ' (saldo agora ' + brl(saldo) + ').', bt);
}

// Rodado pelo gatilho diário (8h)
function avisoDiario() {
  var alvos = [];
  var dono = PROPS.getProperty('ALLOWED_CHAT');
  if (dono) alvos.push([dono, UID_DONO]);
  var m = chatsVinculados();
  // O dono também pode estar em CHATS (conectou pelo app): um aviso por chat, e só uma vez por dia.
  Object.keys(m).forEach(function (c) { if (!alvos.some(function (a) { return String(a[0]) === String(c); })) alvos.push([c, m[c].uid]); });
  var hoje = hojeSP(0);
  alvos.forEach(function (a) {
    if (PROPS.getProperty('AVISO_' + a[0]) === hoje) return;
    PROPS.setProperty('AVISO_' + a[0], hoje);
    try { UID = a[1]; try { gerarRecorrentesBot(); } catch (e) { console.log('recorrentes falhou: ' + e.message); } var t = textoAvisos(true); if (t) responder(a[0], t, botoesAvisos()); if (new Date().getDate() === 1) responder(a[0], textoFechamento(), [[{ text: 'Fechar o mês no app', url: 'https://mossapp.pages.dev/' }]]); if (new Date().getDay() === 0) responder(a[0], resumoSemanal()); if (new Date().getDay() === 1) { try { var tv = textoDevo(a[1], true); if (tv) responder(a[0], tv); } catch (e) { console.log('devo: ' + e.message); } } }
    catch (e) { console.log('aviso falhou p/ chat ' + a[0] + ': ' + e.message); }
  });
  UID = UID_DONO;
}

function ativarAvisos() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'avisoDiario') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('avisoDiario').timeBased().everyDays(1).atHour(8).create();
  Logger.log('Aviso diário ativado (8h)');
}

function testarConsultas() {
  Logger.log(cmdSaldo());
  Logger.log(cmdFatura(''));
  Logger.log(cmdHoje());
  Logger.log('AVISOS: ' + (textoAvisos() || '(nada)'));
}

// Comandos novos: devolve true se tratou
function comandoConsulta(chat, texto) {
  var m = String(texto || '').trim().match(/^\/(saldo|fatura|faturas|hoje|avisos|semana)(@\w+)?\s*(.*)$/i);
  if (!m) return false;
  var c = m[1].toLowerCase();
  try {
    if (c === 'saldo') responder(chat, cmdSaldo());
    else if (c === 'fatura' || c === 'faturas') responder(chat, cmdFatura(m[3]));
    else if (c === 'hoje') responder(chat, cmdHoje());
    else if (c === 'semana') responder(chat, resumoSemanal());
    else if (c === 'avisos') { var ta = textoAvisos(); responder(chat, ta || '✅ Nada para avisar hoje.', ta ? botoesAvisos() : null); }
  } catch (e) { responder(chat, '⚠️ Erro na consulta: ' + e.message); }
  return true;
}


// Nome, bio, descrição e menu de comandos do bot. Roda sozinho pelo tarefas_ quando PERFIL_V muda;
// devolve true só se o Telegram aceitou tudo (setMyName tem limite de pedidos e às vezes pede para esperar).
var NOME_BOT = 'Moss Bot';
function configurarPerfilBot() {
  var r = [];
  r.push(tg('setMyName', { name: NOME_BOT }));
  r.push(tg('setMyShortDescription', { short_description: 'Seu assistente financeiro: lance gastos, mande comprovantes e consulte saldo e faturas. 💸' }));
  r.push(tg('setMyDescription', { description: '💸 Lance gastos escrevendo, como "50 mercado nubank"\n📷 Mande a foto do comprovante e eu leio o valor\n💳 /fatura, /saldo e /hoje para consultar\n☀️ Avisos diários de vencimentos e orçamento\n\nPara começar: app Moss → Perfil → Conectar Telegram.' }));
  r.push(tg('setMyCommands', { commands: [
    { command: 'saldo', description: 'Saldo das contas' },
    { command: 'fatura', description: 'Faturas abertas (ex.: /fatura nubank)' },
    { command: 'hoje', description: 'Quanto posso gastar hoje' },
    { command: 'avisos', description: 'Vencimentos e alertas' },
    { command: 'semana', description: 'Resumo dos últimos 7 dias' },
    { command: 'devo', description: 'Quem te deve e quanto você deve' },
    { command: 'dividir', description: 'Dividir um gasto (ex.: /dividir 120 pizza rafa)' },
    { command: 'contas', description: 'Minhas contas e cartões' },
    { command: 'ajuda', description: 'Como lançar gastos' },
    { command: 'sair', description: 'Desconectar este Telegram' }
  ] }));
  r.forEach(function (x, i) { Logger.log(i + ': ' + JSON.stringify(x)); });
  return r.every(function (x) { return x && x.ok; });
}

// Foto do bot = ícone do app (versão maskable, fundo cheio, que fica bem no recorte redondo do Telegram).
// O Telegram só aceita JPG enviado como arquivo novo (multipart com attach://). Cada envio cria uma foto nova: rodar uma vez.
var FOTO_BOT = 'https://mossapp.pages.dev/icons/maskable-512.png';
function fotoPerfilBot() {
  var png = UrlFetchApp.fetch(FOTO_BOT + '?v=' + Date.now(), { muteHttpExceptions: true });
  if (png.getResponseCode() !== 200) { Logger.log('foto: ícone não baixou (' + png.getResponseCode() + ')'); return false; }
  var jpg = png.getBlob().getAs('image/jpeg').setName('moss.jpg');
  var r = UrlFetchApp.fetch('https://api.telegram.org/bot' + PROPS.getProperty('BOT_TOKEN') + '/setMyProfilePhoto', {
    method: 'post', muteHttpExceptions: true,
    payload: { photo: JSON.stringify({ type: 'static', photo: 'attach://foto' }), foto: jpg }
  });
  Logger.log('foto: ' + r.getContentText());
  var j = JSON.parse(r.getContentText() || '{}');
  return !!j.ok;
}

// Rode no editor para aplicar agora (sem esperar o acionador): nome, descrição, comandos e foto.
function atualizarPerfilBot() {
  var a = configurarPerfilBot(); if (a) PROPS.setProperty('PERFIL_V', PERFIL_V);
  var b = fotoPerfilBot(); if (b) PROPS.setProperty('FOTO_V', FOTO_V);
  Logger.log('perfil: ' + (a ? 'ok' : 'falhou') + ' · foto: ' + (b ? 'ok' : 'falhou'));
}


// ---------------- Resumo semanal (domingo à noite e /semana) ----------------
function gastosPeriodo(D, ini, fim) {
  var tot = 0, cats = {}, n = 0;
  var add = function (cat, v) { v = Number(v) || 0; tot += v; n++; cat = cat || 'Outros'; cats[cat] = (cats[cat] || 0) + v; };
  D.contas.forEach(function (c) { if (!c.excluida && c.pago && c.pagoEm && c.pagoEm >= ini && c.pagoEm <= fim) add(c.categoria, c.valor); });
  D.compras.forEach(function (c) { if (!c.excluida && c.data && c.data >= ini && c.data <= fim) add(c.categoria, c.valor); });
  return { tot: Math.round(tot * 100) / 100, n: n, cats: Object.keys(cats).map(function (k) { return [k, cats[k]]; }).filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }) };
}
// Perguntas simples, sem IA (regex + tabela de categorias). Devolve true se respondeu.
var MESES_LONGOS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function perguntar(chat, texto) {
  var t = norm(texto).replace(/[?!.]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/^(quanto|qual|quais)\b/.test(t) || /\d/.test(t.replace(/\b(19|20)\d\d\b/, ''))) return false;
  var D = carregarD();
  var hoje = hojeSP(0);
  // Período: "essa/esta semana", "em <mês>", "mês passado"; padrão = mês atual.
  var ini = hoje.slice(0, 8) + '01', fim = hoje, rotulo = 'neste mês';
  var mm = t.match(/\b(?:em|de|no mes de)\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
  if (/\b(essa|esta|nessa|nesta) semana\b/.test(t)) { ini = hojeSP(-6); rotulo = 'nos últimos 7 dias'; }
  else if (/\bmes passado\b/.test(t)) {
    var ymp = CALC.somarMes(CALC.ymAtual(), -1); ini = ymp + '-01'; fim = ymp + '-31'; rotulo = 'no mês passado';
  } else if (mm) {
    var mi = MESES_LONGOS.indexOf(mm[1]) + 1; var ano = Number(hoje.slice(0, 4)) - (mi > Number(hoje.slice(5, 7)) ? 1 : 0);
    ini = ano + '-' + pad(mi) + '-01'; fim = ano + '-' + pad(mi) + '-31'; rotulo = 'em ' + mm[1].replace('marco', 'março');
  }
  var botao = [[{ text: 'Ver no app', url: 'https://mossapp.pages.dev/' }]];
  if (/\bmaior (despesa|gasto|compra)\b/.test(t)) {
    var itens = [];
    D.contas.forEach(function (c) { if (!c.excluida && c.pago && c.pagoEm >= ini && c.pagoEm <= fim) itens.push(c); });
    D.compras.forEach(function (c) { if (!c.excluida && c.data >= ini && c.data <= fim) itens.push(c); });
    itens.sort(function (a, b) { return Number(b.valor) - Number(a.valor); });
    if (!itens.length) { responder(chat, 'Nenhum gasto ' + rotulo + '.'); return true; }
    responder(chat, '🔝 Maior gasto ' + rotulo + ': <b>' + esc(itens[0].descricao) + '</b> · ' + brl(itens[0].valor) +
      (itens[1] ? '\nDepois: ' + itens.slice(1, 3).map(function (x) { return esc(x.descricao) + ' (' + brl(x.valor) + ')'; }).join(', ') : ''), botao);
    return true;
  }
  if (!/\bgastei\b/.test(t)) return false;
  var g = gastosPeriodo(D, ini, fim);
  var cm = t.match(/\b(?:com|em|no|na)\s+([a-z/ ]+?)(?:\s+(?:em|de|no mes|nessa|nesta|essa|esta|mes)\b|$)/);
  var cat = null;
  if (cm) {
    var q = cm[1].trim();
    var porCategoria = CATS.filter(function (c) { return norm(c).indexOf(q) >= 0 || q.indexOf(norm(c)) >= 0; })[0];
    var porRegra = REGRAS.filter(function (r) { return r[0].test(q); })[0];
    cat = porCategoria || (porRegra && porRegra[1]) || null;
  }
  if (cat) {
    var v = (g.cats.filter(function (c) { return c[0] === cat; })[0] || [cat, 0])[1];
    responder(chat, '🏷️ ' + esc(cat) + ' ' + rotulo + ': <b>' + brl(v) + '</b>' + (g.tot > 0 ? ' (' + Math.round(v / g.tot * 100) + '% dos gastos)' : ''), botao);
  } else {
    responder(chat, '💸 Você gastou <b>' + brl(g.tot) + '</b> ' + rotulo + '.' + (g.cats.length ? '\n' + g.cats.slice(0, 3).map(function (c) { return '• ' + esc(c[0]) + ' · ' + brl(c[1]); }).join('\n') : ''), botao);
  }
  return true;
}

function resumoSemanal() {
  var D = carregarD();
  var ini = hojeSP(-6), fim = hojeSP(0);
  var g = gastosPeriodo(D, ini, fim), ant = gastosPeriodo(D, hojeSP(-13), hojeSP(-7));
  var t = '📆 <b>Sua semana</b> · ' + CALC.dataBR(ini) + ' a ' + CALC.dataBR(fim) + '\n\n💸 Gastou <b>' + brl(g.tot) + '</b> em ' + g.n + (g.n === 1 ? ' lançamento' : ' lançamentos');
  if (ant.tot > 0) {
    var dif = Math.round((g.tot - ant.tot) / ant.tot * 100);
    t += '\n' + (dif > 0 ? '📈 ' + dif + '% a mais' : dif < 0 ? '📉 ' + (-dif) + '% a menos' : '➖ igual') + ' que a semana anterior (' + brl(ant.tot) + ')';
  }
  if (g.cats.length) t += '\n\n🏷️ <b>Onde foi</b>\n' + g.cats.slice(0, 4).map(function (c) { return '• ' + esc(c[0]) + ' · ' + brl(c[1]) + (g.tot > 0 ? ' (' + Math.round(c[1] / g.tot * 100) + '%)' : ''); }).join('\n');
  var p = CALC.projecao(D, 30, { comissoes: !!D._prefs.modComissoes });
  var lim = hojeSP(7);
  var prox = p.ev.filter(function (e) { return e.v < 0 && e.d <= lim; });
  if (prox.length) {
    var totP = Math.round(prox.reduce(function (a, e) { return a - e.v; }, 0) * 100) / 100;
    t += '\n\n⏰ <b>Próximos 7 dias · ' + brl(totP) + '</b>\n' + prox.slice(0, 6).map(function (e) { return '• ' + CALC.dataBR(e.d) + ' ' + esc(nomeCurto(e.t)) + ' · ' + brl(-e.v); }).join('\n') + (prox.length > 6 ? '\n• … +' + (prox.length - 6) : '');
  }
  t += '\n\n💸 Pode gastar hoje: <b>' + brl(p.podeGastar) + '</b>';
  return t;
}
function resumoSemanalTodos() {
  var alvos = [];
  var dono = PROPS.getProperty('ALLOWED_CHAT');
  if (dono) alvos.push([dono, UID_DONO]);
  var mm = chatsVinculados();
  Object.keys(mm).forEach(function (c) { alvos.push([c, mm[c].uid]); });
  alvos.forEach(function (a) {
    try { UID = a[1]; responder(a[0], resumoSemanal()); }
    catch (e) { console.log('resumo falhou p/ chat ' + a[0] + ': ' + e.message); }
  });
  UID = UID_DONO;
}
function testarSemana() { Logger.log(resumoSemanal()); Logger.log(textoAvisos()); }

// ---------------- IA (Gemini) para o app: insight do dia e "Pergunte" ----------------
// O app manda POST ao porteiro (Worker /app) com {"ia": "insight"|"pergunta", token, totais, pergunta};
// o Worker confere o token e repassa {ia, totais, pergunta, uid} com ?k=SEGREDO.
// O token é o ID token do Firebase (conferido no Google); a chave GEMINI_KEY fica só aqui.
// Só totais agregados chegam aqui (sem nomes de lugares, pessoas ou contas).
var FIREBASE_API_KEY = 'AIzaSyCBe48wnkRjWG5ScCw1pVWxFQsF1Ch_UOs'; // chave pública do app web (está no firebase-config.js)
var MODELOS_IA = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest']; // os 2.x foram desligados pelo Google
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function uidDoToken(tk) {
  var r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: String(tk || '') }), headers: { Referer: 'https://mossapp.pages.dev/' }, muteHttpExceptions: true }); // a chave pode ter restrição de site
  if (r.getResponseCode() !== 200) return null;
  var u = (JSON.parse(r.getContentText()).users || [])[0];
  return u ? u.localId : null;
}
function chamarGemini(sistema, texto) {
  var chave = PROPS.getProperty('GEMINI_KEY'); if (!chave) throw new Error('GEMINI_KEY não configurada');
  var corpo = JSON.stringify({ systemInstruction: { parts: [{ text: sistema }] }, contents: [{ role: 'user', parts: [{ text: texto }] }], generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } });
  var ultimo = '';
  for (var i = 0; i < MODELOS_IA.length; i++) {
    var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + MODELOS_IA[i] + ':generateContent', { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': chave }, payload: corpo, muteHttpExceptions: true });
    if (r.getResponseCode() === 503 || r.getResponseCode() === 429) { Utilities.sleep(1500); r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + MODELOS_IA[i] + ':generateContent', { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': chave }, payload: corpo, muteHttpExceptions: true }); }
    if (r.getResponseCode() === 200) {
      var c = (JSON.parse(r.getContentText()).candidates || [])[0];
      var t = c && c.content && (c.content.parts || []).map(function (p) { return p.thought ? '' : (p.text || ''); }).join('').trim();
      if (t) return t.replace(/\*\*/g, '').replace(/^\s*[*-]\s+/gm, '• ');
    }
    ultimo = r.getResponseCode() + ' ' + r.getContentText().slice(0, 150);
    console.log('gemini ' + MODELOS_IA[i] + ': ' + ultimo);
  }
  throw new Error(/^(503|429)/.test(ultimo) ? 'o Gemini está sobrecarregado agora, tente de novo em alguns minutos' : 'Gemini sem resposta (' + ultimo.slice(0, 60) + ')');
}
function respostaIA(conteudo, viaPorteiro) {
  try {
    var j = JSON.parse(conteudo);
    var uid = viaPorteiro ? j.uid : uidDoToken(j.token);
    if (!uid) return json({ ok: false, erro: 'Entre de novo no app (login expirado).' });
    var cache = CacheService.getScriptCache();
    var ck = 'ia' + uid + hojeSP(0);
    var n = Number(cache.get(ck) || 0);
    if (n >= 25) return json({ ok: false, erro: 'Limite de perguntas de hoje atingido. Volte amanhã.' });
    cache.put(ck, String(n + 1), 86400);
    var sistema = 'Você é o assistente do app Moss, de uma pessoa no Brasil. Fale em português do Brasil, direto e gentil, sem julgamento. ' +
      'Use só os números do JSON (valores em reais; "podeGastarHoje" já desconta contas e reserva; "categorias" compara o mês com a média de 3 meses). ' +
      'Não invente números nem lugares. Sem markdown, sem títulos. Não dê recomendação de investimento.';
    var dados = 'Dados de hoje (' + hojeSP(0) + '): ' + JSON.stringify(j.totais || {}).slice(0, 6000);
    var texto = j.ia === 'pergunta'
      ? dados + '\n\nPergunta: ' + String(j.pergunta || '').slice(0, 300) + '\n\nResponda em até 4 frases curtas, com o número que importa.'
      : j.ia === 'dividas'
      ? 'Dívidas da pessoa hoje (juros em % ao mês; parcelado sem juros tem 0): ' + JSON.stringify(j.totais || {}).slice(0, 6000) +
        '\n\nEm UMA frase curta (até 30 palavras): qual dívida pagar primeiro e por quê (juros, valor ou quitar rápido), usando o nome dela.'
      : j.ia === 'fechamento'
      ? 'Números do mês que acabou de fechar: ' + JSON.stringify(j.totais || {}).slice(0, 6000) +
        '\n\nEscreva um resumo do mês em até 3 frases curtas, no tom de uma retrospectiva: como foi (sobrou ou faltou), o destaque (categoria ou comparação com o mês anterior, dívidas ou caixinhas) e UMA coisa para fazer no próximo mês.'
      : dados + '\n\nEscreva UM insight do dia em até 2 frases curtas: o fato mais útil (ex.: categoria acima da média, quanto dá por dia até a entrada, risco de faltar) e uma ação concreta.';
    return json({ ok: true, texto: chamarGemini(sistema, texto) });
  } catch (err) {
    console.log('ia: ' + err.message);
    return json({ ok: false, erro: String(err.message || err).slice(0, 160) });
  }
}

// ---------------- Dividir contas pelo bot (D4): /devo e /dividir ----------------
// Os grupos ficam em grupos/{gid} (fora de usuarios/), com gastos/ e acertos/ dentro. Campos com mapas (pagadores,
// partes, nomes, convidados) precisam do leitor completo (valFS); a conta "quem deve a quem" é a mesma do app (porPar).
function valFS(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('mapValue' in v) { var o = {}; var f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = valFS(f[k]); }); return o; }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valFS);
  return null;
}
function docFS(doc) { var o = { id: doc.name.split('/').pop() }; var f = doc.fields || {}; Object.keys(f).forEach(function (k) { o[k] = valFS(f[k]); }); return o; }
function paraValFS(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(paraValFS) } };
  if (typeof v === 'object') { var f = {}; Object.keys(v).forEach(function (k) { f[k] = paraValFS(v[k]); }); return { mapValue: { fields: f } }; }
  return { stringValue: String(v) };
}
function gruposDe(uid) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + PROJETO + '/databases/(default)/documents:runQuery';
  var r = UrlFetchApp.fetch(url, { method: 'post', muteHttpExceptions: true, contentType: 'application/json', headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJETO },
    payload: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'grupos' }], where: { fieldFilter: { field: { fieldPath: 'membros' }, op: 'ARRAY_CONTAINS', value: { stringValue: uid } } } } }) });
  if (r.getResponseCode() >= 300) throw new Error('grupos ' + r.getResponseCode());
  return JSON.parse(r.getContentText() || '[]').filter(function (x) { return x.document; }).map(function (x) { return docFS(x.document); });
}
function subGrupo(gid, sub) { var r = fsRaiz('get', 'grupos/' + gid + '/' + sub + '?pageSize=300'); return (r.body.documents || []).map(docFS); }
function centG(v) { return Math.round((Number(v) || 0) * 100); }
function porParG(gastos, acertos) {
  var m = {};
  function add(de, para, c) { if (de === para || !c) return; var k = de < para ? de + '|' + para : para + '|' + de; m[k] = (m[k] || 0) + (de < para ? c : -c); }
  gastos.forEach(function (g) {
    var pag = Object.keys(g.pagadores || {}).map(function (u) { return [u, centG(g.pagadores[u])]; });
    var tot = pag.reduce(function (t, p) { return t + p[1]; }, 0); if (!tot) return;
    Object.keys(g.partes || {}).forEach(function (u) { pag.forEach(function (p) { add(u, p[0], Math.round(centG(g.partes[u]) * p[1] / tot)); }); });
  });
  acertos.forEach(function (a) { add(a.para, a.de, centG(a.valor)); });
  var out = [];
  Object.keys(m).forEach(function (k) { var ab = k.split('|'); var c = m[k]; if (c > 0) out.push({ de: ab[0], para: ab[1], c: c }); else if (c < 0) out.push({ de: ab[1], para: ab[0], c: -c }); });
  return out;
}
function nomeNoGrupo(g, u) { return ((g.nomes || {})[u]) || ((g.convidados || {})[u]) || 'Alguém'; }
function tituloG(g, uid) {
  if (g.tipo !== '1:1') return g.nome || 'Grupo';
  var outro = (g.membros || []).filter(function (u) { return u !== uid; })[0];
  return (outro && (g.nomes || {})[outro]) || g.nome || 'Pessoa';
}
// Texto da visão geral: quanto cada pessoa te deve ou você deve, somando 1:1 e grupos (os encerrados também, se tiver saldo).
function textoDevo(uid, soSeHouver) {
  var pessoas = {};
  gruposDe(uid).forEach(function (g) {
    porParG(subGrupo(g.id, 'gastos'), subGrupo(g.id, 'acertos')).forEach(function (t) {
      var outro = t.para === uid ? t.de : t.de === uid ? t.para : null; if (!outro) return;
      var c = t.para === uid ? t.c : -t.c;
      var p = pessoas[outro] = pessoas[outro] || { nome: nomeNoGrupo(g, outro), c: 0, onde: [] };
      p.c += c; p.onde.push(tituloG(g, uid));
    });
  });
  var l = Object.keys(pessoas).map(function (k) { return pessoas[k]; }).filter(function (p) { return p.c; }).sort(function (a, b) { return b.c - a.c; });
  if (!l.length) return soSeHouver ? '' : '🤝 Tudo acertado: ninguém te deve e você não deve a ninguém.';
  var rec = l.filter(function (p) { return p.c > 0; }).reduce(function (t, p) { return t + p.c; }, 0);
  var dev = -l.filter(function (p) { return p.c < 0; }).reduce(function (t, p) { return t + p.c; }, 0);
  return '🤝 <b>Dividir contas</b>\nTe devem ' + brl(rec / 100) + ' · Você deve ' + brl(dev / 100) + '\n\n' +
    l.map(function (p) { return '• ' + esc(p.nome) + (p.c > 0 ? ' te deve ' : ': você deve ') + '<b>' + brl(Math.abs(p.c) / 100) + '</b>' + (p.onde.length > 1 ? ' (' + p.onde.length + ' divisões)' : ' · ' + esc(p.onde[0])); }).join('\n') +
    '\n\nPara acertar com Pix: app → Mais → Dividir contas.';
}
var CAT_GRUPO = { Restaurantes: 'Alimentação', 'Alimentação': 'Mercado', Lazer: 'Lazer', Transporte: 'Transporte', Moradia: 'Casa', 'Água/Luz/Internet': 'Casa' };
// /dividir 120 pizza rafa → você pagou R$ 120 e divide igual com a Rafa (ou com todos de um grupo: /dividir 300 pousada praia).
function cmdDividir(chat, uid, arg) {
  var gs = gruposDe(uid).filter(function (g) { return !g.encerrado && ((g.membros || []).length + Object.keys(g.convidados || {}).filter(function (k) { return g.convidados[k]; }).length) >= 2; });
  var ajuda = 'Escreva assim: <code>/dividir 120 pizza rafa</code>\nVocê pagou e divide igual com a pessoa ou o grupo.\n\nCom quem dá: ' + (gs.map(function (g) { return '<b>' + esc(tituloG(g, uid)) + '</b>'; }).join(', ') || 'nenhuma divisão ainda (crie no app: Mais → Dividir contas)');
  var mv = String(arg || '').match(/(\d+(?:[.,]\d{1,2})?)/);
  if (!mv || !gs.length) return responder(chat, ajuda);
  var valor = numBR(mv[1]);
  var resto = norm(String(arg).replace(mv[0], ' ')).split(/\s+/).filter(String);
  var achado = null, usados = [];
  gs.forEach(function (g) {
    var palavras = norm(tituloG(g, uid)).split(/\s+/).filter(function (w) { return w.length >= 3; });
    var hit = resto.filter(function (w) { return palavras.some(function (p) { return p.indexOf(w) === 0 || w.indexOf(p) === 0; }); });
    if (hit.length && (!achado || hit.length > usados.length)) { achado = g; usados = hit; }
  });
  if (!achado && gs.length === 1) achado = gs[0]; // só uma divisão: é com ela
  if (!achado) return responder(chat, '🤔 Não achei com quem dividir.\n\n' + ajuda);
  var desc = String(arg).replace(mv[0], ' ').split(/\s+/).filter(function (w) { return w && usados.indexOf(norm(w)) < 0; }).join(' ').trim() || 'Gasto dividido';
  desc = desc.charAt(0).toUpperCase() + desc.slice(1);
  var x = null; try { x = interpretar(valor + " " + desc, []); } catch (e) { }
  var cat = (x && x.categoria) || 'Outros';
  var ps = (achado.membros || []).concat(Object.keys(achado.convidados || {}).filter(function (k) { return achado.convidados[k]; }));
  var total = centG(valor); var base = Math.floor(total / ps.length); var sobra = total - base * ps.length;
  var partes = {}; ps.forEach(function (u, i) { partes[u] = (base + (i < sobra ? 1 : 0)) / 100; });
  var pag = {}; pag[uid] = valor;
  var hoje = hojeSP(0);
  var doc = { descricao: desc, valor: valor, data: hoje, acertoEm: hoje, categoria: cat, catGrupo: CAT_GRUPO[cat] || 'Outros', pagadores: pag, partes: partes, modo: 'igual', pesos: {}, criadoPor: uid, criadoEm: Date.now(), origemBot: true };
  var f = {}; Object.keys(doc).forEach(function (k) { f[k] = paraValFS(doc[k]); });
  var r = fsRaiz('post', 'grupos/' + achado.id + '/gastos', { fields: f });
  if (r.code >= 300) return responder(chat, '⚠️ Não consegui lançar (' + r.code + ').');
  var at = { quem: uid, texto: 'dividiu ' + desc + ' · ' + brl(valor) + ' (pelo Telegram)', em: Date.now() };
  var fa = {}; Object.keys(at).forEach(function (k) { fa[k] = paraValFS(at[k]); });
  try { fsRaiz('post', 'grupos/' + achado.id + '/atividade', { fields: fa }); } catch (e) { }
  var minha = partes[uid] || 0;
  responder(chat, '🤝 <b>' + esc(desc) + '</b> · ' + brl(valor) + '\nDividido igual com <b>' + esc(tituloG(achado, uid)) + '</b> (' + ps.length + ' pessoas).\nSua parte: ' + brl(minha) + ' · te devem ' + brl(valor - minha) + '\n\nPara mudar quem divide ou como: app → Dividir contas.');
}
