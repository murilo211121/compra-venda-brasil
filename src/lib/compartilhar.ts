import { SITE_URL } from '../config'
import preposicoes from '../data/preposicoes.json'
import type { Municipio } from '../types'
import { slugMunicipio } from './municipios'

const PREP = preposicoes as Record<string, string>
const PREP_CIDADE: Record<number, string> = { 3304557: 'no' }

/** Endereços curtos com prévia própria no WhatsApp/Facebook (gerados por scripts/gerar-paginas.mjs). */
export const urlBrasil = () => `${SITE_URL}/`
export const urlEstado = (uf: string) => `${SITE_URL}/c/${uf.toLowerCase()}/`
export const urlCidade = (m: Pick<Municipio, 'uf' | 'nome'>) => `${SITE_URL}/c/${m.uf.toLowerCase()}/${slugMunicipio(m.nome)}/`

export const prepEstado = (uf: string) => PREP[uf] ?? 'em'
export const prepCidade = (m: Pick<Municipio, 'codigo'>) => PREP_CIDADE[m.codigo] ?? 'em'

export type Motivo = 'cidade' | 'pediu-grupo' | 'indicou-grupo' | 'estado' | 'brasil'

export function mensagem(motivo: Motivo, dados: { municipio?: Municipio; uf?: string; nomeUF?: string; grupos?: number }): string {
  const { municipio: m, grupos = 0 } = dados
  switch (motivo) {
    case 'cidade':
      return grupos > 0
        ? `Achei ${grupos === 1 ? 'o grupo' : `${grupos} grupos`} de compra e venda de ${m!.nome}! Entre, compre, venda e divulgue seus produtos de graça 👉 ${urlCidade(m!)}`
        : `${m!.nome} ainda não tem grupo de compra e venda no mapa! Ajude nossa cidade: indique um grupo ou peça um aqui 👉 ${urlCidade(m!)}`
    case 'pediu-grupo':
      return `Pedi um grupo de compra e venda para ${m!.nome} no Compra & Venda Brasil. Quanto mais gente pedir, mais rápido sai! Peça também 👉 ${urlCidade(m!)}`
    case 'indicou-grupo':
      return `Indiquei um grupo de compra e venda de ${m!.nome} no mapa! Veja os grupos da nossa cidade e divulgue de graça 👉 ${urlCidade(m!)}`
    case 'estado':
      return `Encontre grupos de compra e venda de todas as cidades ${prepEstado(dados.uf!)} ${dados.nomeUF} num mapa só 👉 ${urlEstado(dados.uf!)}`
    case 'brasil':
      return `Encontre o grupo de compra e venda da sua cidade no mapa do Brasil e divulgue seus produtos de graça 👉 ${urlBrasil()}`
  }
}

/** Abre o menu de compartilhar do celular; no computador (ou se não houver), abre o WhatsApp. */
export async function compartilhar(texto: string): Promise<'compartilhado' | 'whatsapp' | 'cancelado'> {
  const toque = window.matchMedia('(pointer: coarse)').matches
  if (toque && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: texto })
      return 'compartilhado'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado'
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer')
  return 'whatsapp'
}

export async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    // navegadores antigos
    const t = document.createElement('textarea')
    t.value = texto
    t.style.position = 'fixed'
    t.style.opacity = '0'
    document.body.appendChild(t)
    t.select()
    const ok = document.execCommand('copy')
    t.remove()
    return ok
  }
}
