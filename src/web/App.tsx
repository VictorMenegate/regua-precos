import { useDados } from './kit/api.ts'
import { useRota } from './kit/rota.ts'
import { Casca, Estado, Vazio } from './kit/ui.tsx'
import { Catalogo } from './telas/Catalogo.tsx'
import { EditorRegra } from './telas/EditorRegra.tsx'
import { Historico } from './telas/Historico.tsx'
import { Regras } from './telas/Regras.tsx'
import { Simulador } from './telas/Simulador.tsx'
import type { EstadoApp } from './tipos.ts'

export function App() {
  const estado = useDados<EstadoApp>('/api/estado')
  const { caminho, partes: [tela, id] } = useRota()
  const e = estado.dados
  const p = e && { estado: e, recarregar: estado.recarregar }
  return (
    <Casca nome="Régua de Preços" itens={[
      { para: '/', rotulo: 'Simulador' }, { para: '/regras', rotulo: 'Regras', conta: e?.avisos.length },
      { para: '/catalogo', rotulo: 'Catálogo' }, { para: '/historico', rotulo: 'Histórico' },
    ]} rodape={e && `Versão ${e.versao}`}>
      <Estado {...estado}>{p && (
        !tela ? <Simulador estado={p.estado} />
          : tela === 'regras' ? (id ? <EditorRegra key={`${caminho}|${p.estado.versao}`} {...p} id={id} /> : <Regras estado={p.estado} />)
            : tela === 'catalogo' ? <Catalogo {...p} />
              : tela === 'historico' ? <Historico key={p.estado.versao} {...p} id={id} />
                : <Vazio>Página não encontrada</Vazio>
      )}</Estado>
    </Casca>
  )
}
