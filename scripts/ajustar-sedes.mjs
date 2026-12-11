// Garante que o ponto de cada município no índice de busca fique DENTRO do próprio contorno.
// A lista de origem traz algumas sedes com coordenada errada (ex.: Alto Paraíso/PR no ponto de
// Bom Sucesso do Sul) ou colada na divisa; nesses casos usamos o ponto interno do polígono
// (calculado pelo mapshaper com "-points inner"). Uso: node scripts/ajustar-sedes.mjs <pasta_pontos>
import fs from 'node:fs'
import { feature } from 'topojson-client'

const pastaPontos = process.argv[2]
const ARQ = 'public/data/municipios.json'
const idx = JSON.parse(fs.readFileSync(ARQ, 'utf8'))
const C = Object.fromEntries(idx.campos.map((c, i) => [c, i]))

const dentroDoAnel = ([x, y], anel) => {
  let d = false
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i]
    const [xj, yj] = anel[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d
  }
  return d
}
const contem = (g, p) =>
  (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some((pol) => dentroDoAnel(p, pol[0]) && !pol.slice(1).some((h) => dentroDoAnel(p, h)))

const geo = {}
const interno = {}
for (const arq of fs.readdirSync('public/data/municipios')) {
  const t = JSON.parse(fs.readFileSync(`public/data/municipios/${arq}`, 'utf8'))
  for (const f of feature(t, Object.values(t.objects)[0]).features) geo[f.properties.codigo] = f.geometry
  const pts = JSON.parse(fs.readFileSync(`${pastaPontos}/${arq}`, 'utf8'))
  for (const f of pts.features) interno[f.properties.codigo] = f.geometry.coordinates
}

const ajustados = []
for (const r of idx.municipios) {
  const g = geo[r[C.codigo]]
  if (!g || contem(g, [r[C.lng], r[C.lat]])) continue
  const p = interno[r[C.codigo]]
  if (!p || !contem(g, p)) throw new Error(`sem ponto interno para ${r[C.nome]}/${r[C.uf]}`)
  r[C.lng] = Math.round(p[0] * 1e4) / 1e4
  r[C.lat] = Math.round(p[1] * 1e4) / 1e4
  ajustados.push(`${r[C.nome]}/${r[C.uf]}`)
}
fs.writeFileSync(ARQ, JSON.stringify(idx))
console.log(`ajustar-sedes: ${ajustados.length} pontos movidos para dentro do contorno: ${ajustados.join(', ')}`)
