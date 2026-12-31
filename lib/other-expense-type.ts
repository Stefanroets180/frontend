/**
 * The type of an "Other" expense (Fine / Parking / Toll / Other). The server keeps only the label of the expense,
 * so the type is part of that label: "Parking", or with a text of your own "Fine: Speeding".
 */
export type OtherExpenseType = 'FINE' | 'PARKING' | 'TOLL' | 'OTHER'

const NAMES: Record<OtherExpenseType, string> = { FINE: 'Fine', PARKING: 'Parking', TOLL: 'Toll', OTHER: 'Other' }

/** The server sends the name of the category when an expense has no label */
export const cleanOtherLabel = (label?: string | null): string | undefined => {
  const text = label?.trim()
  return text && text !== 'OTHER_FIXED' ? text : undefined
}

export function otherExpenseTypeOf(label?: string | null): OtherExpenseType | undefined {
  const text = cleanOtherLabel(label)
  if (!text) return undefined
  if (/\bfines?\b/i.test(text)) return 'FINE'
  if (/\bparking\b/i.test(text)) return 'PARKING'
  if (/\btolls?\b/i.test(text)) return 'TOLL'
  return 'OTHER'
}

/** The label that goes to the server, so that Edit shows the same type again */
export function otherLabelWithType(type?: OtherExpenseType, label?: string | null): string | undefined {
  const text = cleanOtherLabel(label)
  if (!type || otherExpenseTypeOf(text) === type) return text
  // another type was chosen: the name of the old type goes away, a text of your own stays
  const ownText = text?.replace(/^(fines?|parking|tolls?|other)(:\s*|$)/i, '').trim()
  if (type === 'OTHER') return ownText || NAMES.OTHER
  return ownText ? `${NAMES[type]}: ${ownText}` : NAMES[type]
}
