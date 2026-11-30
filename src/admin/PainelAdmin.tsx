import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LINK_RESPOSTAS_SUGESTOES } from '../config'
import { CATEGORIAS, NOMES_CATEGORIA, normalizarLink } from '../lib/grupos'
import { carregarIndice, slugMunicipio, type IndiceMunicipios } from '../lib/municipios'
import { normalizar } from '../lib/texto'
import type { BaseGrupos, CategoriaGrupo, Grupo, LinkBloqueado, Municipio, StatusGrupo } from '../types'
import { Campo } from './Acesso'
import { apagarCofre, encerrarSessao, guardarToken } from './cofre'
import { lerGrupos, salvarGrupos, statusPublicacao, type StatusPublicacao } from './github'

type Tela = { tipo: 'inicio' } | { tipo: 'cidade'; codigo: number } | { tipo: 'todos'; filtro?: 'visitante' } | { tipo: 'bloqueados' }
type Edicao = { municipio: Municipio; grupo: Grupo | null }

const hoje = () => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const limpar = (t: string, max: number) => t.replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)

export default function PainelAdmin({ token, onSair }: { token: string; onSair: () => void }) {
  const [base, setBase] = useState<BaseGrupos | null>(null)
  const [sha, setSha] = useState('')
  const [erroCarga, setErroCarga] = useState('')
  const [indice, setIndice] = useState<IndiceMunicipios | null>(null)
  const [tela, setTela] = useState<Tela>({ tipo: 'inicio' })
  const [edicao, setEdicao] = useState<Edicao | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [publicacao, setPublicacao] = useState<StatusPublicacao>('desconhecido')
  const [menu, setMenu] = useState(false)
  const [trocarSenha, setTrocarSenha] = useState(false)

  const carregar = useCallback(async () => {
    setErroCarga('')
    try {
      const a = await lerGrupos(token)
      setBase(a.base)
      setSha(a.sha)
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Erro ao carregar os grupos.')
    }
  }, [token])

  useEffect(() => {
    void (async () => {
      await carregar()
    })()
    carregarIndice().then(setIndice).catch(() => setErroCarga('Não foi possível carregar a lista de cidades.'))
    statusPublicacao(token).then(setPublicacao)
  }, [carregar, token])

  // Depois de salvar, acompanha a publicação até o site atualizar
  const acompanhando = useRef<number | null>(null)
  const acompanharPublicacao = useCallback(() => {
    if (acompanhando.current) window.clearInterval(acompanhando.current)
    setPublicacao('publicando')
    let voltas = 0
    acompanhando.current = window.setInterval(async () => {
      voltas++
      const s = await statusPublicacao(token)
      // logo após salvar, o GitHub ainda mostra a publicação anterior: espera ~20 s antes de aceitar "no ar"
      if (s === 'publicando' || (s === 'no-ar' && voltas < 3)) return setPublicacao('publicando')
      setPublicacao(s)
      if (acompanhando.current) window.clearInterval(acompanhando.current)
    }, 10_000)
  }, [token])
  useEffect(() => () => void (acompanhando.current && window.clearInterval(acompanhando.current)), [])

  const grupos = useMemo(() => base?.grupos ?? [], [base])
  const porMunicipio = useMemo(() => {
    const m = new Map<number, Grupo[]>()
    for (const g of grupos) m.set(g.municipioIbge, [...(m.get(g.municipioIbge) ?? []), g])
    return m
  }, [grupos])

  async function gravar(nova: BaseGrupos, mensagem: string, textoOk: string) {
    if (!base) return false
    setSalvando(true)
    setAviso(null)
    try {
      const novaBase = { ...nova, atualizadoEm: hoje() }
      const novoSha = await salvarGrupos(token, novaBase, sha, mensagem)
      setBase(novaBase)
      setSha(novoSha)
      setAviso({ tipo: 'ok', texto: `${textoOk} O site atualiza em 1 a 2 minutos.` })
      acompanharPublicacao()
      return true
    } catch (e) {
      setAviso({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Erro ao salvar.' })
      if (e && typeof e === 'object' && 'status' in e && (e.status === 409 || e.status === 422)) await carregar()
      return false
    } finally {
      setSalvando(false)
    }
  }

  async function salvarGrupo(municipio: Municipio, original: Grupo | null, dados: DadosGrupo) {
    if (!base) return false
    const link = normalizarLink(dados.link)!
    let lista: Grupo[]
    let msg: string
    if (original) {
      lista = base.grupos.map((g) =>
        g.id === original.id
          ? { ...g, nome: dados.nome, link, categoria: dados.categoria, status: dados.status, ...(dados.descricao ? { descricao: dados.descricao } : { descricao: undefined }) }
          : g,
      )
      msg = `Edita grupo "${dados.nome}" (${municipio.nome}-${municipio.uf})`
    } else {
      const prefixo = `${municipio.uf.toLowerCase()}-${slugMunicipio(municipio.nome)}-`
      let n = base.grupos.filter((g) => g.id.startsWith(prefixo)).length + 1
      while (base.grupos.some((g) => g.id === `${prefixo}${String(n).padStart(3, '0')}`)) n++
      const novo: Grupo = {
        id: `${prefixo}${String(n).padStart(3, '0')}`,
        nome: dados.nome,
        municipioIbge: municipio.codigo,
        municipio: municipio.nome,
        uf: municipio.uf,
        categoria: dados.categoria,
        link,
        ...(dados.descricao ? { descricao: dados.descricao } : {}),
        cadastradoEm: hoje(),
        status: dados.status,
        origem: 'admin',
      }
      lista = [...base.grupos, novo]
      msg = `Adiciona grupo "${dados.nome}" (${municipio.nome}-${municipio.uf})`
    }
    lista = lista.map((g) => JSON.parse(JSON.stringify(g)) as Grupo) // remove campos undefined
    lista.sort((a, b) => a.uf.localeCompare(b.uf) || a.municipio.localeCompare(b.municipio, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'))
    // Cadastrar manualmente um link bloqueado = desbloquear
    const bloqueados = (base.bloqueados ?? []).filter((b) => b.link !== link)
    return gravar({ ...base, grupos: lista, bloqueados }, msg, original ? 'Grupo atualizado.' : 'Grupo adicionado.')
  }

  async function excluir(g: Grupo) {
    if (!base) return
    // O link vai para a lista de bloqueados: ninguém consegue publicá-lo de novo pelo site
    const bloqueados = [
      ...(base.bloqueados ?? []).filter((b) => b.link !== g.link),
      { link: g.link, em: hoje(), nome: g.nome, municipio: g.municipio, uf: g.uf },
    ]
    await gravar(
      { ...base, grupos: base.grupos.filter((x) => x.id !== g.id), bloqueados },
      `Exclui e bloqueia grupo "${g.nome}" (${g.municipio}-${g.uf})`,
      'Grupo excluído e bloqueado (não volta mesmo se indicarem de novo).',
    )
  }

  async function desbloquear(link: string) {
    if (!base) return
    await gravar(
      { ...base, bloqueados: (base.bloqueados ?? []).filter((b) => b.link !== link) },
      'Desbloqueia link de grupo',
      'Link desbloqueado: ele pode ser indicado de novo.',
    )
  }

  async function alternarStatus(g: Grupo) {
    if (!base) return
    const status: StatusGrupo = g.status === 'ativo' ? 'inativo' : 'ativo'
    await gravar(
      { ...base, grupos: base.grupos.map((x) => (x.id === g.id ? { ...x, status } : x)) },
      `${status === 'ativo' ? 'Ativa' : 'Desativa'} grupo "${g.nome}" (${g.municipio}-${g.uf})`,
      status === 'ativo' ? 'Grupo ativado.' : 'Grupo desativado (some do site, mas continua salvo aqui).',
    )
  }

  const sair = () => {
    encerrarSessao()
    onSair()
  }

  const municipioAtual = tela.tipo === 'cidade' ? indice?.porCodigo.get(tela.codigo) : undefined

  return (
    <div className="adm">
      <header className="adm-topo">
        <button className="adm-marca" onClick={() => setTela({ tipo: 'inicio' })}>
          <img src="./favicon.svg" alt="" width={30} height={30} />
          <span>Painel admin</span>
        </button>
        <SeloPublicacao status={publicacao} />
        <div className="adm-menu">
          <button className="adm-icone" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
            ☰
          </button>
          {menu && (
            <div className="adm-menu__lista" role="menu" onClick={() => setMenu(false)}>
              <a href="./" target="_blank" rel="noopener" role="menuitem">Ver site</a>
              <a href={LINK_RESPOSTAS_SUGESTOES} target="_blank" rel="noopener noreferrer" role="menuitem">Sugestões recebidas</a>
              <button role="menuitem" onClick={() => setTrocarSenha(true)}>Trocar usuário e senha</button>
              <button role="menuitem" onClick={sair}>Sair</button>
              <button
                role="menuitem"
                className="perigo"
                onClick={() => {
                  if (window.confirm('Remover o acesso deste aparelho? Para entrar de novo será preciso colar a chave do GitHub.')) {
                    apagarCofre()
                    onSair()
                  }
                }}
              >
                Esquecer este aparelho
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="adm-conteudo">
        {aviso && (
          <div className={`adm-aviso adm-aviso--${aviso.tipo}`} role={aviso.tipo === 'erro' ? 'alert' : 'status'}>
            <span>{aviso.texto}</span>
            <button aria-label="Fechar aviso" onClick={() => setAviso(null)}>×</button>
          </div>
        )}
        {erroCarga && (
          <div className="adm-aviso adm-aviso--erro" role="alert">
            <span>{erroCarga}</span>
            <button onClick={() => void carregar()}>Tentar de novo</button>
          </div>
        )}

        <BuscaCidade indice={indice} onEscolher={(m) => setTela({ tipo: 'cidade', codigo: m.codigo })} />

        {!base || !indice ? (
          !erroCarga && <p className="adm-carregando"><span className="spinner spinner--mini" /> Carregando grupos…</p>
        ) : tela.tipo === 'cidade' && municipioAtual ? (
          <TelaCidade
            municipio={municipioAtual}
            grupos={porMunicipio.get(municipioAtual.codigo) ?? []}
            salvando={salvando}
            onVoltar={() => setTela({ tipo: 'inicio' })}
            onAdicionar={() => setEdicao({ municipio: municipioAtual, grupo: null })}
            onEditar={(g) => setEdicao({ municipio: municipioAtual, grupo: g })}
            onExcluir={excluir}
            onAlternar={alternarStatus}
          />
        ) : tela.tipo === 'todos' ? (
          <TelaTodos
            grupos={grupos}
            filtroInicial={tela.filtro}
            onVoltar={() => setTela({ tipo: 'inicio' })}
            onAbrir={(codigo) => setTela({ tipo: 'cidade', codigo })}
          />
        ) : tela.tipo === 'bloqueados' ? (
          <TelaBloqueados
            bloqueados={base.bloqueados ?? []}
            salvando={salvando}
            onVoltar={() => setTela({ tipo: 'inicio' })}
            onDesbloquear={desbloquear}
          />
        ) : (
          <TelaInicio
            grupos={grupos}
            porMunicipio={porMunicipio}
            indice={indice}
            bloqueados={base.bloqueados?.length ?? 0}
            sincronizadoAte={base.sincronizadoAte}
            onAbrir={(codigo) => setTela({ tipo: 'cidade', codigo })}
            onTodos={(filtro) => setTela({ tipo: 'todos', filtro })}
            onBloqueados={() => setTela({ tipo: 'bloqueados' })}
          />
        )}
      </main>

      {edicao && base && (
        <EditorGrupo
          edicao={edicao}
          todos={base.grupos}
          salvando={salvando}
          onFechar={() => setEdicao(null)}
          onSalvar={async (dados) => {
            if (await salvarGrupo(edicao.municipio, edicao.grupo, dados)) setEdicao(null)
          }}
        />
      )}
      {trocarSenha && <TrocarSenha token={token} onFechar={() => setTrocarSenha(false)} onOk={() => setAviso({ tipo: 'ok', texto: 'Usuário e senha atualizados neste aparelho.' })} />}
    </div>
  )
}

// ---------------------------------------------------------------------------

function SeloPublicacao({ status }: { status: StatusPublicacao }) {
  if (status === 'desconhecido') return <span className="adm-selo" />
  const texto = { publicando: 'Publicando…', 'no-ar': 'Site atualizado', falhou: 'Falha ao publicar' }[status]
  return <span className={`adm-selo adm-selo--${status}`}>{texto}</span>
}

function BuscaCidade({ indice, onEscolher }: { indice: IndiceMunicipios | null; onEscolher: (m: Municipio) => void }) {
  const [termo, setTermo] = useState('')
  const resultados = useMemo(() => {
    const t = normalizar(termo)
    if (!indice || t.length < 2) return []
    const comUF = /^(.*?)[\s,-]+([a-z]{2})$/.exec(t)
    const uf = comUF ? comUF[2].toUpperCase() : null
    const nome = comUF && indice.lista.some((m) => m.uf === uf) ? comUF[1].trim() : t
    const ufFiltro = nome === t ? null : uf
    return indice.lista
      .filter((m) => (!ufFiltro || m.uf === ufFiltro) && m.busca.includes(nome))
      .map((m) => ({ m, p: (m.busca === nome ? 0 : m.busca.startsWith(nome) ? 1 : 2) - (m.capital ? 0.5 : 0) }))
      .sort((a, b) => a.p - b.p || a.m.nome.localeCompare(b.m.nome, 'pt-BR'))
      .slice(0, 8)
      .map((x) => x.m)
  }, [termo, indice])

  return (
    <div className="adm-busca">
      <input
        type="search"
        className="busca__campo"
        placeholder="Pesquisar cidade (ex.: Toledo PR)"
        aria-label="Pesquisar cidade"
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        enterKeyHint="search"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && resultados[0]) {
            onEscolher(resultados[0])
            setTermo('')
          }
        }}
      />
      {resultados.length > 0 && (
        <ul className="adm-busca__lista">
          {resultados.map((m) => (
            <li key={m.codigo}>
              <button
                onClick={() => {
                  onEscolher(m)
                  setTermo('')
                }}
              >
                <span className="sigla sigla--cidade">{m.uf}</span> {m.nome}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function TelaInicio({
  grupos, porMunicipio, indice, bloqueados, sincronizadoAte, onAbrir, onTodos, onBloqueados,
}: {
  grupos: Grupo[]
  porMunicipio: Map<number, Grupo[]>
  indice: IndiceMunicipios
  bloqueados: number
  sincronizadoAte?: string
  onAbrir: (codigo: number) => void
  onTodos: (filtro?: 'visitante') => void
  onBloqueados: () => void
}) {
  const ativos = grupos.filter((g) => g.status === 'ativo').length
  const deVisitantes = grupos.filter((g) => g.origem === 'visitante')
  const recentes = [...deVisitantes].sort((a, b) => b.cadastradoEm.localeCompare(a.cadastradoEm) || b.id.localeCompare(a.id)).slice(0, 6)
  const cidades = [...porMunicipio.entries()]
    .map(([codigo, lista]) => ({ m: indice.porCodigo.get(codigo), lista }))
    .filter((x): x is { m: Municipio; lista: Grupo[] } => !!x.m)
    .sort((a, b) => b.lista.length - a.lista.length || a.m.nome.localeCompare(b.m.nome, 'pt-BR'))
  return (
    <>
      <dl className="numeros adm-numeros">
        <div><dt>Grupos</dt><dd>{grupos.length}</dd></div>
        <div><dt>Ativos</dt><dd>{ativos}</dd></div>
        <div><dt>De visitantes</dt><dd>{deVisitantes.length}</dd></div>
        <div><dt>Cidades</dt><dd>{cidades.length}</dd></div>
      </dl>
      <p className="adm-sinc">
        Indicações publicadas automaticamente a cada ~10 min.
        {sincronizadoAte && <> Última lida: {new Date(sincronizadoAte).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.</>}
        {bloqueados > 0 && (
          <>
            {' '}
            <button className="adm-link adm-link--inline" onClick={onBloqueados}>
              {bloqueados} link(s) bloqueado(s)
            </button>
          </>
        )}
      </p>

      {recentes.length > 0 && (
        <>
          <div className="adm-secao">
            <h2>Chegaram de visitantes</h2>
            <button className="adm-link" onClick={() => onTodos('visitante')}>Ver todos</button>
          </div>
          <ul className="adm-tabela adm-recentes">
            {recentes.map((g) => (
              <li key={g.id}>
                <button onClick={() => onAbrir(g.municipioIbge)}>
                  <strong>{g.nome}</strong>
                  <span>
                    {g.municipio} - {g.uf} · {new Date(`${g.cadastradoEm}T12:00:00`).toLocaleDateString('pt-BR')}
                    {g.verificado === false && ' · não verificado'}
                  </span>
                  <span className={`adm-status adm-status--${g.status}`}>{g.status}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="adm-secao">
        <h2>Cidades com grupos</h2>
        {grupos.length > 0 && <button className="adm-link" onClick={() => onTodos()}>Ver todos os grupos</button>}
      </div>
      {cidades.length === 0 ? (
        <div className="vazio">
          <p><strong>Nenhum grupo cadastrado ainda.</strong></p>
          <p>Pesquise uma cidade acima para adicionar o primeiro.</p>
        </div>
      ) : (
        <ul className="lista-cidades">
          {cidades.map(({ m, lista }) => {
            const inativos = lista.filter((g) => g.status !== 'ativo').length
            return (
              <li key={m.codigo}>
                <button onClick={() => onAbrir(m.codigo)}>
                  <span>{m.nome} <small className="adm-uf">{m.uf}</small></span>
                  <span className="contador">
                    {lista.length} {lista.length === 1 ? 'grupo' : 'grupos'}
                    {inativos > 0 && ` · ${inativos} inativo${inativos > 1 ? 's' : ''}`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

function TelaBloqueados({
  bloqueados, salvando, onVoltar, onDesbloquear,
}: {
  bloqueados: LinkBloqueado[]
  salvando: boolean
  onVoltar: () => void
  onDesbloquear: (link: string) => void
}) {
  return (
    <>
      <button className="voltar" onClick={onVoltar}>‹ Início</button>
      <h1 className="painel__titulo">Links bloqueados</h1>
      <p className="painel__texto">Grupos que você excluiu. Eles não voltam ao mapa mesmo que alguém indique de novo.</p>
      {bloqueados.length === 0 ? (
        <div className="vazio"><p>Nenhum link bloqueado.</p></div>
      ) : (
        <ul className="grupos adm-grupos">
          {[...bloqueados].reverse().map((b) => (
            <li key={b.link} className="grupo">
              <h3 className="grupo__nome">{b.nome ?? 'Grupo sem nome'}</h3>
              <p className="grupo__meta">
                {b.municipio ? `${b.municipio} - ${b.uf} · ` : ''}bloqueado em {new Date(`${b.em}T12:00:00`).toLocaleDateString('pt-BR')}
              </p>
              <span className="adm-link-grupo">{b.link.replace('https://', '')}</span>
              <div className="adm-acoes adm-acoes--uma">
                <button onClick={() => onDesbloquear(b.link)} disabled={salvando}>Desbloquear</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function TelaTodos({ grupos, filtroInicial, onVoltar, onAbrir }: { grupos: Grupo[]; filtroInicial?: 'visitante'; onVoltar: () => void; onAbrir: (codigo: number) => void }) {
  const [filtro, setFiltro] = useState('')
  const [status, setStatus] = useState<'todos' | StatusGrupo | 'visitante'>(filtroInicial ?? 'todos')
  const t = normalizar(filtro)
  const lista = grupos.filter(
    (g) =>
      (status === 'todos' || (status === 'visitante' ? g.origem === 'visitante' : g.status === status)) &&
      (!t || normalizar(`${g.nome} ${g.municipio} ${g.uf} ${g.link}`).includes(t)),
  )
  return (
    <>
      <button className="voltar" onClick={onVoltar}>‹ Início</button>
      <h1 className="painel__titulo">Todos os grupos</h1>
      <input className="adm-filtro" type="search" placeholder="Filtrar por nome, cidade ou link" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      <div className="chips adm-chips">
        {(['todos', 'ativo', 'inativo', 'visitante'] as const).map((s) => (
          <button key={s} className={`chip${status === s ? ' is-ativo' : ''}`} onClick={() => setStatus(s)}>
            {{ todos: 'Todos', ativo: 'Ativos', inativo: 'Inativos', visitante: 'De visitantes' }[s]}
          </button>
        ))}
      </div>
      <p className="painel__texto">{lista.length} grupo(s)</p>
      <ul className="adm-tabela">
        {lista.map((g) => (
          <li key={g.id}>
            <button onClick={() => onAbrir(g.municipioIbge)}>
              <strong>{g.nome}</strong>
              <span>{g.municipio} - {g.uf}</span>
              <span className={`adm-status adm-status--${g.status}`}>{g.status}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function TelaCidade({
  municipio, grupos, salvando, onVoltar, onAdicionar, onEditar, onExcluir, onAlternar,
}: {
  municipio: Municipio
  grupos: Grupo[]
  salvando: boolean
  onVoltar: () => void
  onAdicionar: () => void
  onEditar: (g: Grupo) => void
  onExcluir: (g: Grupo) => void
  onAlternar: (g: Grupo) => void
}) {
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const ordenados = [...grupos].sort((a, b) => (a.status === b.status ? a.nome.localeCompare(b.nome, 'pt-BR') : a.status === 'ativo' ? -1 : 1))
  return (
    <>
      <button className="voltar" onClick={onVoltar}>‹ Início</button>
      <p className="painel__sobretitulo">{municipio.uf} · IBGE {municipio.codigo}</p>
      <h1 className="painel__titulo">{municipio.nome}</h1>
      <p className="painel__texto">
        {grupos.length === 0 ? 'Nenhum grupo cadastrado.' : `${grupos.length} grupo(s) cadastrado(s).`}{' '}
        <a href={`./#/${municipio.uf.toLowerCase()}/${municipio.codigo}-${slugMunicipio(municipio.nome)}`} target="_blank" rel="noopener">
          Ver no site ↗
        </a>
      </p>
      <button className="botao botao--largo" onClick={onAdicionar} disabled={salvando}>+ Adicionar grupo</button>
      <ul className="grupos adm-grupos">
        {ordenados.map((g) => (
          <li key={g.id} className={`grupo${g.status !== 'ativo' ? ' grupo--inativo' : ''}`}>
            <div className="adm-grupo__topo">
              <h3 className="grupo__nome">{g.nome}</h3>
              <span className={`adm-status adm-status--${g.status}`}>{g.status === 'ativo' ? 'Ativo' : 'Inativo'}</span>
            </div>
            {(g.origem === 'visitante' || g.verificado === false) && (
              <p className="adm-selos">
                {g.origem === 'visitante' && <span className="adm-selo-mini">Enviado por visitante</span>}
                {g.verificado === false && <span className="adm-selo-mini adm-selo-mini--alerta">Convite não verificado</span>}
              </p>
            )}
            <p className="grupo__meta">
              {NOMES_CATEGORIA[g.categoria] ?? g.categoria} · cadastrado em {new Date(`${g.cadastradoEm}T12:00:00`).toLocaleDateString('pt-BR')}
            </p>
            {g.descricao && <p className="grupo__descricao">{g.descricao}</p>}
            <a className="adm-link-grupo" href={g.link} target="_blank" rel="noopener noreferrer">{g.link.replace('https://', '')}</a>
            {confirmando === g.id ? (
              <div className="adm-confirmar">
                <span>Excluir “{g.nome}” e bloquear o link? Ele não volta mesmo se indicarem de novo.</span>
                <button className="botao botao--perigo" disabled={salvando} onClick={() => { setConfirmando(null); onExcluir(g) }}>Excluir</button>
                <button className="botao botao--neutro" onClick={() => setConfirmando(null)}>Cancelar</button>
              </div>
            ) : (
              <div className="adm-acoes">
                <button onClick={() => onEditar(g)} disabled={salvando}>Editar</button>
                <button onClick={() => onAlternar(g)} disabled={salvando}>{g.status === 'ativo' ? 'Desativar' : 'Ativar'}</button>
                <button className="perigo" onClick={() => setConfirmando(g.id)} disabled={salvando}>Excluir</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

interface DadosGrupo {
  nome: string
  link: string
  categoria: CategoriaGrupo
  descricao: string
  status: StatusGrupo
}

function EditorGrupo({
  edicao, todos, salvando, onFechar, onSalvar,
}: {
  edicao: Edicao
  todos: Grupo[]
  salvando: boolean
  onFechar: () => void
  onSalvar: (d: DadosGrupo) => void
}) {
  const g = edicao.grupo
  const [nome, setNome] = useState(g?.nome ?? '')
  const [link, setLink] = useState(g?.link ?? '')
  const [categoria, setCategoria] = useState<CategoriaGrupo>(g?.categoria ?? 'compra-e-venda')
  const [descricao, setDescricao] = useState(g?.descricao ?? '')
  const [status, setStatus] = useState<StatusGrupo>(g?.status ?? 'ativo')
  const [erros, setErros] = useState<Record<string, string>>({})
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    const er: Record<string, string> = {}
    const n = limpar(nome, 80)
    if (!n) er.nome = 'Informe o nome do grupo.'
    const l = normalizarLink(link)
    if (!l) er.link = 'Link inválido. Use um convite de grupo: https://chat.whatsapp.com/...'
    else {
      const dup = todos.find((x) => x.link === l && x.id !== g?.id)
      if (dup) er.link = `Esse link já está cadastrado em “${dup.nome}” (${dup.municipio}-${dup.uf}).`
    }
    setErros(er)
    if (Object.keys(er).length) return
    onSalvar({ nome: n, link: l!, categoria, descricao: limpar(descricao, 200), status })
  }

  return (
    <dialog ref={ref} className="sugestao" onClose={onFechar} aria-labelledby="editor-titulo">
      <form className="sugestao__conteudo adm-form" onSubmit={enviar} noValidate>
        <button type="button" className="sobre__fechar" onClick={onFechar} aria-label="Fechar">×</button>
        <p className="painel__sobretitulo">{edicao.municipio.nome} · {edicao.municipio.uf}</p>
        <h2 id="editor-titulo">{g ? 'Editar grupo' : 'Adicionar grupo'}</h2>
        <Campo rotulo="Nome do grupo">
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} aria-invalid={!!erros.nome} autoFocus={!g} />
        </Campo>
        {erros.nome && <p className="campo__erro">{erros.nome}</p>}
        <Campo rotulo="Link de convite" dica="Pode colar como o WhatsApp copia; o link é ajustado sozinho.">
          <input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://chat.whatsapp.com/…" aria-invalid={!!erros.link} />
        </Campo>
        {erros.link && <p className="campo__erro">{erros.link}</p>}
        <Campo rotulo="Categoria">
          <select value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaGrupo)}>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>{NOMES_CATEGORIA[c]}</option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Descrição (opcional)">
          <textarea rows={3} value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={200} />
        </Campo>
        <label className="adm-alternar">
          <input type="checkbox" checked={status === 'ativo'} onChange={(e) => setStatus(e.target.checked ? 'ativo' : 'inativo')} />
          <span>{status === 'ativo' ? 'Ativo: aparece no site' : 'Inativo: não aparece no site'}</span>
        </label>
        <button className="botao botao--largo" disabled={salvando}>
          {salvando ? 'Salvando…' : g ? 'Salvar alterações' : 'Adicionar grupo'}
        </button>
      </form>
    </dialog>
  )
}

function TrocarSenha({ token, onFechar, onOk }: { token: string; onFechar: () => void; onOk: () => void }) {
  const [usuario, setUsuario] = useState('')
  const [senha, setSenha] = useState('')
  const [confirma, setConfirma] = useState('')
  const [erro, setErro] = useState('')
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])
  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!usuario.trim()) return setErro('Informe o novo usuário.')
    if (senha.length < 8) return setErro('Use uma senha com pelo menos 8 caracteres.')
    if (senha !== confirma) return setErro('As senhas não conferem.')
    await guardarToken(token, usuario, senha)
    onOk()
    onFechar()
  }
  return (
    <dialog ref={ref} className="sugestao" onClose={onFechar} aria-labelledby="senha-titulo">
      <form className="sugestao__conteudo adm-form" onSubmit={salvar}>
        <button type="button" className="sobre__fechar" onClick={onFechar} aria-label="Fechar">×</button>
        <h2 id="senha-titulo">Trocar usuário e senha</h2>
        <p className="adm-texto">Vale para este aparelho. Em outros aparelhos, troque lá também.</p>
        <Campo rotulo="Novo usuário"><input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoCapitalize="none" autoComplete="username" /></Campo>
        <Campo rotulo="Nova senha"><input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" /></Campo>
        <Campo rotulo="Repita a nova senha"><input type="password" value={confirma} onChange={(e) => setConfirma(e.target.value)} autoComplete="new-password" /></Campo>
        {erro && <p className="campo__erro">{erro}</p>}
        <button className="botao botao--largo">Salvar</button>
      </form>
    </dialog>
  )
}
