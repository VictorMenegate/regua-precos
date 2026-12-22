import { useEffect, useState } from 'react'
import type { Diferenca, Resumo } from '../core/impacto.ts'
import { api } from './kit/api.ts'
import { dinheiro, numero, pct } from './kit/formato.ts'
import { Botao, Campo, Dialogo, Estado, Numeros, Tabela, tentar } from './kit/ui.tsx'
import { ir } from './kit/rota.ts'
import type { EstadoApp, ImpactoApi, Mudanca, PropsTela } from './tipos.ts'

const sinal = (d: number) => `${d > 0 ? '+' : ''}${pct(d)}`

export const ResumoImpacto = ({ r }: { r: Resumo }) => (
  <Numeros itens={[
    { rotulo: 'Mudam', valor: numero(r.mudam), nota: `de ${numero(r.avaliados)} preços` },
    { rotulo: 'Sobem', valor: numero(r.sobem) },
    { rotulo: 'Descem', valor: numero(r.descem) },
    { rotulo: 'Variação média', valor: sinal(r.variacaoMedia) },
    ...(r.perdemPreco ? [{ rotulo: 'Ficam sem preço', valor: <span className="tom-ruim">{numero(r.perdemPreco)}</span> }] : []),
  ]} />
)

export function TabelaImpacto({ linhas, estado }: { linhas: Diferenca[]; estado: EstadoApp }) {
  const [tudo, setTudo] = useState(false)
  const maior = Math.max(0.01, ...linhas.map((l) => Math.abs(l.delta ?? 0)))
  const preco = (p: number | null | undefined) => (p ? dinheiro(p) : 'Sem preço')
  return (
    <>
      <Tabela linhas={tudo ? linhas : linhas.slice(0, 12)} chave={(l) => `${l.sku}${l.canal}`} vazio="Nenhum preço muda" colunas={[
        { titulo: 'Produto', largura: '34%', ver: (l) => <>{estado.produtos.find((p) => p.sku === l.sku)?.nome ?? l.sku}<small>{estado.canais.find((c) => c.id === l.canal)?.nome}</small></> },
        { titulo: 'Antes', num: true, ver: (l) => <span className="mudo">{l.antes ? preco(l.antes.preco) : 'Novo'}</span> },
        { titulo: 'Depois', num: true, ver: (l) => <b className={l.depois.preco ? '' : 'tom-ruim'}>{preco(l.depois.preco)}</b> },
        { titulo: 'Variação', ver: (l) => l.delta !== null && (
          <span className="variacao"><span className="variacao-eixo"><i className={l.delta < 0 ? 'desce' : 'sobe'} style={{ width: `${(Math.abs(l.delta) / maior) * 50}%` }} /></span><b>{l.delta === 0 ? '0%' : sinal(l.delta)}</b></span>) },
        { titulo: 'Margem', num: true, ver: (l) => <>{l.antes?.margem != null && <span className="mudo">{pct(l.antes.margem / 10000)}{l.depois.margem !== null && ' → '}</span>}{l.depois.margem !== null && pct(l.depois.margem / 10000)}</> },
      ]} />
      {!tudo && linhas.length > 12 && <Botao tipo="fantasma" className="ver-mais" onClick={() => setTudo(true)}>Ver os {linhas.length}</Botao>}
    </>
  )
}

/** Recalcula o impacto a cada mudança, com uma pausa curta para não pedir a cada tecla. */
export function useImpacto(mudanca: Mudanca | null) {
  const chave = mudanca && JSON.stringify(mudanca)
  const [r, setR] = useState<{ chave: string; dados?: ImpactoApi; erro?: string } | null>(null)
  useEffect(() => {
    if (!chave) return
    let vale = true
    const t = setTimeout(() => {
      api<ImpactoApi>('/api/impacto', 'POST', JSON.parse(chave)).then(
        (dados) => { if (vale) setR({ chave, dados }) },
        (e: Error) => { if (vale) setR({ chave, erro: e.message }) },
      )
    }, 200)
    return () => { vale = false; clearTimeout(t) }
  }, [chave])
  return { dados: r?.dados, erro: r?.chave === chave ? r?.erro : undefined, emDia: !!chave && r?.chave === chave && !!r.dados }
}

export const lerAutor = () => { try { return localStorage.getItem('autor') ?? '' } catch { return '' } }
export const guardarAutor = (a: string) => { try { localStorage.setItem('autor', a) } catch { /* sem armazenamento, só não lembra */ } }

export function Publicar(p: PropsTela & { mudanca: Mudanca | null; impacto: ImpactoApi | undefined; emDia: boolean; motivoInicial?: string; rotulo?: string }) {
  const [autor, setAutor] = useState(lerAutor)
  const [motivo, setMotivo] = useState(p.motivoInicial ?? '')
  const [aceito, setAceito] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const perde = p.impacto?.resumo.perdemPreco ?? 0
  const nada = p.impacto && !p.impacto.mudancas.length
  const enviar = async () => {
    setEnviando(true)
    await tentar(async () => {
      const { id } = await api<{ id: number }>('/api/versoes', 'POST', { versaoBase: p.estado.versao, mudanca: p.mudanca, autor, motivo, aceitarSemPreco: aceito })
      guardarAutor(autor)
      ir(`/historico/${id}`)
      await p.recarregar()
    }, 'Regras publicadas')
    setEnviando(false)
  }
  return (
    <div className="publicar">
      <Campo rotulo="Motivo">{(id) => <input id={id} value={motivo} maxLength={140} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
      <Campo rotulo="Quem">{(id) => <input id={id} value={autor} maxLength={60} onChange={(e) => setAutor(e.target.value)} />}</Campo>
      <Botao tipo="primario" disabled={enviando || !p.emDia || nada || motivo.trim().length < 3 || autor.trim().length < 2 || (perde > 0 && !aceito)} onClick={enviar}>{p.rotulo ?? 'Publicar'}</Botao>
      {perde > 0 && <label className="aceite"><input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} />Aceito {perde} {perde === 1 ? 'preço' : 'preços'} sem solução</label>}
    </div>
  )
}

export function Confirmar(p: PropsTela & { titulo: string; mudanca: Mudanca; motivo: string; rotulo: string; aoFechar: () => void }) {
  const { dados, erro, emDia } = useImpacto(p.mudanca)
  const publicar = <Publicar {...p} impacto={dados} emDia={emDia} motivoInicial={p.motivo.slice(0, 140)} />
  return (
    <Dialogo largo titulo={p.titulo} aoFechar={p.aoFechar}>
      <Estado carregando={!dados && !erro} erro={erro}>{dados && <>
        <ResumoImpacto r={dados.resumo} />
        {publicar}
        {dados.mudancas.length ? <TabelaImpacto linhas={dados.linhas} estado={p.estado} /> : <p className="mudo">As regras em vigor já são estas.</p>}
      </>}</Estado>
    </Dialogo>
  )
}
