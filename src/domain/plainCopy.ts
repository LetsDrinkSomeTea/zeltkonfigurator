/**
 * Tiefe Kopie als reine Daten, wie sie in die Datei geschrieben werden: ohne Vue-Proxys und
 * ohne Felder mit `undefined` (deshalb JSON statt structuredClone).
 */
export function plainCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
