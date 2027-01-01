import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Calculate SARS tax year based on current date
 * SARS tax year runs from March 1 to February 28/29 of the following year
 * @returns Object with tax year string and date range string
 */
export function getSarsTaxYear() {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0 = January, 2 = March

  let startYear: number;
  let endYear: number;

  // If current month is January or February (0 or 1), tax year is previous year to current year
  // If current month is March or later (2+), tax year is current year to next year
  if (currentMonth < 2) {
    startYear = currentYear - 1;
    endYear = currentYear;
  } else {
    startYear = currentYear;
    endYear = currentYear + 1;
  }

  return {
    taxYear: `${startYear}/${endYear}`,
    dateRange: `Mar ${startYear} - Feb ${endYear}`,
  };
}

/** An email address as it is sent: no spaces around it and no dot or comma behind it (a copied address often ends with one). */
export const cleanEmail = (typed: string): string => typed.trim().replace(/[.,;\s]+$/, '')

/** The car to choose by itself in a form: the only one. With more cars the user chooses. */
export const onlyCarId = (cars: { id: string }[]): string => (cars.length === 1 ? cars[0].id : '')

/** The first SARS tax year the app has data for (START year: 2026 = 2026/27). */
export const FIRST_TAX_YEAR = 2026

/**
 * ROADMAP block 3: a calendar date as YYYY-MM-DD in the browser's local time (South Africa), NOT the UTC day of
 * toISOString() - between 00:00 and 02:00 SA those differ, which dated a record one day early (on 1 March: in the
 * previous tax year). A date typed into the forms (midnight UTC) gives the same day either way.
 */
export function toLocalDateString(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * SARS tax years (START year, 2026 = 2026/27) the user may choose: the current one from today's date back to 2026/27,
 * newest first - never a future year (Stefan 8 Dec: from 1 March 2027 the list is 2027/28 (selected) and 2026/27).
 */
export function selectableTaxYears(now: Date = new Date()): number[] {
  const current = now.getMonth() < 2 ? now.getFullYear() - 1 : now.getFullYear()
  const years: number[] = []
  for (let y = Math.max(current, FIRST_TAX_YEAR); y >= FIRST_TAX_YEAR; y--) years.push(y)
  return years
}
