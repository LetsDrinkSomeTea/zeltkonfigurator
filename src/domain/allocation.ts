import { coverWalls, hasFinishLayer, variantLabel } from './walls'
import { chooseRoof, roofNames } from './roof'
import {
  type AllocationResult,
  type AllocationStatus,
  type Article,
  type Catalog,
  type Deviation,
  type Finish,
  type PackItem,
  type Part,
  type RoofConfig,
  type RoofModule,
  type RoofSetup,
  type Stock,
  type TentConfig,
  type TentType,
  type WallBuild,
  type WallOption
} from './types'

/** Zelt-Konfiguration verweist auf Zelttyp, Dach, Wandoption oder Bauart, die es nicht gibt. */
export class UnknownConfigError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = new.target.name
  }
}

type Row = Omit<PackItem, 'checked'>

/** Schlüssel in perTent/missingPerTent für das weitere Material der Packliste. */
export const MATERIAL_KEY = '_material'

/** Berechnet Bedarf und Zuteilung aller Zelte gegen den Bestand. */
export function allocate(
  tents: TentConfig[],
  finishOrder: Finish[],
  catalog: Catalog,
  stock: Stock,
  /** weiteres Material der Packliste (nach den Zelten gebucht) */
  materials: Part[] = []
): AllocationResult {
  const ledger = new Ledger(catalog.articles, stock)
  const deviations: Deviation[] = []

  for (const tent of tents) {
    const resolved = resolveTent(tent, catalog)
    deviations.push(...bookRoofs(ledger, tent.id, resolved.roofs))
    for (const part of resolved.type.fixed) ledger.book(tent.id, part)
    for (const part of resolved.wall.parts) ledger.book(tent.id, part)
    if (resolved.wall.segments > 0 && resolved.preferredBuild) {
      deviations.push(
        ...bookWall(ledger, tent, resolved.wall, resolved.preferredBuild, finishOrder, catalog)
      )
    }
  }

  // Weiteres Material nach den Zelten; perTent führt es unter MATERIAL_KEY.
  for (const part of materials) ledger.book(MATERIAL_KEY, part)

  const items = sortByCategory(ledger.rows(), catalog)
  return { items, deviations, status: statusOf(items, deviations) }
}

/**
 * Bucht Bedarf gegen einen Arbeitsstand des Bestands und führt je Artikel eine Zeile.
 * `owner` ist die Zelt-ID bzw. MATERIAL_KEY.
 */
class Ledger {
  private readonly work: Stock
  private readonly articles: Map<string, Article>
  private readonly byArticle = new Map<string, Row>()

  constructor(articles: Article[], stock: Stock) {
    this.work = { ...stock }
    this.articles = new Map(articles.map((a) => [a.id, a]))
  }

  /** verbleibender Bestand; Wand und Dach wählen daran ihre Varianten */
  get stock(): Stock {
    return this.work
  }

  /** Bucht aus dem Bestand; Fehlendes wird missing. */
  book(owner: string, part: Part): void {
    if (part.quantity <= 0) return
    const got = Math.min(part.quantity, Math.max(0, this.work[part.articleId] ?? 0))
    this.work[part.articleId] = (this.work[part.articleId] ?? 0) - got
    this.taken(owner, { articleId: part.articleId, quantity: got }, part.quantity)
    const short = part.quantity - got
    if (short > 0) this.missing(owner, { articleId: part.articleId, quantity: short })
  }

  /** Bereits aus dem Bestand genommen (z. B. von coverWalls). */
  taken(owner: string, part: Part, demand = part.quantity): void {
    const r = this.row(owner, part.articleId)
    r.quantity += part.quantity
    r.perTent[owner] = (r.perTent[owner] ?? 0) + demand
  }

  /** Nicht gedeckt; zählt auch als Bedarf, sofern `demand` nicht schon gebucht ist. */
  missing(owner: string, part: Part, demand = 0): void {
    const r = this.row(owner, part.articleId)
    r.missing += part.quantity
    r.missingPerTent[owner] = (r.missingPerTent[owner] ?? 0) + part.quantity
    if (demand > 0) r.perTent[owner] = (r.perTent[owner] ?? 0) + demand
  }

  rows(): Row[] {
    return [...this.byArticle.values()]
  }

  private row(owner: string, articleId: string): Row {
    let r = this.byArticle.get(articleId)
    if (!r) {
      const a = this.articles.get(articleId)
      if (!a) {
        throw new UnknownConfigError(`Zelt "${owner}": unbekannter Artikel "${articleId}".`)
      }
      r = {
        articleId,
        name: a.name,
        category: a.category,
        quantity: 0,
        missing: 0,
        perTent: {},
        missingPerTent: {}
      }
      this.byArticle.set(articleId, r)
    }
    return r
  }
}

interface ResolvedRoof {
  module: RoofModule
  roof: RoofConfig
  setup: RoofSetup
}

interface ResolvedTent {
  type: TentType
  roofs: ResolvedRoof[]
  wall: WallOption
  /** undefined, wenn die Wandoption keine Bauarten hat */
  preferredBuild: WallBuild | undefined
}

/** Schlägt Zelttyp, Dächer, Wandoption und Bauart nach; wirft bei Unbekanntem. */
function resolveTent(tent: TentConfig, catalog: Catalog): ResolvedTent {
  const fail = (what: string): never => {
    throw new UnknownConfigError(`Zelt "${tent.id}": ${what}.`)
  }
  const type =
    catalog.tentTypes.find((t) => t.id === tent.typeId) ??
    fail(`unbekannter Zelttyp "${tent.typeId}"`)
  const roofs = type.modules.map((module, index) => {
    const pick = tent.roofs[index] ?? { roofId: module.roofs[0].id, setupId: module.setups[0].id }
    const roof =
      module.roofs.find((r) => r.id === pick.roofId) ??
      fail(`unbekannte Dachkonfiguration "${pick.roofId}" bei Zelttyp "${type.id}"`)
    const setup =
      module.setups.find((s) => s.id === pick.setupId) ??
      fail(`unbekannter Aufbau "${pick.setupId}" bei Zelttyp "${type.id}"`)
    return { module, roof, setup }
  })
  const wall =
    type.walls.find((w) => w.id === tent.wallId) ??
    fail(`unbekannte Wandoption "${tent.wallId}" bei Zelttyp "${type.id}"`)
  let preferredBuild: WallBuild | undefined
  if (wall.builds.length > 0) {
    preferredBuild =
      (tent.buildId === '' ? wall.builds[0] : wall.builds.find((b) => b.id === tent.buildId)) ??
      fail(`unbekannte Bauart "${tent.buildId}" bei Wandoption "${wall.id}"`)
  }
  return { type, roofs, wall, preferredBuild }
}

/** Je Dach: Variante (mit Ausweichen), feste Teile des Bausteins und Aufbau. */
function bookRoofs(ledger: Ledger, tentId: string, roofs: ResolvedRoof[]): Deviation[] {
  const deviations: Deviation[] = []
  const names = roofNames(roofs.map((r) => r.module))
  for (const [index, { module, roof: preferred, setup }] of roofs.entries()) {
    // Bei mehreren Dächern nennt die Abweichung, welches gemeint ist.
    const which = names[index] ? { roof: names[index] } : {}
    const choice = chooseRoof(module.roofs, preferred, ledger.stock)
    for (const part of choice.roof.parts) ledger.book(tentId, part)
    if (choice.fallback || !choice.complete) {
      deviations.push({
        tentId,
        kind: 'dach',
        wanted: preferred.label,
        ...which,
        got: choice.fallback ? choice.roof.label : null
      })
    }
    for (const part of module.parts) ledger.book(tentId, part)
    for (const part of setup.parts) ledger.book(tentId, part)
  }
  return deviations
}

/** Deckt die Wandsegmente (mit Ausweichen) und meldet Abweichungen von der Wunschwand. */
function bookWall(
  ledger: Ledger,
  tent: TentConfig,
  wall: WallOption,
  preferredBuild: WallBuild,
  finishOrder: Finish[],
  catalog: Catalog
): Deviation[] {
  const plan = coverWalls(
    wall.segments,
    wall.builds,
    preferredBuild,
    tent.finish,
    finishOrder,
    catalog.articles,
    ledger.stock
  )
  for (const part of plan.taken) ledger.taken(tent.id, part)
  for (const part of plan.missing) ledger.missing(tent.id, part, part.quantity)

  const deviations: Deviation[] = []
  const wanted = variantLabel({ build: preferredBuild, finish: tent.finish })
  for (const c of plan.covered) {
    const isWanted =
      c.variant.build.id === preferredBuild.id &&
      (!hasFinishLayer(preferredBuild) || c.variant.finish === tent.finish)
    if (!isWanted) {
      deviations.push({
        tentId: tent.id,
        kind: 'wand',
        wanted,
        got: variantLabel(c.variant),
        segments: c.segments
      })
    }
  }
  if (plan.uncovered > 0) {
    deviations.push({ tentId: tent.id, kind: 'wand', wanted, got: null, segments: plan.uncovered })
  }
  return deviations
}

/** Kategorien in Katalog-Reihenfolge, unbekannte am Ende; darin nach Name. */
function sortByCategory(rows: Row[], catalog: Catalog): Row[] {
  const order = new Map(catalog.categories.map((c, i) => [c.id, i]))
  const rank = (c: string) => order.get(c) ?? order.size
  return rows.sort(
    (a, b) => rank(a.category) - rank(b.category) || a.name.localeCompare(b.name, 'de')
  )
}

function statusOf(items: Row[], deviations: Deviation[]): AllocationStatus {
  if (items.some((i) => i.missing > 0)) return 'fehlt'
  if (deviations.length > 0) return 'mit-ausweichmaterial'
  return 'ok'
}
