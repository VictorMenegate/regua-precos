import { useEffect, useRef, useState } from 'react'
import type { MudancaRegra } from '../../core/impacto.ts'
import { Confirmar, ResumoImpacto, TabelaImpacto } from '../Impacto.tsx'
import { useDados } from '../kit/api.ts'
import { dataHora } from '../kit/formato.ts'
import { Botao, Cartao, Estado, Selo, Topo } from '../kit/ui.tsx'
import { CAMPO, verValor } from '../rotulos.ts'
import type { ImpactoApi, PropsTela, VersaoApi } from '../tipos.ts'

const MUDANCA = { nova: ['Nova', 'bom'], alterada: ['Alterada', 'destaque'], removida: ['Removida', 'ruim'] } as const

export function Historico(p: PropsTela & { id?: string }) {
  const lista = useDados<(VersaoApi & { mudaram: number })[]>('/api/versoes')
  const aberta = Number(p.id) || p.estado.versao
  const nav = useRef<HTMLElement>(null)
  // No celular a lista corre de lado; traz a versão aberta para a vista.
  useEffect(() => {
    const [lateral, item] = [nav.current, nav.current?.querySelector<HTMLElement>('[aria-current]')]
    if (lateral && item) lateral.scrollLeft = item.offsetLeft - lateral.offsetLeft - 16
  }, [aberta, lista.dados])
  return (
    <>
      <Topo titulo="Histórico" />
      <Estado {...lista}>
        <div className="linha-tempo">
          <nav aria-label="Versões" ref={nav}>
            {lista.dados?.map((v) => (
              <a key={v.id} href={`#/historico/${v.id}`} aria-current={v.id === aberta ? 'true' : undefined}>
                <span><b>v{v.id}</b> {dataHora(v.criada_em)}</span>
                {v.motivo}
                <small>{v.autor} · {v.mudaram} {v.mudaram === 1 ? 'preço' : 'preços'}</small>
              </a>
            ))}
          </nav>
          <Versao key={aberta} {...p} id={aberta} />
        </div>
      </Estado>
    </>
  )
}

function Versao(p: PropsTela & { id: number }) {
  const r = useDados<ImpactoApi & { versao: VersaoApi; atual: number }>(`/api/versoes/${p.id}`)
  const [voltando, setVoltando] = useState<number | null>(null)
  const v = r.dados?.versao
  return (
    <div className="grade pilha versao">
      <Estado {...r}>{r.dados && v && <>
        <div className="topo">
          <div><h2>{v.motivo}</h2><p>v{v.id} · {v.autor} · {dataHora(v.criada_em)}{v.volta_a && ` · igual à v${v.volta_a}`}</p></div>
          {v.id === r.dados.atual
            ? <div className="acoes"><Selo tom="bom">Em vigor</Selo>{v.id > 1 && <Botao onClick={() => setVoltando(v.id - 1)}>Voltar à v{v.id - 1}</Botao>}</div>
            : <Botao onClick={() => setVoltando(v.id)}>Voltar a esta versão</Botao>}
        </div>
        {r.dados.mudancas.length > 0 && <Cartao titulo="Regras"><ul className="diferencas">{r.dados.mudancas.map((m) => <Diferencas key={m.id} m={m} estado={p.estado} />)}</ul></Cartao>}
        <ResumoImpacto r={r.dados.resumo} />
        <Cartao titulo="Preços"><TabelaImpacto linhas={r.dados.linhas} estado={p.estado} /></Cartao>
      </>}</Estado>
      {voltando !== null && <Confirmar {...p} titulo={`Voltar à v${voltando}`} mudanca={{ tipo: 'voltar', versao: voltando }} motivo={`Voltar à v${voltando}`} rotulo="Voltar" aoFechar={() => setVoltando(null)} />}
    </div>
  )
}

function Diferencas({ m, estado }: { m: MudancaRegra; estado: PropsTela['estado'] }) {
  // Em regra nova ou removida, o nome já está no título e "ligada" é o esperado.
  const campos = m.tipo === 'alterada' ? m.campos : m.campos.filter((c) => c.campo !== 'nome' && !(c.campo === 'ativa' && (c.depois ?? c.antes)))
  return (
    <li>
      <div><b>{m.nome}</b> <Selo tom={MUDANCA[m.tipo][1]}>{MUDANCA[m.tipo][0]}</Selo></div>
      <dl>{campos.map((c) => (
        <div key={c.campo}><dt>{CAMPO[c.campo]}</dt><dd>
          {m.tipo !== 'nova' && <del>{verValor(c.campo, c.antes, estado.canais)}</del>}
          {m.tipo !== 'removida' && <ins>{verValor(c.campo, c.depois, estado.canais)}</ins>}
        </dd></div>))}</dl>
    </li>
  )
}
