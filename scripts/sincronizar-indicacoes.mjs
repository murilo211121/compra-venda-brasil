#!/usr/bin/env node
// Publica automaticamente os grupos indicados pelos visitantes (sem aprovação prévia).
// Roda a cada 10 minutos no GitHub Actions (.github/workflows/sincronizar.yml).
//
// 1. Lê a aba pública da planilha do Google Form (CSV, só com colunas sem dados pessoais).
// 2. Considera apenas linhas "Indicação de grupo" mais novas que a última sincronização.
// 3. Valida: link de convite, cidade (código IBGE), duplicidade, lista de bloqueados, limites.
// 4. Confere o convite no WhatsApp e usa o nome real do grupo, quando disponível.
// 5. Grava public/data/grupos.json (o workflow faz o commit e publica o site).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RAIZ, hoje, limparTexto, lerGrupos, lerMunicipios, normalizarLink, salvarGrupos, slug, validarBase } from './grupos-comum.mjs'

const CONFIG = JSON.parse(readFileSync(join(RAIZ, 'scripts', 'sincronizacao.json'), 'utf8'))
const MAX_POR_EXECUCAO = 40
const MAX_POR_CIDADE_POR_EXECUCAO = 5

/** CSV simples (RFC 4180): aspas, vírgulas e quebras de linha dentro de campos. */
export function lerCSV(texto) {
  const linhas = []
  let campo = ''
  let linha = []
  let aspas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"'
        i++
      } else if (c === '"') aspas = false
      else campo += c
    } else if (c === '"') aspas = true
    else if (c === ',') {
      linha.push(campo)
      campo = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++
      linha.push(campo)
      linhas.push(linha)
      linha = []
      campo = ''
    } else campo += c
  }
  if (campo || linha.length) {
    linha.push(campo)
    linhas.push(linha)
  }
  return linhas.filter((l) => l.some((v) => v.trim()))
}

const normal = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** "30/11/2026 00:55:12" (formato da planilha em pt-BR) -> milissegundos */
export function lerCarimbo(t) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(t).trim())
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] + 3, +m[5], +(m[6] ?? 0)) // horário de Brasília -> UTC
  const d = Date.parse(t)
  return Number.isNaN(d) ? null : d
}

/** Mapeia as colunas pelo nome do cabeçalho (aceita variações). */
function colunas(cabecalho) {
  const acha = (...nomes) => cabecalho.findIndex((c) => nomes.some((n) => normal(c).includes(n)))
  return {
    carimbo: acha('carimbo', 'timestamp', 'data'),
    tipo: acha('tipo'),
    cidade: acha('cidade'),
    uf: cabecalho.findIndex((c) => ['uf', 'estado', 'estado (uf)'].includes(normal(c))),
    ibge: acha('ibge'),
    link: acha('link'),
  }
}

/** Confere o convite na página pública do WhatsApp. Nunca bloqueia por falha de rede. */
export async function verificarConvite(link, buscar = fetch) {
  try {
    const r = await buscar(link, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CompraVendaBrasilBot/1.0)', 'Accept-Language': 'pt-BR,pt;q=0.9' },
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
    })
    const html = await r.text()
    const invalido = /(invite link (may have been )?reset|link de convite (pode ter sido )?redefinido|couldn.t join|n[aã]o foi poss[ií]vel entrar)/i.test(html)
    if (invalido) return { situacao: 'invalido' }
    const og = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i.exec(html)?.[1] ?? ''
    const nome = og
      .replace(/&amp;/g, '&')
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
      .replace(/&quot;/g, '"')
      .replace(/&#039;|&apos;/g, "'")
      .trim()
    const generico = !nome || /^whatsapp( group invite| group| chat)?$/i.test(nome)
    return generico ? { situacao: 'desconhecido' } : { situacao: 'ok', nome }
  } catch {
    return { situacao: 'desconhecido' }
  }
}

export async function sincronizar({ csv, base, municipios, buscar = fetch }) {
  const linhas = lerCSV(csv)
  if (linhas.length < 2) return { base, novos: [], ignorados: [], alterou: false }
  const col = colunas(linhas[0])
  if (col.tipo < 0 || col.link < 0 || (col.ibge < 0 && col.cidade < 0)) throw new Error(`Cabeçalho inesperado: ${linhas[0].join(' | ')}`)

  const porCodigo = new Map(municipios.map((m) => [m.codigo, m]))
  const desde = base.sincronizadoAte ? Date.parse(base.sincronizadoAte) : 0
  const links = new Set(base.grupos.map((g) => g.link))
  const bloqueados = new Set((base.bloqueados ?? []).map((b) => b.link))
  const porCidade = new Map()
  const novos = []
  const ignorados = []
  let maisNovo = desde

  for (const l of linhas.slice(1)) {
    const carimbo = col.carimbo >= 0 ? lerCarimbo(l[col.carimbo]) : null
    if (carimbo !== null && carimbo <= desde) continue
    if (carimbo !== null && carimbo > maisNovo) maisNovo = carimbo
    if (!normal(l[col.tipo] ?? '').startsWith('indicacao')) continue
    const ignorar = (motivo) => ignorados.push({ motivo, link: l[col.link], cidade: l[col.cidade] })

    const link = normalizarLink(l[col.link] ?? '')
    if (!link) { ignorar('link inválido'); continue }
    if (bloqueados.has(link)) { ignorar('link bloqueado pelo administrador'); continue }
    if (links.has(link)) { ignorar('já cadastrado'); continue }

    let m = porCodigo.get(Number(String(l[col.ibge] ?? '').replace(/\D/g, '')))
    if (!m && col.cidade >= 0) {
      const nome = normal(l[col.cidade] ?? '')
      const uf = col.uf >= 0 ? String(l[col.uf] ?? '').trim().toUpperCase() : ''
      m = municipios.find((x) => normal(x.nome) === nome && (!uf || x.uf === uf))
    }
    if (!m) { ignorar('cidade não encontrada'); continue }
    if ((porCidade.get(m.codigo) ?? 0) >= MAX_POR_CIDADE_POR_EXECUCAO) { ignorar('limite por cidade nesta rodada'); continue }
    if (novos.length >= MAX_POR_EXECUCAO) { ignorar('limite da rodada (entra na próxima)'); maisNovo = Math.min(maisNovo, (carimbo ?? maisNovo) - 1); break }

    const verificacao = await verificarConvite(link, buscar)
    if (verificacao.situacao === 'invalido') { ignorar('convite expirado ou inexistente no WhatsApp'); continue }

    const prefixo = `${m.uf.toLowerCase()}-${slug(m.nome)}-`
    let n = base.grupos.filter((g) => g.id.startsWith(prefixo)).length + novos.filter((g) => g.id.startsWith(prefixo)).length + 1
    while ([...base.grupos, ...novos].some((g) => g.id === `${prefixo}${String(n).padStart(3, '0')}`)) n++
    const nome = limparTexto(verificacao.nome ?? '', 80) || `Grupo de compra e venda de ${m.nome}`
    novos.push({
      id: `${prefixo}${String(n).padStart(3, '0')}`,
      nome,
      municipioIbge: m.codigo,
      municipio: m.nome,
      uf: m.uf,
      categoria: 'compra-e-venda',
      link,
      cadastradoEm: hoje(),
      status: 'ativo',
      origem: 'visitante',
      ...(verificacao.situacao === 'ok' ? {} : { verificado: false }),
    })
    links.add(link)
    porCidade.set(m.codigo, (porCidade.get(m.codigo) ?? 0) + 1)
  }

  const alterou = novos.length > 0 || maisNovo > desde
  const nova = { ...base, grupos: [...base.grupos, ...novos] }
  if (maisNovo > desde) nova.sincronizadoAte = new Date(maisNovo).toISOString()
  return { base: nova, novos, ignorados, alterou }
}

// ---------- Execução pelo terminal / GitHub Actions ----------
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('sincronizar-indicacoes.mjs')) {
  const url = process.env.INDICACOES_CSV_URL || CONFIG.csvUrl
  if (!url) {
    console.log('Sincronização não configurada (scripts/sincronizacao.json → csvUrl). Nada a fazer.')
    process.exit(0)
  }
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(`Não consegui ler a planilha (${r.status}). Confira se a aba está publicada como CSV.`)
  const csv = await r.text()
  if (/^\s*</.test(csv)) throw new Error('A planilha devolveu uma página, não um CSV. Publique a aba no formato CSV.')
  const municipios = lerMunicipios()
  const resultado = await sincronizar({ csv, base: lerGrupos(), municipios })
  for (const g of resultado.novos) console.log(`+ ${g.nome} (${g.municipio}-${g.uf}) ${g.verificado === false ? '[não verificado]' : ''}`)
  for (const i of resultado.ignorados) console.log(`- ignorado: ${i.motivo} (${i.cidade ?? '?'}: ${i.link ?? ''})`)
  if (!resultado.alterou) {
    console.log('Nenhuma indicação nova.')
    process.exit(0)
  }
  const erros = validarBase(resultado.base, municipios)
  if (erros.length) throw new Error('Base ficaria inválida, nada foi gravado:\n- ' + erros.join('\n- '))
  salvarGrupos(resultado.base)
  console.log(`Gravado: ${resultado.novos.length} grupo(s) novo(s).`)
}
