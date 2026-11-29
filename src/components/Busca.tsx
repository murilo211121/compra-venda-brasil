import { useId, useMemo, useRef, useState } from 'react'
import { ESTADOS } from '../data/estados'
import { normalizar } from '../lib/texto'
import type { Estado } from '../types'

interface Props {
  onSelecionarUF: (uf: string) => void
}

const INDICE = ESTADOS.map((e) => ({ estado: e, nome: normalizar(e.nome), sigla: e.sigla.toLowerCase() }))

function buscar(termo: string): Estado[] {
  const t = normalizar(termo)
  if (!t) return []
  return INDICE.filter((i) => i.sigla === t || i.nome.includes(t))
    .sort((a, b) => {
      const pa = a.sigla === t ? 0 : a.nome.startsWith(t) ? 1 : 2
      const pb = b.sigla === t ? 0 : b.nome.startsWith(t) ? 1 : 2
      return pa - pb || a.nome.localeCompare(b.nome)
    })
    .slice(0, 8)
    .map((i) => i.estado)
}

export default function Busca({ onSelecionarUF }: Props) {
  const [termo, setTermo] = useState('')
  const [aberto, setAberto] = useState(false)
  const [ativo, setAtivo] = useState(0)
  const idLista = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const resultados = useMemo(() => buscar(termo), [termo])
  const mostrarLista = aberto && termo.trim().length > 0

  function escolher(e: Estado) {
    onSelecionarUF(e.sigla)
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
        placeholder="Buscar estado (ex.: Paraná, PR)"
        aria-label="Buscar estado"
        role="combobox"
        aria-expanded={mostrarLista}
        aria-controls={idLista}
        aria-autocomplete="list"
        aria-activedescendant={mostrarLista && resultados[ativo] ? `${idLista}-${resultados[ativo].sigla}` : undefined}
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
              Nenhum estado encontrado. A busca por cidades chega na próxima etapa.
            </li>
          )}
          {resultados.map((e, i) => (
            <li
              key={e.sigla}
              id={`${idLista}-${e.sigla}`}
              role="option"
              aria-selected={i === ativo}
              className={`busca__item${i === ativo ? ' is-ativo' : ''}`}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => escolher(e)}
              onMouseEnter={() => setAtivo(i)}
            >
              <span className="sigla">{e.sigla}</span>
              <span className="busca__nome">{e.nome}</span>
              <span className="busca__regiao">{e.regiao}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
