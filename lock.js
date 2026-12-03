// Bloqueio do app neste aparelho: PIN (sempre) + biometria opcional (WebAuthn / passkey do aparelho).
// A configuração fica só no aparelho (localStorage); nada disso vai para o servidor.
// É uma trava de conveniência contra quem pegar o celular desbloqueado, não criptografia dos dados.

const KEY = 'fin-lock';
const ERROS = 'fin-lock-erros';
const ITER = 150000;
export const config = () => JSON.parse(localStorage.getItem(KEY) || 'null');
export const salvar = (c) => {
  if (c) localStorage.setItem(KEY, JSON.stringify(c));
  else { localStorage.removeItem(KEY); localStorage.removeItem(ERROS); }
};

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function bioDisponivel() {
  try {
    return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch (e) {
    return false;
  }
}

// Biometria vale só no endereço em que foi cadastrada (a passkey fica presa ao domínio).
export const bioValida = (c, host) => !!(c && c.credId && (!c.rpId || c.rpId === host));

// v2: PBKDF2 com sal por aparelho. Sem `v`: SHA-256 simples das versões antigas (ainda aceito).
export async function hashPin(pin, salt, v = 2) {
  const txt = new TextEncoder().encode(`${salt}:${pin}`);
  if (v !== 2) return b64(await crypto.subtle.digest('SHA-256', txt));
  const k = await crypto.subtle.importKey('raw', txt, 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: ITER }, k, 256));
}

export async function criarPin(pin) {
  const salt = b64(rnd(16));
  return { v: 2, salt, pinHash: await hashPin(pin, salt, 2), pinLen: pin.length };
}

// Espera (ms) depois de `n` PINs errados seguidos: 5 livres, depois 30 s dobrando até 15 min.
export const espera = (n) => (n < 5 ? 0 : Math.min(30000 * 2 ** (n - 5), 900000));

export function tentativas() {
  try { return JSON.parse(localStorage.getItem(ERROS)) || { n: 0, ate: 0 }; } catch (e) { return { n: 0, ate: 0 }; }
}

export async function conferePin(pin, agora = Date.now()) {
  const c = config();
  if (!c || tentativas().ate > agora) return false;
  const ok = (await hashPin(pin, c.salt, c.v || 1)) === c.pinHash;
  if (ok) {
    localStorage.removeItem(ERROS);
    // Atualiza PIN antigo para o formato novo na primeira vez que acerta.
    if (c.v !== 2) salvar({ ...c, ...(await criarPin(pin)) });
  } else {
    const n = tentativas().n + 1;
    localStorage.setItem(ERROS, JSON.stringify({ n, ate: agora + espera(n) }));
  }
  return ok;
}

export async function criarBio(nome) {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: rnd(32),
      rp: { name: 'Moss', id: location.hostname },
      user: { id: rnd(16), name: nome || 'usuario', displayName: nome || 'Usuário' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
      attestation: 'none',
    },
  });
  return { credId: b64(cred.rawId), rpId: location.hostname };
}

export async function verificarBio() {
  const c = config();
  if (!bioValida(c, location.hostname)) return false;
  await navigator.credentials.get({
    publicKey: {
      challenge: rnd(32),
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: unb64(c.credId) }],
      userVerification: 'required',
      timeout: 60000,
    },
  });
  localStorage.removeItem(ERROS);
  return true;
}
