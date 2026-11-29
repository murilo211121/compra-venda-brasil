/**
 * Cofre local do painel admin.
 *
 * A chave de acesso do GitHub é guardada APENAS neste navegador, criptografada (AES-GCM)
 * com uma chave derivada de usuário + senha (PBKDF2-SHA256, 310 mil iterações).
 * Nada disso vai para o código público do site. Usuário/senha errados = falha ao decifrar.
 */

const CHAVE_COFRE = 'cvb:admin:cofre'
const CHAVE_SESSAO = 'cvb:admin:sessao'
const ITERACOES = 310_000

interface CofreSalvo {
  v: 1
  sal: string
  iv: string
  dados: string
}

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function derivarChave(usuario: string, senha: string, sal: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`${usuario.trim().toLowerCase()}\n${senha}`),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal as BufferSource, iterations: ITERACOES },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function temCofre(): boolean {
  try {
    return !!localStorage.getItem(CHAVE_COFRE)
  } catch {
    return false
  }
}

export async function guardarToken(token: string, usuario: string, senha: string): Promise<void> {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const chave = await derivarChave(usuario, senha, sal)
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, new TextEncoder().encode(token))
  const salvo: CofreSalvo = { v: 1, sal: b64(sal), iv: b64(iv), dados: b64(cifrado) }
  localStorage.setItem(CHAVE_COFRE, JSON.stringify(salvo))
}

/** Retorna o token ou null se usuário/senha estiverem errados. */
export async function abrirCofre(usuario: string, senha: string): Promise<string | null> {
  const bruto = localStorage.getItem(CHAVE_COFRE)
  if (!bruto) return null
  try {
    const salvo = JSON.parse(bruto) as CofreSalvo
    const chave = await derivarChave(usuario, senha, deB64(salvo.sal))
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(salvo.iv) as BufferSource }, chave, deB64(salvo.dados) as BufferSource)
    return new TextDecoder().decode(claro)
  } catch {
    return null
  }
}

export function apagarCofre() {
  localStorage.removeItem(CHAVE_COFRE)
  sessionStorage.removeItem(CHAVE_SESSAO)
}

/** Sessão: mantém o token só enquanto a aba estiver aberta (some ao fechar o navegador). */
export function salvarSessao(token: string) {
  sessionStorage.setItem(CHAVE_SESSAO, token)
}
export function lerSessao(): string | null {
  try {
    return sessionStorage.getItem(CHAVE_SESSAO)
  } catch {
    return null
  }
}
export function encerrarSessao() {
  sessionStorage.removeItem(CHAVE_SESSAO)
}
