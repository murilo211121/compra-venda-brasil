import { forwardRef } from 'react'
import { ESTADOS } from '../data/estados'
import type { ResumoUF } from '../lib/grupos'
import { formatarNumero } from '../lib/texto'

const REGIOES = ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul'] as const
const TOTAL_MUNICIPIOS = ESTADOS.reduce((s, e) => s + e.municipios, 0)

interface Props {
  ufSelecionada: string | null
  resumo: Map<string, ResumoUF>
  totalGrupos: number
  expandido: boolean
  onAlternar: () => void
  onSelecionarUF: (uf: string | null) => void
}

const Painel = forwardRef<HTMLElement, Props>(function Painel(
  { ufSelecionada, resumo, totalGrupos, expandido, onAlternar, onSelecionarUF },
  ref,
) {
  const estado = ESTADOS.find((e) => e.sigla === ufSelecionada)
  const r = estado ? resumo.get(estado.sigla) : undefined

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

      {!estado ? (
        <div className="painel__corpo">
          <p className="painel__sobretitulo">Mapa de grupos</p>
          <h1 className="painel__titulo">Encontre grupos de compra e venda da sua cidade</h1>
          <p className="painel__texto">Toque em um estado no mapa ou escolha abaixo.</p>

          <dl className="numeros">
            <div>
              <dt>Estados</dt>
              <dd>27</dd>
            </div>
            <div>
              <dt>Municípios</dt>
              <dd>{formatarNumero(TOTAL_MUNICIPIOS)}</dd>
            </div>
            <div>
              <dt>Grupos</dt>
              <dd>{formatarNumero(totalGrupos)}</dd>
            </div>
          </dl>

          <nav aria-label="Estados por região" className="regioes">
            {REGIOES.map((reg) => (
              <section key={reg} className="regiao">
                <h2>{reg}</h2>
                <div className="chips">
                  {ESTADOS.filter((e) => e.regiao === reg).map((e) => (
                    <button key={e.sigla} className="chip" onClick={() => onSelecionarUF(e.sigla)} title={e.nome}>
                      {e.sigla}
                      {resumo.has(e.sigla) && <span className="chip__ponto" aria-label="tem grupos" />}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </nav>
        </div>
      ) : (
        <div className="painel__corpo">
          <button className="voltar" onClick={() => onSelecionarUF(null)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Brasil
          </button>
          <p className="painel__sobretitulo">{estado.regiao}</p>
          <h1 className="painel__titulo">
            {estado.nome} <span className="sigla sigla--grande">{estado.sigla}</span>
          </h1>

          <dl className="numeros">
            <div>
              <dt>Municípios</dt>
              <dd>{formatarNumero(estado.municipios)}</dd>
            </div>
            <div>
              <dt>Com grupos</dt>
              <dd>{formatarNumero(r?.municipiosComGrupos ?? 0)}</dd>
            </div>
            <div>
              <dt>Grupos</dt>
              <dd>{formatarNumero(r?.grupos ?? 0)}</dd>
            </div>
          </dl>

          {!r && (
            <div className="vazio">
              <div className="vazio__icone" aria-hidden="true">
                💬
              </div>
              <p>
                <strong>Ainda não há grupos cadastrados em {estado.nome}.</strong>
              </p>
              <p>Em breve você poderá navegar pelas cidades do estado e encontrar grupos locais.</p>
            </div>
          )}
        </div>
      )}
    </aside>
  )
})

export default Painel
