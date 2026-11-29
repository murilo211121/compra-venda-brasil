import { useCallback, useEffect, useRef, useState } from 'react'
import type { PaddingOptions } from 'maplibre-gl'
import Busca from './components/Busca'
import Logo from './components/Logo'
import MapaBrasil, { type StatusMapa } from './components/MapaBrasil'
import Painel from './components/Painel'
import Sobre from './components/Sobre'
import { ESTADOS } from './data/estados'
import { carregarGrupos, indexarGrupos, INDICE_VAZIO, type IndiceGrupos } from './lib/grupos'
import { carregarIndice, slugMunicipio, type IndiceMunicipios } from './lib/municipios'
import { escreverRota, lerRota } from './lib/rota'

const telaLarga = () => window.matchMedia('(min-width: 768px)').matches
const ufDoCodigo = (codigo: number) => ESTADOS.find((e) => String(codigo).startsWith(String(e.codigoIbge)))?.sigla ?? null

export default function App() {
  const [rota, setRota] = useState(lerRota)
  const [status, setStatus] = useState<StatusMapa>('carregando')
  const [tentativa, setTentativa] = useState(0)
  const [painelExpandido, setPainelExpandido] = useState(false)
  const [sobreAberto, setSobreAberto] = useState(false)
  const [grupos, setGrupos] = useState<IndiceGrupos>(INDICE_VAZIO)
  const [indice, setIndice] = useState<IndiceMunicipios | null>(null)
  const painelRef = useRef<HTMLElement>(null)
  const topoRef = useRef<HTMLElement>(null)

  useEffect(() => {
    carregarGrupos()
      .then((g) => setGrupos(indexarGrupos(g)))
      .catch((e) => console.warn(e))
    carregarIndice()
      .then(setIndice)
      .catch((e) => console.warn('Lista de cidades indisponível', e))
  }, [])

  useEffect(() => {
    const aoMudar = () => setRota(lerRota())
    window.addEventListener('popstate', aoMudar)
    window.addEventListener('hashchange', aoMudar)
    return () => {
      window.removeEventListener('popstate', aoMudar)
      window.removeEventListener('hashchange', aoMudar)
    }
  }, [])

  // Completa a rota com o nome da cidade (ex.: link antigo só com o código)
  useEffect(() => {
    if (rota.uf && rota.municipio && indice) {
      const m = indice.porCodigo.get(rota.municipio)
      if (m) window.history.replaceState(null, '', `#/${rota.uf.toLowerCase()}/${m.codigo}-${slugMunicipio(m.nome)}`)
    }
  }, [rota, indice])

  const selecionarUF = useCallback((uf: string | null) => {
    setRota({ uf, municipio: null })
    escreverRota(uf)
    setPainelExpandido(false)
  }, [])

  const selecionarMunicipio = useCallback(
    (codigo: number) => {
      const uf = ufDoCodigo(codigo)
      if (!uf) return
      setRota({ uf, municipio: codigo })
      const m = indice?.porCodigo.get(codigo)
      escreverRota(uf, m ? { codigo, nome: m.nome } : { codigo, nome: '' })
      setPainelExpandido(false)
    },
    [indice],
  )

  // Margens do enquadramento: descontam o painel (lateral no desktop, inferior no celular)
  const obterMargens = useCallback((): PaddingOptions => {
    const topo = (topoRef.current?.getBoundingClientRect().bottom ?? 64) + 16
    const painel = painelRef.current?.getBoundingClientRect()
    if (telaLarga()) {
      return { top: topo, bottom: 32, left: (painel?.right ?? 380) + 32, right: 72 }
    }
    const alturaPainel = painel ? window.innerHeight - painel.top : 160
    return { top: topo + 44, bottom: Math.min(alturaPainel, window.innerHeight * 0.5) + 16, left: 16, right: 16 }
  }, [])

  return (
    <div className="app">
      <header ref={topoRef} className="topo">
        <Logo />
        <Busca indice={indice} onSelecionarUF={selecionarUF} onSelecionarMunicipio={selecionarMunicipio} />
        <button className="botao-sobre" onClick={() => setSobreAberto(true)} aria-label="Como funciona">
          <span aria-hidden="true">?</span>
          <span className="botao-sobre__texto">Como funciona</span>
        </button>
      </header>

      <main className="principal">
        <MapaBrasil
          ufSelecionada={rota.uf}
          municipioSelecionado={rota.municipio}
          grupos={grupos}
          indice={indice}
          onSelecionarUF={selecionarUF}
          onSelecionarMunicipio={selecionarMunicipio}
          obterMargens={obterMargens}
          onStatus={setStatus}
          tentativa={tentativa}
        />

        {rota.uf && (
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
          ufSelecionada={rota.uf}
          municipioSelecionado={rota.municipio}
          grupos={grupos}
          indice={indice}
          expandido={painelExpandido}
          onAlternar={() => setPainelExpandido((v) => !v)}
          onSelecionarUF={selecionarUF}
          onSelecionarMunicipio={selecionarMunicipio}
        />
      </main>

      <Sobre aberto={sobreAberto} onFechar={() => setSobreAberto(false)} />
    </div>
  )
}

