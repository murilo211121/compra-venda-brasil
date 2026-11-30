// Funções compartilhadas pelas ferramentas de administração de grupos (Node 18+, sem dependências).
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..')
export const ARQ_GRUPOS = join(RAIZ, 'public', 'data', 'grupos.json')
const ARQ_MUNICIPIOS = join(RAIZ, 'public', 'data', 'municipios.json')

export const CATEGORIAS = ['compra-e-venda', 'classificados', 'empregos', 'servicos', 'imoveis', 'veiculos', 'eletronicos', 'desapegos']

/** Mesma regra de src/lib/grupos.ts: só o formato canônico é publicado. */
export const LINK_CANONICO = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{20,24}$/

/**
 * Aceita o link como vem do WhatsApp (com ?mode=..., /invite/, sem https) e devolve o formato canônico.
 * Retorna null se não for um convite de grupo.
 */
export function normalizarLink(texto) {
  const m = /^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{20,24})(?:[/?#].*)?$/i.exec(String(texto).trim())
  return m ? `https://chat.whatsapp.com/${m[1]}` : null
}

export function normalizarTexto(t) {
  return String(t)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Remove sinais de HTML e espaços extras. O site já exibe tudo como texto puro; isto é uma camada extra. */
export function limparTexto(t, max) {
  return String(t ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export function slug(t) {
  return normalizarTexto(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export function hoje() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function lerMunicipios() {
  const { municipios } = JSON.parse(readFileSync(ARQ_MUNICIPIOS, 'utf8'))
  return municipios.map(([codigo, nome, uf, , , capital, , nomeAntigo]) => ({
    codigo,
    nome,
    uf,
    capital: capital === 1,
    busca: normalizarTexto(nomeAntigo ? `${nome} ${nomeAntigo}` : nome),
  }))
}

/** "curitiba", "curitiba pr", "Curitiba - PR", "4106902" */
export function buscarMunicipio(municipios, termo) {
  const t = normalizarTexto(termo)
  if (/^\d{7}$/.test(t)) return municipios.filter((m) => String(m.codigo) === t)
  const comUF = /^(.*?)[\s,/-]+([a-z]{2})$/.exec(t)
  const uf = comUF ? comUF[2].toUpperCase() : null
  const nome = comUF ? comUF[1].trim() : t
  const candidatos = municipios.filter((m) => (!uf || m.uf === uf) && m.busca.includes(nome))
  const exatos = candidatos.filter((m) => m.busca === nome)
  return (exatos.length ? exatos : candidatos).sort((a, b) => Number(b.capital) - Number(a.capital) || a.nome.localeCompare(b.nome))
}

export function lerGrupos() {
  return JSON.parse(readFileSync(ARQ_GRUPOS, 'utf8'))
}

export function salvarGrupos(base) {
  base.atualizadoEm = hoje()
  base.grupos.sort((a, b) => a.uf.localeCompare(b.uf) || a.municipio.localeCompare(b.municipio, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'))
  writeFileSync(ARQ_GRUPOS, JSON.stringify(base, null, 2) + '\n', 'utf8')
}

/** Valida a base inteira. Retorna lista de problemas (vazia = tudo certo). */
export function validarBase(base, municipios) {
  const erros = []
  if (!base || !Array.isArray(base.grupos)) return ['grupos.json precisa ter a lista "grupos".']
  const porCodigo = new Map(municipios.map((m) => [m.codigo, m]))
  const ids = new Set()
  const links = new Map()
  base.grupos.forEach((g, i) => {
    const onde = `grupo #${i + 1} (${g.id ?? 'sem id'})`
    if (!g.id || typeof g.id !== 'string') erros.push(`${onde}: falta "id".`)
    else if (ids.has(g.id)) erros.push(`${onde}: id repetido.`)
    ids.add(g.id)
    if (!g.nome || typeof g.nome !== 'string' || !g.nome.trim()) erros.push(`${onde}: falta "nome".`)
    if (/[<>]/.test(g.nome ?? '') || /[<>]/.test(g.descricao ?? '')) erros.push(`${onde}: nome/descrição não podem ter < ou >.`)
    const m = porCodigo.get(g.municipioIbge)
    if (!m) erros.push(`${onde}: municipioIbge ${g.municipioIbge} não existe.`)
    else if (m.uf !== g.uf) erros.push(`${onde}: uf "${g.uf}" não bate com ${m.nome} (${m.uf}).`)
    if (!LINK_CANONICO.test(g.link ?? '')) erros.push(`${onde}: link inválido "${g.link}". Use https://chat.whatsapp.com/CODIGO`)
    else if (links.has(g.link)) erros.push(`${onde}: link repetido (igual ao ${links.get(g.link)}).`)
    else links.set(g.link, g.id)
    if (!CATEGORIAS.includes(g.categoria)) erros.push(`${onde}: categoria "${g.categoria}" inválida. Use: ${CATEGORIAS.join(', ')}`)
    if (!['ativo', 'inativo'].includes(g.status)) erros.push(`${onde}: status deve ser "ativo" ou "inativo".`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(g.cadastradoEm ?? '')) erros.push(`${onde}: cadastradoEm deve ser AAAA-MM-DD.`)
    if (g.origem !== undefined && !['visitante', 'admin'].includes(g.origem)) erros.push(`${onde}: origem deve ser "visitante" ou "admin".`)
  })
  if (base.bloqueados !== undefined) {
    if (!Array.isArray(base.bloqueados)) erros.push('"bloqueados" deve ser uma lista.')
    else base.bloqueados.forEach((b, i) => {
      if (!LINK_CANONICO.test(b?.link ?? '')) erros.push(`bloqueado #${i + 1}: link inválido "${b?.link}".`)
    })
  }
  return erros
}
