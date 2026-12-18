import { WALL_CATEGORY, type Article, type CategoryDef, type Finish, type WallRole } from '../types'

const FINISH_NAME: Record<Finish, string> = {
  blanko: 'Blanko',
  fenster: 'Fenster',
  gaze: 'Gaze'
}

const SPAN_NAME = { 1: 'einzel', 2: 'doppel' } as const
const WIDTH = { 1: 165, 2: 323 } as const

/** Ein Wandmaterial-Artikel; Id und Name ergeben sich aus Rolle, Spannweite und Ausführung. */
function wandArtikel(
  role: WallRole,
  span: 1 | 2,
  finish: Finish,
  baseName: string,
  height: number
): Article {
  const idFinish = role === 'normalbahn' ? '' : `-${finish}`
  const nameFinish = role === 'normalbahn' ? '' : `, ${FINISH_NAME[finish]}`
  return {
    id: `${role}-${SPAN_NAME[span]}${idFinish}`,
    name: `${baseName} ${SPAN_NAME[span]}${nameFinish} (${WIDTH[span]} × ${height} cm)`,
    category: WALL_CATEGORY,
    wall: { role, span, finish }
  }
}

const FINISHES: Finish[] = ['blanko', 'fenster', 'gaze']
const SPANS: (1 | 2)[] = [1, 2]

const wand: Article[] = [
  // Normalbahn: nur blanko (Viereckzeltbahn 165 × 165, Doppelzeltbahn 323 × 165)
  ...SPANS.map((span) => wandArtikel('normalbahn', span, 'blanko', 'Normalbahn', 165)),
  // Superbahn: Viereckzeltbahn XL 165 × 209, Doppelzeltbahn XL 323 × 209
  ...SPANS.flatMap((span) =>
    FINISHES.map((finish) => wandArtikel('superbahn', span, finish, 'Superbahn', 209))
  ),
  // Erweiterungsstreifen 165 × 51 bzw. 323 × 51
  ...SPANS.flatMap((span) =>
    FINISHES.map((finish) =>
      wandArtikel('erweiterungsstreifen', span, finish, 'Erweiterungsstreifen', 51)
    )
  ),
  // Kohten-Seitenwand 45 cm; ein Stück reicht einmal um die ganze Kohte
  {
    id: 'erdstreifen-kohte',
    name: 'Erdstreifen Kohte (Kohten-Seitenwand, 45 cm)',
    category: WALL_CATEGORY,
    wall: { role: 'erdstreifen', span: 1, finish: 'blanko' }
  }
]

export const wallArticles: Article[] = wand

/** Mitgelieferte Artikel ohne Wandmaterial. */
export const defaultArticles: Article[] = [
  // Dach und Planen
  { id: 'kohtenblatt', name: 'Kohtenblatt', category: 'dach' },
  { id: 'jurtendach', name: 'Jurtendach', category: 'dach' },
  { id: 'halbjurtendach', name: 'Halbjurtendach', category: 'dach' },
  { id: 'grossjurtendach', name: 'Großjurtendach', category: 'dach' },
  { id: 'gigajurtendach', name: 'Gigajurtendach', category: 'dach' },
  { id: 'jurten-zwischendachteil', name: 'Jurten-Zwischendachteil', category: 'dach' },
  { id: 'dreiecksdachteil', name: 'Dreiecksdachteil', category: 'dach' },
  { id: 'kohtendaechle', name: 'Kohtendächle', category: 'dach' },
  { id: 'jurtendaechle', name: 'Jurtendächle', category: 'dach' },
  { id: 'grossjurtendaechle', name: 'Großjurtendächle', category: 'dach' },
  { id: 'gigajurtendaechle', name: 'Gigajurtendächle', category: 'dach' },
  { id: 'theaterjurtendaechle', name: 'Theaterjurtenabdeckplane', category: 'dach' },
  { id: 'zelthaut-sudan', name: 'Zelthaut Sudan', category: 'dach' },
  { id: 'zelthaut-yellowstone', name: 'Zelthaut Yellowstone', category: 'dach' },

  // Stangen und Gestänge
  { id: 'mast-375', name: 'Kohtenstange / Mast 375 cm', category: 'stange' },
  { id: 'mast-500', name: 'Mast 500 cm', category: 'stange' },
  { id: 'seitenstange', name: 'Seitenstange (verstellbar)', category: 'stange' },
  { id: 'gestaengesatz-sudan', name: 'Gestängesatz Sudan', category: 'stange' },
  { id: 'mittelmast-yellowstone', name: 'Mittelmast Yellowstone', category: 'stange' },
  {
    id: 'holzgestaenge-cafelounge',
    name: 'Holzgestänge Cafélounge (mit Winkeln)',
    category: 'stange'
  },

  // Heringe und Abspannung
  { id: 'abspannseil', name: 'Abspannseil', category: 'abspannung' },
  { id: 't-profil-30', name: 'T-Profil 30 cm', category: 'abspannung' },
  { id: 't-profil-60', name: 'T-Profil 60 cm', category: 'abspannung' },
  { id: 'pacman', name: 'PacMan (Abdeckung für T-Profil)', category: 'abspannung' },
  { id: 'bodennagel', name: 'Bodennagel', category: 'abspannung' },
  { id: 'aufzugseil', name: 'Aufzugseil', category: 'abspannung' },

  // Kleinteile
  { id: 'kohtenkreuz', name: 'Kohtenkreuz', category: 'kleinteil' },
  { id: 'jurtenspinne-6', name: 'Jurtenspinne 6er', category: 'kleinteil' },
  { id: 'jurtenspinne-8', name: 'Jurtenspinne 8er', category: 'kleinteil' },
  { id: 'jurtenspinne-9', name: 'Jurtenspinne 9er', category: 'kleinteil' },
  { id: 'theaterjurtenspinne', name: 'Theaterjurtenspinne', category: 'kleinteil' },
  { id: 'blockseilrolle', name: 'Blockseilrolle', category: 'kleinteil' },

  // Bodenplanen
  { id: 'bodenplane-rund', name: 'Bodenplane rund (Sudan)', category: 'boden' },
  { id: 'bodenplane-eckig', name: 'Bodenplane eckig (Yellowstone)', category: 'boden' }
]

/** Kategorie des Wandmaterials; fest, die Wandberechnung hängt daran. */
export const wallCategory: CategoryDef = { id: WALL_CATEGORY, name: 'Seitenwand' }

/** Mitgelieferte Kategorien */
export const defaultCategories: CategoryDef[] = [
  { id: 'dach', name: 'Dächer und Planen' },
  wallCategory,
  { id: 'stange', name: 'Stangen und Gestänge' },
  { id: 'abspannung', name: 'Heringe und Abspannung' },
  { id: 'kleinteil', name: 'Kleinteile' },
  { id: 'boden', name: 'Bodenplanen' }
]
