import { useId } from 'react'
import { compor, type Composicao, type Resultado } from '../core/preco.ts'
import type { Parametros } from '../core/tipos.ts'
import { dinheiro, pct } from './kit/formato.ts'
import { bps } from './rotulos.ts'

const PASSOS = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 10000000]

/** Fim da escala: cabe o preço, as outras soluções e o próximo corte de faixa. */
export function escala(custo: number, r: Resultado) {
  const alvo = r.preco ?? custo * 2.5
  const pontos = r.tentativas.flatMap((t) => [t.preco ?? 0, t.inicio]).filter((v) => v <= alvo * 2)
  const bruto = Math.max(alvo * 1.3, ...pontos.map((v) => v * 1.12))
  const passo = PASSOS.find((p) => bruto / p <= 10) ?? PASSOS.at(-1)!
  return { max: Math.ceil(bruto / (passo / 2)) * (passo / 2), passo }
}

interface Props { custo: number; parametros: Parametros; resultado: Resultado; composicao: Composicao | null; livre: boolean; aoArrastar: (preco: number) => void }

export function Regua({ custo, parametros, resultado, composicao, livre, aoArrastar }: Props) {
  const { max, passo } = escala(custo, resultado)
  const x = (v: number) => `${(Math.min(v, max) / max) * 100}%`
  const marcas = Array.from({ length: Math.floor(max / passo) + 1 }, (_, i) => i * passo).filter((v) => v < max * 0.985)
  const preco = composicao?.preco ?? null
  return (
    <div className="bancada">
      <Curva {...{ custo, parametros, resultado, max }} preco={preco} />
      <div className="regua" style={{ '--passo': x(passo / 10) } as React.CSSProperties}>
        <div className="regua-faixas" aria-hidden="true">
          {resultado.tentativas.filter((t) => t.inicio < max).map((t, i) => (
            <span key={t.inicio} className={i % 2 ? 'par' : ''} style={{ left: x(t.inicio === 1 ? 0 : t.inicio), width: `calc(${x(Math.min(t.fim, max))} - ${x(t.inicio === 1 ? 0 : t.inicio)})` }}>
              <b>{bps(t.bps)}{t.tarifa + t.frete > 0 && <em> + {dinheiro(t.tarifa + t.frete)}</em>}</b>
            </span>
          ))}
        </div>
        <div className="regua-marcas" aria-hidden="true">{marcas.map((m, i) => <span key={m} className={i % 2 ? 'impar' : ''} style={{ left: x(m) }}>{m / 100}</span>)}</div>
        {resultado.tentativas.map((t, i) => t.preco !== null && t.preco <= max && t.preco !== preco && (
          <button type="button" key={i} className="regua-outra" style={{ left: x(t.preco) }} title={dinheiro(t.preco)} aria-label={`Testar ${dinheiro(t.preco)}`} onClick={() => aoArrastar(t.preco!)} />
        ))}
        {preco !== null && <div className={`cursor ${livre ? 'cursor-livre' : ''}`} style={{ left: x(preco) }}><i /></div>}
        <input type="range" aria-label="Testar outro preço" min={10} max={max} step={10} value={preco ?? 10} aria-valuetext={preco === null ? 'Sem preço' : dinheiro(preco)}
          onChange={(e) => aoArrastar(Number(e.target.value))} />
      </div>
      {composicao && <Cascata c={composicao} x={x} max={max} imposto={parametros.imposto} />}
    </div>
  )
}

const ALTURA = 100
/** Margem líquida em cada preço possível: os degraus são as trocas de faixa. */
function Curva(p: { custo: number; parametros: Parametros; resultado: Resultado; max: number; preco: number | null }) {
  const id = useId()
  const alvo = p.parametros.margem
  const margem = (v: number) => { const c = compor(p.custo, p.parametros, v); return (c.lucro / v) * 10000 }
  const topo = Math.max(alvo + 800, margem(p.max) + 300, 3000)
  const piso = -1500
  const y = (m: number) => ((topo - Math.max(piso - 500, Math.min(topo + 500, m))) / (topo - piso)) * ALTURA
  const px = (v: number) => (v / p.max) * 1000
  const d = p.resultado.tentativas.filter((t) => t.inicio < p.max).map((t) => {
    const fim = Math.min(t.fim - 1, p.max)
    const n = Math.max(2, Math.ceil(((fim - t.inicio) / p.max) * 160))
    return Array.from({ length: n + 1 }, (_, i) => Math.max(1, Math.round(t.inicio + ((fim - t.inicio) * i) / n)))
      .map((v, i) => `${i ? 'L' : 'M'}${px(v).toFixed(1)},${y(margem(v)).toFixed(1)}`).join('')
  }).join('')
  const corte = y(alvo)
  return (
    <div className="curva">
      <svg viewBox={`0 0 1000 ${ALTURA}`} preserveAspectRatio="none" role="img" aria-label="Margem líquida em cada preço">
        <clipPath id={`${id}a`}><rect x="0" y="0" width="1000" height={corte} /></clipPath>
        <clipPath id={`${id}b`}><rect x="0" y={corte} width="1000" height={ALTURA - corte} /></clipPath>
        <line className="curva-zero" x1="0" x2="1000" y1={y(0)} y2={y(0)} />
        <line className="curva-alvo" x1="0" x2="1000" y1={corte} y2={corte} />
        <path className="curva-abaixo" d={d} clipPath={`url(#${id}b)`} />
        <path className="curva-acima" d={d} clipPath={`url(#${id}a)`} />
      </svg>
      <span className="curva-rotulo" style={{ top: `${corte}%` }}>alvo {bps(alvo)}</span>
      <span className="curva-rotulo curva-rotulo-zero" style={{ top: `${y(0)}%` }}>0%</span>
      {p.preco !== null && <i className="curva-ponto" style={{ left: `${(p.preco / p.max) * 100}%`, top: `${Math.max(0, Math.min(100, y(margem(p.preco))))}%` }} />}
    </div>
  )
}

/** Cada parte do preço começa onde a anterior terminou, na mesma escala da régua. */
function Cascata({ c, x, max, imposto }: { c: Composicao; x: (v: number) => string; max: number; imposto: number }) {
  const partes = [
    { id: 'custo', rotulo: 'Custo', valor: c.custo },
    { id: 'frete', rotulo: 'Frete', valor: c.frete },
    { id: 'tarifa', rotulo: 'Tarifa', valor: c.tarifa },
    { id: 'comissao', rotulo: `Comissão ${bps(c.comissaoBps)}`, valor: c.comissao },
    { id: 'imposto', rotulo: `Imposto ${bps(imposto)}`, valor: c.imposto },
    { id: 'lucro', rotulo: `${c.lucro < 0 ? 'Prejuízo' : 'Lucro'} ${pct(c.lucro / c.preco)}`, valor: c.lucro },
  ]
  let soma = 0
  return (
    <ol className="cascata">
      {partes.map((p) => {
        const de = soma
        soma += p.valor
        const [a, b] = [Math.min(de, soma), Math.max(de, soma)]
        if (!p.valor && p.id !== 'lucro') return null
        return (
          <li key={p.id} className={`parte-${p.id} ${p.valor < 0 ? 'negativa' : ''}`}>
            <span className="parte-nome">{p.rotulo}</span>
            <b>{dinheiro(p.valor)}</b>
            <i style={{ left: x(a), width: `${Math.max(0.3, ((Math.min(b, max) - Math.min(a, max)) / max) * 100)}%` }} />
            <u style={{ left: x(soma) }} />
          </li>
        )
      })}
    </ol>
  )
}
