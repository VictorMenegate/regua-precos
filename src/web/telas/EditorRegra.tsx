import { useState, type ReactNode } from 'react'
import { defeitoFaixas } from '../../core/preco.ts'
import { CAMPOS, type Campo, type Parametros } from '../../core/tipos.ts'
import { Dinheiro, EditorFaixas, SeletorFinal, Taxa } from '../campos.tsx'
import { Confirmar, Publicar, ResumoImpacto, TabelaImpacto, useImpacto } from '../Impacto.tsx'
import { useRota } from '../kit/rota.ts'
import { Botao, Campo as Rotulo, Cartao, Estado, Topo, Vazio } from '../kit/ui.tsx'
import { CAMPO, lerBps, temNaN, textoAviso } from '../rotulos.ts'
import type { EstadoApp, Mudanca, PropsTela, RegraEditada } from '../tipos.ts'

const PADRAO: Parametros = { margem: 1800, imposto: 800, comissao: [{ abaixoDe: null, bps: 1200, tarifa: 0 }], frete: { valor: 0, aPartirDe: 0 }, final: '90' }

function inicial(estado: EstadoApp, id: string, busca: URLSearchParams): RegraEditada | null {
  const margem = lerBps(busca.get('margem') ?? '')
  const extra = Number.isNaN(margem) ? {} : { margem }
  if (id !== 'nova') {
    const r = estado.regras.find((x) => String(x.id) === id)
    return r ? { ...r, parametros: { ...r.parametros, ...extra } } : null
  }
  let ajustes: Partial<Parametros> = {}
  try {
    const lido = JSON.parse(busca.get('ajustes') ?? '{}') as Partial<Parametros>
    ajustes = Object.fromEntries(CAMPOS.filter((c) => lido[c] !== undefined).map((c) => [c, lido[c]]))
  } catch { /* endereço editado à mão: começa vazia */ }
  const produto = estado.produtos.find((x) => x.sku === busca.get('sku'))
  const canal = estado.canais.find((c) => c.id === busca.get('canal'))
  // Vinda do simulador, a regra precisa vencer as que já decidem aquele produto.
  const topo = Math.max(0, ...estado.regras.filter((r) => r.ativa).map((r) => r.prioridade))
  return {
    id: null, nome: produto ? [produto.nome, canal?.nome].filter(Boolean).join(' · ').slice(0, 60) : '', ativa: true,
    prioridade: produto ? Math.min(999, topo + 10) : 10,
    canal: canal?.id ?? null, categoria: null, sku: produto?.sku ?? null, parametros: { ...ajustes, ...extra },
  }
}

function defeitoDe(r: RegraEditada): string | null {
  if (r.nome.trim().length < 2) return 'Dê um nome à regra'
  if (!Number.isInteger(r.prioridade) || r.prioridade < 0 || r.prioridade > 999) return 'A prioridade vai de 0 a 999'
  if (!CAMPOS.some((c) => r.parametros[c] !== undefined)) return 'Marque ao menos um parâmetro'
  if (temNaN(r.parametros)) return 'Há um valor inválido'
  return r.parametros.comissao ? defeitoFaixas(r.parametros.comissao) : null
}

export function EditorRegra(p: PropsTela & { id: string }) {
  const { estado } = p
  const { busca } = useRota()
  const [regra, setRegra] = useState(() => inicial(estado, p.id, busca))
  const [excluindo, setExcluindo] = useState(false)
  const defeito = regra && defeitoDe(regra)
  const mudanca: Mudanca | null = regra && !defeito ? { tipo: 'salvar', regra } : null
  const impacto = useImpacto(mudanca)
  if (!regra) return <Cartao><Vazio>Esta regra não existe mais. <a href="#/regras">Ver regras</a></Vazio></Cartao>

  const q = regra.parametros
  const mudar = (m: Partial<RegraEditada>) => setRegra({ ...regra, ...m })
  const por = <C extends Campo>(c: C, v: Parametros[C]) => mudar({ parametros: { ...q, [c]: v } })
  const alternar = (c: Campo) => {
    const { [c]: atual, ...resto } = q
    mudar({ parametros: atual === undefined ? { ...resto, [c]: PADRAO[c] } : resto })
  }
  const editores: Record<Campo, () => ReactNode> = {
    margem: () => <Taxa rotulo="Margem" valor={q.margem!} aoMudar={(v) => por('margem', v)} />,
    imposto: () => <Taxa rotulo="Imposto" valor={q.imposto!} aoMudar={(v) => por('imposto', v)} />,
    comissao: () => <EditorFaixas valor={q.comissao!} aoMudar={(v) => por('comissao', v)} />,
    frete: () => (
      <div className="linha-flex frete-ed">
        <Dinheiro rotulo="Valor do frete" valor={q.frete!.valor} aoMudar={(valor) => por('frete', { ...q.frete!, valor })} />
        <span className="mudo">a partir de</span>
        <Dinheiro rotulo="Frete a partir de" valor={q.frete!.aPartirDe} aoMudar={(aPartirDe) => por('frete', { ...q.frete!, aPartirDe })} />
      </div>),
    final: () => <SeletorFinal valor={q.final!} aoMudar={(v) => por('final', v)} />,
  }
  const escolherAlvo = (v: string) => {
    const valor = v.slice(4) || null
    mudar({ sku: v.startsWith('sku:') ? valor : null, categoria: v.startsWith('cat:') ? valor : null })
  }
  const d = impacto.dados
  const idFinal = regra.id ?? d?.mudancas.find((m) => m.tipo === 'nova')?.id
  const nomes = [...estado.regras.filter((r) => r.id !== idFinal), ...(idFinal === undefined ? [] : [{ id: idFinal, nome: regra.nome }])]
  const avisos = d?.avisos.filter((a) => a.regra === idFinal || !estado.avisos.some((x) => x.regra === a.regra && x.tipo === a.tipo)) ?? []

  return (
    <>
      <Topo titulo={regra.id === null ? 'Nova regra' : regra.nome || 'Regra'} sub={<a href="#/regras">Todas as regras</a>}>
        {regra.id !== null && <Botao tipo="perigo" onClick={() => setExcluindo(true)}>Excluir</Botao>}
      </Topo>
      <div className="oficina">
        <Cartao>
          <div className="form-regra">
            <Rotulo rotulo="Nome">{(id) => <input id={id} value={regra.nome} maxLength={60} onChange={(e) => mudar({ nome: e.target.value })} />}</Rotulo>
            <div className="dupla">
              <Rotulo rotulo="Produtos">{(id) => (
                <select id={id} value={regra.sku ? `sku:${regra.sku}` : regra.categoria ? `cat:${regra.categoria}` : ''} onChange={(e) => escolherAlvo(e.target.value)}>
                  <option value="">Todos</option>
                  <optgroup label="Categoria">{estado.categorias.map((c) => <option key={c} value={`cat:${c}`}>{c}</option>)}</optgroup>
                  <optgroup label="Produto">{estado.produtos.map((x) => <option key={x.sku} value={`sku:${x.sku}`}>{x.nome}</option>)}</optgroup>
                </select>)}</Rotulo>
              <Rotulo rotulo="Canal">{(id) => <select id={id} value={regra.canal ?? ''} onChange={(e) => mudar({ canal: e.target.value || null })}><option value="">Todos</option>{estado.canais.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>}</Rotulo>
              <Rotulo rotulo="Prioridade">{(id) => <input id={id} type="number" min={0} max={999} value={Number.isNaN(regra.prioridade) ? '' : regra.prioridade} onChange={(e) => mudar({ prioridade: e.target.valueAsNumber })} />}</Rotulo>
              <label className="ligada"><input type="checkbox" checked={regra.ativa} onChange={(e) => mudar({ ativa: e.target.checked })} />Ligada</label>
            </div>
            <div className="parametros">
              {CAMPOS.map((c) => (
                <div key={c} className={q[c] === undefined ? 'herda' : ''}>
                  <label><input type="checkbox" checked={q[c] !== undefined} onChange={() => alternar(c)} />{CAMPO[c]}</label>
                  {q[c] === undefined ? <span className="mudo">Herda</span> : editores[c]()}
                </div>
              ))}
            </div>
          </div>
        </Cartao>
        <div className="grade pilha">
          <Cartao><Publicar {...p} mudanca={mudanca} impacto={d} emDia={impacto.emDia} /></Cartao>
          {defeito ? <div className="erro" role="status">{defeito}</div> : (
            <Estado carregando={!d && !impacto.erro} erro={impacto.erro}>{d && (
              <div className={`grade pilha ${impacto.emDia ? '' : 'recalculando'}`}>
                <ResumoImpacto r={d.resumo} />
                {avisos.map((a) => <p key={a.regra} className="alerta"><b>{nomes.find((r) => r.id === a.regra)?.nome}</b>. {textoAviso(a, nomes)}</p>)}
                <Cartao titulo="Impacto no catálogo"><TabelaImpacto linhas={d.linhas} estado={estado} /></Cartao>
              </div>)}
            </Estado>)}
        </div>
      </div>
      {excluindo && regra.id !== null && <Confirmar {...p} titulo={`Excluir “${regra.nome}”`} mudanca={{ tipo: 'excluir', id: regra.id }} motivo={`Excluir ${regra.nome}`} rotulo="Excluir" aoFechar={() => setExcluindo(false)} />}
    </>
  )
}
