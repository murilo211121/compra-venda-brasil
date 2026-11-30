import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { sugestoesAtivas, type TipoSugestao } from '../config'
import { ESTADOS } from '../data/estados'
import { compartilhar, mensagem, prepEstado, urlBrasil, urlCidade, urlEstado } from '../lib/compartilhar'
import { NOMES_CATEGORIA, type IndiceGrupos } from '../lib/grupos'
import type { IndiceMunicipios } from '../lib/municipios'
import { formatarNumero } from '../lib/texto'
import type { Estado, Grupo, Municipio } from '../types'
import Compartilhar from './Compartilhar'
import Sugestao from './Sugestao'

const REGIOES = ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul'] as const
const TOTAL_MUNICIPIOS = ESTADOS.reduce((s, e) => s + e.municipios, 0)
const ESTADOS_POR_REGIAO = REGIOES.flatMap((r) => ESTADOS.filter((e) => e.regiao === r))

export type AlturaPainel = 'espiada' | 'meio' | 'cheio'

interface Props {
  ufSelecionada: string | null
  municipioSelecionado: number | null
  grupos: IndiceGrupos
  indice: IndiceMunicipios | null
  localizando: boolean
  /** Muda de valor quando o usuário mexe no mapa: o painel recolhe */
  sinalRecolher: number
  /** Altura ocupada pelo painel no celular (para o mapa enquadrar acima dele) */
  alturaRef: React.MutableRefObject<number>
  onSelecionarUF: (uf: string | null) => void
  onSelecionarMunicipio: (codigo: number) => void
  onLocalizar: () => void
  onFocarBusca: () => void
}

interface Conteudo {
  chave: string
  trilha: { rotulo: string; acao?: () => void }[]
  sobretitulo: string
  titulo: ReactNode
  resumo: ReactNode
  acoes: ReactNode
  corpo: ReactNode
  alturaInicial: AlturaPainel
}

// ---------------------------------------------------------------------------

function useAlturaJanela() {
  const [h, setH] = useState(() => window.innerHeight)
  useEffect(() => {
    const f = () => setH(window.innerHeight)
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return h
}

function useCelular() {
  const consulta = '(max-width: 767px)'
  const [v, setV] = useState(() => window.matchMedia(consulta).matches)
  useEffect(() => {
    const m = window.matchMedia(consulta)
    const f = () => setV(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return v
}

export default function Painel(props: Props) {
  const { alturaRef, sinalRecolher } = props
  const celular = useCelular()
  const alturaJanela = useAlturaJanela()
  const [sugestao, setSugestao] = useState<{ municipio: Municipio; tipo: TipoSugestao; grupo?: Grupo } | null>(null)
  const c = montarConteudo(props, (municipio, tipo, grupo) => setSugestao({ municipio, tipo, grupo }))

  // ---------- Alturas do painel (celular) ----------
  const [altura, setAltura] = useState<AlturaPainel>(c.alturaInicial)
  const [chaveVista, setChaveVista] = useState(c.chave)
  if (chaveVista !== c.chave) {
    setChaveVista(c.chave)
    setAltura(c.alturaInicial)
  }
  const [sinalVisto, setSinalVisto] = useState(sinalRecolher)
  if (sinalVisto !== sinalRecolher) {
    setSinalVisto(sinalRecolher)
    if (altura !== 'espiada') setAltura('espiada')
  }

  const cabecaRef = useRef<HTMLDivElement>(null)
  const corpoRef = useRef<HTMLDivElement>(null)
  const [alturaCabeca, setAlturaCabeca] = useState(190)
  useLayoutEffect(() => {
    const el = cabecaRef.current
    if (!el) return
    const medir = () => setAlturaCabeca(Math.ceil(el.getBoundingClientRect().height))
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Nova vista: volta o conteúdo para o topo (o título nunca fica escondido)
  useLayoutEffect(() => {
    corpoRef.current?.scrollTo({ top: 0 })
  }, [c.chave])

  const topoLivre = 76
  const alturas: Record<AlturaPainel, number> = {
    espiada: Math.round(Math.min(alturaCabeca + 6, alturaJanela * 0.6)),
    meio: Math.round(Math.max(alturaCabeca + 120, alturaJanela * 0.56)),
    cheio: alturaJanela - topoLivre,
  }
  const [arrasto, setArrasto] = useState<number | null>(null)
  const inicio = useRef<{ y: number; h: number; t: number } | null>(null)
  const alturaAtual = arrasto ?? alturas[altura]

  useLayoutEffect(() => {
    alturaRef.current = celular ? alturas[altura] : 0
    document.documentElement.style.setProperty('--painel-altura', `${celular ? Math.min(alturas[altura], alturas.meio) : 0}px`)
  })

  const ordem: AlturaPainel[] = ['espiada', 'meio', 'cheio']
  function soltar(y: number) {
    const s = inicio.current
    inicio.current = null
    if (!s) return
    const dy = s.y - y
    const vel = dy / Math.max(1, Date.now() - s.t)
    let destino: AlturaPainel
    if (Math.abs(dy) < 6) destino = altura === 'espiada' ? 'meio' : 'espiada'
    else if (vel > 0.45) destino = ordem[Math.min(2, ordem.indexOf(altura) + 1)]
    else if (vel < -0.45) destino = ordem[Math.max(0, ordem.indexOf(altura) - 1)]
    else {
      const h = s.h + dy
      destino = ordem.reduce((a, b) => (Math.abs(alturas[b] - h) < Math.abs(alturas[a] - h) ? b : a))
    }
    setArrasto(null)
    setAltura(destino)
  }

  const eventosArrasto = celular
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          if ((e.target as HTMLElement).closest('button, a, input')) return
          inicio.current = { y: e.clientY, h: alturaAtual, t: Date.now() }
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        },
        onPointerMove: (e: React.PointerEvent) => {
          const s = inicio.current
          if (!s) return
          setArrasto(Math.max(alturas.espiada * 0.7, Math.min(alturas.cheio, s.h + (s.y - e.clientY))))
        },
        onPointerUp: (e: React.PointerEvent) => soltar(e.clientY),
        onPointerCancel: () => {
          inicio.current = null
          setArrasto(null)
        },
      }
    : {}

  return (
    <aside
      className={`painel painel--${altura}${arrasto !== null ? ' is-arrastando' : ''}`}
      style={celular ? { height: `${alturaAtual}px` } : undefined}
      aria-label="Informações do local"
    >
      <div ref={cabecaRef} className="painel__cabeca">
        <div className="painel__arrasto" {...eventosArrasto}>
          {celular && (
            <button
              className="painel__alca"
              onClick={() => setAltura(altura === 'espiada' ? 'meio' : 'espiada')}
              aria-label={altura === 'espiada' ? 'Mostrar mais' : 'Mostrar menos'}
              aria-expanded={altura !== 'espiada'}
            >
              <span />
            </button>
          )}
          {c.trilha.length > 0 && (
            <nav className="trilha" aria-label="Você está em">
              {c.trilha.map((t, i) => (
                <span key={i} className="trilha__item">
                  {i > 0 && (
                    <span className="trilha__sep" aria-hidden="true">
                      ›
                    </span>
                  )}
                  {t.acao ? <button onClick={t.acao}>{t.rotulo}</button> : <span aria-current="page">{t.rotulo}</span>}
                </span>
              ))}
            </nav>
          )}
          {c.sobretitulo && <p className="painel__sobretitulo">{c.sobretitulo}</p>}
          <h1 className="painel__titulo">{c.titulo}</h1>
          <div className="painel__resumo">{c.resumo}</div>
        </div>
        <div className="painel__acoes">{c.acoes}</div>
      </div>
      <div ref={corpoRef} className="painel__corpo" aria-live="polite">
        {c.corpo}
      </div>
      {sugestao && (
        <Sugestao
          key={`${sugestao.municipio.codigo}-${sugestao.tipo}-${sugestao.grupo?.id ?? ''}`}
          municipio={sugestao.municipio}
          tipoInicial={sugestao.tipo}
          grupo={sugestao.grupo}
          aberto
          onFechar={() => setSugestao(null)}
        />
      )}
    </aside>
  )
}

// ---------------------------------------------------------------------------

type AbrirSugestao = (m: Municipio, t: TipoSugestao, g?: Grupo) => void

function montarConteudo(p: Props, abrirSugestao: AbrirSugestao): Conteudo {
  const estado = ESTADOS.find((e) => e.sigla === p.ufSelecionada)
  const municipio = p.municipioSelecionado ? p.indice?.porCodigo.get(p.municipioSelecionado) : undefined
  if (estado && municipio) return conteudoCidade(p, estado, municipio, abrirSugestao)
  if (estado && p.municipioSelecionado) {
    // Link direto para uma cidade: a lista de cidades ainda está chegando
    return {
      chave: `m:${p.municipioSelecionado}`,
      trilha: [{ rotulo: 'Brasil', acao: () => p.onSelecionarUF(null) }, { rotulo: estado.nome, acao: () => p.onSelecionarUF(estado.sigla) }],
      sobretitulo: '',
      titulo: <span className="esqueleto esqueleto--titulo" aria-label="Carregando cidade" />,
      resumo: <span className="esqueleto esqueleto--linha" />,
      acoes: <div className="acoes-linha"><span className="esqueleto esqueleto--botao" /></div>,
      corpo: null,
      alturaInicial: 'espiada',
    }
  }
  if (estado) return conteudoEstado(p, estado)
  return conteudoBrasil(p)
}

function BotaoLocalizar({ p, compacto }: { p: Props; compacto?: boolean }) {
  return (
    <button
      className={`acao ${compacto ? 'acao--secundaria' : 'acao--principal'}`}
      onClick={p.onLocalizar}
      disabled={p.localizando || !p.indice}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </svg>
      {p.localizando ? 'Procurando…' : compacto ? 'Perto de mim' : 'Achar minha cidade'}
    </button>
  )
}

function BotaoCompartilharIcone({ texto, rotulo }: { texto: string; rotulo: string }) {
  return (
    <button className="acao acao--whats" onClick={() => void compartilhar(texto)} aria-label={rotulo} title={rotulo}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 15V3M7 8l5-5 5 5" />
      </svg>
    </button>
  )
}

function conteudoBrasil(p: Props): Conteudo {
  const { grupos } = p
  return {
    chave: 'br',
    trilha: [],
    sobretitulo: 'Compra & Venda Brasil',
    titulo: 'Grupos de compra e venda da sua cidade',
    resumo: (
      <span>
        {grupos.total > 0
          ? `${formatarNumero(grupos.total)} ${grupos.total === 1 ? 'grupo' : 'grupos'} em ${formatarNumero(grupos.porMunicipio.size)} ${grupos.porMunicipio.size === 1 ? 'cidade' : 'cidades'}`
          : `${formatarNumero(TOTAL_MUNICIPIOS)} cidades no mapa`}{' '}
        · ache a sua e divulgue de graça
      </span>
    ),
    acoes: (
      <>
        <div className="acoes-linha">
          <BotaoLocalizar p={p} />
          <BotaoCompartilharIcone texto={mensagem('brasil', {})} rotulo="Compartilhar o mapa" />
        </div>
        <div className="estados-rolagem" aria-label="Escolha um estado">
          {ESTADOS_POR_REGIAO.map((e) => (
            <button key={e.sigla} className="chip" onClick={() => p.onSelecionarUF(e.sigla)} title={e.nome}>
              {e.sigla}
              {grupos.porUF.has(e.sigla) && <span className="chip__ponto" aria-label="tem grupos" />}
            </button>
          ))}
        </div>
      </>
    ),
    corpo: (
      <>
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
        <nav aria-label="Estados por região" className="regioes">
          {REGIOES.map((reg) => (
            <section key={reg} className="regiao">
              <h2>{reg}</h2>
              <div className="chips">
                {ESTADOS.filter((e) => e.regiao === reg).map((e) => (
                  <button key={e.sigla} className="chip chip--nome" onClick={() => p.onSelecionarUF(e.sigla)}>
                    <b>{e.sigla}</b>
                    <span>{e.nome}</span>
                    {grupos.porUF.has(e.sigla) && <span className="chip__ponto" aria-label="tem grupos" />}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </nav>
        <Compartilhar texto={mensagem('brasil', {})} link={urlBrasil()} rotulo="Compartilhar o mapa" />
      </>
    ),
    alturaInicial: 'espiada',
  }
}

function conteudoEstado(p: Props, estado: Estado): Conteudo {
  const r = p.grupos.porUF.get(estado.sigla)
  const prep = prepEstado(estado.sigla)
  const cidades = [...p.grupos.porMunicipio.entries()]
    .filter(([, lista]) => lista[0].uf === estado.sigla)
    .map(([codigo, lista]) => ({ m: p.indice?.porCodigo.get(codigo), total: lista.length }))
    .filter((x): x is { m: Municipio; total: number } => !!x.m)
    .sort((a, b) => b.total - a.total || a.m.nome.localeCompare(b.m.nome, 'pt-BR'))
  const artigo = prep === 'na' ? 'a ' : prep === 'no' ? 'o ' : ''
  const textoCompartilhar = mensagem('estado', { uf: estado.sigla, nomeUF: estado.nome })
  return {
    chave: `uf:${estado.sigla}`,
    trilha: [{ rotulo: 'Brasil', acao: () => p.onSelecionarUF(null) }, { rotulo: estado.nome }],
    sobretitulo: `Região ${estado.regiao}`,
    titulo: (
      <>
        {estado.nome} <span className="sigla sigla--grande">{estado.sigla}</span>
      </>
    ),
    resumo: (
      <span>
        {formatarNumero(estado.municipios)} cidades
        {r ? ` · ${r.municipios} com grupos · ${r.grupos} ${r.grupos === 1 ? 'grupo' : 'grupos'}` : ' · toque na sua no mapa'}
      </span>
    ),
    acoes: (
      <div className="acoes-linha">
        <button className="acao acao--principal" onClick={p.onFocarBusca}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          Buscar cidade
        </button>
        <BotaoLocalizar p={p} compacto />
        <BotaoCompartilharIcone texto={textoCompartilhar} rotulo={`Compartilhar ${artigo}${estado.nome}`} />
      </div>
    ),
    corpo: (
      <>
        {cidades.length > 0 ? (
          <section>
            <h2 className="painel__subtitulo">Cidades com grupos</h2>
            <ul className="lista-cidades">
              {cidades.map(({ m, total }) => (
                <li key={m.codigo}>
                  <button onClick={() => p.onSelecionarMunicipio(m.codigo)}>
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
          <div className="vazio vazio--campanha">
            <p>
              <strong>
                Ainda não há grupos {prep} {estado.nome}.
              </strong>
            </p>
            <p>Toque na sua cidade no mapa para pedir ou indicar um grupo, e espalhe para os vizinhos.</p>
          </div>
        )}
        <Compartilhar texto={textoCompartilhar} link={urlEstado(estado.sigla)} rotulo={`Compartilhar ${artigo}${estado.nome}`} />
      </>
    ),
    alturaInicial: 'espiada',
  }
}

function conteudoCidade(
  p: Props,
  estado: Estado,
  municipio: Municipio,
  abrirSugestao: AbrirSugestao,
): Conteudo {
  const lista = p.grupos.porMunicipio.get(municipio.codigo) ?? []
  const ativas = sugestoesAtivas()
  const textoCompartilhar = mensagem('cidade', { municipio, grupos: lista.length })
  return {
    chave: `m:${municipio.codigo}`,
    trilha: [
      { rotulo: 'Brasil', acao: () => p.onSelecionarUF(null) },
      { rotulo: estado.nome, acao: () => p.onSelecionarUF(estado.sigla) },
      { rotulo: municipio.nome },
    ],
    sobretitulo: municipio.capital ? 'Capital' : '',
    titulo: (
      <>
        {municipio.nome} <span className="sigla sigla--grande">{municipio.uf}</span>
      </>
    ),
    resumo:
      lista.length > 0 ? (
        <span className="selo selo--ok">
          {lista.length} {lista.length === 1 ? 'grupo de compra e venda' : 'grupos de compra e venda'}
        </span>
      ) : (
        <span className="selo selo--vazio">Nenhum grupo ainda</span>
      ),
    acoes: (
      <div className="acoes-linha">
        {ativas && lista.length === 0 && (
          <button className="acao acao--principal" onClick={() => abrirSugestao(municipio, 'pedido')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 13v-2l12-5v12L4 13zM16 9h2a2 2 0 0 1 0 4h-2M7 14l1 5h3l-1-4" />
            </svg>
            Pedir grupo
          </button>
        )}
        {ativas && (
          <button
            className={`acao ${lista.length === 0 ? 'acao--secundaria' : 'acao--principal'}`}
            onClick={() => abrirSugestao(municipio, 'indicacao')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {lista.length === 0 ? 'Indicar' : 'Indicar outro grupo'}
          </button>
        )}
        <BotaoCompartilharIcone texto={textoCompartilhar} rotulo={`Compartilhar ${municipio.nome}`} />
      </div>
    ),
    corpo: (
      <>
        {lista.length > 0 ? (
          <>
            <ul className="grupos">
              {lista.map((g) => (
                <CardGrupo key={g.id} grupo={g} onDenunciar={ativas ? () => abrirSugestao(municipio, 'denuncia', g) : undefined} />
              ))}
            </ul>
            <Compartilhar texto={textoCompartilhar} link={urlCidade(municipio)} rotulo={`Compartilhar os grupos de ${municipio.nome}`} />
            <p className="nota">
              Grupos indicados pela comunidade e administrados pelos próprios membros, não por este site. Negocie com cuidado e use
              “Denunciar” se algo estiver errado.
            </p>
          </>
        ) : (
          <>
            <div className="vazio vazio--campanha">
              <p>
                <strong>Ajude {municipio.nome} a entrar no mapa!</strong>
              </p>
              <ol className="passos-campanha">
                {ativas && <li>Peça um grupo ou indique um que você conhece.</li>}
                <li>Chame seus vizinhos para pedirem também.</li>
                <li>Quanto mais pedidos, mais rápido a cidade ganha grupos.</li>
              </ol>
            </div>
            <Compartilhar texto={textoCompartilhar} link={urlCidade(municipio)} rotulo="Chamar vizinhos no WhatsApp" variante="destaque" />
            {!ativas && import.meta.env.DEV && (
              <p className="aviso-dev">Dev: configure o formulário em src/config.ts para mostrar as sugestões.</p>
            )}
          </>
        )}
      </>
    ),
    alturaInicial: lista.length > 0 ? 'meio' : 'espiada',
  }
}

function CardGrupo({ grupo, onDenunciar }: { grupo: Grupo; onDenunciar?: () => void }) {
  const data = new Date(`${grupo.cadastradoEm}T12:00:00`)
  return (
    <li className="grupo">
      <span className="grupo__icone" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z" />
        </svg>
      </span>
      <div className="grupo__info">
        <h3 className="grupo__nome">{grupo.nome}</h3>
        <p className="grupo__meta">
          {NOMES_CATEGORIA[grupo.categoria] ?? 'Compra e venda'}
          {!Number.isNaN(data.getTime()) && <> · desde {data.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })}</>}
        </p>
        {grupo.descricao && <p className="grupo__descricao">{grupo.descricao}</p>}
        {onDenunciar && (
          <button className="grupo__denunciar" onClick={onDenunciar}>
            Denunciar
          </button>
        )}
      </div>
      <a className="botao-entrar" href={grupo.link} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Entrar no grupo ${grupo.nome}`}>
        Entrar
      </a>
    </li>
  )
}
