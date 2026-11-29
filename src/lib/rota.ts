import { ESTADOS } from '../data/estados'

/**
 * Rota simples por hash, compatível com GitHub Pages (sem servidor):
 *   #/        -> Brasil
 *   #/pr      -> Paraná
 * Futuro: #/pr/curitiba
 */
export function lerUFDaRota(): string | null {
  const parte = window.location.hash.replace(/^#\/?/, '').split('/')[0]?.toUpperCase()
  return ESTADOS.some((e) => e.sigla === parte) ? parte : null
}

export function escreverRota(uf: string | null) {
  const destino = uf ? `#/${uf.toLowerCase()}` : '#/'
  if (window.location.hash !== destino) window.history.pushState(null, '', destino)
}
