import { useState } from 'react'
import Acesso from './Acesso'
import { lerSessao } from './cofre'
import PainelAdmin from './PainelAdmin'

export default function AppAdmin() {
  const [token, setToken] = useState<string | null>(lerSessao)
  return token ? <PainelAdmin token={token} onSair={() => setToken(null)} /> : <Acesso onEntrar={setToken} />
}
