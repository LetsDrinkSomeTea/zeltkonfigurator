import { catalog } from '../../../src/domain/catalog'
import { createTentConfig } from '../../../src/domain/packlist'
import type { PackItem, TentRoof } from '../../../src/domain/types'
import {
  currentRoofs,
  missingForTents,
  roofRows,
  tentSummary
} from '../../../src/components/tentCardView'

const typeOf = (id: string) => catalog.tentTypes.find((t) => t.id === id)!

describe('tentCardView', () => {
  it('names and numbers roofs of tents with several roofs', () => {
    const type = typeOf('dreierjurtenburg')
    const rows = roofRows(createTentConfig(type), type)
    expect(rows.map((r) => r.name)).toEqual(['Jurte 1', 'Jurte 2', 'Jurte 3'])
  })

  it('falls back to the default roofs when the stored ones do not fit the type', () => {
    const type = typeOf('dreierjurtenburg')
    const tent = { ...createTentConfig(type), roofs: [] as TentRoof[] }
    expect(currentRoofs(tent, type)).toHaveLength(3)
  })

  it('merges equal roofs and names a non-default setup', () => {
    const type = typeOf('dreierjurtenburg')
    const tent = createTentConfig(type)
    const rows = roofRows(tent, type)
    const hung = rows[0].module.setups[1]
    const withHung = [{ ...rows[0], setup: hung }, ...rows.slice(1)]
    const summary = tentSummary(withHung, undefined, undefined, undefined)
    const roof = rows[0].roof!.label
    expect(summary).toBe(`${roof} (${hung.label}) · 2 × ${roof}`)
  })

  it('adds wall, build (only when choosable) and finish', () => {
    const type = typeOf('kohte')
    const tent = createTentConfig(type)
    const wall = type.walls.find((w) => w.builds.length > 1) ?? type.walls[0]
    const build = wall.builds[0]
    const summary = tentSummary(roofRows(tent, type), wall, build, 'Gaze')
    const parts = summary.split(' · ')
    expect(parts).toContain(wall.label)
    expect(parts.includes(build?.label ?? '')).toBe(wall.builds.length > 1)
    expect(parts.at(-1)).toBe('Gaze')
  })

  it('sums what is missing for the given tents only', () => {
    const item = (name: string, missingPerTent: Record<string, number>): PackItem => ({
      articleId: name,
      name,
      category: 'dach',
      quantity: 0,
      missing: 0,
      perTent: {},
      missingPerTent,
      checked: false
    })
    const items = [item('Hering', { a: 2, b: 3, c: 4 }), item('Mast', { c: 1 })]
    expect(missingForTents(items, ['a', 'b'])).toEqual([{ name: 'Hering', n: 5 }])
  })
})
