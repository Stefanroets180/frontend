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

/** Text from the account (names, registrations) made safe to put in an HTML file. */
export function htmlText(value: string | number): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export interface KmOverview {
  from: string
  to: string
  rows: { driverName: string; car: string; workKm: number; privateKm: number; unconfirmedKm: number; totalKm: number }[]
  total: { work: number; private: number; unconfirmed: number; all: number }
  notInTrip: { car: string; value: number }[]
}

/** The overview as one HTML file that opens in any browser and can be printed. */
export function kmOverviewHtml({ from, to, rows, total, notInTrip }: KmOverview): string {
  const km = (value: number) => `<td class="n">${value.toLocaleString()} km</td>`
  const lines = rows
    .map(
      (r) =>
        `<tr><td>${htmlText(r.driverName)}</td><td>${htmlText(r.car)}</td>${km(r.workKm)}${km(r.privateKm)}${km(r.unconfirmedKm)}${km(r.totalKm)}</tr>`,
    )
    .join('\n')
  const gaps =
    notInTrip.length === 0
      ? ''
      : `<h2>Km that are in no trip</h2>
<table><thead><tr><th>Vehicle</th><th class="n">Km</th></tr></thead><tbody>
${notInTrip.map((g) => `<tr><td>${htmlText(g.car)}</td>${km(g.value)}</tr>`).join('\n')}
</tbody></table>
<p class="s">Driven between two trips, but nobody wrote it down. Counted on the date of the next trip. The app does not know who drove these km.</p>`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Work and private km ${htmlText(from)} to ${htmlText(to)}</title>
<style>
body{font-family:Arial,sans-serif;color:#111;background:#fff;margin:24px}
h1{font-size:20px}h2{font-size:16px;margin-top:24px}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #ccc;padding:8px;text-align:left}
th{background:#f0f0f0}.n{text-align:right;white-space:nowrap}
tfoot td{font-weight:bold}.s{font-size:12px;color:#555}
</style>
</head>
<body>
<h1>Work and private km per driver</h1>
<p>Period: ${htmlText(from)} to ${htmlText(to)}</p>
<table><thead><tr><th>Driver</th><th>Vehicle</th><th class="n">Work</th><th class="n">Private</th><th class="n">Not confirmed yet</th><th class="n">Total</th></tr></thead>
<tbody>
${lines}
</tbody>
<tfoot><tr><td colspan="2">Total</td>${km(total.work)}${km(total.private)}${km(total.unconfirmed)}${km(total.all)}</tr></tfoot></table>
${gaps}
<p class="s">A trip counts for the person who logged it. Km after the last trip of a car are not counted yet. This overview is for the company, not for SARS.</p>
</body>
</html>
`
}
