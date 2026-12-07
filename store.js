// Camada de dados: Firebase (Auth + Firestore) quando configurado,
// ou modo local (localStorage) para testes (firebase-config.js vazio ou ?local na URL).
import { firebaseConfig } from './firebase-config.js';
import { comTempo } from './rede.js?v=5.29.1';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
export const COLECOES = ['contas', 'entradas', 'recorrentes', 'carteiras', 'compras', 'faturas', 'transferencias', 'orcamentos', 'metas', 'config', 'comissoes', 'capturas', 'regras', 'insights', 'ofItens', 'ofContas'];

export const modoLocal = !firebaseConfig || !firebaseConfig.apiKey || new URLSearchParams(location.search).has('local');

// ---------------- Modo local ----------------
function criarStoreLocal() {
  const KEY = 'financas-local-v2';
  const vazio = () => Object.fromEntries(COLECOES.map((c) => [c, {}]));
  const ler = () => ({ ...vazio(), ...JSON.parse(localStorage.getItem(KEY) || '{}') });
  const ouvintes = new Set();
  const gravar = (d) => { localStorage.setItem(KEY, JSON.stringify(d)); ouvintes.forEach((f) => f()); };
  const novoId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const usuario = { uid: 'local', displayName: 'Victor (modo local)', email: 'dados só neste navegador' };
  let onAuth = () => {};

  return {
    async init(cb) { onAuth = cb; cb(localStorage.getItem(KEY + '-logado') ? usuario : null); },
    async entrar() { localStorage.setItem(KEY + '-logado', '1'); onAuth(usuario); },
    async sair() { localStorage.removeItem(KEY + '-logado'); onAuth(null); },
    assinar(col, cb) {
      const emitir = () => cb(Object.entries(ler()[col]).map(([id, v]) => ({ id, ...v })), true);
      ouvintes.add(emitir); emitir();
      return () => ouvintes.delete(emitir);
    },
    assinarStatus(cb) { cb('Modo local'); },
    async gravado() {},
    novoId,
    async adicionar(col, dados) { const d = ler(); const id = novoId(); d[col][id] = dados; gravar(d); return id; },
    async definir(col, id, dados) { const d = ler(); d[col][id] = dados; gravar(d); },
    async atualizar(col, id, dados) { const d = ler(); d[col][id] = { ...d[col][id], ...dados }; gravar(d); },
    async remover(col, id) { const d = ler(); delete d[col][id]; gravar(d); },
    async criarVinculo() { throw new Error('Conectar Telegram não funciona no modo local.'); },
    async tokenId() { return null; },
    ...criarDivisaoLocal(novoId),
    async exportarTudo() { return ler(); },
    async apagarTudo() { gravar(vazio()); },
    async excluirConta() { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-logado'); onAuth(null); },
  };
}

// Dividir contas no modo local: a outra pessoa é simulada ("Ana"), para testar sem o Firebase.
function criarDivisaoLocal(novoId) {
  const KEY = 'financas-local-div';
  const EU = 'local';
  const OUTRA = { uid: 'local-outra', nome: 'Ana (simulada)' };
  const ler = () => ({ conexoes: {}, itens: {}, acertos: {}, convites: {}, grupos: {}, gastos: {}, gacertos: {}, gconvites: {}, publicos: {}, gativ: {}, ...JSON.parse(localStorage.getItem(KEY) || '{}') });
  const BIA = { uid: 'local-bia', nome: 'Bia (simulada)' };
  const ouvintes = new Set();
  const gravar = (d) => { localStorage.setItem(KEY, JSON.stringify(d)); ouvintes.forEach((f) => f()); };
  const lista = (o) => Object.entries(o || {}).map(([id, v]) => ({ id, ...v }));
  const ouvir = (emitir) => { ouvintes.add(emitir); emitir(); return () => ouvintes.delete(emitir); };
  const conectar = (d, cid, membros, nomes) => { d.conexoes[cid] = { membros, nomes, criadoEm: Date.now() }; delete d.convites[cid]; };
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const exemplos = [['Mercado', 'Alimentação', 184.6], ['Pizza de sexta', 'Restaurantes', 92], ['Uber para a festa', 'Transporte', 38.4], ['Conta de luz', 'Água/Luz/Internet', 210.35], ['Presente da sua mãe', 'Compras', 120]];

  return {
    // ----- Grupos (local): a Ana e a Bia são simuladas -----
    assinarGrupos(cb) { return ouvir(() => cb(lista(ler().grupos).filter((g) => g.membros.includes(EU)))); },
    assinarGrupo(gid, cb) { return ouvir(() => { const d = ler(); cb(lista(d.gastos[gid]), lista(d.gacertos[gid])); }); },
    async criarGrupo(nome, meuNome, de, tipo, estilo) {
      const d = ler(); const gid = novoId();
      d.grupos[gid] = de ? { nome, membros: [...de.membros], nomes: { ...de.nomes }, pix: {}, criadoPor: EU, criadoEm: Date.now(), origem: de.id }
        : { nome, membros: [EU], nomes: { [EU]: meuNome }, pix: {}, criadoPor: EU, criadoEm: Date.now(), ...(tipo ? { tipo } : {}), ...(estilo ? { estilo } : {}) };
      gravar(d); return gid;
    },
    async registrarAtividade(gid, a) { const d = ler(); (d.gativ[gid] ||= {})[novoId()] = a; gravar(d); },
    async lerAtividade(gid, n = 30) { return lista(ler().gativ[gid]).sort((a, b) => b.em - a.em).slice(0, n); },
    async atualizarGrupo(gid, mud) { const d = ler(); const g = d.grupos[gid]; if (!g) return; Object.entries(mud).forEach(([k, v]) => { if (k.includes('.')) { const [a, b] = k.split('.'); (g[a] ||= {})[b] = v; } else g[k] = v; }); gravar(d); },
    async sairGrupo(g) { const d = ler(); const x = d.grupos[g.id]; if (!x) return; x.membros = x.membros.filter((u) => u !== EU); if (!x.membros.length) { delete d.grupos[g.id]; delete d.gastos[g.id]; delete d.gacertos[g.id]; } gravar(d); },
    async conviteGrupo(gid, grupo, nome, tipo) { const d = ler(); const cod = gerarCodigo(); d.gconvites[cod] = { gid, grupo, nome, uid: EU, expira: Date.now() + VALIDADE_CONVITE, ...(tipo ? { tipo } : {}) }; gravar(d); return cod; },
    async lerConviteGrupo(cod) { return ler().gconvites[cod] || null; },
    async entrarGrupo(cod, conv, meuNome) { const d = ler(); const g = d.grupos[conv.gid]; if (!g) throw new Error('grupo não existe'); if (g.tipo === '1:1' && g.membros.length >= 2 && !g.membros.includes(EU)) throw new Error('1:1 já tem duas pessoas'); if (!g.membros.includes(EU)) g.membros.push(EU); g.nomes[EU] = meuNome; gravar(d); },
    async definirGasto(gid, id, dados) { const d = ler(); (d.gastos[gid] ||= {})[id] = dados; gravar(d); },
    async removerGasto(gid, id) { const d = ler(); if (d.gastos[gid]) delete d.gastos[gid][id]; gravar(d); },
    async acertarGrupo(gid, a) { const d = ler(); const id = novoId(); (d.gacertos[gid] ||= {})[id] = a; gravar(d); return id; },
    async removerAcertoGrupo(gid, id) { const d = ler(); if (d.gacertos[gid]) delete d.gacertos[gid][id]; gravar(d); },
    async publicar(tok, dados) { const d = ler(); d.publicos[tok] = dados; gravar(d); },
    async despublicar(tok) { const d = ler(); delete d.publicos[tok]; gravar(d); },
    async lerPublico(tok) { return ler().publicos[tok] || null; },
    assinarConexoes(cb) { return ouvir(() => cb(lista(ler().conexoes).filter((c) => c.membros.includes(EU)))); },
    assinarDivisao(cid, cb) { return ouvir(() => { const d = ler(); cb(lista(d.itens[cid]), lista(d.acertos[cid])); }); },
    async criarConvite(nome) {
      const d = ler(); const cod = gerarCodigo();
      d.convites[cod] = { uid: EU, nome, expira: Date.now() + VALIDADE_CONVITE }; gravar(d); return cod;
    },
    // Qualquer código que não seja um convite seu vira um convite da pessoa simulada.
    async lerConvite(cod) { return ler().convites[cod] || { uid: OUTRA.uid, nome: OUTRA.nome, expira: Date.now() + VALIDADE_CONVITE }; },
    async aceitarConvite(cod, conv, meuNome) { const d = ler(); conectar(d, cod, [conv.uid, EU], { [conv.uid]: conv.nome, [EU]: meuNome }); gravar(d); },
    async cancelarConvite(cod) { const d = ler(); delete d.convites[cod]; gravar(d); },
    async sairConexao(c) { const d = ler(); Object.assign(d.conexoes[c.id], { membros: c.membros.filter((x) => x !== EU), saiu: EU }); gravar(d); },
    async apagarConexao(cid) { const d = ler(); delete d.conexoes[cid]; delete d.itens[cid]; delete d.acertos[cid]; gravar(d); },
    async definirItem(cid, id, dados) { const d = ler(); (d.itens[cid] ||= {})[id] = dados; gravar(d); },
    async atualizarItem(cid, id, mud) { const d = ler(); const it = d.itens[cid]?.[id]; if (it) { Object.assign(it, mud); gravar(d); } },
    async removerItem(cid, id) { const d = ler(); if (d.itens[cid]) delete d.itens[cid][id]; gravar(d); },
    async lerDivisao(cid) { const d = ler(); return { itens: lista(d.itens[cid]), acertos: lista(d.acertos[cid]) }; },
    // D1: conexão antiga → 1:1 de grupo (id fixo); false se o grupo já existe (a outra pessoa migrou antes).
    async migrarConexao(c, gid, grupo, gastos, acertos) {
      const d = ler();
      if (d.grupos[gid]) return false;
      d.grupos[gid] = grupo;
      gastos.forEach(([id, g]) => { (d.gastos[gid] ||= {})[id] = g; });
      acertos.forEach(([id, a]) => { (d.gacertos[gid] ||= {})[id] = a; });
      if (d.conexoes[c.id]) d.conexoes[c.id].migradoPara = gid;
      gravar(d); return true;
    },
    async acertar(cid, acerto) {
      const d = ler(); const id = novoId();
      (d.acertos[cid] ||= {})[id] = acerto;
      acerto.itens.forEach((i) => { const it = d.itens[cid]?.[i]; if (it) Object.assign(it, { pago: true, pagoEm: acerto.data, pagoPor: acerto.criadoPor, acertoId: id }); });
      gravar(d);
    },
    // Botões de teste que só existem no modo local.
    simular: {
      // Ana e Bia entram no grupo, cada uma com uma chave Pix de teste, e a Bia lança um gasto pago por ela.
      grupo(gid) {
        const d = ler(); const g = d.grupos[gid]; if (!g) return;
        (g.tipo === '1:1' ? [OUTRA] : [OUTRA, BIA]).forEach((p) => { if (!g.membros.includes(p.uid)) g.membros.push(p.uid); g.nomes[p.uid] = p.nome; (g.pix ||= {})[p.uid] = `${p.uid}@exemplo.com`; });
        const ps = g.membros; const v = 150; const parte = Math.floor((v * 100) / ps.length) / 100;
        const partes = Object.fromEntries(ps.map((u, i) => [u, i === 0 ? Math.round((v - parte * (ps.length - 1)) * 100) / 100 : parte]));
        (d.gastos[gid] ||= {})[novoId()] = { descricao: 'Churrasco', categoria: 'Alimentação', valor: v, data: hoje(), pagadores: { [ps[ps.length - 1]]: v }, partes, modo: 'igual', criadoPor: ps[ps.length - 1], criadoEm: Date.now() };
        gravar(d);
      },
      aceite(cod) { const d = ler(); const meu = d.convites[cod]; if (!meu) return; conectar(d, cod, [EU, OUTRA.uid], { [EU]: meu.nome, [OUTRA.uid]: OUTRA.nome }); gravar(d); },
      item(cid) {
        const d = ler(); const [descricao, categoria, valor] = exemplos[Math.floor(Math.random() * exemplos.length)];
        const pagou = Math.random() < 0.6 ? OUTRA.uid : EU;
        (d.itens[cid] ||= {})[novoId()] = { descricao, categoria, valor, data: hoje(), pagou, parte: Math.round(valor * 50) / 100, divisao: 'metade', criadoPor: OUTRA.uid, criadoEm: Date.now(), pago: false, pagoEm: null, lancado: false };
        gravar(d);
      },
      sair(cid) { const d = ler(); const c = d.conexoes[cid]; if (!c) return; c.membros = c.membros.filter((x) => x !== OUTRA.uid); c.saiu = OUTRA.uid; gravar(d); },
    },
  };
}

// Código do convite para dividir contas: 10 letras/números fáceis de ditar (sem 0/o/1/l).
// Validade de 47 h: a regra aceita até 48 h, e a folga cobre relógio do celular adiantado.
const VALIDADE_CONVITE = 47 * 60 * 60 * 1000;
function gerarCodigo() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  const b = new Uint8Array(10); crypto.getRandomValues(b);
  return Array.from(b, (x) => abc[x % abc.length]).join('');
}

// ---------------- Firebase ----------------
async function criarStoreFirebase() {
  // SDK do CDN do Google com tempo limite: sem ele o login mostra "servidor indisponível" (app.js, iniciar).
  const [{ initializeApp }, auth, fs] = await comTempo(Promise.all([
    import(FB + 'firebase-app.js'),
    import(FB + 'firebase-auth.js'),
    import(FB + 'firebase-firestore.js'),
  ]), 20000, 'Firebase');
  const app = initializeApp(firebaseConfig);
  const a = auth.getAuth(app);
  let db;
  try {
    db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch (e) {
    db = fs.getFirestore(app);
  }
  let uid = null;
  const col = (c) => fs.collection(db, 'usuarios', uid, c);
  const mapear = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  return comLimite({
    async init(cb) {
      try { await auth.getRedirectResult(a); } catch (e) { console.warn(e); }
      auth.onAuthStateChanged(a, (u) => { uid = u ? u.uid : null; cb(u); });
    },
    async entrar() {
      const prov = new auth.GoogleAuthProvider();
      prov.setCustomParameters({ prompt: 'select_account' });
      try {
        await auth.signInWithPopup(a, prov);
      } catch (e) {
        if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
          await auth.signInWithRedirect(a, prov);
        } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
          throw e;
        }
      }
    },
    async sair() { await auth.signOut(a); },
    assinar(c, cb) {
      return fs.onSnapshot(col(c), { includeMetadataChanges: true }, (s) => cb(mapear(s), !s.metadata.fromCache), (e) => console.error(c, e));
    },
    assinarStatus(cb) {
      const at = () => cb(navigator.onLine ? 'Sincronizado' : 'Offline');
      window.addEventListener('online', at); window.addEventListener('offline', at); at();
    },
    // Resolve quando o servidor confirmou tudo o que já foi gravado (offline, espera a internet voltar).
    gravado: () => fs.waitForPendingWrites(db),
    novoId: () => fs.doc(fs.collection(db, '_')).id,
    // Gravações não são aguardadas: funcionam offline e sincronizam depois.
    async adicionar(c, dados) { const r = fs.doc(col(c)); fs.setDoc(r, dados); return r.id; },
    async definir(c, id, dados) { fs.setDoc(fs.doc(col(c), id), dados); },
    async atualizar(c, id, dados) { fs.updateDoc(fs.doc(col(c), id), dados); },
    async remover(c, id) { fs.deleteDoc(fs.doc(col(c), id)); },
    // Código de uso único para ligar o Telegram a esta conta (o bot lê e apaga).
    async tokenId() { return a.currentUser ? a.currentUser.getIdToken() : null; },
    async criarVinculo() {
      const b = new Uint8Array(12); crypto.getRandomValues(b);
      const cod = 'v' + Array.from(b, (x) => (x % 36).toString(36)).join('');
      await fs.setDoc(fs.doc(db, 'vinculos', cod), { uid, expira: Date.now() + 10 * 60 * 1000 });
      return cod;
    },
    // ----- Grupos: grupos/{gid} com gastos/ e acertos/; convites em convitesGrupo/{cod}; leitura pública em publicos/{tok} -----
    assinarGrupos(cb) {
      const q = fs.query(fs.collection(db, 'grupos'), fs.where('membros', 'array-contains', uid));
      return fs.onSnapshot(q, (s) => cb(mapear(s)), (e) => console.error('grupos', e));
    },
    assinarGrupo(gid, cb) {
      let g = []; let a = [];
      const u1 = fs.onSnapshot(fs.collection(db, 'grupos', gid, 'gastos'), (s) => { g = mapear(s); cb(g, a); }, (e) => console.error('gastos', e));
      const u2 = fs.onSnapshot(fs.collection(db, 'grupos', gid, 'acertos'), (s) => { a = mapear(s); cb(g, a); }, (e) => console.error('gacertos', e));
      return () => { u1(); u2(); };
    },
    // de: conexão 1:1 que vira grupo de 2 (a regra confere que os dois são da conexão).
    async criarGrupo(nome, meuNome, de, tipo, estilo) {
      const r = fs.doc(fs.collection(db, 'grupos'));
      await fs.setDoc(r, de ? { nome, membros: [uid, ...de.membros.filter((x) => x !== uid)], nomes: { ...de.nomes }, pix: {}, criadoPor: uid, criadoEm: Date.now(), origem: de.id }
        : { nome, membros: [uid], nomes: { [uid]: meuNome }, pix: {}, criadoPor: uid, criadoEm: Date.now(), ...(tipo ? { tipo } : {}), ...(estilo ? { estilo } : {}) });
      return r.id;
    },
    // Atividade do grupo (D3): só acrescenta; lê as últimas sob demanda (não fica ouvindo).
    async registrarAtividade(gid, a) { fs.addDoc(fs.collection(db, 'grupos', gid, 'atividade'), a).catch((e) => console.warn('atividade', e)); },
    async lerAtividade(gid, n = 30) {
      const s = await fs.getDocs(fs.query(fs.collection(db, 'grupos', gid, 'atividade'), fs.orderBy('em', 'desc'), fs.limit(n)));
      return mapear(s);
    },
    async atualizarGrupo(gid, mud) { await fs.updateDoc(fs.doc(db, 'grupos', gid), mud); },
    async sairGrupo(g) {
      if (g.membros.length > 1) { await fs.updateDoc(fs.doc(db, 'grupos', g.id), { membros: g.membros.filter((x) => x !== uid) }); return; }
      for (const sub of ['gastos', 'acertos']) {
        const docs = (await fs.getDocs(fs.collection(db, 'grupos', g.id, sub))).docs;
        for (let i = 0; i < docs.length; i += 400) { const b = fs.writeBatch(db); docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit(); }
      }
      await fs.deleteDoc(fs.doc(db, 'grupos', g.id));
    },
    async conviteGrupo(gid, grupo, nome, tipo) {
      const cod = gerarCodigo();
      await fs.setDoc(fs.doc(db, 'convitesGrupo', cod), { gid, grupo: String(grupo).slice(0, 40), nome, uid, expira: Date.now() + VALIDADE_CONVITE, ...(tipo ? { tipo } : {}) });
      return cod;
    },
    async lerConviteGrupo(cod) { const s = await fs.getDoc(fs.doc(db, 'convitesGrupo', cod)); return s.exists() ? s.data() : null; },
    async entrarGrupo(cod, conv, meuNome) {
      await fs.updateDoc(fs.doc(db, 'grupos', conv.gid), { membros: fs.arrayUnion(uid), [`nomes.${uid}`]: meuNome, entrouCom: cod });
    },
    async definirGasto(gid, id, dados) { fs.setDoc(fs.doc(db, 'grupos', gid, 'gastos', id), dados); },
    async removerGasto(gid, id) { fs.deleteDoc(fs.doc(db, 'grupos', gid, 'gastos', id)); },
    async acertarGrupo(gid, a) { const r = fs.doc(fs.collection(db, 'grupos', gid, 'acertos')); fs.setDoc(r, a); return r.id; },
    async removerAcertoGrupo(gid, id) { fs.deleteDoc(fs.doc(db, 'grupos', gid, 'acertos', id)); },
    async publicar(tok, dados) { fs.setDoc(fs.doc(db, 'publicos', tok), dados); },
    async despublicar(tok) { fs.deleteDoc(fs.doc(db, 'publicos', tok)); },
    async lerPublico(tok) { const s = await fs.getDoc(fs.doc(db, 'publicos', tok)); return s.exists() ? s.data() : null; },
    // ----- Dividir contas: conexoes/{id} (id = código do convite), com itens/ e acertos/ -----
    assinarConexoes(cb) {
      const q = fs.query(fs.collection(db, 'conexoes'), fs.where('membros', 'array-contains', uid));
      return fs.onSnapshot(q, (s) => cb(mapear(s)), (e) => console.error('conexoes', e));
    },
    assinarDivisao(cid, cb) {
      let itens = []; let acertos = [];
      const u1 = fs.onSnapshot(fs.collection(db, 'conexoes', cid, 'itens'), (s) => { itens = mapear(s); cb(itens, acertos); }, (e) => console.error('itens', e));
      const u2 = fs.onSnapshot(fs.collection(db, 'conexoes', cid, 'acertos'), (s) => { acertos = mapear(s); cb(itens, acertos); }, (e) => console.error('acertos', e));
      return () => { u1(); u2(); };
    },
    async criarConvite(nome) {
      const cod = gerarCodigo();
      await fs.setDoc(fs.doc(db, 'convites', cod), { uid, nome, expira: Date.now() + VALIDADE_CONVITE });
      return cod;
    },
    async lerConvite(cod) {
      const s = await fs.getDoc(fs.doc(db, 'convites', cod));
      return s.exists() ? s.data() : null;
    },
    // Cria a conexão e apaga o convite na mesma gravação: o convite só pode ser aceito uma vez.
    async aceitarConvite(cod, conv, meuNome) {
      const b = fs.writeBatch(db);
      b.set(fs.doc(db, 'conexoes', cod), { membros: [conv.uid, uid], nomes: { [conv.uid]: conv.nome, [uid]: meuNome }, criadoEm: Date.now() });
      b.delete(fs.doc(db, 'convites', cod));
      await b.commit();
    },
    async cancelarConvite(cod) { await fs.deleteDoc(fs.doc(db, 'convites', cod)); },
    async sairConexao(c) { await fs.updateDoc(fs.doc(db, 'conexoes', c.id), { membros: c.membros.filter((x) => x !== uid), saiu: uid }); },
    // Só quem ficou sozinho na conexão apaga o histórico (itens, acertos e a conexão).
    async apagarConexao(cid) {
      for (const sub of ['itens', 'acertos']) {
        const docs = (await fs.getDocs(fs.collection(db, 'conexoes', cid, sub))).docs;
        for (let i = 0; i < docs.length; i += 400) {
          const b = fs.writeBatch(db);
          docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
          await b.commit();
        }
      }
      await fs.deleteDoc(fs.doc(db, 'conexoes', cid));
    },
    async definirItem(cid, id, dados) { fs.setDoc(fs.doc(db, 'conexoes', cid, 'itens', id), dados); },
    async atualizarItem(cid, id, mud) { fs.updateDoc(fs.doc(db, 'conexoes', cid, 'itens', id), mud); },
    async removerItem(cid, id) { fs.deleteDoc(fs.doc(db, 'conexoes', cid, 'itens', id)); },
    async lerDivisao(cid) {
      const [i, a] = await Promise.all(['itens', 'acertos'].map((sub) => fs.getDocs(fs.collection(db, 'conexoes', cid, sub))));
      return { itens: mapear(i), acertos: mapear(a) };
    },
    // D1: conexão antiga → 1:1 de grupo (id fixo). Cria o grupo, grava gastos e acertos em lotes e marca a conexão.
    // false se o grupo já existe (a outra pessoa migrou antes).
    async migrarConexao(c, gid, grupo, gastos, acertos) {
      const r = fs.doc(db, 'grupos', gid);
      let existe = false;
      try { existe = (await fs.getDoc(r)).exists(); } catch (e) { existe = false; } // sem permissão = ainda não existe
      if (existe) return false;
      await fs.setDoc(r, grupo);
      const ops = [...gastos.map(([id, g]) => [fs.doc(db, 'grupos', gid, 'gastos', id), g]), ...acertos.map(([id, a]) => [fs.doc(db, 'grupos', gid, 'acertos', id), a])];
      for (let i = 0; i < ops.length; i += 400) {
        const b = fs.writeBatch(db);
        ops.slice(i, i + 400).forEach(([ref, v]) => b.set(ref, v));
        await b.commit();
      }
      await fs.updateDoc(fs.doc(db, 'conexoes', c.id), { migradoPara: gid });
      return true;
    },
    async acertar(cid, acerto) {
      const b = fs.writeBatch(db);
      const r = fs.doc(fs.collection(db, 'conexoes', cid, 'acertos'));
      b.set(r, acerto);
      acerto.itens.forEach((i) => b.update(fs.doc(db, 'conexoes', cid, 'itens', i), { pago: true, pagoEm: acerto.data, pagoPor: acerto.criadoPor, acertoId: r.id }));
      b.commit();
    },
    async exportarTudo() {
      const out = {};
      for (const c of COLECOES) out[c] = mapear(await fs.getDocs(col(c)));
      return out;
    },
    // Apaga todos os documentos do usuário e espera o servidor confirmar.
    async apagarTudo() {
      // Recorrências primeiro, para nenhum aparelho recriar lançamentos no meio da limpeza.
      for (const c of ['recorrentes', ...COLECOES.filter((x) => x !== 'recorrentes')]) {
        const docs = (await fs.getDocs(col(c))).docs;
        for (let i = 0; i < docs.length; i += 400) {
          const b = fs.writeBatch(db);
          docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
          await b.commit();
        }
      }
    },
    async excluirConta() {
      const u = a.currentUser;
      if (!u) return;
      try {
        await auth.deleteUser(u);
      } catch (e) {
        if (e.code !== 'auth/requires-recent-login') throw e;
        await auth.reauthenticateWithPopup(u, new auth.GoogleAuthProvider());
        await auth.deleteUser(u);
      }
    },
  });
}

// Operações que esperam o servidor (convites, grupos, exportar, apagar) ganham tempo limite: offline,
// o Firestore esperaria para sempre e o botão ficaria preso. Login e exclusão de conta abrem janela do Google: sem limite.
const SEM_LIMITE = new Set(['init', 'entrar', 'excluirConta']);
const LIMITE_LONGO = { apagarTudo: 120000, exportarTudo: 60000 };
function comLimite(api) {
  for (const [k, f] of Object.entries(api)) {
    if (typeof f !== 'function' || f.constructor.name !== 'AsyncFunction' || SEM_LIMITE.has(k)) continue;
    api[k] = (...args) => comTempo(f.apply(api, args), LIMITE_LONGO[k] || 15000, 'Servidor');
  }
  return api;
}

export async function criarStore() {
  return modoLocal ? criarStoreLocal() : criarStoreFirebase();
}
