import { ESTADOS } from '../data/estados'
import { slugMunicipio } from './municipios'

/**
 * Rotas por hash, compatíveis com GitHub Pages (sem servidor):
 *   #/                       -> Brasil
 *   #/pr                     -> Paraná
 *   #/pr/4106902-curitiba    -> Curitiba (o código IBGE é o que vale; o nome é só para leitura)
 */
export interface Rota {
  uf: string | null
  municipio: number | null
}

export function lerRota(): Rota {
  const partes = window.location.hash.replace(/^#\/?/, '').split('/')
  const uf = partes[0]?.toUpperCase()
  if (!ESTADOS.some((e) => e.sigla === uf)) return { uf: null, municipio: null }
  const codigo = Number(/^(\d{7})/.exec(partes[1] ?? '')?.[1])
  // O código IBGE começa com o código da UF: evita misturar cidade de outro estado
  const estado = ESTADOS.find((e) => e.sigla === uf)!
  const valido = codigo && String(codigo).startsWith(String(estado.codigoIbge))
  return { uf, municipio: valido ? codigo : null }
}

export function escreverRota(uf: string | null, municipio?: { codigo: number; nome: string } | null) {
  let destino = '#/'
  if (uf) destino += uf.toLowerCase()
  if (uf && municipio) destino += `/${municipio.codigo}-${slugMunicipio(municipio.nome)}`
  if (window.location.hash !== destino) window.history.pushState(null, '', destino)
}
