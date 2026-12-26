// GeoNames data, CC BY 4.0. See import-zips.py for source and rebuild steps.
import states from '../../data/zip-states.json'

// Each 3-digit prefix maps to the 100 possible suffixes in order, two
// characters per state. "--" marks a gap, so we never guess by ZIP range.
export function stateForZip(zip: string): string | null {
  if (typeof zip !== 'string' || !/^\d{5}$/.test(zip)) return null
  const group = (states as Record<string, string>)[zip.slice(0, 3)]
  const offset = Number(zip.slice(3)) * 2
  const code = group?.slice(offset, offset + 2)
  return !code || code === '--' ? null : code
}
