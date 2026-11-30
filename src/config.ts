/**
 * Google Form que recebe as SUGESTÕES dos visitantes (pedidos de grupo e indicações).
 * O site envia as respostas direto para o formulário; elas caem na planilha vinculada.
 *
 * Como preencher (README, seção "Formulário de sugestões"):
 *   id:     o código entre /d/e/ e /viewform no link do formulário
 *   campos: os códigos "entry.NNNN" de cada pergunta, tirados do "link pré-preenchido"
 *
 * Enquanto `id` ou os campos obrigatórios estiverem vazios, o botão de sugestão não aparece para visitantes.
 */
export const FORMULARIO_SUGESTAO = {
  id: '1FAIpQLSdL3RSfQG_yatZ-XB1DBhk2I1rnbiGERaYH38SM-k0lft4ClQ',
  campos: {
    tipo: 'entry.168920481',
    cidade: 'entry.2104627598',
    uf: 'entry.1266326916',
    codigoIbge: 'entry.1254603993',
    link: 'entry.2061356284',
    comentario: 'entry.1822026181',
    contato: 'entry.1324433546',
  },
}

export type TipoSugestao = 'pedido' | 'indicacao' | 'denuncia'

export const ROTULO_TIPO: Record<TipoSugestao, string> = {
  pedido: 'Pedido de grupo',
  indicacao: 'Indicação de grupo',
  denuncia: 'Denúncia de grupo',
}

export interface DadosSugestao {
  tipo: TipoSugestao
  cidade: string
  uf: string
  codigoIbge: number
  link: string
  comentario: string
  contato: string
}

const ID_VALIDO = /^[\w-]{20,}$/
const ENTRY_VALIDO = /^entry\.\d+$/

export function sugestoesAtivas(): boolean {
  const { id, campos } = FORMULARIO_SUGESTAO
  return (
    ID_VALIDO.test(id) &&
    [campos.tipo, campos.cidade, campos.uf, campos.comentario, campos.link].every((c) => ENTRY_VALIDO.test(c))
  )
}

function parametros(d: Partial<DadosSugestao>): URLSearchParams {
  const { campos } = FORMULARIO_SUGESTAO
  const p = new URLSearchParams()
  const por = (campo: string, valor: string | number | undefined) => {
    if (campo && ENTRY_VALIDO.test(campo) && valor !== undefined && valor !== '') p.set(campo, String(valor))
  }
  por(campos.tipo, d.tipo ? ROTULO_TIPO[d.tipo] : undefined)
  por(campos.cidade, d.cidade)
  por(campos.uf, d.uf)
  por(campos.codigoIbge, d.codigoIbge)
  por(campos.link, d.link)
  por(campos.comentario, d.comentario)
  por(campos.contato, d.contato)
  return p
}

/**
 * Envia a sugestão para o Google Form. O Google não permite ler a resposta (CORS),
 * então o envio é "às cegas": se a rede falhar, lança erro; caso contrário consideramos enviado.
 */
export async function enviarSugestao(d: DadosSugestao): Promise<void> {
  const url = `https://docs.google.com/forms/d/e/${FORMULARIO_SUGESTAO.id}/formResponse`
  await fetch(url, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: parametros(d).toString(),
  })
}

/** Plano B: abre o próprio Google Form já preenchido, numa nova aba. */
export function linkFormularioPreenchido(d: Partial<DadosSugestao>): string {
  const p = parametros(d)
  p.set('usp', 'pp_url')
  return `https://docs.google.com/forms/d/e/${FORMULARIO_SUGESTAO.id}/viewform?${p.toString()}`
}

/** Endereço público do site (links de compartilhamento). Mantenha igual ao "homepage" do package.json. */
export const SITE_URL = 'https://murilo211121.github.io/compra-venda-brasil'

/** Repositório onde fica public/data/grupos.json (usado pelo painel admin para salvar). */
export const REPOSITORIO = {
  dono: 'murilo211121',
  nome: 'compra-venda-brasil',
  branch: 'main',
  arquivoGrupos: 'public/data/grupos.json',
}

/** Atalho do painel para as respostas do formulário de sugestões. */
export const LINK_RESPOSTAS_SUGESTOES =
  'https://docs.google.com/forms/d/1nOQe-ayjLI_NP6EM0f8j3tKL5dz3Ioy47Fju_fFFVZQ/edit#responses'
