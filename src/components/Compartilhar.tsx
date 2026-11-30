import { useState } from 'react'
import { compartilhar, copiar } from '../lib/compartilhar'

interface Props {
  /** Mensagem completa (já com o link) */
  texto: string
  /** Link copiado pelo botão "Copiar link" */
  link: string
  rotulo: string
  variante?: 'destaque' | 'discreto'
}

export default function Compartilhar({ texto, link, rotulo, variante = 'discreto' }: Props) {
  const [copiado, setCopiado] = useState(false)
  return (
    <div className={`compartilhar compartilhar--${variante}`}>
      <button className="compartilhar__principal" onClick={() => void compartilhar(texto)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z" />
        </svg>
        {rotulo}
      </button>
      <button
        className="compartilhar__copiar"
        onClick={async () => {
          if (await copiar(link)) {
            setCopiado(true)
            window.setTimeout(() => setCopiado(false), 2000)
          }
        }}
        aria-label="Copiar link"
        title="Copiar link"
      >
        {copiado ? (
          'Copiado!'
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
          </svg>
        )}
      </button>
    </div>
  )
}
