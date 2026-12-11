import type { Feature, Polygon, MultiPolygon, Position } from 'geojson'
import { carregarEstados, carregarLimitesUF, type IndiceMunicipios } from './municipios'

export class ErroLocalizacao extends Error {}

function posicaoAtual(): Promise<[number, number]> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new ErroLocalizacao('Seu navegador não informa a localização.'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve([p.coords.longitude, p.coords.latitude]),
      (e) =>
        reject(
          new ErroLocalizacao(
            e.code === e.PERMISSION_DENIED
              ? 'Localização bloqueada. Permita o acesso à localização ou busque sua cidade.'
              : 'Não foi possível achar sua localização agora. Tente de novo ou busque sua cidade.',
          ),
        ),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 300_000 },
    )
  })
}

function dentroDoAnel(ponto: number[], anel: Position[]): boolean {
  const [x, y] = ponto
  let dentro = false
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i]
    const [xj, yj] = anel[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro
  }
  return dentro
}

function contem(f: Feature, ponto: number[]): boolean {
  const g = f.geometry as Polygon | MultiPolygon | null
  if (!g) return false
  const poligonos = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
  return poligonos.some((p) => dentroDoAnel(ponto, p[0]) && !p.slice(1).some((buraco) => dentroDoAnel(ponto, buraco)))
}

/**
 * Descobre o município onde o aparelho está. A posição é usada só aqui, no aparelho; nada é enviado.
 * 1) descobre o estado pelo contorno dos estados; 2) soma os estados das sedes mais próximas (divisas);
 * 3) confere o contorno dos municípios desses estados. Assim funciona também em municípios enormes
 *    (ex.: Altamira/PA), onde as sedes mais próximas podem ser de outro estado.
 */
export async function acharMeuMunicipio(indice: IndiceMunicipios): Promise<number> {
  const ponto = await posicaoAtual()
  const cosLat = Math.cos((ponto[1] * Math.PI) / 180)
  const proximas = indice.lista
    .map((m) => ({ m, d: ((m.lng - ponto[0]) * cosLat) ** 2 + (m.lat - ponto[1]) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 12)
  let ufsDoPonto: string[] = []
  try {
    const estados = await carregarEstados()
    ufsDoPonto = estados.features.filter((f) => contem(f, ponto)).map((f) => String(f.properties?.sigla))
  } catch {
    /* sem o contorno dos estados, usa só as sedes próximas */
  }
  if (!ufsDoPonto.length && (!proximas.length || proximas[0].d > 25)) {
    throw new ErroLocalizacao('Parece que você está fora do Brasil. Busque sua cidade.')
  }
  const ufs = [...new Set([...ufsDoPonto, ...proximas.map((x) => x.m.uf).slice(0, 12)])].slice(0, 4)
  for (const uf of ufs) {
    try {
      const { municipios } = await carregarLimitesUF(uf)
      const achado = municipios.features.find((f) => contem(f, ponto))
      if (achado) return Number(achado.properties?.codigo)
    } catch {
      /* segue com a próxima UF */
    }
  }
  // Ponto numa fresta entre contornos (raro): sede mais próxima, de preferência no estado do ponto
  const doEstado = ufsDoPonto.length ? proximas.find((x) => ufsDoPonto.includes(x.m.uf)) : undefined
  return (doEstado ?? proximas[0]).m.codigo
}
