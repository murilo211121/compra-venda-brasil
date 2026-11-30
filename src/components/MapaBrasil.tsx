import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FeatureCollection } from 'geojson'
import {
  AttributionControl,
  Map as MapLibre,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type LngLatBoundsLike,
  type MapMouseEvent,
  type PaddingOptions,
  type StyleSpecification,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// O MapLibre v6 localiza o worker relativo ao próprio arquivo; o Vite não acompanha isso,
// então informamos a URL do worker explicitamente (funciona em dev e no build).
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { ESTADOS } from '../data/estados'
import type { IndiceGrupos } from '../lib/grupos'
import { carregarLimitesUF, type IndiceMunicipios, type LimitesUF } from '../lib/municipios'

setWorkerUrl(urlWorker)

/** Mapa base vetorial gratuito (sem chave, sem limite, uso comercial permitido). */
const ESTILO_BASE = 'https://tiles.openfreemap.org/styles/positron'
/** Usado se o mapa base não carregar: estados e cidades continuam funcionando sobre um fundo neutro. */
const ESTILO_RESERVA: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#dfe8ea' } }],
}
const LIMITES_BRASIL: LngLatBoundsLike = [
  [-74.1, -33.8],
  [-34.7, 5.3],
]
const COR_MARCA = '#0b8f6a'
const COR_VIVA = '#12b886'
const COR_ESCURA = '#0b2a37'
const VAZIO: FeatureCollection = { type: 'FeatureCollection', features: [] }
const CAMADAS_CLICAVEIS = ['cidades-com-grupos', 'municipios-preenchimento', 'estados-preenchimento']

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
  municipioSelecionado: number | null
  grupos: IndiceGrupos
  indice: IndiceMunicipios | null
  onSelecionarUF: (uf: string | null) => void
  onSelecionarMunicipio: (codigo: number) => void
  /** Espaço ocupado pelos painéis sobre o mapa, para o enquadramento não ficar escondido. */
  obterMargens: () => PaddingOptions
  onStatus: (s: StatusMapa) => void
  /** O usuário arrastou o mapa com o dedo/mouse */
  onInteracao?: () => void
  tentativa: number
}

export default function MapaBrasil(props: Props) {
  const { ufSelecionada, municipioSelecionado, grupos, indice, obterMargens, tentativa } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const mapaRef = useRef<MapLibre | null>(null)
  const [pronto, setPronto] = useState(false)
  const [dica, setDica] = useState<string | null>(null)
  const [limites, setLimites] = useState<LimitesUF | null>(null)
  const [erroUF, setErroUF] = useState<string | null>(null)
  const [tentativaUF, setTentativaUF] = useState(0)
  const callbacks = useRef(props)
  useLayoutEffect(() => {
    callbacks.current = props
  })

  // ---------- Criação do mapa ----------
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
      maxZoom: 15,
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
    mapa.addControl(new AttributionControl({ compact: true, customAttribution: 'Limites: IBGE' }), 'bottom-right')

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

    // Créditos do mapa recolhidos no ícone ⓘ (no celular eles cobriam o mapa)
    const recolherCreditos = () =>
      containerRef.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
    mapa.once('load', recolherCreditos)
    mapa.once('idle', recolherCreditos)
    mapa.on('dragstart', (e) => {
      if ((e as { originalEvent?: Event }).originalEvent) callbacks.current.onInteracao?.()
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

    // Hover: município tem prioridade sobre estado
    let hover: { fonte: string; id: string | number } | null = null
    const limparHover = () => {
      if (hover) mapa.setFeatureState({ source: hover.fonte, id: hover.id }, { hover: false })
      hover = null
      setDica(null)
      mapa.getCanvas().style.cursor = ''
    }
    const alvo = (e: MapMouseEvent) => {
      if (!mapa.getLayer('estados-preenchimento')) return null
      return mapa.queryRenderedFeatures(e.point, { layers: CAMADAS_CLICAVEIS })[0] ?? null
    }
    // Dica de nome só em dispositivos com mouse (no toque ela ficaria presa na tela)
    const temMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    mapa.on('mousemove', (e) => {
      if (!temMouse) return
      const f = alvo(e)
      if (!f) return limparHover()
      const fonte = f.source
      if (fonte === 'cidades-com-grupos') {
        limparHover()
        mapa.getCanvas().style.cursor = 'pointer'
        const m = callbacks.current.indice?.porCodigo.get(Number(f.properties.codigo))
        setDica(m ? `${m.nome} (${m.uf})` : null)
        return
      }
      const id = fonte === 'municipios' ? Number(f.properties.codigo) : String(f.properties.sigla)
      if (hover && hover.fonte === fonte && hover.id === id) return
      limparHover()
      hover = { fonte, id }
      mapa.setFeatureState({ source: fonte, id }, { hover: true })
      mapa.getCanvas().style.cursor = 'pointer'
      setDica(String(f.properties.nome))
    })
    mapa.on('mouseout', limparHover)
    mapa.on('click', (e) => {
      const f = alvo(e)
      setDica(null)
      if (!f) return
      if (f.source === 'municipios' || f.source === 'cidades-com-grupos') {
        callbacks.current.onSelecionarMunicipio(Number(f.properties.codigo))
      } else if (f.properties.sigla !== callbacks.current.ufSelecionada) {
        callbacks.current.onSelecionarUF(String(f.properties.sigla))
      }
    })

    return () => {
      window.clearTimeout(timer)
      mapaRef.current = null
      mapa.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tentativa])

  // ---------- Carrega os municípios do estado selecionado ----------
  useEffect(() => {
    if (!pronto || !ufSelecionada) return
    let cancelado = false
    const chave = `${ufSelecionada}:${tentativaUF}`
    carregarLimitesUF(ufSelecionada)
      .then((l) => !cancelado && setLimites(l))
      .catch((err) => {
        console.error(err)
        if (!cancelado) setErroUF(chave)
      })
    return () => {
      cancelado = true
    }
  }, [ufSelecionada, pronto, tentativaUF])

  // Limites do estado atual (null enquanto carrega ou se for de outro estado)
  const limitesAtuais = ufSelecionada && limites && limites.uf === ufSelecionada ? limites : null
  const statusUF: 'ok' | 'carregando' | 'erro' =
    !ufSelecionada || !pronto || limitesAtuais ? 'ok' : erroUF === `${ufSelecionada}:${tentativaUF}` ? 'erro' : 'carregando'

  // ---------- Desenha estado/municípios ----------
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
    ;(mapa.getSource('municipios') as GeoJSONSource).setData(limitesAtuais?.municipios ?? VAZIO)
    ;(mapa.getSource('contorno-uf') as GeoJSONSource).setData(
      limitesAtuais ? { type: 'Feature', properties: {}, geometry: limitesAtuais.contorno } : VAZIO,
    )
  }, [ufSelecionada, limitesAtuais, pronto])

  // ---------- Destaques: cidades com grupos e cidade selecionada ----------
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa || !pronto) return
    if (limitesAtuais) {
      for (const f of limitesAtuais.municipios.features) {
        const codigo = Number(f.properties?.codigo)
        mapa.setFeatureState(
          { source: 'municipios', id: codigo },
          { temGrupos: grupos.porMunicipio.has(codigo), selecionado: codigo === municipioSelecionado },
        )
      }
    }
    // Pontos com a quantidade de grupos (todas as cidades do Brasil que têm grupos)
    const pontos: FeatureCollection = { type: 'FeatureCollection', features: [] }
    if (indice) {
      for (const [codigo, lista] of grupos.porMunicipio) {
        const m = indice.porCodigo.get(codigo)
        if (!m) continue
        pontos.features.push({
          type: 'Feature',
          properties: { codigo, uf: m.uf, total: lista.length },
          geometry: { type: 'Point', coordinates: [m.lng, m.lat] },
        })
      }
    }
    ;(mapa.getSource('cidades-com-grupos') as GeoJSONSource).setData(pontos)
    // Cidade sem demarcação disponível: mostra um ponto no lugar
    const m = municipioSelecionado ? indice?.porCodigo.get(municipioSelecionado) : undefined
    ;(mapa.getSource('cidade-sem-limite') as GeoJSONSource).setData(
      m && !m.temPoligono
        ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [m.lng, m.lat] } }
        : VAZIO,
    )
  }, [limitesAtuais, grupos, indice, municipioSelecionado, pronto])

  // ---------- Enquadramento ----------
  const ultimoEnquadramento = useRef('')
  useEffect(() => {
    const mapa = mapaRef.current
    if (!mapa || !pronto) return
    const m = municipioSelecionado ? indice?.porCodigo.get(municipioSelecionado) : undefined
    let chave: string
    let caixa: [number, number, number, number] | LngLatBoundsLike
    let zoomMax = 8
    if (municipioSelecionado && limitesAtuais?.caixas.has(municipioSelecionado)) {
      chave = `m${municipioSelecionado}`
      caixa = limitesAtuais.caixas.get(municipioSelecionado)!
      zoomMax = 11
    } else if (m && !m.temPoligono) {
      chave = `m${m.codigo}`
      caixa = [m.lng - 0.15, m.lat - 0.15, m.lng + 0.15, m.lat + 0.15]
      zoomMax = 11
    } else if (municipioSelecionado && statusUF === 'carregando') {
      return // espera os limites para ir direto à cidade
    } else if (ufSelecionada) {
      chave = `uf${ufSelecionada}`
      caixa = ESTADOS.find((e) => e.sigla === ufSelecionada)!.bbox as [number, number, number, number]
    } else {
      chave = 'br'
      caixa = LIMITES_BRASIL
    }
    if (chave === ultimoEnquadramento.current) return
    ultimoEnquadramento.current = chave
    const reduzirMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    mapa.fitBounds(caixa as LngLatBoundsLike, {
      padding: obterMargens(),
      maxZoom: zoomMax,
      duration: reduzirMovimento ? 0 : 900,
      essential: true,
    })
  }, [ufSelecionada, municipioSelecionado, limitesAtuais, indice, statusUF, pronto, obterMargens])

  return (
    <div className="mapa">
      <div ref={containerRef} className="mapa__canvas" aria-label="Mapa interativo do Brasil" role="region" />
      {dica && (
        <div className="mapa__dica" aria-hidden="true">
          <strong>{dica}</strong> · clique para abrir
        </div>
      )}
      {statusUF === 'carregando' && (
        <div className="mapa__aviso" role="status">
          <span className="spinner spinner--mini" aria-hidden="true" /> Carregando cidades…
        </div>
      )}
      {statusUF === 'erro' && (
        <div className="mapa__aviso mapa__aviso--erro" role="alert">
          Não foi possível carregar as cidades.
          <button onClick={() => setTentativaUF((t) => t + 1)}>Tentar de novo</button>
        </div>
      )}
    </div>
  )
}

function adicionarCamadas(mapa: MapLibre, estados: FeatureCollection) {
  if (mapa.getSource('estados')) return
  const estilo = mapa.getStyle()
  const temFontes = !!estilo.glyphs
  // Preenchimentos ficam abaixo dos nomes de cidades do mapa base
  const primeiroRotulo = estilo.layers.find((l) => l.type === 'symbol')?.id
  const estado = (chave: string): ['boolean', ['feature-state', string], boolean] => ['boolean', ['feature-state', chave], false]

  mapa.addSource('estados', { type: 'geojson', data: estados, promoteId: 'sigla' })
  mapa.addSource('municipios', { type: 'geojson', data: VAZIO, promoteId: 'codigo' })
  mapa.addSource('contorno-uf', { type: 'geojson', data: VAZIO })
  mapa.addSource('cidades-com-grupos', { type: 'geojson', data: VAZIO })
  mapa.addSource('cidade-sem-limite', { type: 'geojson', data: VAZIO })

  mapa.addLayer(
    {
      id: 'estados-preenchimento',
      type: 'fill',
      source: 'estados',
      paint: {
        'fill-color': ['case', estado('apagado'), COR_ESCURA, COR_MARCA],
        'fill-opacity': [
          'case',
          estado('selecionado'), 0,
          ['all', estado('apagado'), estado('hover')], 0.22,
          estado('apagado'), 0.34,
          estado('hover'), 0.34,
          0.13,
        ],
      },
    },
    primeiroRotulo,
  )
  mapa.addLayer(
    {
      id: 'estados-contorno',
      type: 'line',
      source: 'estados',
      paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 8, 2] },
    },
    primeiroRotulo,
  )
  mapa.addLayer(
    {
      id: 'municipios-preenchimento',
      type: 'fill',
      source: 'municipios',
      paint: {
        'fill-color': ['case', estado('selecionado'), COR_MARCA, estado('temGrupos'), COR_VIVA, '#ffffff'],
        'fill-opacity': [
          'case',
          estado('selecionado'), 0.32,
          ['all', estado('temGrupos'), estado('hover')], 0.55,
          estado('temGrupos'), 0.4,
          estado('hover'), 0.55,
          0.12,
        ],
      },
    },
    primeiroRotulo,
  )
  mapa.addLayer(
    {
      id: 'municipios-contorno',
      type: 'line',
      source: 'municipios',
      paint: {
        'line-color': COR_MARCA,
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.35, 10, 0.7],
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.4, 9, 1, 12, 1.8],
      },
    },
    primeiroRotulo,
  )
  mapa.addLayer({
    id: 'estado-selecionado-contorno',
    type: 'line',
    source: 'contorno-uf',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': COR_MARCA, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 2, 9, 3.5] },
  })
  mapa.addLayer({
    id: 'municipio-selecionado-contorno',
    type: 'line',
    source: 'municipios',
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': COR_ESCURA,
      'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2, 11, 3.5],
      'line-opacity': ['case', estado('selecionado'), 1, 0],
    },
  })
  mapa.addLayer({
    id: 'cidade-sem-limite',
    type: 'circle',
    source: 'cidade-sem-limite',
    paint: {
      'circle-radius': 9,
      'circle-color': COR_MARCA,
      'circle-opacity': 0.35,
      'circle-stroke-color': COR_ESCURA,
      'circle-stroke-width': 2.5,
    },
  })
  // Indicadores: cidades que têm grupos
  mapa.addLayer({
    id: 'cidades-com-grupos',
    type: 'circle',
    source: 'cidades-com-grupos',
    paint: {
      'circle-color': COR_MARCA,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, ['min', ['+', 4, ['get', 'total']], 9], 8, ['min', ['+', 9, ['get', 'total']], 16]],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  })
  if (temFontes) {
    mapa.addLayer({
      id: 'cidades-com-grupos-total',
      type: 'symbol',
      source: 'cidades-com-grupos',
      minzoom: 5,
      layout: {
        'text-field': ['to-string', ['get', 'total']],
        'text-font': ['Noto Sans Bold'],
        'text-size': 11,
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#ffffff' },
    })
  }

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
  if (temFontes) {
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
