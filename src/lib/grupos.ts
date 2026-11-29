import type { BaseGrupos, Grupo } from '../types'

const LINK_CONVITE = /^https:\/\/chat\.whatsapp\.com\/(invite\/)?[A-Za-z0-9]{20,24}$/

/** Aceita apenas links oficiais de convite de grupo do WhatsApp. */
export function linkConviteValido(link: unknown): link is string {
  return typeof link === 'string' && LINK_CONVITE.test(link.trim())
}

function grupoValido(g: Partial<Grupo>): g is Grupo {
  return (
    typeof g.id === 'string' &&
    typeof g.nome === 'string' &&
    g.nome.trim().length > 0 &&
    typeof g.municipioIbge === 'number' &&
    typeof g.uf === 'string' &&
    linkConviteValido(g.link) &&
    g.status === 'ativo'
  )
}

/** Carrega public/data/grupos.json e descarta qualquer registro inválido ou inativo. */
export async function carregarGrupos(): Promise<Grupo[]> {
  const resp = await fetch(`${import.meta.env.BASE_URL}data/grupos.json`, { cache: 'no-cache' })
  if (!resp.ok) throw new Error(`Falha ao carregar grupos (${resp.status})`)
  const base = (await resp.json()) as BaseGrupos
  if (!Array.isArray(base.grupos)) return []
  return base.grupos.filter(grupoValido)
}

export interface ResumoUF {
  grupos: number
  municipiosComGrupos: number
}

export function resumirPorUF(grupos: Grupo[]): Map<string, ResumoUF> {
  const porUF = new Map<string, { grupos: number; municipios: Set<number> }>()
  for (const g of grupos) {
    const item = porUF.get(g.uf) ?? { grupos: 0, municipios: new Set<number>() }
    item.grupos++
    item.municipios.add(g.municipioIbge)
    porUF.set(g.uf, item)
  }
  const resumo = new Map<string, ResumoUF>()
  for (const [uf, v] of porUF) resumo.set(uf, { grupos: v.grupos, municipiosComGrupos: v.municipios.size })
  return resumo
}
