import { useEffect, useId, useRef, useState } from 'react'
import { enviarSugestao, linkFormularioPreenchido, type DadosSugestao, type TipoSugestao } from '../config'
import type { Grupo, Municipio } from '../types'
import Compartilhar from './Compartilhar'
import { mensagem, urlCidade } from '../lib/compartilhar'

const LINK_GRUPO = /^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?[A-Za-z0-9]{20,24}(?:[/?#].*)?$/i
const MAX_COMENTARIO = 500
/** Envios de menos de 3 s após abrir são quase sempre robôs */
const TEMPO_MINIMO_MS = 3000
const CHAVE_ENVIOS = 'cvb:sugestoes'

const MOTIVOS = ['Link não funciona', 'Não é de compra e venda', 'Golpe ou spam', 'Conteúdo impróprio']

interface Props {
  municipio: Municipio
  tipoInicial: TipoSugestao
  /** Grupo denunciado (quando tipoInicial = 'denuncia') */
  grupo?: Grupo
  aberto: boolean
  onFechar: () => void
}

type Estado = 'editando' | 'enviando' | 'enviado' | 'erro'

export default function Sugestao({ municipio, tipoInicial, grupo, aberto, onFechar }: Props) {
  const denuncia = tipoInicial === 'denuncia'
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [tipo, setTipo] = useState<TipoSugestao>(tipoInicial)
  const [link, setLink] = useState('')
  const [comentario, setComentario] = useState('')
  const [contato, setContato] = useState('')
  const [armadilha, setArmadilha] = useState('')
  const [estado, setEstado] = useState<Estado>('editando')
  const [erros, setErros] = useState<{ link?: string; comentario?: string; geral?: string }>({})
  const abertoEm = useRef(0)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (aberto && !d.open) {
      abertoEm.current = Date.now()
      d.showModal()
    }
    if (!aberto && d.open) d.close()
  }, [aberto])

  const dados = (): DadosSugestao => ({
    tipo,
    cidade: municipio.nome,
    uf: municipio.uf,
    codigoIbge: municipio.codigo,
    link: tipo === 'indicacao' ? link.trim() : denuncia ? (grupo?.link ?? '') : '',
    comentario: comentario.trim(),
    contato: contato.trim(),
  })

  function validar() {
    const e: typeof erros = {}
    if (tipo === 'indicacao' && !LINK_GRUPO.test(link.trim())) {
      e.link = 'Cole o link de convite do grupo (começa com https://chat.whatsapp.com/).'
    }
    if (tipo === 'pedido' && comentario.trim().length < 3) {
      e.comentario = 'Conte rapidinho o que você procura (ex.: bairro, tipo de produto).'
    }
    if (denuncia && comentario.trim().length < 3) {
      e.comentario = 'Escolha um motivo ou conte o que aconteceu.'
    }
    setErros(e)
    return Object.keys(e).length === 0
  }

  async function enviar(ev: React.FormEvent) {
    ev.preventDefault()
    if (!validar()) return
    // Robô: campo invisível preenchido ou envio rápido demais. Finge sucesso e não envia.
    if (armadilha || Date.now() - abertoEm.current < TEMPO_MINIMO_MS) {
      setEstado('enviado')
      return
    }
    // Limite simples por navegador: até 5 sugestões por hora
    const agora = Date.now()
    let envios: number[] = []
    try {
      envios = (JSON.parse(localStorage.getItem(CHAVE_ENVIOS) ?? '[]') as number[]).filter((t) => agora - t < 3_600_000)
    } catch {
      envios = []
    }
    if (envios.length >= 5) {
      setErros({ geral: 'Você já enviou várias sugestões agora. Tente de novo mais tarde.' })
      return
    }
    setEstado('enviando')
    try {
      await enviarSugestao(dados())
      try {
        localStorage.setItem(CHAVE_ENVIOS, JSON.stringify([...envios, agora]))
      } catch {
        /* navegação privada: ignora */
      }
      setEstado('enviado')
    } catch {
      setEstado('erro')
    }
  }

  function fechar() {
    onFechar()
    if (estado === 'enviado') {
      setLink('')
      setComentario('')
      setContato('')
      setEstado('editando')
    }
  }

  return (
    <dialog
      ref={ref}
      className="sugestao"
      onClose={fechar}
      onClick={(e) => e.target === ref.current && fechar()}
      aria-labelledby={`${id}-titulo`}
    >
      <div className="sugestao__conteudo">
        <button className="sobre__fechar" onClick={fechar} aria-label="Fechar" type="button">
          ×
        </button>

        {estado === 'enviado' ? (
          <div className="sugestao__ok">
            <div className="sugestao__ok-icone" aria-hidden="true">
              ✓
            </div>
            <h2 id={`${id}-titulo`}>
              {denuncia ? 'Denúncia recebida' : tipo === 'indicacao' ? 'Pronto, grupo enviado!' : 'Recebemos seu pedido!'}
            </h2>
            <p>
              {denuncia
                ? 'Obrigado por avisar. Vamos olhar esse grupo e tirá-lo do mapa se houver problema.'
                : tipo === 'pedido'
                  ? `Vamos procurar um grupo para ${municipio.nome}. Quando ele entrar no mapa, aparece aqui.`
                  : `Ele entra no mapa de ${municipio.nome} automaticamente em até 15 minutos.`}
            </p>
            {!denuncia && (
              <>
            <p className="sugestao__chamada">
              <strong>Agora chame seus vizinhos!</strong>{' '}
              {tipo === 'pedido' ? `Quanto mais gente pedir, mais rápido ${municipio.nome} ganha grupos.` : 'Divulgue o grupo e o mapa da cidade.'}
            </p>
            <Compartilhar
              texto={mensagem(tipo === 'pedido' ? 'pediu-grupo' : 'indicou-grupo', { municipio })}
              link={urlCidade(municipio)}
              rotulo="Compartilhar no WhatsApp"
              variante="destaque"
            />
              </>
            )}
            <button className="botao botao--neutro botao--largo sugestao__voltar" type="button" onClick={fechar}>
              Voltar ao mapa
            </button>
          </div>
        ) : (
          <form onSubmit={enviar} noValidate>
            <p className="painel__sobretitulo">
              {municipio.nome} · {municipio.uf}
            </p>
            <h2 id={`${id}-titulo`}>{denuncia ? `Denunciar “${grupo?.nome ?? 'grupo'}”` : `Sugestão para ${municipio.nome}`}</h2>

            {denuncia && (
              <div className="motivos" role="group" aria-label="Motivo">
                {MOTIVOS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`chip chip--nome${comentario.startsWith(m) ? ' is-ativo' : ''}`}
                    onClick={() => setComentario((c) => (c.startsWith(m) ? c : `${m}. ${c.replace(/^[^.]*\.\s*/, '')}`.trim()))}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}

            {!denuncia && (
            <fieldset className="sugestao__tipos">
              <legend className="visualmente-oculto">O que você quer fazer?</legend>
              <label className={tipo === 'pedido' ? 'is-ativo' : ''}>
                <input type="radio" name="tipo" checked={tipo === 'pedido'} onChange={() => setTipo('pedido')} />
                <strong>Quero um grupo aqui</strong>
                <span>Peça um grupo de compra e venda para a sua região</span>
              </label>
              <label className={tipo === 'indicacao' ? 'is-ativo' : ''}>
                <input type="radio" name="tipo" checked={tipo === 'indicacao'} onChange={() => setTipo('indicacao')} />
                <strong>Conheço um grupo</strong>
                <span>Indique um grupo que já existe</span>
              </label>
            </fieldset>
            )}

            {tipo === 'indicacao' && (
              <div className="campo">
                <label htmlFor={`${id}-link`}>Link de convite do grupo</label>
                <input
                  id={`${id}-link`}
                  type="url"
                  inputMode="url"
                  placeholder="https://chat.whatsapp.com/..."
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  aria-invalid={!!erros.link}
                  aria-describedby={erros.link ? `${id}-erro-link` : undefined}
                  maxLength={200}
                />
                {erros.link && (
                  <p className="campo__erro" id={`${id}-erro-link`}>
                    {erros.link}
                  </p>
                )}
              </div>
            )}

            <div className="campo">
              <label htmlFor={`${id}-comentario`}>
                {denuncia ? 'O que aconteceu?' : tipo === 'pedido' ? 'Comentário' : 'Comentário (opcional)'}
              </label>
              <textarea
                id={`${id}-comentario`}
                rows={3}
                maxLength={MAX_COMENTARIO}
                placeholder={
                  denuncia
                    ? 'Ex.: o link não abre / pediram pagamento adiantado.'
                    : tipo === 'pedido'
                    ? 'Ex.: Moro no bairro Centro e procuro um grupo de desapegos.'
                    : 'Ex.: Grupo ativo, com mais de 500 pessoas.'
                }
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                aria-invalid={!!erros.comentario}
                aria-describedby={erros.comentario ? `${id}-erro-comentario` : undefined}
              />
              <div className="campo__rodape">
                {erros.comentario ? (
                  <p className="campo__erro" id={`${id}-erro-comentario`}>
                    {erros.comentario}
                  </p>
                ) : (
                  <span />
                )}
                <span className="campo__contador">
                  {comentario.length}/{MAX_COMENTARIO}
                </span>
              </div>
            </div>

            <div className="campo">
              <label htmlFor={`${id}-contato`}>Seu contato, se quiser ser avisado (opcional)</label>
              <input
                id={`${id}-contato`}
                type="text"
                placeholder="WhatsApp ou e-mail"
                value={contato}
                onChange={(e) => setContato(e.target.value)}
                maxLength={100}
                autoComplete="off"
              />
            </div>

            {/* Armadilha para robôs: invisível para pessoas */}
            <div className="armadilha" aria-hidden="true">
              <label>
                Não preencha
                <input tabIndex={-1} autoComplete="off" value={armadilha} onChange={(e) => setArmadilha(e.target.value)} />
              </label>
            </div>

            {erros.geral && <p className="campo__erro">{erros.geral}</p>}
            {estado === 'erro' && (
              <p className="campo__erro">
                Não foi possível enviar agora. Verifique sua conexão ou{' '}
                <a href={linkFormularioPreenchido(dados())} target="_blank" rel="noopener noreferrer">
                  envie pelo formulário do Google
                </a>
                .
              </p>
            )}

            <button className="botao botao--largo" type="submit" disabled={estado === 'enviando'}>
              {estado === 'enviando' ? 'Enviando…' : denuncia ? 'Enviar denúncia' : tipo === 'indicacao' ? 'Publicar grupo' : 'Enviar pedido'}
            </button>
            <p className="nota">
              {tipo === 'indicacao'
                ? 'O grupo entra no mapa automaticamente. Indique só grupos públicos de compra e venda; grupos com problema são removidos.'
                : 'Não compartilhamos seu contato.'}
            </p>
          </form>
        )}
      </div>
    </dialog>
  )
}
