// Caixa de entrada (gastos capturados das notificações) e regras de categoria aprendidas.
// Puro, sem DOM. Mesma chave do bot (chaveLoja em bot/apps-script.gs): manter as duas em sincronia.

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const chaveLoja = (s) => norm(s).replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
// Id do documento em regras/: a chave com "-" no lugar dos espaços.
export const idRegra = (chave) => chaveLoja(chave).replace(/ /g, '-');

// Captura → lançamento: { col, doc } pronto para gravar, ou { erro }.
export function lancamentoDaCaptura(cap, carteiras, categoria) {
  const cart = carteiras.find((c) => c.id === cap.carteiraId) || null;
  const valor = Number(cap.valor) || 0;
  if (!(valor > 0)) return { erro: 'Valor inválido' };
  const tipo = cap.tipo === 'entrada' ? 'entrada' : cart && cart.tipo === 'cartao' ? 'compra' : 'conta';
  if (tipo !== 'entrada' && !cart) return { erro: 'Escolha o cartão ou a conta' };
  const base = { descricao: cap.descricao || 'Gasto', valor, data: cap.data, carteiraId: cart ? cart.id : null, origem: cap.origem === 'openfinance' ? 'openfinance' : 'captura' };
  if (cap.ofId) base.ofId = cap.ofId;
  const cat = categoria || cap.categoria || 'Outros';
  if (tipo === 'entrada') return { col: 'entradas', doc: base };
  if (tipo === 'compra') return { col: 'compras', doc: { ...base, parcelas: Number(cap.parcelas) || 1, categoria: cat } };
  return { col: 'contas', doc: { ...base, categoria: cat, pago: true, pagoEm: cap.data } };
}

// Mais novas primeiro.
export const ordenarCapturas = (l) => [...l].sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0) || String(b.data).localeCompare(String(a.data)));

// Agrupa por dia (mais recente primeiro): [[data, [capturas]]].
export function porDia(l) {
  const m = new Map();
  ordenarCapturas(l).sort((a, b) => String(b.data).localeCompare(String(a.data))).forEach((c) => {
    if (!m.has(c.data)) m.set(c.data, []);
    m.get(c.data).push(c);
  });
  return [...m.entries()];
}

// Open Finance: lançamento já existente com o mesmo valor (±1 centavo) e data a até 1 dia. Devolve o lançamento ou null.
const diasEntre = (a, b) => Math.abs(Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 86400000;
export function repetidoDe(cap, D) {
  if (!cap || !cap.data) return null;
  const col = cap.tipo === 'entrada' ? D.entradas || [] : [...(D.compras || []), ...(D.contas || [])];
  const perto = (x) => [x.data, x.pagoEm].some((d) => d && diasEntre(d, cap.data) <= 1);
  return col.find((x) => !x.excluida && Math.abs((Number(x.valor) || 0) - (Number(cap.valor) || 0)) < 0.011 && perto(x)) || null;
}

// Conferência de saldo: { ok, diferenca } (diferenca = banco − app; ok se menos de 1 centavo).
export function conferencia(saldoBanco, saldoApp) {
  const diferenca = Math.round(((Number(saldoBanco) || 0) - (Number(saldoApp) || 0)) * 100) / 100;
  return { ok: Math.abs(diferenca) < 0.01, diferenca };
}

// Carteiras que combinam com a conta da Pluggy: cartão ↔ cartão; conta ↔ banco/dinheiro.
export const carteirasPara = (ofConta, carteiras) => carteiras.filter((c) => (ofConta.tipo === 'cartao') === (c.tipo === 'cartao'));

// Regras para a tela: [{ id, chave, categoria }] em ordem alfabética; ignora as sem chave.
export const listarRegras = (l) => l.filter((r) => r.chave).sort((a, b) => a.chave.localeCompare(b.chave));

// Dado do banco antigo: o Meu Pluggy atualiza ~1x/dia; passou de 36 h (ou sem data), não sugerir ajuste.
export function dadoVelho(atualizado, agora = Date.now(), horas = 36) {
  const t = typeof atualizado === 'number' ? atualizado : Date.parse(atualizado || '');
  return !(t > 0) || agora - t > horas * 3600000;
}
