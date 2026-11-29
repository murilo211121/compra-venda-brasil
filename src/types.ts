export type Regiao = 'Norte' | 'Nordeste' | 'Centro-Oeste' | 'Sudeste' | 'Sul'

export interface Estado {
  codigoIbge: number
  sigla: string
  nome: string
  regiao: Regiao | string
  /** Quantidade de municípios do estado */
  municipios: number
  /** Ponto interno usado para o rótulo do estado [lng, lat] */
  rotulo: [number, number] | number[]
  /** Limites [oeste, sul, leste, norte] */
  bbox: [number, number, number, number] | number[]
}

export type CategoriaGrupo =
  | 'compra-e-venda'
  | 'classificados'
  | 'empregos'
  | 'servicos'
  | 'imoveis'
  | 'veiculos'
  | 'eletronicos'
  | 'desapegos'

export type StatusGrupo = 'ativo' | 'inativo'

/** Um grupo de WhatsApp cadastrado. Fonte única: public/data/grupos.json */
export interface Grupo {
  id: string
  nome: string
  /** Código IBGE de 7 dígitos do município */
  municipioIbge: number
  municipio: string
  uf: string
  categoria: CategoriaGrupo
  /** Somente links https://chat.whatsapp.com/<código> são aceitos */
  link: string
  descricao?: string
  /** Data ISO (AAAA-MM-DD) */
  cadastradoEm: string
  status: StatusGrupo
}

export interface BaseGrupos {
  versao: number
  atualizadoEm: string
  grupos: Grupo[]
}
