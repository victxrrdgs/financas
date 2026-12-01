// Peças do visual "Animada" (v5.0): odômetro, entrada em cascata, chips e seta.
// As animações de entrada ficam no CSS, presas à classe .entrando do #conteudo (ver app.js, render).
export const reduz = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ultimos = new Map();
const FITA = '<span>0</span><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span><span>9</span>';
const escH = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Odômetro: cada dígito vira uma coluna 0–9 que desliza até o valor (60 ms de atraso por dígito).
// Rola do último texto mostrado com a mesma chave; na 1ª vez, sai do zero. Oculto: mostra o texto sem animar.
export function odometro(el, texto, chave = 'hero', oculto = false) {
  if (oculto) { el.textContent = texto; ultimos.delete(chave); return; }
  const antes = ultimos.get(chave);
  ultimos.set(chave, texto);
  const anima = antes !== texto && !reduz();
  const digs = [...texto].filter((c) => /\d/.test(c));
  const ant = antes ? [...antes].filter((c) => /\d/.test(c)) : [];
  let k = 0;
  const cols = [...texto].map((c) => {
    if (!/\d/.test(c)) return `<span class="od-s${c === ',' || c === '.' ? ' od-p' : ''}">${escH(c)}</span>`;
    const i = k++;
    const de = anima ? Number(ant[ant.length - digs.length + i] ?? 0) : Number(c);
    return `<span class="od-c"><span class="od-f" data-d="${c}" style="transform:translateY(${-de * 10}%);transition-delay:${i * 60}ms">${FITA}</span></span>`;
  }).join('');
  el.innerHTML = `<span class="sr">${escH(texto)}</span><span class="od" aria-hidden="true">${cols}</span>`;
  if (!anima) return;
  void el.offsetWidth;
  el.querySelectorAll('.od-f').forEach((f) => { f.style.transform = `translateY(${-Number(f.dataset.d) * 10}%)`; });
}

// Entrada em cascata: cada bloco de primeiro nível sobe com 60 ms a mais de atraso (até o 8º).
export function cascata(raiz) {
  [...raiz.children].forEach((el, i) => { el.classList.add('rise'); el.style.setProperty('--d', `${Math.min(i, 8) * 60}ms`); });
}

// Grupo de chips (pílulas de 44 px): ativo em branco, inativos com borda.
export function chips(lista, ativo, acao, rotulo) {
  return `<div class="chips" role="group" aria-label="${escH(rotulo)}">${lista.map(([v, t]) => `<button class="chip" data-a="${acao}" data-id="${escH(v)}" aria-pressed="${String(v) === String(ativo)}">${escH(t)}</button>`).join('')}</div>`;
}

// Seta que gira 180° quando a seção abre (o pai recebe aria-expanded).
export const SETA = '<span class="seta-g" aria-hidden="true">↓</span>';
