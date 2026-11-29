/** Leitura e gravação do grupos.json direto no GitHub (API REST, chamada pelo navegador). */
import { REPOSITORIO } from '../config'
import type { BaseGrupos } from '../types'

const API = 'https://api.github.com'
const { dono, nome, branch, arquivoGrupos } = REPOSITORIO

export class ErroGitHub extends Error {
  status: number
  constructor(status: number, mensagem: string) {
    super(mensagem)
    this.status = status
  }
}

async function chamar<T>(token: string, caminho: string, init?: RequestInit): Promise<T> {
  let r: Response
  try {
    r = await fetch(`${API}${caminho}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      },
      cache: 'no-store',
    })
  } catch {
    throw new ErroGitHub(0, 'Sem conexão com o GitHub. Verifique sua internet.')
  }
  if (!r.ok) {
    const msg =
      r.status === 401
        ? 'A chave do GitHub é inválida ou expirou. Crie uma nova e configure de novo.'
        : r.status === 403
          ? 'A chave não tem permissão para alterar o repositório (precisa de "Contents: Read and write").'
          : r.status === 404
            ? 'Repositório ou arquivo não encontrado. Confira se a chave tem acesso ao repositório compra-venda-brasil.'
            : r.status === 409 || r.status === 422
              ? 'Os grupos foram alterados em outro lugar. Recarregue e tente de novo.'
              : `Erro do GitHub (${r.status}).`
    throw new ErroGitHub(r.status, msg)
  }
  return r.json() as Promise<T>
}

const paraBase64 = (texto: string) => {
  const bytes = new TextEncoder().encode(texto)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
const deBase64 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)))

export interface Arquivo {
  base: BaseGrupos
  sha: string
}

export async function lerGrupos(token: string): Promise<Arquivo> {
  const r = await chamar<{ content: string; sha: string }>(
    token,
    `/repos/${dono}/${nome}/contents/${arquivoGrupos}?ref=${branch}`,
  )
  return { base: JSON.parse(deBase64(r.content)) as BaseGrupos, sha: r.sha }
}

/** Grava o arquivo. Usa o sha lido antes: se alguém alterou no meio do caminho, o GitHub recusa (sem perder dados). */
export async function salvarGrupos(token: string, base: BaseGrupos, sha: string, mensagem: string): Promise<string> {
  const r = await chamar<{ content: { sha: string } }>(token, `/repos/${dono}/${nome}/contents/${arquivoGrupos}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: mensagem,
      content: paraBase64(JSON.stringify(base, null, 2) + '\n'),
      sha,
      branch,
    }),
  })
  return r.content.sha
}

export type StatusPublicacao = 'publicando' | 'no-ar' | 'falhou' | 'desconhecido'

/** Situação da última publicação (precisa da permissão "Actions: Read"; sem ela, retorna desconhecido). */
export async function statusPublicacao(token: string): Promise<StatusPublicacao> {
  try {
    const r = await chamar<{ workflow_runs: { status: string; conclusion: string | null }[] }>(
      token,
      `/repos/${dono}/${nome}/actions/runs?branch=${branch}&per_page=1`,
    )
    const ultimo = r.workflow_runs[0]
    if (!ultimo) return 'desconhecido'
    if (ultimo.status !== 'completed') return 'publicando'
    return ultimo.conclusion === 'success' ? 'no-ar' : 'falhou'
  } catch {
    return 'desconhecido'
  }
}
