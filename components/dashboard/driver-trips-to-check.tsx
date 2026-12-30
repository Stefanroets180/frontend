'use client'

/**
 * Fleet (Stefan 30 Dec): a driver chooses Business or Private for the recurring trips of his car. The owner and the managers get
 * a popup and a part in the bell: they say that it is right (that locks the trip) or correct the trip. A trip they corrected
 * themselves counts as checked. The server decides which trips are in the list (/alerts/driver-trips).
 */

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Check, Pencil, Route } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { api } from '@/lib/api/client'
import { useAuth } from '@/lib/contexts/auth-context'
import { announceOdometerChanged, useOdometerChanged } from '@/lib/hooks/use-odometer-changed'

export interface DriverTripToCheck {
  tripId: string
  vehicleId: string
  vehicleRegistration: string
  driverId: string
  driverName: string
  tripDate: string // 2026-12-30
  startOdometer: number
  endOdometer: number
  purpose: string
  startLocation: string
  endLocation: string
}

const LOOK_AGAIN_MS = 5 * 60 * 1000

/** Only for the owner, an admin and a manager of a fleet: for everybody else no call is made and the list is empty. */
export function useDriverTripsToCheck() {
  const { user, isFleetMode } = useAuth()
  const isForMe = isFleetMode && ['SUPER_ADMIN', 'ADMIN', 'MANAGER'].includes(user?.role ?? '')
  const [trips, setTrips] = useState<DriverTripToCheck[]>([])
  const [loaded, setLoaded] = useState(false)

  const refresh = useCallback(async () => {
    if (!isForMe) {
      setTrips([])
      setLoaded(false)
      return
    }
    const { data } = await api.getOptional('/alerts/driver-trips')
    if (!Array.isArray(data)) return // no answer: keep what we have
    setTrips(data)
    setLoaded(true)
  }, [isForMe])

  useEffect(() => {
    refresh()
    if (!isForMe) return
    // A driver works on his own phone: look again when the owner comes back to this screen, and every 5 minutes
    const lookAgain = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const timer = window.setInterval(lookAgain, LOOK_AGAIN_MS)
    document.addEventListener('visibilitychange', lookAgain)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', lookAgain)
    }
  }, [refresh, isForMe])
  useOdometerChanged(refresh)

  return { trips, loaded, refresh }
}

interface DriverTripsToCheckProps {
  trips: DriverTripToCheck[]
  onChanged: () => Promise<void> | void
  /** The user goes to the trip to correct it: close the bell or the popup */
  onOpen?: () => void
}

const day = (tripDate: string) =>
  new Date(`${tripDate}T00:00:00`).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' })

/** The reason the server gives, without the technical "HTTP 400: " */
const reasonOf = (error: unknown) =>
  (error instanceof Error ? error.message.match(/^(?:HTTP 4\d\d|LOCKED_ERROR|CONFLICT_ERROR): (.+)$/)?.[1] : undefined) ||
  'That did not work. Please try again.'

export function DriverTripsToCheck({ trips, onChanged, onOpen }: DriverTripsToCheckProps) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // One box for each driver and car, in the order of the server (newest trip first)
  const boxes = new Map<string, DriverTripToCheck[]>()
  for (const trip of trips) {
    const key = `${trip.driverId}-${trip.vehicleId}`
    boxes.set(key, [...(boxes.get(key) ?? []), trip])
  }

  const itIsRight = async (tripIds: string[]) => {
    setBusy(true)
    setError('')
    try {
      await api.post('/alerts/driver-trips/approve', { tripIds })
      await onChanged()
      announceOdometerChanged() // the logbook then shows the lock
    } catch (err) {
      setError(reasonOf(err))
    } finally {
      setBusy(false)
    }
  }

  const correct = async (tripId: string) => {
    setBusy(true)
    setError('')
    try {
      // Did the driver lock the trip himself, then it has to be opened first
      const { data } = await api.get(`/trips/${tripId}`)
      if (data?.isLocked) await api.post(`/trips/${tripId}/unlock`, {})
      onOpen?.()
      router.push(`/dashboard/trips/${tripId}/edit`)
    } catch (err) {
      setError(reasonOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      {error && (
        <p role="alert" className="rounded-md border border-destructive p-2 text-xs text-destructive">
          {error}
        </p>
      )}
      {[...boxes.entries()].map(([key, group]) => (
        <div key={key} className="rounded-lg border border-amber-500/40 bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="shrink-0 rounded-full bg-amber-500/20 p-1.5">
                <Route className="h-4 w-4 text-amber-600" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{group[0].driverName || 'Driver'}</p>
                <p className="text-xs text-muted-foreground">{group[0].vehicleRegistration}</p>
              </div>
            </div>
            {group.length > 1 && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 shrink-0 text-xs"
                disabled={busy}
                onClick={() => itIsRight(group.map((trip) => trip.tripId))}
              >
                <Check className="mr-1 h-3 w-3" />
                All {group.length} are right
              </Button>
            )}
          </div>
          <div className="mt-2 divide-y divide-border">
            {group.map((trip) => (
              <div key={trip.tripId} className="space-y-2 py-2 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 text-xs">
                    <p className="font-medium">
                      {day(trip.tripDate)}: {trip.startLocation} → {trip.endLocation}
                    </p>
                    <p className="text-muted-foreground">
                      {trip.startOdometer.toLocaleString()} - {trip.endOdometer.toLocaleString()} km (
                      {(trip.endOdometer - trip.startOdometer).toLocaleString()} km)
                    </p>
                  </div>
                  <Badge variant={trip.purpose === 'BUSINESS' ? 'default' : 'secondary'} className="shrink-0 text-xs">
                    {trip.purpose === 'BUSINESS' ? 'Business' : 'Private'}
                  </Badge>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="h-8 flex-1 text-xs"
                    disabled={busy}
                    onClick={() => itIsRight([trip.tripId])}
                  >
                    <Check className="mr-1 h-3 w-3" />
                    It is right
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 flex-1 text-xs"
                    disabled={busy}
                    onClick={() => correct(trip.tripId)}
                  >
                    <Pencil className="mr-1 h-3 w-3" />
                    Correct it
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// What the popup already showed in this browser tab. A trip that was checked is forgotten: does the driver change it again, then
// it is new
const seenKey = (userId: string) => `driver-trips-seen-${userId}`
const signOf = (trip: DriverTripToCheck) => `${trip.tripId}|${trip.purpose}|${trip.startOdometer}|${trip.endOdometer}`

function readSeen(userId: string): string[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(seenKey(userId)) ?? '[]')
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

function rememberSeen(userId: string, signs: string[]) {
  try {
    sessionStorage.setItem(seenKey(userId), JSON.stringify(signs))
  } catch {
    // no storage: then the popup only comes again after a reload
  }
}

const WAIT_FOR_OTHER_WINDOW_MS = 1500

interface DriverTripsPopupProps extends Pick<DriverTripsToCheckProps, 'trips' | 'onChanged'> {
  /** The server has answered: an empty list then really means nothing to check */
  loaded: boolean
}

/** Opens by itself when there are trips to check that it did not show yet. "Later" leaves them in the bell. */
export function DriverTripsPopup({ trips, loaded, onChanged }: DriverTripsPopupProps) {
  const { user } = useAuth()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const userId = user?.id ?? ''
  // Never in the middle of typing a trip, an expense or a car
  const isTyping = /\/(new|edit|odometer-verification)\/?$/.test(pathname)

  useEffect(() => {
    if (!userId || !loaded) return
    const signs = trips.map(signOf)
    const seen = readSeen(userId).filter((sign) => signs.includes(sign))
    rememberSeen(userId, seen)
    if (isTyping || signs.every((sign) => seen.includes(sign))) return
    let timer = 0
    const openWhenFree = () => {
      // The help guide, the password warning, the bell or another window is open: wait until it is closed
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
        timer = window.setTimeout(openWhenFree, WAIT_FOR_OTHER_WINDOW_MS)
        return
      }
      setOpen(true)
      rememberSeen(userId, signs)
    }
    timer = window.setTimeout(openWhenFree, WAIT_FOR_OTHER_WINDOW_MS)
    return () => window.clearTimeout(timer)
  }, [trips, loaded, userId, isTyping])

  return (
    <Dialog open={open && trips.length > 0} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Trips to check ({trips.length})</DialogTitle>
          <DialogDescription>
            Your drivers chose Business or Private for these recurring trips. Is it right? Then the trip is locked and the driver
            cannot change it any more. Is it wrong? Then correct it.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] overflow-y-auto">
          <DriverTripsToCheck trips={trips} onChanged={onChanged} onOpen={() => setOpen(false)} />
        </div>
        <Button variant="outline" onClick={() => setOpen(false)}>
          Later
        </Button>
        <p className="text-center text-xs text-muted-foreground">You also find them in the bell, under Odometer.</p>
      </DialogContent>
    </Dialog>
  )
}
