import { feature, mesh } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'
import type { Feature, FeatureCollection, MultiLineString } from 'geojson'
import type { Municipio } from '../types'
import { normalizar } from './texto'

const BASE = import.meta.env.BASE_URL

// ---------- Contorno dos estados ----------

let promessaEstados: Promise<FeatureCollection> | null = null

export function carregarEstados(): Promise<FeatureCollection> {
  promessaEstados ??= fetch(`${BASE}data/estados.geojson`).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json() as Promise<FeatureCollection>
  })
  promessaEstados.catch(() => (promessaEstados = null))
  return promessaEstados
}

// ---------- Índice de municípios (busca, nomes, coordenadas) ----------

type Linha = [number, string, string, number, number, number, number, string]

export interface IndiceMunicipios {
  lista: Municipio[]
  porCodigo: Map<number, Municipio>
}

let promessaIndice: Promise<IndiceMunicipios> | null = null

export function carregarIndice(): Promise<IndiceMunicipios> {
  promessaIndice ??= fetch(`${BASE}data/municipios.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return r.json() as Promise<{ municipios: Linha[] }>
    })
    .then(({ municipios }) => {
      const lista: Municipio[] = municipios.map(([codigo, nome, uf, lng, lat, capital, temPoligono, nomeAntigo]) => ({
        codigo,
        nome,
        uf,
        lng,
        lat,
        capital: capital === 1,
        temPoligono: temPoligono === 1,
        nomeAntigo: nomeAntigo || undefined,
        busca: normalizar(nomeAntigo ? `${nome} ${nomeAntigo}` : nome),
      }))
      return { lista, porCodigo: new Map(lista.map((m) => [m.codigo, m])) }
    })
  promessaIndice.catch(() => (promessaIndice = null))
  return promessaIndice
}

export function slugMunicipio(nome: string): string {
  return normalizar(nome)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

// ---------- Limites dos municípios de um estado (TopoJSON sob demanda) ----------

export interface LimitesUF {
  uf: string
  municipios: FeatureCollection
  /** Contorno externo do estado, coerente com os limites municipais */
  contorno: MultiLineString
  /** Caixa [oeste, sul, leste, norte] de cada município */
  caixas: Map<number, [number, number, number, number]>
}

const cacheLimites = new Map<string, Promise<LimitesUF>>()

export function carregarLimitesUF(uf: string): Promise<LimitesUF> {
  let p = cacheLimites.get(uf)
  if (!p) {
    p = fetch(`${BASE}data/municipios/${uf}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<Topology>
      })
      .then((topo) => {
        const obj = topo.objects[uf] as GeometryCollection
        const municipios = feature(topo, obj) as FeatureCollection
        const contorno = mesh(topo, obj, (a, b) => a === b) as MultiLineString
        const caixas = new Map<number, [number, number, number, number]>()
        for (const f of municipios.features) caixas.set(Number(f.properties?.codigo), caixa(f))
        return { uf, municipios, contorno, caixas }
      })
    p.catch(() => cacheLimites.delete(uf))
    cacheLimites.set(uf, p)
  }
  return p
}

function caixa(f: Feature): [number, number, number, number] {
  let o = Infinity, s = Infinity, l = -Infinity, n = -Infinity
  const andar = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') {
      const [x, y] = c as number[]
      if (x < o) o = x
      if (x > l) l = x
      if (y < s) s = y
      if (y > n) n = y
    } else if (Array.isArray(c)) c.forEach(andar)
  }
  if (f.geometry && 'coordinates' in f.geometry) andar(f.geometry.coordinates)
  return [o, s, l, n]
}
