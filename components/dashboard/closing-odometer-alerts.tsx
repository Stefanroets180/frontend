'use client'

/**
 * OPEN-ITEMS 90 (R5, Stefan 30 Dec): a trip or expense is above the closing odometer of its tax year. It is saved as always, and
 * the user is asked to correct the closing odometer: unlock it, delete it and add the right one with a new photo. The warning goes
 * away by itself when that is done.
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Gauge } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api/client'
import { useAuth } from '@/lib/contexts/auth-context'
import { useMyPermissions } from '@/hooks/usePermissions'
import { useOdometerChanged } from '@/lib/hooks/use-odometer-changed'

export interface ClosingOdometerAlert {
  vehicleId: string
  vehicleRegistration: string
  taxYear: number // start year, as in Tax Readiness: 2026 for 2026/2027
  closingOdometer: number
  locked: boolean
  entryKm: number
  message: string
}

export async function loadClosingOdometerAlerts(): Promise<ClosingOdometerAlert[]> {
  const { data } = await api.getOptional('/alerts/closing-odometer')
  return Array.isArray(data) ? data : []
}

export function useClosingOdometerAlerts() {
  const [alerts, setAlerts] = useState<ClosingOdometerAlert[]>([])

  const refresh = useCallback(async () => {
    setAlerts(await loadClosingOdometerAlerts())
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])
  useOdometerChanged(refresh)

  return { alerts, refresh }
}

interface ClosingOdometerAlertsProps {
  alerts: ClosingOdometerAlert[]
  /** In Tax Readiness itself the button is not needed */
  withButton?: boolean
  onOpen?: () => void
}

export function ClosingOdometerAlerts({ alerts, withButton = true, onOpen }: ClosingOdometerAlertsProps) {
  const { user } = useAuth()
  const { may } = useMyPermissions()
  // Only the account owner unlocks a closing odometer; the Low assistant only looks. Fleet: the wrong closing has to be deleted
  // first, so a manager without that switch asks the owner
  const mustAskOwner = (alert: ClosingOdometerAlert) =>
    !may('TAX_AUDIT', 'DELETE_READINGS') ||
    (user?.role === 'ASSISTANT' && (alert.locked || user?.assistantRole !== 'ASSISTANT_HIGH'))

  return (
    <>
      {alerts.map((alert) => (
        <div
          key={`closing-${alert.vehicleId}-${alert.taxYear}`}
          className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-card p-3"
        >
          <div className="flex items-start gap-2">
            <div className="shrink-0 rounded-full bg-amber-500/20 p-1.5">
              <Gauge className="h-4 w-4 text-amber-600" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">{alert.vehicleRegistration}</p>
              <p className="text-xs text-muted-foreground">{alert.message}.</p>
              {mustAskOwner(alert) && (
                <p className="mt-1 text-xs font-medium">Please ask the account owner to do this.</p>
              )}
            </div>
          </div>
          {withButton && !mustAskOwner(alert) && (
            <Button size="sm" variant="outline" className="h-8 text-xs" asChild>
              <Link href={`/dashboard/settings?tab=tax-readiness&taxYear=${alert.taxYear}`} onClick={onOpen}>
                Go to the closing odometer
              </Link>
            </Button>
          )}
        </div>
      ))}
    </>
  )
}
