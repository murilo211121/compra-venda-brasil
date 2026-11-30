#!/usr/bin/env node
// Roda depois do build (npm run build). Gera em dist/:
//   c/<uf>/<cidade>/index.html  -> página de compartilhamento de cada cidade (título, descrição e imagem
//                                  para a prévia do WhatsApp/Facebook) que leva ao mapa da cidade
//   c/<uf>/index.html           -> mesma coisa para cada estado
//   sitemap.xml                 -> lista de endereços para enviar ao Google Search Console
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { RAIZ, lerGrupos, lerMunicipios, slug } from './grupos-comum.mjs'

const DIST = join(RAIZ, 'dist')
const SITE = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).homepage.replace(/\/$/, '')
const PREP = JSON.parse(readFileSync(join(RAIZ, 'src', 'data', 'preposicoes.json'), 'utf8'))
const UFS = Object.fromEntries(
  Object.values(JSON.parse(readFileSync(join(RAIZ, 'scripts', 'ufs.json'), 'utf8'))).map(([sigla, nome]) => [sigla, nome]),
)
// Cidades que pedem outro artigo ("no Rio de Janeiro")
const PREP_CIDADE = { 3304557: 'no' }
const LINK_GRUPO = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{20,24}$/

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

const ativos = lerGrupos().grupos.filter((g) => g.status === 'ativo' && LINK_GRUPO.test(g.link))
const porMunicipio = new Map()
for (const g of ativos) porMunicipio.set(g.municipioIbge, (porMunicipio.get(g.municipioIbge) ?? 0) + 1)

function pagina({ titulo, descricao, imagem, url, destino, h1, texto, botao }) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" type="image/svg+xml" href="${SITE}/favicon.svg">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="Compra &amp; Venda Brasil">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(imagem)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0b2a37">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#f4f7f8;color:#1d3340;text-align:center;padding:24px}h1{color:#0b2a37;font-size:1.5rem}a{display:inline-block;margin-top:12px;padding:14px 22px;border-radius:12px;background:#0b8f6a;color:#fff;font-weight:700;text-decoration:none}</style>
<script>location.replace(${JSON.stringify(destino)})</script>
</head>
<body>
<main>
<h1>${esc(h1)}</h1>
<p>${esc(texto)}</p>
<a href="${esc(destino)}">${esc(botao)}</a>
</main>
</body>
</html>
`
}

const municipios = lerMunicipios()
const urls = [`${SITE}/`]
let paginas = 0
const colisoes = []

for (const [uf, nomeUF] of Object.entries(UFS)) {
  const cidadesUF = municipios.filter((m) => m.uf === uf)
  const comGrupos = cidadesUF.filter((m) => porMunicipio.has(m.codigo))
  const totalUF = comGrupos.reduce((s, m) => s + porMunicipio.get(m.codigo), 0)
  const url = `${SITE}/c/${uf.toLowerCase()}/`
  mkdirSync(join(DIST, 'c', uf.toLowerCase()), { recursive: true })
  writeFileSync(
    join(DIST, 'c', uf.toLowerCase(), 'index.html'),
    pagina({
      titulo: `Grupos de compra e venda ${PREP[uf]} ${nomeUF} | Compra & Venda Brasil`,
      descricao:
        totalUF > 0
          ? `${plural(totalUF, 'grupo', 'grupos')} de WhatsApp de compra e venda em ${plural(comGrupos.length, 'cidade', 'cidades')} ${PREP[uf]} ${nomeUF}. Ache o grupo da sua cidade e divulgue de graça.`
          : `Encontre grupos de WhatsApp de compra e venda das ${cidadesUF.length} cidades ${PREP[uf]} ${nomeUF}. Ajude sua cidade a entrar no mapa.`,
      imagem: `${SITE}/og/${uf}.png`,
      url,
      destino: `../../#/${uf.toLowerCase()}`,
      h1: `Grupos de compra e venda ${PREP[uf]} ${nomeUF}`,
      texto: 'Abrindo o mapa…',
      botao: `Abrir o mapa ${PREP[uf] === 'na' ? 'da' : PREP[uf] === 'no' ? 'do' : 'de'} ${nomeUF}`,
    }),
  )
  urls.push(url)
  paginas++

  const usados = new Set()
  for (const m of cidadesUF) {
    let s = slug(m.nome)
    if (usados.has(s)) {
      s = `${s}-${m.codigo}`
      colisoes.push(`${m.nome}-${uf}`)
    }
    usados.add(s)
    const n = porMunicipio.get(m.codigo) ?? 0
    const prep = PREP_CIDADE[m.codigo] ?? 'em'
    const urlCidade = `${SITE}/c/${uf.toLowerCase()}/${s}/`
    mkdirSync(join(DIST, 'c', uf.toLowerCase(), s), { recursive: true })
    writeFileSync(
      join(DIST, 'c', uf.toLowerCase(), s, 'index.html'),
      pagina({
        titulo: `Grupos de compra e venda ${prep} ${m.nome} (${uf}) | Compra & Venda Brasil`,
        descricao:
          n > 0
            ? `${plural(n, 'grupo', 'grupos')} de WhatsApp de compra e venda ${prep} ${m.nome} - ${uf}. Entre, compre, venda e divulgue seus produtos de graça.`
            : `${m.nome} - ${uf} ainda não tem grupo de compra e venda no mapa. Ajude sua cidade: indique um grupo ou peça um.`,
        imagem: `${SITE}/og/${uf}.png`,
        url: urlCidade,
        destino: `../../../#/${uf.toLowerCase()}/${m.codigo}-${slug(m.nome)}`,
        h1: `Grupos de compra e venda ${prep} ${m.nome} (${uf})`,
        texto: 'Abrindo o mapa…',
        botao: `Ver grupos de ${m.nome}`,
      }),
    )
    urls.push(urlCidade)
    paginas++
  }
}

const hoje = new Date().toISOString().slice(0, 10)
writeFileSync(
  join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `<url><loc>${esc(u)}</loc><lastmod>${hoje}</lastmod></url>`)
    .join('\n')}\n</urlset>\n`,
)
if (colisoes.length) console.warn(`Atenção: cidades com endereço repetido (recebem o código no final): ${colisoes.join(', ')}`)
console.log(`Páginas de compartilhamento: ${paginas} (${ativos.length} grupos ativos). Sitemap com ${urls.length} endereços.`)
