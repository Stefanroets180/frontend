'use client'

/**
 * OPEN-ITEMS 90(a): the "real odometer" the user types from the car.
 * - One way to save it, used by the bell, the logbook and the Tax Summary.
 * - When it does not go together with a reading typed on an earlier day, the app asks if that one was a typing mistake.
 * - On the logbook: the readings that were typed, with a field for a new one, and a wrong one can be removed.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Gauge, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api/client'
import { useAuth } from '@/lib/contexts/auth-context'
import { announceOdometerChanged, useOdometerChanged } from '@/lib/hooks/use-odometer-changed'

interface RealOdometerResult {
  generatedTripsRecalculated?: number
  tripsWithoutRoom?: number
}

interface TypedReading {
  id: string
  date: string
  km: number
}

// Stefan 21 Dec (decision c): a reading this much above the last real reading needs an "Are you sure?" - still allowed after OK.
export const BIG_JUMP_KM = 2000

const TYPING_MISTAKE = 'Was that one a typing mistake?'

/** replaceEarlier: the user said that the reading he typed before was a typing mistake */
export async function saveRealOdometer(vehicleId: string, reading: number, replaceEarlier = false): Promise<RealOdometerResult> {
  const { data } = await api.post(
    `/vehicles/${vehicleId}/real-odometer${replaceEarlier ? '/correct' : ''}?odometerReading=${reading}`, {}
  )
  return (data ?? {}) as RealOdometerResult
}

/** The reason in the words of the server, without "HTTP 400:" */
export function realOdometerReason(err: unknown): string {
  const message = err instanceof Error ? err.message.replace(/^HTTP \d+: /, '') : ''
  return message || 'The reading was not accepted - please check it'
}

/** What happened to the recurring trips after the reading was saved */
export function realOdometerSavedText(reading: number, result: RealOdometerResult): string {
  const changed = result.generatedTripsRecalculated ?? 0
  const noRoom = result.tripsWithoutRoom ?? 0
  return `Real odometer ${reading.toLocaleString()} km saved.`
    + (changed > 0 ? ` ${changed} recurring ${changed === 1 ? 'trip was' : 'trips were'} worked out again to fit it.` : '')
    + (noRoom > 0
      ? ` ${noRoom} recurring ${noRoom === 1 ? 'trip does' : 'trips do'} not fit: the car did not drive those km. Delete ${noRoom === 1 ? 'it' : 'the ones'} that did not happen.`
      : '')
}

interface RealOdometerErrorProps {
  message: string
  saving: boolean
  onReplace: () => void
  onCancel: () => void
}

/** Shows why a reading was refused. For the typing mistake question it adds the two answers. */
export function RealOdometerError({ message, saving, onReplace, onCancel }: RealOdometerErrorProps) {
  if (!message) return null
  if (!message.endsWith(TYPING_MISTAKE)) {
    return <p className="text-xs text-destructive">{message}</p>
  }
  return (
    <div className="space-y-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3">
      <p className="text-xs">{message}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="h-8 text-xs" disabled={saving} onClick={onReplace}>
          {saving ? 'Saving...' : 'Yes, replace that one'}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={saving} onClick={onCancel}>
          No, I check my new reading
        </Button>
      </div>
    </div>
  )
}

/**
 * Logbook: the readings typed for this car. Works for a locked car too: it is not part of the car's own details.
 * A change is announced: the trips in the logbook and the warnings everywhere are then read again.
 */
export function RealOdometerReadings({ vehicleId }: { vehicleId: string }) {
  const { user } = useAuth()
  const maySee = !!user && (['SUPER_ADMIN', 'ADMIN', 'MANAGER'].includes(String(user.role))
    || (String(user.role) === 'ASSISTANT' && user.assistantRole === 'ASSISTANT_HIGH'))
  const [readings, setReadings] = useState<TypedReading[] | null>(null)
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const shownCar = useRef(vehicleId)

  const load = useCallback(async () => {
    if (!vehicleId || !maySee) {
      setReadings(null)
      return
    }
    const { data } = await api.getOptional(`/vehicles/${vehicleId}/real-odometer`)
    if (Array.isArray(data) && shownCar.current === vehicleId) { // not the answer of the car that was selected before
      setReadings(data)
    }
  }, [vehicleId, maySee])

  useEffect(() => {
    shownCar.current = vehicleId
    setReadings(null)
    setValue('')
    setMessage('')
    setSaved('')
    setRemoving(null)
    load()
  }, [vehicleId, load])
  useOdometerChanged(load)

  if (readings === null) return null

  const save = async (replaceEarlier = false) => {
    const reading = parseInt(value, 10)
    if (isNaN(reading) || reading <= 0) {
      setMessage('Enter the odometer reading shown in the car (km)')
      return
    }
    setBusy(true)
    setMessage('')
    setSaved('')
    try {
      // Compared with the km of the car itself: that also works when no reading was typed yet, or when a fuel purchase is newer
      if (!replaceEarlier) {
        const { data: car } = await api.getOptional(`/vehicles/${vehicleId}`)
        const carKm = Number(car?.currentOdometer ?? readings[0]?.km ?? reading)
        if (reading - carKm > BIG_JUMP_KM && !window.confirm(
          `${reading.toLocaleString()} km is ${(reading - carKm).toLocaleString()} km more than your car has now (${carKm.toLocaleString()} km). Are you sure this is right?`
        )) return
      }
      const result = await saveRealOdometer(vehicleId, reading, replaceEarlier)
      setValue('')
      setSaved(realOdometerSavedText(reading, result))
      announceOdometerChanged()
    } catch (err) {
      setMessage(realOdometerReason(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (item: TypedReading) => {
    setBusy(true)
    setMessage('')
    setSaved('')
    try {
      await api.delete(`/vehicles/${vehicleId}/real-odometer/${item.id}`)
      setRemoving(null)
      setSaved(`The reading of ${item.km.toLocaleString()} km was removed. The recurring trips and the car's km were checked again.`)
      announceOdometerChanged()
    } catch (err) {
      setMessage(realOdometerReason(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border bg-card p-3">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 text-left"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="flex items-center gap-2 text-sm font-medium">
          <Gauge className="h-4 w-4 text-muted-foreground" />
          Real odometer
          <span className="text-xs font-normal text-muted-foreground">
            {readings.length === 0 ? 'no reading entered yet' : `last entered: ${readings[0].km.toLocaleString()} km`}
          </span>
        </span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-muted-foreground">
            The odometer you read in the car. Your recurring trips are worked out from it. Entered one twice on the same day?
            Then the last one counts.
          </p>
          <div className="flex gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              aria-label="Real odometer (km)"
              placeholder="Real odometer (km)"
              className="h-9 text-sm"
              value={value}
              onChange={(e) => {
                setValue(e.target.value)
                setMessage('')
              }}
            />
            <Button type="button" size="sm" className="h-9 shrink-0" disabled={busy} onClick={() => save()}>
              Save reading
            </Button>
          </div>
          <RealOdometerError message={message} saving={busy} onReplace={() => save(true)} onCancel={() => setMessage('')} />
          {saved && <p className="text-xs text-green-600">{saved}</p>}

          {readings.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {readings.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <span>
                    <span className="font-medium">{item.km.toLocaleString()} km</span>
                    <span className="ml-2 text-muted-foreground">
                      {new Date(`${item.date}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </span>
                  {removing === item.id ? (
                    <span className="flex items-center gap-2">
                      Remove this reading?
                      <Button type="button" variant="destructive" size="sm" className="h-7 text-xs" disabled={busy} onClick={() => remove(item)}>
                        Yes, remove
                      </Button>
                      <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={busy} onClick={() => setRemoving(null)}>
                        Keep
                      </Button>
                    </span>
                  ) : (
                    <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" disabled={busy} onClick={() => setRemoving(item.id)}>
                      <Trash2 className="mr-1 h-3 w-3" />
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
