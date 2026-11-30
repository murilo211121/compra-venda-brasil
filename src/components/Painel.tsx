import { forwardRef, useState } from 'react'
import { sugestoesAtivas, type TipoSugestao } from '../config'
import Sugestao from './Sugestao'
import Compartilhar from './Compartilhar'
import { mensagem, prepEstado, urlBrasil, urlCidade, urlEstado } from '../lib/compartilhar'
import { ESTADOS } from '../data/estados'
import { NOMES_CATEGORIA, type IndiceGrupos } from '../lib/grupos'
import type { IndiceMunicipios } from '../lib/municipios'
import { formatarNumero } from '../lib/texto'
import type { Estado, Grupo, Municipio } from '../types'

const REGIOES = ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul'] as const
const TOTAL_MUNICIPIOS = ESTADOS.reduce((s, e) => s + e.municipios, 0)

interface Props {
  ufSelecionada: string | null
  municipioSelecionado: number | null
  grupos: IndiceGrupos
  indice: IndiceMunicipios | null
  expandido: boolean
  onAlternar: () => void
  onSelecionarUF: (uf: string | null) => void
  onSelecionarMunicipio: (codigo: number) => void
}

const Painel = forwardRef<HTMLElement, Props>(function Painel(props, ref) {
  const { ufSelecionada, municipioSelecionado, indice, expandido, onAlternar } = props
  const estado = ESTADOS.find((e) => e.sigla === ufSelecionada)
  const municipio = municipioSelecionado ? indice?.porCodigo.get(municipioSelecionado) : undefined

  return (
    <aside ref={ref} className={`painel${expandido ? ' is-expandido' : ''}`} aria-live="polite">
      <button
        className="painel__alca"
        onClick={onAlternar}
        aria-expanded={expandido}
        aria-label={expandido ? 'Recolher painel' : 'Expandir painel'}
      >
        <span />
      </button>
      <div className="painel__corpo">
        {estado && municipio ? (
          <NivelCidade {...props} estado={estado} municipio={municipio} />
        ) : estado && municipioSelecionado ? (
          <p className="painel__texto">Carregando cidade…</p>
        ) : estado ? (
          <NivelEstado {...props} estado={estado} />
        ) : (
          <NivelBrasil {...props} />
        )}
      </div>
    </aside>
  )
})

export default Painel

function NivelBrasil({ grupos, onSelecionarUF }: Props) {
  return (
    <>
      <p className="painel__sobretitulo">Mapa de grupos</p>
      <h1 className="painel__titulo">Encontre grupos de compra e venda da sua cidade</h1>
      <p className="painel__texto">Toque no seu estado no mapa ou escolha abaixo. Depois, toque na sua cidade.</p>
      <dl className="numeros">
        <div>
          <dt>Cidades</dt>
          <dd>{formatarNumero(TOTAL_MUNICIPIOS)}</dd>
        </div>
        <div>
          <dt>Com grupos</dt>
          <dd>{formatarNumero(grupos.porMunicipio.size)}</dd>
        </div>
        <div>
          <dt>Grupos</dt>
          <dd>{formatarNumero(grupos.total)}</dd>
        </div>
      </dl>
      <Compartilhar texto={mensagem('brasil', {})} link={urlBrasil()} rotulo="Compartilhar o mapa" />
      <nav aria-label="Estados por região" className="regioes">
        {REGIOES.map((reg) => (
          <section key={reg} className="regiao">
            <h2>{reg}</h2>
            <div className="chips">
              {ESTADOS.filter((e) => e.regiao === reg).map((e) => (
                <button key={e.sigla} className="chip" onClick={() => onSelecionarUF(e.sigla)} title={e.nome}>
                  {e.sigla}
                  {grupos.porUF.has(e.sigla) && <span className="chip__ponto" aria-label="tem grupos" />}
                </button>
              ))}
            </div>
          </section>
        ))}
      </nav>
    </>
  )
}

function NivelEstado({ estado, grupos, indice, onSelecionarUF, onSelecionarMunicipio }: Props & { estado: Estado }) {
  const r = grupos.porUF.get(estado.sigla)
  const cidadesComGrupos = [...grupos.porMunicipio.entries()]
    .filter(([, lista]) => lista[0].uf === estado.sigla)
    .map(([codigo, lista]) => ({ m: indice?.porCodigo.get(codigo), total: lista.length }))
    .filter((x): x is { m: Municipio; total: number } => !!x.m)
    .sort((a, b) => b.total - a.total || a.m.nome.localeCompare(b.m.nome, 'pt-BR'))

  return (
    <>
      <Voltar rotulo="Brasil" onClick={() => onSelecionarUF(null)} />
      <p className="painel__sobretitulo">{estado.regiao}</p>
      <h1 className="painel__titulo">
        {estado.nome} <span className="sigla sigla--grande">{estado.sigla}</span>
      </h1>
      <p className="painel__texto">Toque na sua cidade no mapa ou use a busca.</p>
      <Compartilhar
        texto={mensagem('estado', { uf: estado.sigla, nomeUF: estado.nome })}
        link={urlEstado(estado.sigla)}
        rotulo={`Compartilhar ${prepEstado(estado.sigla) === 'na' ? 'a' : prepEstado(estado.sigla) === 'no' ? 'o' : ''} ${estado.nome}`.replace('  ', ' ')}
      />
      <dl className="numeros">
        <div>
          <dt>Cidades</dt>
          <dd>{formatarNumero(estado.municipios)}</dd>
        </div>
        <div>
          <dt>Com grupos</dt>
          <dd>{formatarNumero(r?.municipios ?? 0)}</dd>
        </div>
        <div>
          <dt>Grupos</dt>
          <dd>{formatarNumero(r?.grupos ?? 0)}</dd>
        </div>
      </dl>
      {cidadesComGrupos.length > 0 ? (
        <section>
          <h2 className="painel__subtitulo">Cidades com grupos</h2>
          <ul className="lista-cidades">
            {cidadesComGrupos.map(({ m, total }) => (
              <li key={m.codigo}>
                <button onClick={() => onSelecionarMunicipio(m.codigo)}>
                  <span>{m.nome}</span>
                  <span className="contador">
                    {total} {total === 1 ? 'grupo' : 'grupos'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div className="vazio">
          <p>
            <strong>Ainda não há grupos cadastrados em {estado.nome}.</strong>
          </p>
          <p>Toque na sua cidade no mapa para pedir ou indicar um grupo.</p>
        </div>
      )}
    </>
  )
}

function NivelCidade({ estado, municipio, grupos, onSelecionarUF }: Props & { estado: Estado; municipio: Municipio }) {
  const lista = grupos.porMunicipio.get(municipio.codigo) ?? []
  const ativas = sugestoesAtivas()
  const [sugestao, setSugestao] = useState<TipoSugestao | null>(null)
  return (
    <>
      <Voltar rotulo={estado.nome} onClick={() => onSelecionarUF(estado.sigla)} />
      <p className="painel__sobretitulo">{municipio.capital ? `Capital · ${estado.nome}` : estado.nome}</p>
      <h1 className="painel__titulo">
        {municipio.nome} <span className="sigla sigla--grande">{municipio.uf}</span>
      </h1>
      <p className="painel__texto">
        {lista.length === 0
          ? 'Nenhum grupo cadastrado ainda.'
          : `${lista.length} ${lista.length === 1 ? 'grupo de compra e venda' : 'grupos de compra e venda'}`}
      </p>
      {lista.length > 0 && (
        <Compartilhar
          texto={mensagem('cidade', { municipio, grupos: lista.length })}
          link={urlCidade(municipio)}
          rotulo={`Compartilhar os grupos de ${municipio.nome}`}
        />
      )}

      {lista.length > 0 ? (
        <ul className="grupos">
          {lista.map((g) => (
            <CardGrupo key={g.id} grupo={g} />
          ))}
        </ul>
      ) : (
        <div className="vazio vazio--campanha">
          <div className="vazio__icone" aria-hidden="true">
            📍
          </div>
          <p>
            <strong>Ajude {municipio.nome} a entrar no mapa!</strong>
          </p>
          <p>
            {ativas
              ? 'Ainda não temos grupos daqui. Peça um grupo ou indique um que você conhece, e chame seus vizinhos para pedir também.'
              : 'Ainda não temos grupos daqui. Chame seus vizinhos para ajudar a colocar a cidade no mapa.'}
          </p>
        </div>
      )}

      {ativas ? (
        <div className="acoes-sugestao">
          {lista.length === 0 && (
            <button className="botao botao--largo" onClick={() => setSugestao('pedido')}>
              Quero um grupo em {municipio.nome}
            </button>
          )}
          <button className="botao-sugerir" onClick={() => setSugestao('indicacao')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {lista.length === 0 ? 'Conheço um grupo daqui' : `Indicar outro grupo de ${municipio.nome}`}
          </button>
        </div>
      ) : (
        import.meta.env.DEV && (
          <p className="aviso-dev">Dev: configure o formulário em src/config.ts para mostrar as sugestões.</p>
        )
      )}
      {lista.length === 0 && (
        <Compartilhar
          texto={mensagem('cidade', { municipio, grupos: 0 })}
          link={urlCidade(municipio)}
          rotulo="Chamar vizinhos no WhatsApp"
          variante="destaque"
        />
      )}
      {lista.length > 0 && (
        <p className="nota">Os grupos são administrados por seus próprios membros, não por este site. Negocie com cuidado.</p>
      )}
      {ativas && sugestao && (
        <Sugestao
          key={`${municipio.codigo}-${sugestao}`}
          municipio={municipio}
          tipoInicial={sugestao}
          aberto
          onFechar={() => setSugestao(null)}
        />
      )}
    </>
  )
}

function CardGrupo({ grupo }: { grupo: Grupo }) {
  const data = new Date(`${grupo.cadastradoEm}T12:00:00`)
  return (
    <li className="grupo">
      <div className="grupo__topo">
        <span className="grupo__icone" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z" />
          </svg>
        </span>
        <div>
          <h3 className="grupo__nome">{grupo.nome}</h3>
          <p className="grupo__meta">
            {NOMES_CATEGORIA[grupo.categoria] ?? 'Compra e venda'}
            {!Number.isNaN(data.getTime()) && <> · desde {data.toLocaleDateString('pt-BR')}</>}
          </p>
        </div>
      </div>
      {grupo.descricao && <p className="grupo__descricao">{grupo.descricao}</p>}
      <a className="botao-entrar" href={grupo.link} target="_blank" rel="noopener noreferrer nofollow">
        Entrar no grupo
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 17 17 7M9 7h8v8" />
        </svg>
      </a>
    </li>
  )
}

function Voltar({ rotulo, onClick }: { rotulo: string; onClick: () => void }) {
  return (
    <button className="voltar" onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      {rotulo}
    </button>
  )
}
