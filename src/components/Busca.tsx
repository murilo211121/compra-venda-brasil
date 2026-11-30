import { useId, useMemo, useRef, useState } from 'react'
import { ESTADOS } from '../data/estados'
import type { IndiceMunicipios } from '../lib/municipios'
import { prepEstado } from '../lib/compartilhar'
import { normalizar } from '../lib/texto'
import type { Estado, Municipio } from '../types'

type Resultado = { tipo: 'estado'; estado: Estado } | { tipo: 'cidade'; municipio: Municipio }

interface Props {
  indice: IndiceMunicipios | null
  /** Estado aberto no mapa: as cidades dele aparecem primeiro */
  ufContexto?: string | null
  onSelecionarUF: (uf: string) => void
  onSelecionarMunicipio: (codigo: number) => void
}

const ESTADOS_BUSCA = ESTADOS.map((e) => ({ estado: e, nome: normalizar(e.nome), sigla: e.sigla.toLowerCase() }))
const MAX = 8

function buscar(termo: string, indice: IndiceMunicipios | null, ufContexto?: string | null): Resultado[] {
  const t = normalizar(termo)
  if (!t) return []

  // "curitiba pr" ou "curitiba - pr" filtra a cidade pela UF
  const comUF = /^(.*?)[\s,-]+([a-z]{2})$/.exec(t)
  const ufFiltro = comUF && ESTADOS.some((e) => e.sigla.toLowerCase() === comUF[2]) ? comUF[2].toUpperCase() : null
  const tCidade = ufFiltro ? comUF![1].trim() : t

  const estados = ESTADOS_BUSCA.filter((i) => i.sigla === t || i.nome.includes(t))
    .map((i) => ({ r: { tipo: 'estado', estado: i.estado } as Resultado, p: i.sigla === t || i.nome === t ? 0 : i.nome.startsWith(t) ? 2 : 4 }))

  const cidades: { r: Resultado; p: number }[] = []
  if (indice && tCidade.length >= 2) {
    for (const m of indice.lista) {
      if (ufFiltro && m.uf !== ufFiltro) continue
      const i = m.busca.indexOf(tCidade)
      if (i < 0) continue
      // exata < começa com < palavra começa com < contém; capitais primeiro em empate
      const p = (m.busca === tCidade ? 1 : i === 0 ? 3 : m.busca[i - 1] === ' ' ? 5 : 6) - (m.capital ? 0.5 : 0) - (m.uf === ufContexto ? 2.5 : 0)
      cidades.push({ r: { tipo: 'cidade', municipio: m }, p })
    }
  }
  return [...estados, ...cidades]
    .sort((a, b) => a.p - b.p || nomeDe(a.r).localeCompare(nomeDe(b.r), 'pt-BR'))
    .slice(0, MAX)
    .map((x) => x.r)
}

const nomeDe = (r: Resultado) => (r.tipo === 'estado' ? r.estado.nome : r.municipio.nome)
const chaveDe = (r: Resultado) => (r.tipo === 'estado' ? r.estado.sigla : String(r.municipio.codigo))

export default function Busca({ indice, ufContexto, onSelecionarUF, onSelecionarMunicipio }: Props) {
  const [termo, setTermo] = useState('')
  const [aberto, setAberto] = useState(false)
  const [ativo, setAtivo] = useState(0)
  const idLista = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const resultados = useMemo(() => buscar(termo, indice, ufContexto), [termo, indice, ufContexto])
  const estadoContexto = ESTADOS.find((e) => e.sigla === ufContexto)
  const mostrarLista = aberto && termo.trim().length > 0

  function escolher(r: Resultado) {
    if (r.tipo === 'estado') onSelecionarUF(r.estado.sigla)
    else onSelecionarMunicipio(r.municipio.codigo)
    setTermo('')
    setAberto(false)
    inputRef.current?.blur()
  }

  function teclado(ev: React.KeyboardEvent<HTMLInputElement>) {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault()
      setAtivo((a) => Math.min(a + 1, resultados.length - 1))
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault()
      setAtivo((a) => Math.max(a - 1, 0))
    } else if (ev.key === 'Enter') {
      ev.preventDefault()
      const r = resultados[ativo] ?? resultados[0]
      if (r) escolher(r)
    } else if (ev.key === 'Escape') {
      setAberto(false)
    }
  }

  return (
    <div className="busca" role="search">
      <svg className="busca__icone" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        className="busca__campo"
        placeholder={estadoContexto ? `Buscar cidade ${prepEstado(estadoContexto.sigla)} ${estadoContexto.nome}` : 'Buscar cidade ou estado'}
        aria-label="Buscar cidade ou estado"
        role="combobox"
        aria-expanded={mostrarLista}
        aria-controls={idLista}
        aria-autocomplete="list"
        aria-activedescendant={mostrarLista && resultados[ativo] ? `${idLista}-${chaveDe(resultados[ativo])}` : undefined}
        autoComplete="off"
        enterKeyHint="search"
        value={termo}
        onChange={(e) => {
          setTermo(e.target.value)
          setAtivo(0)
          setAberto(true)
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => window.setTimeout(() => setAberto(false), 150)}
        onKeyDown={teclado}
      />
      {mostrarLista && (
        <ul className="busca__lista" id={idLista} role="listbox">
          {resultados.length === 0 && (
            <li className="busca__vazio" role="option" aria-selected={false} aria-disabled="true">
              {indice ? 'Nenhuma cidade ou estado encontrado.' : 'Carregando lista de cidades…'}
            </li>
          )}
          {resultados.map((r, i) => (
            <li
              key={chaveDe(r)}
              id={`${idLista}-${chaveDe(r)}`}
              role="option"
              aria-selected={i === ativo}
              className={`busca__item${i === ativo ? ' is-ativo' : ''}`}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => escolher(r)}
              onMouseEnter={() => setAtivo(i)}
            >
              {r.tipo === 'estado' ? (
                <>
                  <span className="sigla">{r.estado.sigla}</span>
                  <span className="busca__nome">{r.estado.nome}</span>
                  <span className="busca__regiao">Estado</span>
                </>
              ) : (
                <>
                  <span className="sigla sigla--cidade">{r.municipio.uf}</span>
                  <span className="busca__nome">
                    {r.municipio.nome}
                    {r.municipio.nomeAntigo && <small> (antiga {r.municipio.nomeAntigo})</small>}
                  </span>
                  <span className="busca__regiao">{r.municipio.capital ? 'Capital' : 'Cidade'}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
