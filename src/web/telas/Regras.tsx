import { CAMPOS } from '../../core/tipos.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Cartao, Selo, Tabela, Topo } from '../kit/ui.tsx'
import { CAMPO, escopo, resumoCampo, SELO_AVISO, textoAviso } from '../rotulos.ts'
import type { EstadoApp } from '../tipos.ts'

export function Regras({ estado }: { estado: EstadoApp }) {
  const aviso = new Map(estado.avisos.map((a) => [a.regra, a]))
  return (
    <>
      <Topo titulo="Regras" sub="A de cima decide primeiro. O que ela não define vem das de baixo.">
        <Botao tipo="primario" onClick={() => ir('/regras/nova')}>Nova regra</Botao>
      </Topo>
      <Cartao>
        <Tabela linhas={estado.regras} chave={(r) => r.id} aoAbrir={(r) => ir(`/regras/${r.id}`)} vazio="Nenhuma regra" colunas={[
          { titulo: 'Prior.', num: true, largura: '1%', ver: (r) => <span className="prioridade">{r.prioridade}</span> },
          { titulo: 'Regra', ver: (r) => {
            const a = aviso.get(r.id)
            return (
              <div className={`regra-nome ${r.ativa ? '' : 'desligada'}`}>
                <b>{r.nome}</b> {!r.ativa && <Selo>Desligada</Selo>}{a && <Selo tom="aviso">{SELO_AVISO[a.tipo]}</Selo>}
                {a && <small>{textoAviso(a, estado.regras)}</small>}
              </div>)
          } },
          { titulo: 'Vale para', ver: (r) => escopo(r, estado.canais) },
          { titulo: 'Define', ver: (r) => <div className="define">{CAMPOS.filter((c) => r.parametros[c] !== undefined).map((c) => <span key={c} className={aviso.get(r.id)?.campos.includes(c) ? 'morto' : ''}><i>{CAMPO[c]}</i> {resumoCampo(r, c, estado.canais)}</span>)}</div> },
          { titulo: 'Preços', num: true, ver: (r) => estado.alcance[r.id] ?? 0 },
        ]} />
      </Cartao>
    </>
  )
}
