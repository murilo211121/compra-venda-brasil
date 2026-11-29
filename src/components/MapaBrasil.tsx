import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FeatureCollection } from 'geojson'
import {
  AttributionControl,
  Map as MapLibre,
  NavigationControl,
  setWorkerUrl,
  type LngLatBoundsLike,
  type MapLayerMouseEvent,
  type PaddingOptions,
  type StyleSpecification,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// O MapLibre v6 localiza o worker relativo ao próprio arquivo; o Vite não acompanha isso,
// então informamos a URL do worker explicitamente (funciona em dev e no build).
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { ESTADOS } from '../data/estados'

/** Mapa base vetorial gratuito (sem chave, sem limite, uso comercial permitido). */
const ESTILO_BASE = 'https://tiles.openfreemap.org/styles/positron'
/** Usado se o mapa base não carregar: os estados continuam funcionando sobre um fundo neutro. */
const ESTILO_RESERVA: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#dfe8ea' } }],
}
const LIMITES_BRASIL: LngLatBoundsLike = [
  [-74.1, -33.8],
  [-34.7, 5.3],
]

setWorkerUrl(urlWorker)

const COR_MARCA = '#0b8f6a'
const COR_ESCURA = '#0b2a37'

let promessaEstados: Promise<FeatureCollection> | null = null
function carregarEstados(): Promise<FeatureCollection> {
  promessaEstados ??= fetch(`${import.meta.env.BASE_URL}data/estados.geojson`).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json() as Promise<FeatureCollection>
  })
  promessaEstados.catch(() => (promessaEstados = null))
  return promessaEstados
}

export type StatusMapa = 'carregando' | 'pronto' | 'erro'

interface Props {
  ufSelecionada: string | null
  onSelecionarUF: (uf: string | null) => void
  /** Espaço ocupado pelos painéis sobre o mapa, para o enquadramento não ficar escondido. */
  obterMargens: () => PaddingOptions
  onStatus: (s: StatusMapa) => void
  tentativa: number
}

export default function MapaBrasil({ ufSelecionada, onSelecionarUF, obterMargens, onStatus, tentativa }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapaRef = useRef<MapLibre | null>(null)
  const [pronto, setPronto] = useState(false)
  const [ufHover, setUfHover] = useState<string | null>(null)
  const callbacks = useRef({ onSelecionarUF, onStatus })
  useLayoutEffect(() => {
    callbacks.current = { onSelecionarUF, onStatus }
  })

  // Criação do mapa (uma vez por tentativa)
  useEffect(() => {
    if (!containerRef.current) return
    callbacks.current.onStatus('carregando')
    setPronto(false)

    const mapa = new MapLibre({
      container: containerRef.current,
      style: ESTILO_BASE,
      bounds: LIMITES_BRASIL,
      fitBoundsOptions: { padding: obterMargens() },
      maxBounds: [
        [-105, -52],
        [-5, 22],
      ],
      minZoom: 2,
      maxZoom: 14,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      locale: {
        'NavigationControl.ZoomIn': 'Aproximar',
        'NavigationControl.ZoomOut': 'Afastar',
        'NavigationControl.ResetBearing': 'Apontar para o norte',
      },
    })
    mapaRef.current = mapa
    if (import.meta.env.DEV) (window as unknown as { __mapa?: MapLibre }).__mapa = mapa
    mapa.touchZoomRotate.disableRotation()
    mapa.keyboard.disableRotation()
    mapa.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')
    mapa.addControl(
      new AttributionControl({ compact: true, customAttribution: 'Limites: IBGE' }),
      'bottom-right',
    )

    let estiloOk = false
    let usouReserva = false
    const usarReserva = () => {
      if (estiloOk || usouReserva) return
      usouReserva = true
      mapa.setStyle(ESTILO_RESERVA)
    }
    const timer = window.setTimeout(usarReserva, 8000)
    mapa.on('error', (e) => {
      if (!estiloOk) {
        console.warn('Mapa base indisponível, usando fundo simples.', e.error?.message)
        usarReserva()
      }
    })

    mapa.on('style.load', async () => {
      estiloOk = true
      window.clearTimeout(timer)
      try {
        const dados = await carregarEstados()
        if (mapaRef.current !== mapa) return
        adicionarCamadas(mapa, dados)
        setPronto(true)
        callbacks.current.onStatus('pronto')
      } catch (err) {
        console.error(err)
        callbacks.current.onStatus('erro')
      }
    })

    let hoverId: string | null = null
    const limparHover = () => {
      if (hoverId) mapa.setFeatureState({ source: 'estados', id: hoverId }, { hover: false })
      hoverId = null
      setUfHover(null)
      mapa.getCanvas().style.cursor = ''
    }
    mapa.on('mousemove', 'estados-preenchimento', (e: MapLayerMouseEvent) => {
      const sigla = e.features?.[0]?.properties?.sigla as string | undefined
      if (!sigla || sigla === hoverId) return
      limparHover()
      hoverId = sigla
      mapa.setFeatureState({ source: 'estados', id: sigla }, { hover: true })
      mapa.getCanvas().style.cursor = 'pointer'
      setUfHover(sigla)
    })
    mapa.on('mouseleave', 'estados-preenchimento', limparHover)
    mapa.on('click', 'estados-preenchimento', (e: MapLayerMouseEvent) => {
      const sigla = e.features?.[0]?.properties?.sigla as string | undefined
      if (sigla) callbacks.current.onSelecionarUF(sigla)
    })

    return () => {
      window.clearTimeout(timer)
      mapaRef.current = null
      mapa.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tentativa])

  // Reage à seleção de estado: destaque + enquadramento
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa || !pronto) return
    for (const e of ESTADOS) {
      mapa.setFeatureState(
        { source: 'estados', id: e.sigla },
        { selecionado: e.sigla === ufSelecionada, apagado: !!ufSelecionada && e.sigla !== ufSelecionada },
      )
    }
    mapa.setLayoutProperty('estados-rotulos', 'visibility', ufSelecionada ? 'none' : 'visible')
    const estado = ESTADOS.find((e) => e.sigla === ufSelecionada)
    const reduzirMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    mapa.fitBounds(estado ? (estado.bbox as [number, number, number, number]) : LIMITES_BRASIL, {
      padding: obterMargens(),
      maxZoom: 8,
      duration: reduzirMovimento ? 0 : 900,
      essential: true,
    })
  }, [ufSelecionada, pronto, obterMargens])

  const nomeHover = ufHover && ufHover !== ufSelecionada ? ESTADOS.find((e) => e.sigla === ufHover)?.nome : null

  return (
    <div className="mapa">
      <div ref={containerRef} className="mapa__canvas" aria-label="Mapa interativo do Brasil" role="region" />
      {nomeHover && (
        <div className="mapa__dica" aria-hidden="true">
          <strong>{nomeHover}</strong> · clique para abrir
        </div>
      )}
    </div>
  )
}

function adicionarCamadas(mapa: MapLibre, dados: FeatureCollection) {
  if (mapa.getSource('estados')) return
  const estilo = mapa.getStyle()
  // Nossas camadas ficam abaixo dos nomes de cidades do mapa base
  const primeiroRotulo = estilo.layers.find((l) => l.type === 'symbol')?.id

  mapa.addSource('estados', { type: 'geojson', data: dados, promoteId: 'sigla' })
  mapa.addLayer(
    {
      id: 'estados-preenchimento',
      type: 'fill',
      source: 'estados',
      paint: {
        'fill-color': ['case', ['boolean', ['feature-state', 'apagado'], false], COR_ESCURA, COR_MARCA],
        'fill-opacity': [
          'case',
          ['boolean', ['feature-state', 'selecionado'], false], 0.05,
          ['all', ['boolean', ['feature-state', 'apagado'], false], ['boolean', ['feature-state', 'hover'], false]], 0.22,
          ['boolean', ['feature-state', 'apagado'], false], 0.34,
          ['boolean', ['feature-state', 'hover'], false], 0.34,
          0.13,
        ],
        'fill-opacity-transition': { duration: 250 },
      },
    },
    primeiroRotulo,
  )
  mapa.addLayer(
    {
      id: 'estados-contorno',
      type: 'line',
      source: 'estados',
      paint: {
        'line-color': '#ffffff',
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 8, 2],
      },
    },
    primeiroRotulo,
  )
  mapa.addLayer({
    id: 'estado-selecionado-contorno',
    type: 'line',
    source: 'estados',
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': COR_MARCA,
      'line-width': ['interpolate', ['linear'], ['zoom'], 4, 2, 9, 4],
      'line-opacity': ['case', ['boolean', ['feature-state', 'selecionado'], false], 1, 0],
    },
  })

  mapa.addSource('estados-rotulos', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: ESTADOS.map((e) => ({
        type: 'Feature',
        properties: { sigla: e.sigla },
        geometry: { type: 'Point', coordinates: e.rotulo },
      })),
    },
  })
  // Rótulos só quando o estilo tem fontes (o fundo de reserva não tem)
  if (estilo.glyphs) {
    mapa.addLayer({
      id: 'estados-rotulos',
      type: 'symbol',
      source: 'estados-rotulos',
      maxzoom: 6.5,
      layout: {
        'text-field': ['get', 'sigla'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 10, 6, 14],
        'text-letter-spacing': 0.05,
      },
      paint: { 'text-color': COR_ESCURA, 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
    })
  } else {
    mapa.addLayer({ id: 'estados-rotulos', type: 'circle', source: 'estados-rotulos', paint: { 'circle-radius': 0 } })
  }
}
