// OPEN-ITEMS 80: work and private km per driver and car, for the company (not for SARS)

export interface KmTrip {
  vehicleId: string
  userId: string
  driverName?: string
  tripDate: string // YYYY-MM-DD
  startOdometer: number | null
  endOdometer: number | null
  purpose: string // BUSINESS | PRIVATE | UNCLASSIFIED
}

export interface DriverKmRow {
  userId: string
  vehicleId: string
  driverName: string
  workKm: number
  privateKm: number
  unconfirmedKm: number
  totalKm: number
}

const day = (value: string) => String(value).slice(0, 10)
const inPeriod = (value: string, from: string, to: string) => day(value) >= from && day(value) <= to

/** One line per person who logged the trips and per car, for trips from..to (both days included). */
export function driverKmRows(trips: KmTrip[], from: string, to: string): DriverKmRow[] {
  const rows = new Map<string, DriverKmRow>()
  for (const t of trips) {
    if (t.startOdometer == null || t.endOdometer == null || !inPeriod(t.tripDate, from, to)) continue
    const km = t.endOdometer - t.startOdometer
    const key = `${t.userId}|${t.vehicleId}`
    const row = rows.get(key) ?? {
      userId: t.userId,
      vehicleId: t.vehicleId,
      driverName: t.driverName || 'Unknown',
      workKm: 0,
      privateKm: 0,
      unconfirmedKm: 0,
      totalKm: 0,
    }
    if (t.purpose === 'BUSINESS') row.workKm += km
    else if (t.purpose === 'PRIVATE') row.privateKm += km
    else row.unconfirmedKm += km
    row.totalKm += km
    rows.set(key, row)
  }
  return [...rows.values()]
}

/**
 * Km per car that were driven between two trips but are in no trip. They count on the date of the trip after the gap.
 * Km after the last trip cannot be seen here.
 */
export function kmNotInAnyTrip(trips: KmTrip[], from: string, to: string): Map<string, number> {
  const perCar = new Map<string, KmTrip[]>()
  for (const t of trips) {
    if (t.startOdometer == null || t.endOdometer == null) continue
    const list = perCar.get(t.vehicleId) ?? []
    list.push(t)
    perCar.set(t.vehicleId, list)
  }
  const result = new Map<string, number>()
  for (const [vehicleId, list] of perCar) {
    const sorted = [...list].sort((a, b) => a.startOdometer! - b.startOdometer! || a.endOdometer! - b.endOdometer!)
    let reached = sorted[0].startOdometer!
    let gapKm = 0
    for (const t of sorted) {
      if (t.startOdometer! > reached && inPeriod(t.tripDate, from, to)) gapKm += t.startOdometer! - reached
      reached = Math.max(reached, t.endOdometer!)
    }
    if (gapKm > 0) result.set(vehicleId, gapKm)
  }
  return result
}

/** One CSV cell: always quoted, and never read as a formula by Excel. */
export function csvCell(value: string | number): string {
  const text = typeof value === 'string' && /^[=+\-@]/.test(value) ? `'${value}` : String(value)
  return `"${text.replace(/"/g, '""')}"`
}
