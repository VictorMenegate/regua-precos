import { useState } from 'react'
import { FINAIS, type Faixa, type Final } from '../core/tipos.ts'
import { centavos } from './kit/formato.ts'
import { Botao } from './kit/ui.tsx'
import { bps, FINAL, lerBps } from './rotulos.ts'

const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })
const lerReais = (t: string) => { const c = centavos(t); return c === null || c < 0 ? NaN : c }

interface PropsNumero { id?: string; rotulo?: string; valor: number; aoMudar: (n: number) => void }
/** Guarda o texto digitado e devolve número; NaN enquanto o texto não for válido. */
function Numero(p: PropsNumero & { ler: (t: string) => number; ver: (n: number) => string; antes?: string; depois?: string }) {
  const [texto, setTexto] = useState(() => (Number.isNaN(p.valor) ? '' : p.ver(p.valor)))
  const [visto, setVisto] = useState(p.valor)
  if (!Object.is(visto, p.valor)) {
    setVisto(p.valor)
    if (!Object.is(p.ler(texto), p.valor)) setTexto(p.ver(p.valor))
  }
  return (
    <span className="numero">
      {p.antes && <i>{p.antes}</i>}
      <input id={p.id} aria-label={p.rotulo} inputMode="decimal" value={texto} aria-invalid={Number.isNaN(p.ler(texto))}
        onChange={(e) => { setTexto(e.target.value); p.aoMudar(p.ler(e.target.value)) }}
        onBlur={() => { const n = p.ler(texto); if (!Number.isNaN(n)) setTexto(p.ver(n)) }} />
      {p.depois && <i>{p.depois}</i>}
    </span>
  )
}
export const Dinheiro = (p: PropsNumero) => <Numero {...p} ler={lerReais} ver={reais} antes="R$" />
export const Taxa = (p: PropsNumero) => <Numero {...p} ler={lerBps} ver={(n) => bps(n).slice(0, -1)} depois="%" />

export const SeletorFinal = (p: { valor: Final; aoMudar: (f: Final) => void }) => (
  <div className="opcoes" role="group" aria-label="Final do preço">
    {FINAIS.map((f) => <button type="button" key={f} aria-pressed={f === p.valor} onClick={() => p.aoMudar(f)}>{f === 'centavo' ? 'Exato' : FINAL[f]}</button>)}
  </div>
)

export function EditorFaixas(p: { valor: Faixa[]; aoMudar: (f: Faixa[]) => void }) {
  const trocar = (i: number, f: Partial<Faixa>) => p.aoMudar(p.valor.map((x, n) => (n === i ? { ...x, ...f } : x)))
  const dividir = () => {
    const ultima = p.valor.at(-1)!
    const base = p.valor.at(-2)?.abaixoDe ?? 0
    p.aoMudar([...p.valor.slice(0, -1), { ...ultima, abaixoDe: (Number.isNaN(base) ? 0 : base) + 5000 }, ultima])
  }
  return (
    <div className="faixas-ed">
      <div className="faixas-cab"><span>Abaixo de</span><span>Comissão</span><span>Tarifa</span></div>
      {p.valor.map((f, i) => (
        <div key={`${p.valor.length}-${i}`}>
          {f.abaixoDe === null ? <span className="mudo">{i ? 'Acima' : 'Qualquer preço'}</span> : <Dinheiro rotulo={`Limite da faixa ${i + 1}`} valor={f.abaixoDe} aoMudar={(n) => trocar(i, { abaixoDe: n })} />}
          <Taxa rotulo={`Comissão da faixa ${i + 1}`} valor={f.bps} aoMudar={(n) => trocar(i, { bps: n })} />
          <Dinheiro rotulo={`Tarifa da faixa ${i + 1}`} valor={f.tarifa} aoMudar={(n) => trocar(i, { tarifa: n })} />
          {f.abaixoDe === null ? <span /> : <Botao tipo="fantasma" pequeno aria-label={`Remover faixa ${i + 1}`} onClick={() => p.aoMudar(p.valor.filter((_, n) => n !== i))}>×</Botao>}
        </div>
      ))}
      {p.valor.length < 12 && <Botao pequeno onClick={dividir}>Nova faixa</Botao>}
    </div>
  )
}
