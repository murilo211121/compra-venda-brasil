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
import { acharMeuMunicipio, ErroLocalizacao } from './lib/localizacao'

const telaLarga = () => window.matchMedia('(min-width: 768px)').matches
const ufDoCodigo = (codigo: number) => ESTADOS.find((e) => String(codigo).startsWith(String(e.codigoIbge)))?.sigla ?? null

export default function App() {
  const [rota, setRota] = useState(lerRota)
  const [status, setStatus] = useState<StatusMapa>('carregando')
  const [tentativa, setTentativa] = useState(0)
  const [localizando, setLocalizando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [sinalRecolher, setSinalRecolher] = useState(0)
  const alturaPainelRef = useRef(0)
  const [sobreAberto, setSobreAberto] = useState(false)
  const [grupos, setGrupos] = useState<IndiceGrupos>(INDICE_VAZIO)
  const [indice, setIndice] = useState<IndiceMunicipios | null>(null)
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
  }, [])

  const selecionarMunicipio = useCallback(
    (codigo: number) => {
      const uf = ufDoCodigo(codigo)
      if (!uf) return
      setRota({ uf, municipio: codigo })
      const m = indice?.porCodigo.get(codigo)
      escreverRota(uf, m ? { codigo, nome: m.nome } : { codigo, nome: '' })
    },
    [indice],
  )

  // Margens do enquadramento: descontam o painel (lateral no desktop, inferior no celular)
  const obterMargens = useCallback((): PaddingOptions => {
    const topo = (topoRef.current?.getBoundingClientRect().bottom ?? 64) + 16
    if (telaLarga()) return { top: topo, bottom: 32, left: 18 + 380 + 32, right: 72 }
    return { top: topo, bottom: Math.min(alturaPainelRef.current, window.innerHeight * 0.6) + 16, left: 20, right: 20 }
  }, [])

  // Aviso flutuante que some sozinho
  useEffect(() => {
    if (!aviso) return
    const t = window.setTimeout(() => setAviso(null), 6000)
    return () => window.clearTimeout(t)
  }, [aviso])

  const localizar = useCallback(async () => {
    if (!indice) return
    setLocalizando(true)
    try {
      selecionarMunicipio(await acharMeuMunicipio(indice))
    } catch (e) {
      setAviso(e instanceof ErroLocalizacao ? e.message : 'Não foi possível achar sua cidade. Use a busca.')
    } finally {
      setLocalizando(false)
    }
  }, [indice, selecionarMunicipio])

  const focarBusca = useCallback(() => {
    const campo = document.querySelector<HTMLInputElement>('.busca__campo')
    campo?.focus()
  }, [])

  return (
    <div className="app">
      <header ref={topoRef} className="topo">
        <Logo />
        <Busca indice={indice} ufContexto={rota.uf} onSelecionarUF={selecionarUF} onSelecionarMunicipio={selecionarMunicipio} />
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
          onInteracao={() => setSinalRecolher((n) => n + 1)}
          tentativa={tentativa}
        />

        {aviso && (
          <div className="aviso-flutuante" role="alert">
            <span>{aviso}</span>
            <button onClick={() => setAviso(null)} aria-label="Fechar aviso">
              ×
            </button>
          </div>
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
          ufSelecionada={rota.uf}
          municipioSelecionado={rota.municipio}
          grupos={grupos}
          indice={indice}
          localizando={localizando}
          sinalRecolher={sinalRecolher}
          alturaRef={alturaPainelRef}
          onSelecionarUF={selecionarUF}
          onSelecionarMunicipio={selecionarMunicipio}
          onLocalizar={localizar}
          onFocarBusca={focarBusca}
        />
      </main>

      <Sobre aberto={sobreAberto} onFechar={() => setSobreAberto(false)} />
    </div>
  )
}

