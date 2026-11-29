import type { BaseGrupos, CategoriaGrupo, Grupo } from '../types'

/** Formato oficial de convite de grupo. Use a mesma regra em scripts/grupos-comum.mjs */
const LINK_CONVITE = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{20,24}$/

/**
 * Aceita o link como vem do WhatsApp (com ?mode=..., /invite/, sem https) e devolve o formato canônico.
 * Mesma regra de scripts/grupos-comum.mjs. Retorna null se não for convite de grupo.
 */
export function normalizarLink(texto: string): string | null {
  const m = /^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{20,24})(?:[/?#].*)?$/i.exec(texto.trim())
  return m ? `https://chat.whatsapp.com/${m[1]}` : null
}

export const CATEGORIAS: CategoriaGrupo[] = [
  'compra-e-venda', 'classificados', 'empregos', 'servicos', 'imoveis', 'veiculos', 'eletronicos', 'desapegos',
]

/** Aceita apenas links oficiais de convite de grupo do WhatsApp. */
export function linkConviteValido(link: unknown): link is string {
  return typeof link === 'string' && LINK_CONVITE.test(link)
}

export const NOMES_CATEGORIA: Record<CategoriaGrupo, string> = {
  'compra-e-venda': 'Compra e venda',
  classificados: 'Classificados',
  empregos: 'Empregos',
  servicos: 'Serviços',
  imoveis: 'Imóveis',
  veiculos: 'Veículos',
  eletronicos: 'Eletrônicos',
  desapegos: 'Desapegos',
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

export interface IndiceGrupos {
  total: number
  porMunicipio: Map<number, Grupo[]>
  porUF: Map<string, { grupos: number; municipios: number }>
}

export function indexarGrupos(grupos: Grupo[]): IndiceGrupos {
  const porMunicipio = new Map<number, Grupo[]>()
  for (const g of grupos) {
    const lista = porMunicipio.get(g.municipioIbge) ?? []
    lista.push(g)
    porMunicipio.set(g.municipioIbge, lista)
  }
  for (const lista of porMunicipio.values()) lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  const porUF = new Map<string, { grupos: number; municipios: number }>()
  for (const [, lista] of porMunicipio) {
    const uf = lista[0].uf
    const r = porUF.get(uf) ?? { grupos: 0, municipios: 0 }
    r.grupos += lista.length
    r.municipios++
    porUF.set(uf, r)
  }
  return { total: grupos.length, porMunicipio, porUF }
}

export const INDICE_VAZIO: IndiceGrupos = { total: 0, porMunicipio: new Map(), porUF: new Map() }
