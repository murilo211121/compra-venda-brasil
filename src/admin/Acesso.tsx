import { useState } from 'react'
import { REPOSITORIO } from '../config'
import { abrirCofre, apagarCofre, guardarToken, salvarSessao, temCofre } from './cofre'
import { lerGrupos } from './github'

const LINK_NOVA_CHAVE = 'https://github.com/settings/personal-access-tokens/new'

export default function Acesso({ onEntrar }: { onEntrar: (token: string) => void }) {
  const [modo, setModo] = useState<'login' | 'configurar'>(temCofre() ? 'login' : 'configurar')
  return modo === 'login' ? (
    <Login onEntrar={onEntrar} onReconfigurar={() => setModo('configurar')} />
  ) : (
    <Configurar onEntrar={onEntrar} />
  )
}

function Login({ onEntrar, onReconfigurar }: { onEntrar: (t: string) => void; onReconfigurar: () => void }) {
  const [usuario, setUsuario] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    setOcupado(true)
    setErro('')
    const token = await abrirCofre(usuario, senha)
    setOcupado(false)
    if (!token) return setErro('Usuário ou senha incorretos.')
    salvarSessao(token)
    onEntrar(token)
  }

  return (
    <Cartao titulo="Entrar no painel">
      <form onSubmit={entrar} className="adm-form">
        <Campo rotulo="Usuário">
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" autoCapitalize="none" required />
        </Campo>
        <Campo rotulo="Senha">
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required />
        </Campo>
        {erro && <p className="adm-erro" role="alert">{erro}</p>}
        <button className="botao botao--largo" disabled={ocupado}>
          {ocupado ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
      <button
        className="adm-link"
        onClick={() => {
          if (window.confirm('Apagar o acesso salvo neste aparelho e configurar de novo com uma chave do GitHub?')) {
            apagarCofre()
            onReconfigurar()
          }
        }}
      >
        Esqueci a senha / usar outra chave
      </button>
    </Cartao>
  )
}

function Configurar({ onEntrar }: { onEntrar: (t: string) => void }) {
  const [token, setToken] = useState('')
  const [usuario, setUsuario] = useState('admin')
  const [senha, setSenha] = useState('')
  const [confirma, setConfirma] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    setErro('')
    const t = token.trim()
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(t)) return setErro('A chave deve começar com github_pat_ (copie ela inteira).')
    if (!usuario.trim()) return setErro('Informe um usuário.')
    if (senha.length < 4) return setErro('A senha precisa ter pelo menos 4 caracteres.')
    if (senha !== confirma) return setErro('As senhas não conferem.')
    setOcupado(true)
    try {
      await lerGrupos(t) // confirma que a chave acessa o repositório
      await guardarToken(t, usuario, senha)
      salvarSessao(t)
      onEntrar(t)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível validar a chave.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Cartao titulo="Configurar o painel neste aparelho">
      <p className="adm-texto">
        Na primeira vez em cada celular ou computador, cole uma chave de acesso do GitHub. Ela fica guardada{' '}
        <strong>só neste aparelho</strong>, protegida pelo usuário e senha que você escolher.
      </p>
      <details className="adm-passos">
        <summary>Como criar a chave (2 minutos)</summary>
        <ol>
          <li>
            Abra{' '}
            <a href={LINK_NOVA_CHAVE} target="_blank" rel="noopener noreferrer">
              github.com → nova chave
            </a>{' '}
            (entre na sua conta se pedir).
          </li>
          <li>
            <b>Token name:</b> Painel Compra e Venda. <b>Expiration:</b> a maior opção disponível.
          </li>
          <li>
            <b>Repository access:</b> Only select repositories → <b>{REPOSITORIO.nome}</b>.
          </li>
          <li>
            <b>Permissions → Repository permissions:</b> <b>Contents</b> = Read and write. Opcional: <b>Actions</b> = Read-only (mostra se o site já atualizou).
          </li>
          <li>
            Clique em <b>Generate token</b> e copie a chave (começa com <code>github_pat_</code>).
          </li>
        </ol>
      </details>
      <form onSubmit={salvar} className="adm-form">
        <Campo rotulo="Chave do GitHub">
          <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" autoCapitalize="none" spellCheck={false} required />
        </Campo>
        <Campo rotulo="Usuário">
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" autoCapitalize="none" required />
        </Campo>
        <Campo rotulo="Senha">
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" required />
        </Campo>
        <Campo rotulo="Repita a senha">
          <input type="password" value={confirma} onChange={(e) => setConfirma(e.target.value)} autoComplete="new-password" required />
        </Campo>
        {erro && <p className="adm-erro" role="alert">{erro}</p>}
        <button className="botao botao--largo" disabled={ocupado}>
          {ocupado ? 'Verificando a chave…' : 'Salvar e entrar'}
        </button>
      </form>
    </Cartao>
  )
}

export function Cartao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <main className="adm-acesso">
      <div className="adm-cartao">
        <p className="painel__sobretitulo">Compra &amp; Venda Brasil · Admin</p>
        <h1>{titulo}</h1>
        {children}
      </div>
    </main>
  )
}

export function Campo({ rotulo, children, dica }: { rotulo: string; children: React.ReactNode; dica?: string }) {
  return (
    <label className="campo">
      <span className="campo__rotulo">{rotulo}</span>
      {children}
      {dica && <span className="campo__dica">{dica}</span>}
    </label>
  )
}
