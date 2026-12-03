// Radar de assinaturas (Fase 6): acha as cobranças que se repetem todo mês nos lançamentos
// (contas pagas, compras no cartão) e no Open Finance (capturas ainda na caixa de entrada),
// junta as assinaturas programadas no cartão e avisa quando o valor sobe. Puro, sem DOM.

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const somarMes = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(a, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const mesesEntre = (a, b) => { const [ya, ma] = a.split('-').map(Number); const [yb, mb] = b.split('-').map(Number); return (yb - ya) * 12 + (mb - ma); };
const diasNoMes = (ym) => { const [a, m] = ym.split('-').map(Number); return new Date(a, m, 0).getDate(); };
const dataNoMes = (ym, dia) => `${ym}-${pad(Math.min(Number(dia) || 1, diasNoMes(ym)))}`;
const diasEntre = (a, b) => Math.abs(Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 86400000;
const mediana = (l) => { const s = [...l].sort((a, b) => a - b); const k = Math.floor(s.length / 2); return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

// Palavras que não ajudam a dizer qual é a loja ("NETFLIX.COM SAO PAULO" e "Netflix" são a mesma).
const RUIDO = new Set(['com', 'br', 'www', 'http', 'https', 'ai', 'io', 'net', 'org', 'app', 'inc', 'ltda', 'sa', 'me', 'eireli', 'de', 'do', 'da', 'dos', 'das', 'sao', 'paulo', 'rio', 'janeiro', 'bh', 'sp', 'rj',
  'compra', 'pagamento', 'pag', 'pg', 'debito', 'credito', 'automatico', 'aut', 'pix', 'assinatura', 'subscription', 'mensal', 'mensalidade', 'recorrente', 'parcela', 'cartao', 'internacional']);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// Chave da loja: até duas palavras que importam, sem números, acentos, "·" e o que vem entre parênteses.
export function chave(desc) {
  const base = String(desc || '').split(' ·')[0].split(' (')[0];
  return norm(base).replace(/[^a-z ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !RUIDO.has(w)).slice(0, 2).join(' ');
}
const limpo = (desc) => String(desc || '').split(' ·')[0].split(' (')[0].trim();

// Nomes que quase sempre são assinatura: 2 meses já bastam.
const CONHECIDAS = /netflix|spotify|youtube|disney|hbo|\bmax\b|prime video|amazon prime|deezer|apple|google one|icloud|claude|chatgpt|openai|duolingo|meli\+?|globoplay|paramount|crunchyroll|kindle|audible|xbox|playstation|psn|nintendo|canva|notion|adobe|microsoft|dropbox|tidal|ifood club|uber one|wellhub|gympass/i;
// Categorias que não são assinatura (aluguel, impostos, pagar a fatura do cartão).
const FORA = new Set(['Moradia', 'Impostos', 'Cartão de crédito']);

// Recorrência que é assinatura: compra no cartão ou categoria Assinaturas (contas fixas e financiamentos ficam de fora).
const recAssinatura = (r) => r && !r.financiamento && r.tipo !== 'entrada' && (r.tipo === 'compra' || r.categoria === 'Assinaturas');

// Todas as cobranças candidatas: { chave, nome, valor, data, fonte, forte }.
function cobrancas(D, hoje) {
  const recs = new Map((D.recorrentes || []).map((r) => [r.id, r]));
  const l = [];
  const add = (x, fonte) => {
    const valor = Number(x.valor) || 0;
    if (!(valor > 0) || !x.data || x.data > hoje || x.excluida) return;
    if (FORA.has(x.categoria) || x.origem === 'renegociacao' || Number(x.parcelas) > 1) return;
    const rec = x.recorrenteId ? recs.get(x.recorrenteId) : null;
    if (x.recorrenteId && !recAssinatura(rec)) return;
    const k = chave(x.descricao); if (!k) return;
    l.push({ chave: k, nome: limpo(x.descricao), valor: r2(valor), data: x.data, fonte: x.origem === 'openfinance' ? 'Open Finance' : fonte, forte: !!rec || x.categoria === 'Assinaturas' || CONHECIDAS.test(norm(x.descricao)) });
  };
  (D.contas || []).forEach((x) => { if (x.pago || x.pagoEm) add({ ...x, data: x.pagoEm || x.data }, 'Lançamentos'); });
  (D.compras || []).forEach((x) => add(x, 'Cartão'));
  // Open Finance ainda na caixa de entrada: entra se não for o mesmo gasto já lançado (valor igual, até 1 dia).
  const lanc = [...(D.contas || []), ...(D.compras || [])].filter((x) => !x.excluida);
  (D.capturas || []).filter((c) => c.origem === 'openfinance' && c.tipo !== 'entrada').forEach((c) => {
    const repetido = lanc.some((x) => Math.abs((Number(x.valor) || 0) - (Number(c.valor) || 0)) < 0.011 && [x.data, x.pagoEm].some((d) => d && c.data && diasEntre(d, c.data) <= 1));
    if (!repetido) add(c, 'Open Finance');
  });
  return l;
}

// Último trecho de meses sem buraco maior que 1 mês (um mês sem cobrança é tolerado).
function trechoFinal(meses) {
  let ini = meses.length - 1;
  while (ini > 0 && mesesEntre(meses[ini - 1], meses[ini]) <= 2) ini--;
  return meses.slice(ini);
}

// Uma assinatura a partir das cobranças da mesma loja, ou null se não parece assinatura.
function avaliar(lista, rec, hoje) {
  const ymHoje = hoje.slice(0, 7);
  const porMes = new Map();
  [...lista].sort((a, b) => a.data.localeCompare(b.data)).forEach((c) => {
    const m = c.data.slice(0, 7);
    if (!porMes.has(m)) porMes.set(m, []);
    porMes.get(m).push(c);
  });
  const meses = [...porMes.keys()].sort();
  const forte = !!rec || lista.some((c) => c.forte);
  if (meses.length) {
    // Várias vezes no mesmo mês (padaria, mercado) não é assinatura.
    const repetidos = meses.filter((m) => porMes.get(m).length > 1).length;
    if (repetidos > meses.length / 4) return null;
    const run = trechoFinal(meses);
    if (!rec && run.length < (forte ? 2 : 3)) return null;
    // Valor estável: no máximo uma troca de preço a cada 4 meses (luz, água e Uber variam todo mês).
    const niveis = run.map((m) => porMes.get(m).at(-1).valor);
    const trocas = niveis.filter((v, i) => i && Math.abs(v - niveis[i - 1]) > Math.max(0.5, niveis[i - 1] * 0.01)).length;
    if (!rec && trocas > Math.max(1, Math.floor(run.length / 4))) return null;
    if (!rec && Math.max(...niveis) / Math.min(...niveis) > 1.6) return null;
  }
  const todas = meses.flatMap((m) => porMes.get(m));
  const ultima = todas.at(-1) || null;
  const valor = ultima ? ultima.valor : r2(rec.valor);
  const dia = ultima ? Math.round(mediana(trechoFinal(meses).map((m) => Number(porMes.get(m).at(-1).data.slice(8, 10))))) : Number(rec.dia) || 1;
  const recAtiva = rec && rec.inicio <= ymHoje && (!rec.fim || rec.fim >= ymHoje);
  const ativa = !!recAtiva || (!!ultima && ultima.data.slice(0, 7) >= somarMes(ymHoje, -1));
  // Próxima cobrança: o mês seguinte ao da última; programada sem histórico, o próximo dia "dia" a partir de hoje.
  let proxima = null;
  if (ativa) {
    let m = ultima ? somarMes(ultima.data.slice(0, 7), 1) : (rec.inicio > ymHoje ? rec.inicio : ymHoje);
    if (!ultima && m === ymHoje && dataNoMes(m, dia) < hoje) m = somarMes(m, 1);
    proxima = dataNoMes(m, dia);
  }
  // Aumento: a última troca de preço foi para cima e é o preço de agora.
  let aumento = null;
  const niv = meses.map((m) => [m, porMes.get(m).at(-1).valor]);
  for (let i = niv.length - 1; i > 0; i--) {
    const [m, v] = niv[i]; const ant = niv[i - 1][1];
    if (Math.abs(v - ant) <= Math.max(0.5, ant * 0.01)) continue;
    if (v > ant) { const diff = r2(v - ant); aumento = { de: ant, para: v, diff, pct: Math.round((diff / ant) * 100), ym: m, porAno: r2(diff * 12) }; }
    break;
  }
  const mesesV = {}; meses.forEach((m) => { mesesV[m] = r2(porMes.get(m).reduce((s, c) => s + c.valor, 0)); });
  const fontes = [...new Set([...todas.map((c) => c.fonte), ...(rec ? ['Programada'] : [])])];
  return { nome: (ultima && ultima.nome) || limpo(rec.descricao), valor, dia, ativa, proxima, aumento, meses: mesesV, fontes, ate: rec && rec.fim ? rec.fim : null, recorrenteId: rec ? rec.id : null };
}

// Radar do ano: { lista, porMes, porAno, pagoAno, aumentos }. porAno = o que as ativas custam em 12 meses.
// opts: { hoje: 'aaaa-mm-dd', ano, ocultas: [chave] }
export function radar(D, opts = {}) {
  const hoje = opts.hoje || new Date().toISOString().slice(0, 10);
  const ano = String(opts.ano || hoje.slice(0, 4));
  const ymHoje = hoje.slice(0, 7);
  const ocultas = new Set(opts.ocultas || []);
  const grupos = new Map();
  const grupo = (k) => { if (!grupos.has(k)) grupos.set(k, { cobr: [], rec: null }); return grupos.get(k); };
  cobrancas(D, hoje).forEach((c) => grupo(c.chave).cobr.push(c));
  (D.recorrentes || []).filter(recAssinatura).forEach((r) => {
    const k = chave(r.descricao);
    if (!k) return;
    // Programada vale como assinatura enquanto não acabou (ou se já cobrou em algum mês).
    if (r.fim && r.fim < ymHoje && !grupos.has(k)) return;
    const g = grupo(k); if (!g.rec || (r.fim || '9999') > (g.rec.fim || '9999')) g.rec = r;
  });
  const lista = [];
  grupos.forEach((g, k) => {
    if (ocultas.has(k)) return;
    const a = avaliar(g.cobr, g.rec, hoje);
    if (!a) return;
    a.chave = k;
    a.pagoAno = r2(Object.entries(a.meses).filter(([m]) => m.startsWith(ano)).reduce((s, [, v]) => s + v, 0));
    lista.push(a);
  });
  lista.sort((a, b) => (b.ativa - a.ativa) || (b.valor - a.valor) || a.nome.localeCompare(b.nome));
  const ativas = lista.filter((a) => a.ativa);
  const porMes = r2(ativas.reduce((s, a) => s + a.valor, 0));
  return { lista, porMes, porAno: r2(porMes * 12), pagoAno: r2(lista.reduce((s, a) => s + a.pagoAno, 0)), aumentos: ativas.filter((a) => a.aumento), ano: Number(ano) };
}

// Os 12 meses de um ano para a linha do tempo: [{ ym, estado: 'pago' | 'subiu' | 'previsto' | '', valor }].
export function linhaDoAno(a, ano, hoje) {
  const ymHoje = (hoje || new Date().toISOString()).slice(0, 7);
  const desde = a.proxima ? a.proxima.slice(0, 7) : null;
  return Array.from({ length: 12 }, (_, i) => {
    const ym = `${ano}-${pad(i + 1)}`;
    if (a.meses[ym] != null) return { ym, estado: a.aumento && a.aumento.ym === ym ? 'subiu' : 'pago', valor: a.meses[ym] };
    if (a.ativa && desde && ym >= desde && ym >= ymHoje && (!a.ate || ym <= a.ate)) return { ym, estado: 'previsto', valor: a.valor };
    return { ym, estado: '', valor: 0 };
  });
}

// Avisos de aumento que o usuário ainda não viu (vistos = { chave: valor visto }).
export const avisosNovos = (r, vistos = {}) => r.aumentos.filter((a) => Number(vistos[a.chave]) !== a.aumento.para);
