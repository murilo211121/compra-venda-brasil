import { useEffect, useRef } from 'react'

interface Props {
  aberto: boolean
  onFechar: () => void
}

export default function Sobre({ aberto, onFechar }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (aberto && !d.open) d.showModal()
    if (!aberto && d.open) d.close()
  }, [aberto])

  return (
    <dialog
      ref={ref}
      className="sobre"
      onClose={onFechar}
      onClick={(e) => e.target === ref.current && onFechar()}
      aria-labelledby="sobre-titulo"
    >
      <div className="sobre__conteudo">
        <button className="sobre__fechar" onClick={onFechar} aria-label="Fechar">
          ×
        </button>
        <h2 id="sobre-titulo">Como funciona</h2>
        <p>
          Encontre grupos de compra e venda da sua cidade. Descubra comunidades próximas de você e participe de grupos
          locais diretamente pelo WhatsApp.
        </p>
        <ol className="sobre__passos">
          <li>Escolha seu estado no mapa ou pela busca.</li>
          <li>Aproxime e selecione a sua cidade.</li>
          <li>Toque em “Entrar no grupo” para abrir o WhatsApp.</li>
          <li>Conhece um grupo da sua cidade? Use “Indicar”: ele entra no mapa em até 15 minutos. Não tem nenhum? Use “Pedir grupo”.</li>
        </ol>
        <div className="aviso">
          <strong>Importante</strong>
          <ul>
            <li>O Compra &amp; Venda Brasil não administra nenhum grupo de WhatsApp listado. Os grupos são indicados pela comunidade e entram no mapa automaticamente; os que tiverem problema são removidos.</li>
            <li>Entrar em um grupo é decisão sua. Desconfie de ofertas boas demais e use “Denunciar” no grupo se algo estiver errado.</li>
            <li>Nunca faça pagamentos antecipados a desconhecidos e prefira negociar pessoalmente, em local público.</li>
          </ul>
        </div>
        <p className="sobre__rodape">
          Mapa: OpenFreeMap · © OpenMapTiles · dados © colaboradores do OpenStreetMap. Limites territoriais: IBGE.
        </p>
      </div>
    </dialog>
  )
}
