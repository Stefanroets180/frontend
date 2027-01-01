'use client'

/**
 * OPEN-ITEMS 40: recurring-trip odometer check.
 * When unconfirmed generated trips have guessed more than 650 km past the last real reading, the user is asked
 * to type the car's real odometer. Saving it recalculates those trips to end at the reading (backend).
 */

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Car, Check, ExternalLink, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { GuideHint } from '@/components/navigation/guide-hint'
import { BIG_JUMP_KM, RealOdometerError, realOdometerReason, realOdometerSavedText, saveRealOdometer } from '@/components/dashboard/real-odometer'
import { api } from '@/lib/api/client'
import { useAuth } from '@/lib/contexts/auth-context'
import { announceOdometerChanged, useOdometerChanged } from '@/lib/hooks/use-odometer-changed'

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
  const [checked, setChecked] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.getOptional('/alerts/recurring-odometer')
      setAlerts(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('[useRecurringOdometerAlerts] Failed to load alerts:', err)
      setAlerts([])
    } finally {
      setChecked(true)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])
  useOdometerChanged(refresh)

  return { alerts, checked, refresh }
}

interface RecurringOdometerAlertsProps {
  alerts: RecurringOdometerAlert[]
  onSaved: () => Promise<void> | void
}

export function RecurringOdometerAlerts({ alerts, onSaved }: RecurringOdometerAlertsProps) {
  const { user } = useAuth()
  // Solo (Stefan 28 Dec): the High assistant may type the real odometer, the Low assistant only sees the reminder
  const isLowAssistant = user?.role === 'ASSISTANT' && user?.assistantRole !== 'ASSISTANT_HIGH'
  const [values, setValues] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState<string | null>(null)

  if (alerts.length === 0) {
    return null
  }

  const save = async (item: RecurringOdometerAlert, replaceEarlier = false) => {
    const reading = parseInt(values[item.vehicleId] ?? '', 10)
    if (isNaN(reading) || reading <= 0) {
      setErrors((prev) => ({ ...prev, [item.vehicleId]: 'Enter the odometer reading shown in the car (km)' }))
      return
    }
    const base = item.lastRealReference
    if (!replaceEarlier && reading - base > BIG_JUMP_KM && !window.confirm(
      `${reading.toLocaleString()} km is ${(reading - base).toLocaleString()} km more than the last real reading (${base.toLocaleString()} km). Are you sure this is right?`
    )) return
    setSavingId(item.vehicleId)
    setErrors((prev) => ({ ...prev, [item.vehicleId]: '' }))
    try {
      await saveRealOdometer(item.vehicleId, reading, replaceEarlier)
      setValues((prev) => ({ ...prev, [item.vehicleId]: '' }))
      await onSaved()
      announceOdometerChanged()
    } catch (err) {
      setErrors((prev) => ({ ...prev, [item.vehicleId]: realOdometerReason(err) }))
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
                  ({item.lastRealReference.toLocaleString()} km).{' '}
                  {isLowAssistant
                    ? 'Please ask the account owner to type the real odometer.'
                    : <>Enter your car&apos;s real odometer:</>}
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-xs bg-amber-500/10 text-amber-700 border-amber-500/30">
              &gt; {item.limitKm} km
            </Badge>
          </div>
          {!isLowAssistant && (
          <div className="flex gap-2 pt-1">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              placeholder={`e.g. ${item.guessedOdometer.toLocaleString()}`}
              className="h-8 text-xs"
              value={values[item.vehicleId] ?? ''}
              onChange={(e) => {
                setValues((prev) => ({ ...prev, [item.vehicleId]: e.target.value }))
                setErrors((prev) => ({ ...prev, [item.vehicleId]: '' }))
              }}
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
          )}
          <RealOdometerError
            message={errors[item.vehicleId] ?? ''}
            saving={savingId === item.vehicleId}
            onReplace={() => save(item, true)}
            onCancel={() => setErrors((prev) => ({ ...prev, [item.vehicleId]: '' }))}
          />
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => (window.location.href = `/dashboard/logbook?vehicleId=${item.vehicleId}`)}
          >
            <ExternalLink className="h-3 w-3 mr-1" />
            Open in Logbook
          </Button>
          {!isLowAssistant && (
          <p className="text-[11px] text-muted-foreground">
            Unconfirmed generated trips since your last real reading are recalculated to end at this reading.
          </p>
          )}
        </div>
      ))}
    </>
  )
}

interface RecurringOdometerBannerProps {
  selectedVehicleId: string
  labelFor: (vehicleId: string) => string | undefined
  onSelectVehicle: (vehicleId: string) => void
  onChanged: () => Promise<void> | void
  // The next step after the reading: the recurring trips of this car that still need Business or Private
  tripsToConfirm: number
  kmToConfirm: number
  onShowTripsToConfirm: () => void
}

/**
 * Logbook page: own place to fix the recurring-trip odometer (separate from Odometer Drift (expenses) on the
 * vehicle page). Shows by itself while the alert is active.
 */
export function RecurringOdometerBanner({
  selectedVehicleId, labelFor, onSelectVehicle, onChanged, tripsToConfirm, kmToConfirm, onShowTripsToConfirm,
}: RecurringOdometerBannerProps) {
  const { user } = useAuth()
  // Solo (Stefan 28 Dec): the High assistant may type the real odometer, the Low assistant only sees the reminder
  const isLowAssistant = user?.role === 'ASSISTANT' && user?.assistantRole !== 'ASSISTANT_HIGH'
  const { alerts, checked, refresh } = useRecurringOdometerAlerts()
  useOdometerChanged(() => { onChanged() }) // a reading typed in the bell also moves the trips in this logbook
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [savedMessage, setSavedMessage] = useState('')

  useEffect(() => {
    setValue('')
    setError('')
    setSavedMessage('')
  }, [selectedVehicleId])

  const current = alerts.find((a) => a.vehicleId === selectedVehicleId)
  const others = alerts.filter((a) => a.vehicleId !== selectedVehicleId)

  // First the real odometer, then the trips: their km are only an estimate until the reading is in
  const showTripsToConfirm = checked && !current && tripsToConfirm > 0

  if (!current && others.length === 0 && !savedMessage && !showTripsToConfirm) {
    return null
  }

  const name = (a: RecurringOdometerAlert) => labelFor(a.vehicleId) || a.vehicleRegistration

  const reload = async () => {
    setRefreshing(true)
    try {
      await refresh()
      await onChanged()
    } finally {
      setRefreshing(false)
    }
  }

  const save = async (replaceEarlier = false) => {
    if (!current) return
    const reading = parseInt(value, 10)
    if (isNaN(reading) || reading <= 0) {
      setError('Enter the odometer reading shown in the car (km)')
      return
    }
    const base = current.lastRealReference
    if (!replaceEarlier && reading - base > BIG_JUMP_KM && !window.confirm(
      `${reading.toLocaleString()} km is ${(reading - base).toLocaleString()} km more than the last real reading (${base.toLocaleString()} km). Are you sure this is right?`
    )) return
    setSaving(true)
    setError('')
    try {
      const result = await saveRealOdometer(current.vehicleId, reading, replaceEarlier)
      setValue('')
      setSavedMessage(realOdometerSavedText(reading, result))
      await refresh()
      announceOdometerChanged()
    } catch (err) {
      setError(realOdometerReason(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-2">
      {savedMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-green-500/40 bg-green-500/10 p-3 text-xs">
          <Check className="h-4 w-4 text-green-600" />
          <span>{savedMessage}</span>
        </div>
      )}

      {current && (
        <div className="space-y-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              <p className="text-sm font-semibold">Recurring Trips - real odometer needed</p>
            </div>
            <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={refreshing} onClick={reload}>
              <RefreshCw className={`h-3 w-3 mr-1 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            The recurring trips for {name(current)} have guessed {current.guessedKm.toLocaleString()} km since your
            last real reading ({current.lastRealReference.toLocaleString()} km) - more than the {current.limitKm} km
            limit. The guessed trips now end at {current.guessedOdometer.toLocaleString()} km, but that is only an
            estimate.
          </p>
          <GuideHint topic="recurring" item="recurring-odometer" about="Recurring Trips" />
          {isLowAssistant ? (
          <p className="text-xs">
            <span className="font-medium">To fix it:</span> please ask the account owner to type the real odometer.
          </p>
          ) : (
          <>
          <p className="text-xs">
            <span className="font-medium">To fix it:</span> look at the odometer in your car, type the reading below and
            click Save reading. The last real km is {current.lastRealReference.toLocaleString()} km, so it is normally not lower.
          </p>
          <p className="text-xs text-muted-foreground">
            The unconfirmed generated trips (NEEDS CONFIRMATION) since your last real reading are recalculated so they
            end exactly at your reading. Trips you entered or confirmed are not changed. This is separate from Odometer
            Drift (expenses) on the vehicle page - do not use Recalculate Odometer for this.
          </p>
          <div className="flex gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              placeholder={`Real odometer, e.g. ${current.guessedOdometer.toLocaleString()}`}
              className="h-9 text-sm"
              value={value}
              onChange={(e) => {
                setValue(e.target.value)
                setError('')
              }}
            />
            <Button size="sm" className="h-9" disabled={saving} onClick={() => save()}>
              {saving ? 'Saving...' : 'Save reading'}
            </Button>
          </div>
          </>
          )}
          <RealOdometerError message={error} saving={saving} onReplace={() => save(true)} onCancel={() => setError('')} />
        </div>
      )}

      {showTripsToConfirm && (
        <div className="flex flex-col gap-3 rounded-xl border border-sky-500/50 bg-sky-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">
              {tripsToConfirm === 1 ? '1 trip' : `${tripsToConfirm} trips`} to confirm ({kmToConfirm.toLocaleString()} km)
            </p>
            <p className="text-xs text-muted-foreground">
              Your recurring trips made {tripsToConfirm === 1 ? 'this trip' : 'these trips'}. Open each one with the pencil and
              choose Business or Private. Until then the km do not count as business.
            </p>
          </div>
          <Button size="sm" className="h-9 shrink-0" onClick={onShowTripsToConfirm}>
            Show {tripsToConfirm === 1 ? 'this trip' : 'these trips'}
          </Button>
        </div>
      )}

      {others.map((a) => (
        <div
          key={`recurring-banner-${a.vehicleId}`}
          className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <p className="text-xs">
              <span className="font-medium">{name(a)}</span>: recurring trips have guessed{' '}
              {a.guessedKm.toLocaleString()} km past the last real reading - a real odometer reading is needed.
            </p>
          </div>
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => onSelectVehicle(a.vehicleId)}>
            Select vehicle
          </Button>
        </div>
      ))}
    </div>
  )
}
