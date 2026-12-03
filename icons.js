// Ícones de linha (traço 1.8, no estilo da barra de navegação), desenhados a partir do Lucide (ISC).
// A chave é o emoji que o código usa no texto: categorias padrão de calc.js e os avisos da interface.
// Categorias criadas pela pessoa continuam com o emoji dela (não estão no mapa).
const P = {
  // Categorias
  '🏠': '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  '🛒': '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.4a1.5 1.5 0 0 0 1.5 1.1h8.8a1.5 1.5 0 0 0 1.5-1.2L21 8H6"/>',
  '🍔': '<path d="M3 11h18M4 15h16a0 0 0 0 1 0 0 3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path d="M4 11a8 6 0 0 1 16 0"/>',
  '🚗': '<path d="M5 17h14v-5l-2-5H7l-2 5z"/><circle cx="8" cy="17" r="1.6"/><circle cx="16" cy="17" r="1.6"/><path d="M5 12h14"/>',
  '💊': '<rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="m9.2 9.2 5.6 5.6"/>',
  '📚': '<path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2z"/><path d="M8 7h8"/>',
  '🍺': '<path d="M5 8h10v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M15 10h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2"/><path d="M5 8a2.5 2.5 0 0 1 3-3.5 3 3 0 0 1 5 0A2.5 2.5 0 0 1 15 8"/><path d="M8.5 12v5M11.5 12v5"/>',
  '🏨': '<path d="M3 21V9h18v12"/><path d="M3 15h18M7 15v-2.5a1.5 1.5 0 0 1 3 0V15"/><path d="M1 21h22M8 5h8v4H8z"/>',
  '🎮':'<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r="1"/><circle cx="18" cy="13.5" r="1"/>',
  '🛍️': '<path d="M5 7h14l-1 14H6z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
  '📺': '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m8 3 4 3 4-3"/>',
  '💡': '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
  '🧾': '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  '💳': '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  '📦': '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
  '💰': '<path d="M12 2v20M17 6.5c-1-1.5-3-2-5-2-2.8 0-4.5 1.3-4.5 3.2 0 4.5 10 2.4 10 7 0 2-1.9 3.3-5 3.3-2.3 0-4.3-.8-5.5-2.5"/>',
  '🏷️': '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.4"/>',
  '📞': '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  '✂️': '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/>',
  '🏦': '<path d="M3 10h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18M12 3l9 5H3z"/>',
  '🗂️': '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  '🛟': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="m5.6 5.6 3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6"/>',
  '📐': '<path d="M3 21V3l18 18z"/><path d="M7 17v-4l4 4z"/>',
  '🎓': '<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6"/>',
  '💍': '<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z"/>',
  '📱': '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  '🐶': '<circle cx="5" cy="11" r="2"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/><circle cx="19" cy="11" r="2"/><path d="M8 18a4 4 0 0 1 8 0c0 2-1.5 3-4 3s-4-1-4-3z"/>',
  '🏝️': '<path d="M2 21h20M12 21V10M12 10C10 6 6 6 4 8M12 10c2-4 6-4 8-2M12 10c-1-3-4-5-7-4M12 10c1-3 4-5 7-4"/>',
  '✈️': '<path d="M10 4.5a1.5 1.5 0 0 1 3 0V9l8 5v2l-8-2.5V18l2.5 2v1.5L12 20.5l-3.5 1V20l2.5-2v-4.5L3 16v-2l7-5z"/>',
  // Interface
  '🤝': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.8 3 2.6 3.5 5.2"/>',
  '🔁': '<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  '↪️': '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  '💼': '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  '🧪': '<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7 15h10"/>',
  '⚠️': '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17.5v.01"/>',
  '🚨': '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17.5v.01"/>',
  '🎉': '<path d="M5.5 11.5 3 21l9.5-2.5M5.5 11.5l7 7M5.5 11.5 8 9l7 7-2.5 2.5"/><path d="M14 4v2M20 10h-2M18 6l-1.5 1.5M11 5.5 12 3M19 13l2-1"/>',
  '👏': '<path d="M12 3v3M18.4 5.6l-2.1 2.1M21 12h-3M6 12H3M7.7 7.7 5.6 5.6"/><circle cx="12" cy="13" r="4"/>',
  '✨': '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  '💵': '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/>',
  '💸': '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/>',
  '🎯': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  '✅': '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/>',
  '🏢': '<path d="M4 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17M15 9h4a1 1 0 0 1 1 1v11M2 21h20M8 7h3M8 11h3M8 15h3"/>',
  '📥': '<path d="M22 13h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 13v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-6z"/>',
  '🔒': '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  '🔑': '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  '🛡️': '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  '📅': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  '⏳': '<path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/>',
  '⏱️': '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M10 2h4"/>',
  '📈': '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  '↗': '<path d="M7 17 17 7M8 7h9v9"/>',
  '📉': '<path d="m3 7 6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
  '🔍': '<circle cx="11" cy="11" r="7"/><path d="m21 21-5-5"/>',
  '💾': '<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v5h8M7 21v-7h10v7"/>',
  '🗑️': '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6"/>',
  '🟢': '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  '🟡': '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  '🔴': '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  '➕': '<path d="M12 5v14M5 12h14"/>',
  '➖': '<path d="M5 12h14"/>',
  '👁️': '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  '👋': '<path d="M18 11V7a2 2 0 0 0-4 0v3M14 10V5a2 2 0 0 0-4 0v5M10 9.5V7a2 2 0 0 0-4 0v7a8 8 0 0 0 16 0v-3a2 2 0 0 0-4 0"/>',
  '📊': '<path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/>',
  '📷': '<path d="M3 8a2 2 0 0 1 2-2h2l2-3h6l2 3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>',
  '✏️': '<path d="M16 3l5 5L8 21H3v-5z"/><path d="m13 6 5 5"/>',
  '🔗': '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  '🚪': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
};
// Cor do ícone: neutro por padrão; lima só para "deu certo"; coral e âmbar para alerta.
const TOM = { '✅': 'ok', '🎉': 'ok', '👏': 'ok', '✨': 'ok', '🟢': 'ok', '🟡': 'aviso', '⚠️': 'aviso', '🔴': 'ruim', '🚨': 'ruim' };

const svg = (e) => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[e]}</svg>`;

// Devolve o SVG da categoria pelo emoji padrão; sem ícone, devolve o próprio emoji.
export const icone = (emoji) => (P[emoji] ? svg(emoji) : emoji);

// Emojis conhecidos (com ou sem o seletor de variação FE0F), do maior para o menor.
const CHAVES = Object.keys(P).sort((a, b) => b.length - a.length);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE = new RegExp(`(${CHAVES.map((k) => esc(k.replace(/️/g, ''))).join('|')})\\uFE0F?`, 'gu');
const chave = (m) => { const b = m.replace(/️/g, ''); return P[b] ? b : P[b + '️'] ? b + '️' : null; };
export const temEmoji = (s) => { RE.lastIndex = 0; return RE.test(s); };

// Troca, em todo texto renderizado, os emojis conhecidos por ícones de linha.
// Dentro de <option>, <textarea> e campos, o emoji só some (não cabe SVG ali). Um lugar só para o app inteiro.
const PULA = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'svg', 'SVG']);
function trocarNo(t) {
  const pai = t.parentNode;
  if (!pai || PULA.has(pai.nodeName) || pai.closest?.('svg')) return;
  const s = t.nodeValue;
  if (!temEmoji(s)) return;
  RE.lastIndex = 0;
  if (pai.nodeName === 'OPTION' || pai.nodeName === 'TITLE') { t.nodeValue = s.replace(RE, '').replace(/^\s+/, ''); return; }
  const frag = document.createDocumentFragment();
  let i = 0;
  for (const m of s.matchAll(RE)) {
    if (m.index > i) frag.append(s.slice(i, m.index));
    const k = chave(m[0]);
    const sp = document.createElement('span');
    sp.className = `ic-l${TOM[k] ? ' ic-' + TOM[k] : ''}`;
    sp.innerHTML = svg(k);
    frag.append(sp);
    i = m.index + m[0].length;
  }
  if (i < s.length) frag.append(s.slice(i));
  pai.replaceChild(frag, t);
}
export function trocarEmojis(raiz) {
  if (raiz.nodeType === 3) return trocarNo(raiz);
  if (raiz.nodeType !== 1 || PULA.has(raiz.nodeName)) return;
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const nos = [];
  while (w.nextNode()) nos.push(w.currentNode);
  nos.forEach(trocarNo);
}
// Observa a página: tudo o que entra (telas, folhas, toasts) passa pela troca.
export function vigiarEmojis(raiz = document.body) {
  trocarEmojis(raiz);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'characterData') trocarNo(m.target);
      else m.addedNodes.forEach(trocarEmojis);
    }
  }).observe(raiz, { childList: true, subtree: true, characterData: true });
}
// Para textos fora do HTML (confirm, título da aba): tira os emojis.
export const semEmoji = (s) => String(s).replace(RE, '').replace(/^\s+/, '');
