// Ajuda no lugar (Fase UX): textos curtos e o botão "?" que abre uma folha de baixo, por cima de qualquer formulário.
// Sem emoji nos textos (vigiarEmojis trocaria por ícone). Caminho de app de banco incerto fica genérico.

export const AJUDA = {
  extrato: {
    t: 'Como baixar o extrato',
    p: 'O app lê arquivos OFX ou CSV. Prefira OFX quando o banco oferecer: ele já vem com data, descrição e valor certinhos.',
    passos: [
      '<b>Nubank:</b> no app, abra a fatura do cartão ou o extrato da conta e procure a opção de exportar ou enviar por e-mail. Escolha OFX ou CSV.',
      '<b>Inter:</b> no app ou no site, abra Extrato, escolha o período e procure Exportar. Escolha OFX ou CSV.',
      '<b>Itaú:</b> pelo site no computador costuma ser mais fácil: Extrato, escolha o período e procure Salvar/Exportar em OFX (às vezes aparece como "Money").',
      '<b>Outro banco:</b> procure Extrato → Exportar (ou Compartilhar) e escolha OFX ou CSV.',
      'Salve o arquivo no celular, volte aqui, escolha para qual conta ou cartão vão os lançamentos e toque em Arquivo.',
    ],
    dica: 'Nada sai do seu aparelho, e você revisa tudo antes de importar. Lançamentos repetidos aparecem marcados.',
  },
  fechamento: {
    t: 'Fechamento × vencimento',
    p: 'São dois dias diferentes da fatura do cartão.',
    passos: [
      '<b>Fechamento:</b> o dia em que a fatura "fecha". O que você compra até esse dia entra nesta fatura; depois dele, vai para a próxima.',
      '<b>Vencimento:</b> o dia de pagar a fatura. Costuma ser uns 7 a 10 dias depois do fechamento.',
      'Os dois aparecem na própria fatura, no app do banco ("melhor dia de compra" é o dia do fechamento).',
    ],
    dica: 'Comprar logo depois do fechamento dá o maior prazo para pagar.',
  },
  limite: {
    t: 'Limite do cartão',
    p: 'O total que o banco deixa você usar no cartão. É opcional.',
    passos: [
      'Veja no app do banco, na área do cartão ("limite total").',
      'Com ele, o app mostra quanto do limite já está comprometido com faturas e parcelas.',
    ],
    dica: 'Limite não é dinheiro seu: é empréstimo. Usar mais de 30% dele já pede atenção.',
  },
  rotativo: {
    t: 'Juros da fatura atrasada (rotativo)',
    p: 'É o juro cobrado quando você paga só parte da fatura (ou atrasa). O resto "rola" para o mês seguinte com esse juro.',
    passos: [
      'Procure na fatura: "Juros do rotativo", "Encargos rotativos" ou "Juros máximos do contrato" (em % ao mês).',
      'Coloque só o número, por exemplo 15,99.',
      'O app usa esse número para estimar os juros quando uma fatura passa para o mês seguinte e para montar o plano de dívidas.',
    ],
    dica: 'Por lei, os juros do rotativo não podem passar de 100% do valor da dívida.',
  },
  chequeEspecial: {
    t: 'Juros da conta no negativo (cheque especial)',
    p: 'Quando a conta fica negativa, o banco cobra juros sobre o valor que faltou.',
    passos: [
      'Procure no app do banco em Cheque especial, Limite da conta ou no contrato (em % ao mês).',
      'Se não achar, deixe em branco: o app usa 8% ao mês, que é o teto legal.',
    ],
    dica: 'Sair do negativo costuma ser a dívida mais urgente: é das mais caras.',
  },
  saldoInicial: {
    t: 'Saldo inicial',
    p: 'Quanto havia na conta no dia em que você começou a usar o app.',
    passos: [
      'Abra o app do banco e copie o saldo de hoje.',
      'Se a conta está no cheque especial ou devendo, marque <b>Negativo</b> e coloque o valor sem o sinal de menos.',
      'Daqui pra frente, o que você lança (entradas, contas pagas, transferências) atualiza o saldo sozinho.',
    ],
    dica: 'Se o saldo do app sair do do banco, edite a conta e use "Conferir saldo".',
  },
  parcelas: {
    t: 'Compras parceladas',
    p: 'Coloque o valor TOTAL da compra e em quantas vezes foi.',
    passos: [
      'Exemplo: uma TV de R$ 1.200 em 10x. Valor: 1.200; Parcelas: 10x.',
      'O app divide e coloca R$ 120 em cada uma das próximas 10 faturas, respeitando o dia do fechamento.',
      'À vista entra inteira na próxima fatura.',
    ],
    dica: 'Se a parcela cobrada no banco tiver centavos diferentes, edite a compra depois para acertar.',
  },
  mesFinanceiro: {
    t: 'Mês financeiro',
    p: 'O dia em que o seu mês começa de verdade: normalmente o dia em que o salário cai.',
    passos: [
      'Se o salário cai no dia 5, use 5: o "mês de novembro" vai de 05/11 a 04/12.',
      'O resumo, os orçamentos e as contas que se repetem passam a seguir esse período.',
      'Recebe no dia 1 ou não tem dia fixo? Deixe no dia 1.',
    ],
    dica: 'Assim o dinheiro de um salário fica no mesmo mês das contas que ele paga.',
  },
  convite: {
    t: 'Como funciona o convite',
    p: 'Cada pessoa usa a própria conta Google. Só o que vocês dividem fica visível para os dois.',
    passos: [
      'Toque em <b>Nova pessoa</b>, <b>Novo grupo</b> ou <b>Convidar</b> e envie o link pelo WhatsApp.',
      'A outra pessoa abre o link no celular, entra com a conta Google e toca em Conectar (ou Entrar).',
      'Recebeu um código em vez do link? Use <b>Entrar com código</b> e cole.',
      'O convite vale por 48 horas.',
    ],
    dica: 'Quem não tem conta pode acompanhar o grupo por um link só de leitura.',
  },
  pagoAcerto: {
    t: 'Pago em × Acerto em',
    p: 'Duas datas para o mesmo gasto dividido.',
    passos: [
      '<b>Pago em:</b> o dia em que o gasto aconteceu (quem pagou tirou o dinheiro nesse dia).',
      '<b>Acerto em:</b> o dia em que vocês combinaram de acertar a parte de cada um. Por padrão é o mesmo dia.',
      'Exemplo: a conta de luz foi paga dia 10, mas vocês acertam no dia 5, quando cai o salário. Pago em 10, Acerto em 05 do mês seguinte.',
      'A sua parte entra nas suas finanças na data do acerto, como conta a pagar ou a receber.',
    ],
  },
  openFinance: {
    t: 'Vincular contas do banco',
    p: 'Cada conta ou cartão que vem do banco precisa ser ligado a uma carteira deste app. Sem vínculo, nada é importado.',
    passos: [
      'Em cada conta do banco, escolha em <b>Vincular a</b> a carteira certa (ex.: Itaú corrente → Itaú; Itaú cartão → seu cartão Itaú).',
      'Não tem a carteira ainda? Crie em Planejar → Carteiras e cartões e volte aqui.',
      'Uma vez por dia eu busco o que mudou. Cada gasto novo vai para a caixa de entrada para você confirmar.',
      'Só entra o que acontecer a partir do dia do vínculo, então nada antigo é duplicado.',
    ],
    dica: 'Quer parar de importar de um banco? Use a chave ao lado do nome dele.',
  },
};

const escA = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Botão "?" para pôr ao lado de um rótulo. O clique é tratado aqui (delegado), sem passar pelo ACOES do app.
export const botao = (chave) => (AJUDA[chave] ? `<button type="button" class="ajuda-btn" data-ajuda="${chave}" aria-label="Ajuda: ${escA(AJUDA[chave].t)}">?</button>` : '');

export function corpoHTML(chave) {
  const a = AJUDA[chave];
  if (!a) return '';
  return `${a.p ? `<p class="ajuda-p">${a.p}</p>` : ''}
    <ol class="ajuda-passos">${a.passos.map((x) => `<li>${x}</li>`).join('')}</ol>
    ${a.dica ? `<p class="ajuda-dica">${a.dica}</p>` : ''}`;
}

let el = null;
let voltarFoco = null;

function folha() {
  if (el) return el;
  el = document.createElement('div');
  el.id = 'ajuda';
  el.className = 'modal ajuda-modal hidden';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'ajuda-titulo');
  el.innerHTML = `<div class="sheet g"><div class="grabber"></div>
    <div class="sheet-head"><h2 id="ajuda-titulo"></h2><button type="button" class="ico g" data-ajuda-fechar aria-label="Fechar ajuda">✕</button></div>
    <div class="ajuda-corpo"></div>
    <div class="acoes"><button type="button" class="btn primary" data-ajuda-fechar>Entendi</button></div></div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-ajuda-fechar]')) fechar(); });
  return el;
}

export function abrir(chave) {
  const a = AJUDA[chave];
  if (!a) return;
  const f = folha();
  voltarFoco = document.activeElement;
  f.querySelector('#ajuda-titulo').textContent = a.t;
  f.querySelector('.ajuda-corpo').innerHTML = corpoHTML(chave);
  f.classList.remove('hidden');
  f.querySelector('.btn.primary').focus({ preventScroll: true });
}

export function fechar() {
  if (!el || el.classList.contains('hidden')) return false;
  el.classList.add('hidden');
  if (voltarFoco && voltarFoco.focus) voltarFoco.focus({ preventScroll: true });
  return true;
}

let ligado = false;
export function ligar() {
  if (ligado || typeof document === 'undefined') return;
  ligado = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ajuda]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    abrir(b.dataset.ajuda);
  }, true);
  // Esc fecha só a ajuda, sem fechar o formulário que está embaixo.
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && fechar()) e.stopImmediatePropagation(); }, true);
}

// ----- Primeiros passos (Fase UX, item 2) -----
export const PASSOS = [
  { k: 'conta', t: 'Cadastre sua conta do banco', s: 'Nubank, Itaú, dinheiro… com o saldo de hoje', a: 'nova-carteira', id: 'conta' },
  { k: 'cartao', t: 'Cadastre seu cartão de crédito', s: 'Com o dia do fechamento e do vencimento', a: 'nova-carteira', id: 'cartao' },
  { k: 'fixa', t: 'Adicione uma conta fixa', s: 'Aluguel, luz, internet: o que se repete todo mês', a: 'passo-fixa' },
  { k: 'gasto', t: 'Lance seu primeiro gasto', s: 'Escreva do jeito que falaria: "mercado 52"', a: 'novo' },
  { k: 'renda', t: 'Registre sua renda', s: 'Salário ou outro recebimento, com o dia', a: 'nova-entrada' },
];

// Quais passos já estão feitos, olhando só para os dados.
export function passosFeitos(D, semCartao = false) {
  const l = (x) => (Array.isArray(x) ? x : []);
  const cart = l(D.carteiras);
  return {
    conta: cart.some((c) => c.tipo !== 'cartao'),
    cartao: semCartao || cart.some((c) => c.tipo === 'cartao'),
    fixa: l(D.recorrentes).some((r) => r.tipo !== 'entrada' && !r.financiamento) || l(D.contas).some((c) => c.recorrenteId),
    gasto: l(D.compras).length > 0 || l(D.contas).some((c) => !c.recorrenteId),
    renda: l(D.entradas).length > 0 || l(D.recorrentes).some((r) => r.tipo === 'entrada'),
  };
}

// Mostra o checklist só para quem está começando: algo por fazer, não dispensado e pouco dado lançado.
export function mostrarPassos(D, dispensado, semCartao = false) {
  if (dispensado) return false;
  const feitos = passosFeitos(D, semCartao);
  if (PASSOS.every((p) => feitos[p.k])) return false;
  const l = (x) => (Array.isArray(x) ? x.length : 0);
  return l(D.contas) + l(D.compras) + l(D.entradas) < 25;
}

// ----- Boas-vindas: uma vez só, para quem está começando (inclusive quem chega por convite) -----
export const BOAS_VINDAS = [
  { t: 'Quanto dá pra gastar hoje', s: 'Juntando contas, cartões e o que vai entrar, o Moss mostra quanto sobra por dia até o próximo dinheiro.',
    svg: '<path d="M3 12h4l3-8 4 16 3-8h4"/>' },
  { t: 'Contas e cartões no lugar', s: 'Avisa antes de vencer, soma parcelas e faturas sozinho e mostra o caminho para sair das dívidas.',
    svg: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/>' },
  { t: 'Dividir sem conta de cabeça', s: 'Com uma pessoa ou em grupo: quem pagou, quem deve quanto e o Pix pronto para acertar.',
    svg: '<circle cx="8" cy="9" r="3"/><circle cx="17" cy="10" r="2.5"/><path d="M3 19c.8-3 2.8-4.5 5-4.5s4.2 1.5 5 4.5M14 18.5c.5-2 1.6-3 3-3s2.5 1 3 3"/>' },
];

// Mostra se ainda não foi vista (neste aparelho ou na conta) e a pessoa está começando.
export function mostrarBoasVindas(D, pf = {}, vistaAqui = false) {
  if (vistaAqui || pf.bemVindo) return false;
  return mostrarPassos(D, pf.passosOk, pf.passosSemCartao);
}
