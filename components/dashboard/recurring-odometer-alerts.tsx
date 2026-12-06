'use client'

/**
 * OPEN-ITEMS 40: recurring-trip odometer check.
 * When unconfirmed generated trips have guessed more than 650 km past the last real reading, the user is asked
 * to type the car's real odometer. Saving it recalculates those trips to end at the reading (backend).
 */

import { useCallback, useEffect, useState } from 'react'
import { Car } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { api } from '@/lib/api/client'

export interface RecurringOdometerAlert {
  vehicleId: string
  vehicleRegistration: string
  lastRealReference: number
  guessedOdometer: number
  guessedKm: number
  limitKm: number
}

export function useRecurringOdometerAlerts() {
  const [alerts, setAlerts] = useState<RecurringOdometerAlert[]>([])

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.getOptional('/alerts/recurring-odometer')
      setAlerts(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('[useRecurringOdometerAlerts] Failed to load alerts:', err)
      setAlerts([])
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  return { alerts, refresh }
}

interface RecurringOdometerAlertsProps {
  alerts: RecurringOdometerAlert[]
  onSaved: () => Promise<void> | void
}

export function RecurringOdometerAlerts({ alerts, onSaved }: RecurringOdometerAlertsProps) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState<string | null>(null)

  if (alerts.length === 0) {
    return null
  }

  const save = async (item: RecurringOdometerAlert) => {
    const reading = parseInt(values[item.vehicleId] ?? '', 10)
    if (isNaN(reading) || reading <= 0) {
      setErrors((prev) => ({ ...prev, [item.vehicleId]: 'Enter the odometer reading shown in the car (km)' }))
      return
    }
    setSavingId(item.vehicleId)
    setErrors((prev) => ({ ...prev, [item.vehicleId]: '' }))
    try {
      await api.post(`/vehicles/${item.vehicleId}/real-odometer?odometerReading=${reading}`, {})
      setValues((prev) => ({ ...prev, [item.vehicleId]: '' }))
      await onSaved()
    } catch (err) {
      const message = (err as { message?: string })?.message
      setErrors((prev) => ({ ...prev, [item.vehicleId]: message || 'The reading was not accepted - please check it' }))
    } finally {
      setSavingId(null)
    }
  }

  return (
    <>
      {alerts.map((item) => (
        <div
          key={`recurring-${item.vehicleId}`}
          className="flex flex-col gap-2 p-3 rounded-lg border border-amber-500/40 bg-card"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-full bg-amber-500/20">
                <Car className="h-4 w-4 text-amber-600" />
              </div>
              <div>
                <p className="text-sm font-medium">{item.vehicleRegistration}</p>
                <p className="text-xs text-muted-foreground">
                  Recurring trips have guessed {item.guessedKm.toLocaleString()} km since your last real reading
                  ({item.lastRealReference.toLocaleString()} km). Enter your car&apos;s real odometer:
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-xs bg-amber-500/10 text-amber-700 border-amber-500/30">
              &gt; {item.limitKm} km
            </Badge>
          </div>
          <div className="flex gap-2 pt-1">
            <Input
              type="number"
              inputMode="numeric"
              min={item.lastRealReference}
              placeholder={`e.g. ${item.guessedOdometer.toLocaleString()}`}
              className="h-8 text-xs"
              value={values[item.vehicleId] ?? ''}
              onChange={(e) => setValues((prev) => ({ ...prev, [item.vehicleId]: e.target.value }))}
            />
            <Button
              size="sm"
              className="h-8 text-xs"
              disabled={savingId === item.vehicleId}
              onClick={() => save(item)}
            >
              {savingId === item.vehicleId ? 'Saving...' : 'Save reading'}
            </Button>
          </div>
          {errors[item.vehicleId] && (
            <p className="text-xs text-destructive">{errors[item.vehicleId]}</p>
          )}
          <p className="text-[11px] text-muted-foreground">
            Unconfirmed generated trips since your last real reading are recalculated to end at this reading.
          </p>
        </div>
      ))}
    </>
  )
}
