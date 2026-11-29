import { useCallback, useEffect, useRef, useState } from 'react'
import type { PaddingOptions } from 'maplibre-gl'
import Busca from './components/Busca'
import Logo from './components/Logo'
import MapaBrasil, { type StatusMapa } from './components/MapaBrasil'
import Painel from './components/Painel'
import Sobre from './components/Sobre'
import { carregarGrupos, resumirPorUF, type ResumoUF } from './lib/grupos'
import { escreverRota, lerUFDaRota } from './lib/rota'
import type { Grupo } from './types'

const telaLarga = () => window.matchMedia('(min-width: 768px)').matches

export default function App() {
  const [uf, setUf] = useState<string | null>(lerUFDaRota)
  const [status, setStatus] = useState<StatusMapa>('carregando')
  const [tentativa, setTentativa] = useState(0)
  const [painelExpandido, setPainelExpandido] = useState(false)
  const [sobreAberto, setSobreAberto] = useState(false)
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [resumo, setResumo] = useState<Map<string, ResumoUF>>(new Map())
  const painelRef = useRef<HTMLElement>(null)
  const topoRef = useRef<HTMLElement>(null)

  useEffect(() => {
    carregarGrupos()
      .then((g) => {
        setGrupos(g)
        setResumo(resumirPorUF(g))
      })
      .catch((e) => console.warn(e))
  }, [])

  useEffect(() => {
    const aoMudar = () => setUf(lerUFDaRota())
    window.addEventListener('popstate', aoMudar)
    window.addEventListener('hashchange', aoMudar)
    return () => {
      window.removeEventListener('popstate', aoMudar)
      window.removeEventListener('hashchange', aoMudar)
    }
  }, [])

  const selecionarUF = useCallback((novo: string | null) => {
    setUf(novo)
    escreverRota(novo)
    setPainelExpandido(false)
  }, [])

  // Margens do enquadramento: descontam o painel (lateral no desktop, inferior no celular)
  const obterMargens = useCallback((): PaddingOptions => {
    const topo = (topoRef.current?.getBoundingClientRect().bottom ?? 64) + 16
    const painel = painelRef.current?.getBoundingClientRect()
    if (telaLarga()) {
      return { top: topo, bottom: 32, left: (painel?.right ?? 380) + 32, right: 72 }
    }
    const alturaPainel = painel ? window.innerHeight - painel.top : 160
    return { top: topo, bottom: Math.min(alturaPainel, window.innerHeight * 0.5) + 16, left: 16, right: 16 }
  }, [])

  return (
    <div className="app">
      <header ref={topoRef} className="topo">
        <Logo />
        <Busca onSelecionarUF={selecionarUF} />
        <button className="botao-sobre" onClick={() => setSobreAberto(true)} aria-label="Como funciona">
          <span aria-hidden="true">?</span>
          <span className="botao-sobre__texto">Como funciona</span>
        </button>
      </header>

      <main className="principal">
        <MapaBrasil
          ufSelecionada={uf}
          onSelecionarUF={selecionarUF}
          obterMargens={obterMargens}
          onStatus={setStatus}
          tentativa={tentativa}
        />

        {uf && (
          <button className="botao-brasil" onClick={() => selecionarUF(null)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0zm9-9v18M3 12h18" />
            </svg>
            Ver Brasil
          </button>
        )}

        {status === 'carregando' && (
          <div className="sobreposicao" role="status">
            <div className="spinner" aria-hidden="true" />
            <span>Carregando mapa…</span>
          </div>
        )}
        {status === 'erro' && (
          <div className="sobreposicao sobreposicao--erro" role="alert">
            <strong>Não foi possível carregar o mapa.</strong>
            <span>Verifique sua conexão e tente novamente.</span>
            <button className="botao" onClick={() => setTentativa((t) => t + 1)}>
              Tentar novamente
            </button>
          </div>
        )}

        <Painel
          ref={painelRef}
          ufSelecionada={uf}
          resumo={resumo}
          totalGrupos={grupos.length}
          expandido={painelExpandido}
          onAlternar={() => setPainelExpandido((v) => !v)}
          onSelecionarUF={selecionarUF}
        />
      </main>

      <Sobre aberto={sobreAberto} onFechar={() => setSobreAberto(false)} />
    </div>
  )
}
