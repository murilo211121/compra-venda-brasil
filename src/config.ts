/**
 * Formulário do Google usado para os visitantes SUGERIREM grupos.
 * As respostas chegam na planilha do formulário; você revisa e cadastra com `npm run grupo:adicionar`.
 *
 * Como preencher (passo a passo no README, seção "Formulário de sugestões"):
 *   url:    link do formulário terminado em /viewform
 *   campos: os códigos "entry.NNNN" de cada pergunta, tirados do "link pré-preenchido"
 *
 * Enquanto `url` estiver vazio, o botão "Sugerir grupo" não aparece para visitantes.
 */
export const FORMULARIO_SUGESTAO = {
  url: '',
  campos: {
    cidade: '',
    uf: '',
    codigoIbge: '',
  },
}

export function linkSugestao(cidade: string, uf: string, codigoIbge: number): string | null {
  const { url, campos } = FORMULARIO_SUGESTAO
  if (!/^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform$/.test(url)) return null
  const params = new URLSearchParams({ usp: 'pp_url' })
  if (campos.cidade) params.set(campos.cidade, cidade)
  if (campos.uf) params.set(campos.uf, uf)
  if (campos.codigoIbge) params.set(campos.codigoIbge, String(codigoIbge))
  return `${url}?${params.toString()}`
}
