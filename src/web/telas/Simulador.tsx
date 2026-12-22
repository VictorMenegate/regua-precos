import { useState } from 'react'
import { completo, resolverParametros } from '../../core/escopo.ts'
import { compor, defeitoFaixas, resolver, type Tentativa } from '../../core/preco.ts'
import { CAMPOS, type Campo, type Parametros } from '../../core/tipos.ts'
import { Dinheiro, EditorFaixas, SeletorFinal, Taxa } from '../campos.tsx'
import { dinheiro, pct } from '../kit/formato.ts'
import { ir, useRota } from '../kit/rota.ts'
import { Botao, Campo as Rotulo, Cartao, Selo, Tabela, Vazio, type Tom } from '../kit/ui.tsx'
import { Regua } from '../Regua.tsx'
import { bps, CAMPO, temNaN } from '../rotulos.ts'
import type { EstadoApp } from '../tipos.ts'

const TRECHO: Record<Tentativa['situacao'], [string, Tom]> = {
  exata: ['Fecha', 'bom'], folga: ['Rende acima do alvo', 'bom'], passa: ['Sai da faixa', 'neutro'],
  arredonda: ['Final sai da faixa', 'aviso'], impossivel: ['Passa de 100%', 'ruim'],
}

export function Simulador({ estado }: { estado: EstadoApp }) {
  const { busca } = useRota()
  const { produtos, canais } = estado
  const produto = produtos.find((p) => p.sku === busca.get('sku')) ?? produtos.find((p) => p.sku === 'FUR-013') ?? produtos[0]
  const canal = canais.find((c) => c.id === busca.get('canal')) ?? canais.find((c) => c.id === 'mercadao') ?? canais[0]
  if (!produto || !canal) return <Vazio>Cadastre um produto no catálogo</Vazio>
  const abrir = (sku: string, c: string) => ir(`/?sku=${encodeURIComponent(sku)}&canal=${c}`)
  return (
    <>
      <header className="escolha">
        <h1 className="so-leitor">Simulador</h1>
        <select aria-label="Produto" value={produto.sku} onChange={(e) => abrir(e.target.value, canal.id)}>
          {estado.categorias.map((cat) => <optgroup key={cat} label={cat}>{produtos.filter((p) => p.categoria === cat).map((p) => <option key={p.sku} value={p.sku}>{p.nome}</option>)}</optgroup>)}
        </select>
        <div className="opcoes" role="group" aria-label="Canal">
          {canais.map((c) => <button type="button" key={c.id} aria-pressed={c.id === canal.id} onClick={() => abrir(produto.sku, c.id)}>{c.nome}</button>)}
        </div>
      </header>
      <Conta key={`${produto.sku}|${canal.id}`} estado={estado} sku={produto.sku} canal={canal.id} />
    </>
  )
}

function Conta({ estado, sku, canal }: { estado: EstadoApp; sku: string; canal: string }) {
  const produto = estado.produtos.find((p) => p.sku === sku)!
  const [ajustes, setAjustes] = useState<Partial<Parametros>>({})
  const [custo, setCusto] = useState(produto.custo)
  const [livre, setLivre] = useState<number | null>(null)
  const { parametros: daRegra, origem, faltando } = resolverParametros(estado.regras, produto, canal)
  const p = { ...daRegra, ...ajustes }
  if (!completo(p)) {
    return <Cartao><Vazio>Nenhuma regra define {faltando.map((c) => CAMPO[c].toLowerCase()).join(', ')} para este produto. <a href="#/regras/nova">Criar regra</a></Vazio></Cartao>
  }
  const ajustou = Object.keys(ajustes).length > 0
  const ajustar = (a: Partial<Parametros>) => { if (!temNaN(a)) { setAjustes({ ...ajustes, ...a }); setLivre(null) } }
  const regraDe = (c: Campo) => estado.regras.find((r) => r.id === origem[c])
  const r = resolver(custo, p)
  const preco = livre ?? r.preco
  const c = preco === null ? null : compor(custo, p, preco)
  const outras = r.tentativas.filter((t, i) => t.situacao === 'exata' && i !== r.escolhida).map((t) => dinheiro(t.preco!))
  const margemReal = c && pct(c.lucro / c.preco)

  const veredito = () => {
    if (livre !== null && c) return <>Preço em teste, com margem de <b className={c.margem >= p.margem ? 'tom-bom' : 'tom-ruim'}>{margemReal}</b></>
    if (r.situacao === 'sem_solucao') return <span className="tom-ruim">Nenhum preço chega a {bps(p.margem)}. Com estas taxas, a margem fica sempre abaixo de {bps(Math.max(0, r.limiteMargem))}.</span>
    if (r.situacao === 'folga') return <>Nenhum preço dá {bps(p.margem)} exatos, porque a taxa muda antes. Este é o menor que passa: {margemReal}.</>
    return <>Menor preço com margem de {bps(p.margem)}.{outras.length > 0 && ` Também fecha em ${outras.join(' e ')}, em outra faixa.`}</>
  }
  return (
    <>
      <section className="cartao palco">
        <div className="veredito">
          <div>
            <p className="preco-grande">{preco === null ? 'Sem preço' : dinheiro(preco)}</p>
            <p className="mudo">{veredito()}</p>
          </div>
          <div className="acoes">
            {livre !== null && <Botao onClick={() => setLivre(null)}>Voltar ao calculado</Botao>}
            {(ajustou || custo !== produto.custo) && <Botao onClick={() => { setAjustes({}); setCusto(produto.custo); setLivre(null) }}>Desfazer ajustes</Botao>}
            {ajustou && <Botao tipo="primario" onClick={() => ir(`/regras/nova?${new URLSearchParams({ sku, canal, ajustes: JSON.stringify(ajustes) })}`)}>Virar regra</Botao>}
          </div>
        </div>
        <Regua custo={custo} parametros={p} resultado={r} composicao={c} livre={livre !== null} aoArrastar={setLivre} />
      </section>
      <div className="grade g2">
        <Cartao titulo="Ajustar">
          <div className="ajustes">
            <div className="campo ajuste-margem">
              <label htmlFor="margem">Margem líquida</label>
              <div>
                <input id="margem" type="range" min={0} max={9000} step={50} value={p.margem} onChange={(e) => ajustar({ margem: Number(e.target.value) })} />
                <Taxa rotulo="Margem líquida em %" valor={p.margem} aoMudar={(margem) => ajustar({ margem })} />
              </div>
            </div>
            <Rotulo rotulo="Custo">{(id) => <Dinheiro id={id} valor={custo} aoMudar={(n) => { if (n > 0) { setCusto(n); setLivre(null) } }} />}</Rotulo>
            <Rotulo rotulo="Imposto">{(id) => <Taxa id={id} valor={p.imposto} aoMudar={(imposto) => ajustar({ imposto })} />}</Rotulo>
            <Rotulo rotulo="Frete">{(id) => <Dinheiro id={id} valor={p.frete.valor} aoMudar={(valor) => ajustar({ frete: { ...p.frete, valor } })} />}</Rotulo>
            <Rotulo rotulo="Frete a partir de">{(id) => <Dinheiro id={id} valor={p.frete.aPartirDe} aoMudar={(aPartirDe) => ajustar({ frete: { ...p.frete, aPartirDe } })} />}</Rotulo>
            <div className="campo inteiro"><b className="rotulo">Final</b><SeletorFinal valor={p.final} aoMudar={(final) => ajustar({ final })} /></div>
            <details className="inteiro">
              <summary>Faixas de comissão</summary>
              <Faixas valor={p.comissao} aoMudar={(comissao) => ajustar({ comissao })} />
            </details>
          </div>
        </Cartao>
        <div className="grade pilha">
          <Cartao titulo="Conta por faixa">
            <Tabela linhas={r.tentativas.map((t, i) => ({ ...t, i }))} chave={(t) => t.i} colunas={[
              { titulo: 'Faixa', ver: (t) => (
                <span className={t.i === r.escolhida ? 'escolhida' : ''}>
                  {r.tentativas.length === 1 ? 'Qualquer preço' : t.i === 0 ? `Até ${dinheiro(t.fim - 1)}` : `Desde ${dinheiro(t.inicio)}`}
                  <small>{bps(t.bps)}{t.tarifa > 0 && ` + tarifa ${dinheiro(t.tarifa)}`}{t.frete > 0 && ` + frete ${dinheiro(t.frete)}`}</small>
                </span>) },
              { titulo: 'Ideal', num: true, ver: (t) => (t.ideal === null ? 'Não há' : dinheiro(t.ideal)) },
              { titulo: 'Preço', num: true, ver: (t) => (t.preco === null ? <Selo tom={TRECHO[t.situacao][1]}>{TRECHO[t.situacao][0]}</Selo> : <><b>{dinheiro(t.preco)}</b><small>{TRECHO[t.situacao][0]}</small></>) },
            ]} />
          </Cartao>
          <Cartao titulo="Quem decide">
            <dl className="origens">{CAMPOS.map((campo) => {
              const regra = regraDe(campo)
              return <div key={campo}><dt>{CAMPO[campo]}</dt><dd>{ajustes[campo] !== undefined ? <Selo tom="aviso">Ajuste daqui</Selo> : regra && <a href={`#/regras/${regra.id}`}>{regra.nome}</a>}</dd></div>
            })}</dl>
          </Cartao>
        </div>
      </div>
    </>
  )
}

/** Rascunho próprio: a tabela pode ficar incoerente no meio da digitação, a conta não. */
function Faixas(p: { valor: Parametros['comissao']; aoMudar: (f: Parametros['comissao']) => void }) {
  const [rascunho, setRascunho] = useState(p.valor)
  const [visto, setVisto] = useState(p.valor)
  if (visto !== p.valor) { setVisto(p.valor); setRascunho(p.valor) }
  const defeito = temNaN(rascunho) ? 'Há um valor inválido' : defeitoFaixas(rascunho)
  return <>
    <EditorFaixas valor={rascunho} aoMudar={(f) => { setRascunho(f); if (!temNaN(f) && !defeitoFaixas(f)) { setVisto(f); p.aoMudar(f) } }} />
    {defeito && <p className="tom-ruim">{defeito}</p>}
  </>
}
