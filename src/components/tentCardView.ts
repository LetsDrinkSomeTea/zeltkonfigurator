import { defaultTentRoofs } from '../domain/packlist'
import { roofNames } from '../domain/roof'
import type {
  PackItem,
  RoofConfig,
  RoofModule,
  RoofSetup,
  TentConfig,
  TentRoof,
  TentType,
  WallBuild,
  WallOption
} from '../domain/types'

/** Gewähltes Dach und Aufbau je Baustein; passt die Liste nicht zum Zelttyp, die Vorgabe. */
export function currentRoofs(tent: TentConfig, type: TentType): TentRoof[] {
  return tent.roofs.length === type.modules.length ? tent.roofs : defaultTentRoofs(type)
}

export interface RoofRow {
  index: number
  module: RoofModule
  roof: RoofConfig | undefined
  setup: RoofSetup | undefined
  /** '' bei nur einem Dach, sonst z. B. „Jurte 2“ */
  name: string
}

export function roofRows(tent: TentConfig, type: TentType): RoofRow[] {
  const names = roofNames(type.modules)
  const roofs = currentRoofs(tent, type)
  return type.modules.map((module, index) => ({
    index,
    module,
    roof: module.roofs.find((r) => r.id === roofs[index].roofId),
    setup: module.setups.find((s) => s.id === roofs[index].setupId),
    name: names[index]
  }))
}

/**
 * Die Konfiguration in einer Zeile, z. B. „Jurtendach · Hoch · Superbahn · Gaze“. Gleiche Dächer
 * werden zusammengefasst („3 × Jurtendach“), ein Nicht-Standard-Aufbau in Klammern genannt.
 */
export function tentSummary(
  rows: RoofRow[],
  wall: WallOption | undefined,
  build: WallBuild | undefined,
  /** Ausführung, falls sie bei dieser Bauart eine Rolle spielt */
  finishLabel: string | undefined
): string {
  const roofParts = rows.map((r) => {
    const label = r.roof?.label ?? ''
    return r.setup && r.setup.id !== r.module.setups[0].id ? `${label} (${r.setup.label})` : label
  })
  const counted = new Map<string, number>()
  for (const p of roofParts) counted.set(p, (counted.get(p) ?? 0) + 1)
  const roofText = [...counted].map(([p, n]) => (n > 1 ? `${n} × ${p}` : p))
  const parts = [...roofText, wall?.label]
  if (wall && wall.builds.length > 1) parts.push(build?.label)
  parts.push(finishLabel)
  return parts.filter(Boolean).join(' · ')
}

/** Fehlende Artikel der Zelte `tentIds` mit Stückzahl, z. B. für „4 × T-Profil fehlen“. */
export function missingForTents(
  items: PackItem[],
  tentIds: string[]
): { name: string; n: number }[] {
  return items
    .map((item) => ({
      name: item.name,
      n: tentIds.reduce((sum, id) => sum + (item.missingPerTent[id] ?? 0), 0)
    }))
    .filter((m) => m.n > 0)
}
