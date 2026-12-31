'use client'

import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ExpenseCategory, TaxExpenseClassification } from '@/lib/types/database'
import { useAuth } from '@/lib/contexts/auth-context'

// OPEN-ITEMS 90(c) (Stefan 30 Dec): one switch "Qualifying for tax" for every expense. It starts the way the backend decides
// by itself; what the user chooses always wins. These types are not on the list of SARS, so they start off.
const STARTS_OFF: ExpenseCategory[] = [ExpenseCategory.ETOLL_SANRAL, ExpenseCategory.OTHER_FIXED]

export const taxChoiceStartsOn = (category: ExpenseCategory) => !STARTS_OFF.includes(category)

/** A personal driver's licence is not linked to a car, so it is never in the Tax Summary of a car: nothing to choose. */
export const hasTaxChoice = (category?: ExpenseCategory | null) => !!category && category !== ExpenseCategory.PERSONAL_LICENSE

export const taxChoiceValue = (qualifying: boolean) =>
  qualifying ? TaxExpenseClassification.QUALIFYING_CURRENT_EXPENSE : TaxExpenseClassification.PERSONAL_OR_NON_QUALIFYING

/** Fleet: for an expense of a driver or a rental customer the app decides (same rule as the backend). Solo: the Low assistant only looks. */
export function useMayChooseTax() {
  const { user, isFleetMode, isDriver, isRentalCustomer } = useAuth()
  const isLowAssistant = user?.role === 'ASSISTANT' && user?.assistantRole !== 'ASSISTANT_HIGH'
  return !!user && !(isFleetMode && (isDriver || isRentalCustomer)) && !isLowAssistant
}

interface TaxChoiceSwitchProps {
  qualifying: boolean
  onChange: (qualifying: boolean) => void
  disabled?: boolean
  note?: string
}

export function TaxChoiceSwitch({ qualifying, onChange, disabled, note }: TaxChoiceSwitchProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="qualifying-for-tax" className="font-medium">
          Qualifying for tax
        </Label>
        <Switch id="qualifying-for-tax" checked={qualifying} onCheckedChange={onChange} disabled={disabled} />
      </div>
      <p className="text-xs text-muted-foreground">
        {qualifying
          ? 'This expense counts in the Tax Summary. Leave it on for normal car costs, even if you also drive privately: the app already takes off the private km.'
          : 'This expense does not count in the Tax Summary. Switch it on if it is a business cost of this car.'}
      </p>
      {note && <p className="text-xs text-orange-600">{note}</p>}
    </div>
  )
}
