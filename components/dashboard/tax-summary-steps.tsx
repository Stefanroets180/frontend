'use client'

/**
 * OPEN-ITEMS 90(a) (Stefan 29 Dec): the Tax Summary is a calculator. While something it needs is missing or wrong it
 * shows no figures, but the steps to fix it, in the right order. Nothing new is built here: every step uses the fix that
 * is already in the app (Tax Readiness, the tax profile on this page, the real odometer, Recalculate).
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api/client'
import { ClosingOdometerAlerts, loadClosingOdometerAlerts, type ClosingOdometerAlert } from '@/components/dashboard/closing-odometer-alerts'
import { RecurringOdometerAlerts, type RecurringOdometerAlert } from '@/components/dashboard/recurring-odometer-alerts'
import type { OdometerDriftAlert } from '@/lib/hooks/use-odometer-drift-alerts'
import { announceOdometerChanged } from '@/lib/hooks/use-odometer-changed'

export type TaxStep = 'opening' | 'profile' | 'closing' | 'real-odometer' | 'drift'

export interface TaxStepCar {
  vehicleId: string
  registration: string
  hasOpeningReading: boolean
  hasTaxProfile: boolean
}

// The same limit as the server: from 100 km apart it is a drift that Recalculate can solve. The other two reasons for a
// warning (fuel behind other expenses, service ahead of fuel) are only hints and may not hold back the figures.
const DRIFT_KM = 100

export function useTaxSummarySteps() {
  const [recurring, setRecurring] = useState<RecurringOdometerAlert[]>([])
  const [drift, setDrift] = useState<OdometerDriftAlert[]>([])
  const [closing, setClosing] = useState<ClosingOdometerAlert[]>([])
  const [checked, setChecked] = useState(false)
  const [failed, setFailed] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const [recurringAnswer, driftAnswer, closingAnswer] = await Promise.all([
        api.get('/alerts/recurring-odometer'),
        api.get('/alerts/odometer-drift'),
        loadClosingOdometerAlerts(),
      ])
      setClosing(closingAnswer)
      setRecurring(Array.isArray(recurringAnswer.data) ? recurringAnswer.data : [])
      setDrift(Array.isArray(driftAnswer.data) ? driftAnswer.data : [])
      setFailed(false)
      setChecked(true)
    } catch (err) {
      console.error('[useTaxSummarySteps] Failed to check the odometer warnings:', err)
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const recurringOf = (vehicleId: string) => recurring.find((a) => a.vehicleId === vehicleId)
  const driftOf = (vehicleId: string) =>
    drift.find((a) => a.vehicleId === vehicleId && !a.isDismissed && Math.abs(a.storedOdometer - a.computedOdometer) >= DRIFT_KM)

  const closingOf = (vehicleId: string, taxYear: number) =>
    closing.find((a) => a.vehicleId === vehicleId && a.taxYear === taxYear)

  // The order matters: a real odometer reading also sets the car's km, so the drift comes last
  // running: the tax year of today. In an older year only the closing odometer can still be wrong.
  const stepsOf = (car: TaxStepCar, taxYear: number, running: boolean): TaxStep[] => {
    const closingStep: TaxStep[] = closingOf(car.vehicleId, taxYear) ? ['closing'] : []
    if (!running) return closingStep
    const steps: TaxStep[] = []
    if (!car.hasOpeningReading) steps.push('opening')
    if (!car.hasTaxProfile) steps.push('profile')
    steps.push(...closingStep)
    if (recurringOf(car.vehicleId)) steps.push('real-odometer')
    if (driftOf(car.vehicleId)) steps.push('drift')
    return steps
  }

  return { checked, failed, refresh, stepsOf, recurringOf, driftOf, closingOf }
}

const TITLES: Record<TaxStep, string> = {
  opening: 'Add the opening odometer reading of this tax year',
  profile: 'Fill in the tax profile of this car',
  closing: 'Correct the closing odometer of this tax year',
  'real-odometer': "Type the car's real odometer (recurring trips)",
  drift: "Correct the car's odometer (drift)",
}

interface TaxSummaryStepsProps {
  car: TaxStepCar
  steps: TaxStep[]
  recurringAlert?: RecurringOdometerAlert
  driftAlert?: OdometerDriftAlert
  closingAlert?: ClosingOdometerAlert
  mayFix: boolean
  onGoToProfile: () => void
  onFixed: () => Promise<void> | void
}

/** One car: all open steps, with the fix inside the first one */
export function TaxSummarySteps({ car, steps, recurringAlert, driftAlert, closingAlert, mayFix, onGoToProfile, onFixed }: TaxSummaryStepsProps) {
  const [recalculating, setRecalculating] = useState(false)
  const [error, setError] = useState('')

  if (steps.length === 0) return null

  const recalculate = async () => {
    setRecalculating(true)
    setError('')
    try {
      await api.post(`/vehicles/${car.vehicleId}/recalculate-odometer`, {})
      await onFixed()
      announceOdometerChanged()
    } catch (err) {
      setError((err as { message?: string })?.message || 'The odometer could not be recalculated')
    } finally {
      setRecalculating(false)
    }
  }

  const fix = (step: TaxStep) => {
    if (step === 'closing') {
      return closingAlert ? <ClosingOdometerAlerts alerts={[closingAlert]} /> : null
    }
    if (!mayFix) {
      return <p className="text-sm text-muted-foreground">Please ask the account owner to do this step.</p>
    }
    if (step === 'opening') {
      return (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            The total km of the tax year start from this reading. You add it under Tax Readiness.
          </p>
          <Button size="sm" asChild>
            <Link href="/dashboard/settings?tab=tax-readiness">Go to Tax Readiness</Link>
          </Button>
        </div>
      )
    }
    if (step === 'profile') {
      return (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            The tax profile says how you claim. If you do not claim tax for this car, choose Tracking Only.
          </p>
          <Button size="sm" onClick={onGoToProfile}>Go to the tax profile</Button>
        </div>
      )
    }
    if (step === 'real-odometer') {
      return recurringAlert ? <RecurringOdometerAlerts alerts={[recurringAlert]} onSaved={onFixed} /> : null
    }
    return (
      <div className="space-y-2">
        {driftAlert && (
          <p className="text-sm text-muted-foreground">
            The car is set to {driftAlert.storedOdometer.toLocaleString()} km, but the highest real reading is{' '}
            {driftAlert.computedOdometer.toLocaleString()} km. Recalculate sets the car to the highest real reading.
          </p>
        )}
        <Button size="sm" disabled={recalculating} onClick={recalculate}>
          <RefreshCw className={`mr-1 h-3 w-3 ${recalculating ? 'animate-spin' : ''}`} />
          {recalculating ? 'Recalculating...' : 'Recalculate'}
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    )
  }

  return (
    <div className="space-y-4 rounded-xl border border-amber-500/50 bg-amber-500/10 p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div>
          <p className="font-semibold">
            {steps.length === 1 ? '1 step' : `${steps.length} steps`} before the tax figures of {car.registration}
          </p>
          <p className="text-sm text-muted-foreground">
            The figures would be wrong now, so they are not shown. As soon as this is done, everything is calculated again.
          </p>
        </div>
      </div>
      <ol className="space-y-3">
        {steps.map((step, index) => (
          <li key={step} className={`rounded-lg border border-border bg-card p-3 ${index === 0 ? '' : 'opacity-60'}`}>
            <p className="text-sm font-medium">
              {index + 1}. {TITLES[step]}
            </p>
            {index === 0 && <div className="mt-2">{fix(step)}</div>}
          </li>
        ))}
      </ol>
    </div>
  )
}

interface TaxSummaryCarsToFixProps {
  cars: { car: TaxStepCar; steps: TaxStep[] }[]
  onOpenCar: (vehicleId: string) => void
}

/** Combined Total: which cars must be fixed first */
export function TaxSummaryCarsToFix({ cars, onOpenCar }: TaxSummaryCarsToFixProps) {
  if (cars.length === 0) return null
  return (
    <div className="space-y-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div>
          <p className="font-semibold">Fix {cars.length === 1 ? 'this car' : `these ${cars.length} cars`} before the combined total</p>
          <p className="text-sm text-muted-foreground">The total would be wrong now, so it is not shown.</p>
        </div>
      </div>
      {cars.map(({ car, steps }) => (
        <div key={car.vehicleId} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-3">
          <div>
            <p className="text-sm font-medium">{car.registration}</p>
            <p className="text-xs text-muted-foreground">{steps.map((step) => TITLES[step]).join(' - ')}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => onOpenCar(car.vehicleId)}>Open</Button>
        </div>
      ))}
    </div>
  )
}
