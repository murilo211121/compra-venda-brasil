/** Minúsculas, sem acentos e sem espaços extras — para buscas tolerantes ("sao paulo" acha "São Paulo"). */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function formatarNumero(n: number): string {
  return n.toLocaleString('pt-BR')
}
