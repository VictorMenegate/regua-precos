import { aplica, ordenar } from './escopo.ts'
import { CAMPOS, type Campo, type Canal, type Produto, type Regra } from './tipos.ts'

export interface Aviso {
  regra: number
  /** encoberta: nada dela vale; parcial: algum campo nunca vale; sem_alvo: nenhum produto no escopo. */
  tipo: 'encoberta' | 'parcial' | 'sem_alvo'
  campos: Campo[]
  por: number[]
}

/** Confere no catálogo real quais regras ligadas não decidem nada, e quem decide no lugar delas. */
export function conferirCobertura(regras: Regra[], produtos: Produto[], canais: Canal[]) {
  const ordenadas = ordenar(regras)
  const alcance = new Map(regras.map((r) => [r.id, 0]))
  const vence = new Set<string>()
  const encobre = new Map<string, Set<number>>()
  for (const p of produtos) for (const c of canais) {
    const donos: Partial<Record<Campo, number>> = {}
    for (const r of ordenadas) {
      if (!aplica(r, p, c.id)) continue
      alcance.set(r.id, alcance.get(r.id)! + 1)
      for (const campo of CAMPOS) {
        if (r.parametros[campo] === undefined) continue
        const chave = `${r.id}:${campo}`
        const dono = donos[campo]
        if (dono === undefined) { donos[campo] = r.id; vence.add(chave) }
        else encobre.set(chave, (encobre.get(chave) ?? new Set()).add(dono))
      }
    }
  }
  const avisos: Aviso[] = []
  for (const r of ordenadas) {
    if (!r.ativa) continue
    const define = CAMPOS.filter((c) => r.parametros[c] !== undefined)
    if (!alcance.get(r.id)) { avisos.push({ regra: r.id, tipo: 'sem_alvo', campos: define, por: [] }); continue }
    const mortos = define.filter((c) => !vence.has(`${r.id}:${c}`))
    if (!mortos.length) continue
    const por = [...new Set(mortos.flatMap((c) => [...(encobre.get(`${r.id}:${c}`) ?? [])]))]
    avisos.push({ regra: r.id, tipo: mortos.length === define.length ? 'encoberta' : 'parcial', campos: mortos, por })
  }
  return { avisos, alcance: Object.fromEntries(alcance) as Record<number, number> }
}
