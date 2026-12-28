'use client'

/**
 * Logbook-gap warning: when the real logbook is more than 2,000 km ahead of the expense evidence.
 * This is a read-only warning - no buttons to change anything.
 */

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { api } from '@/lib/api/client'
import { useAuth } from '@/lib/contexts/auth-context'

export interface LogbookGapAlert {
  vehicleId: string
  registration: string
  logbookKm: number
  evidenceKm: number
  gapKm: number
  limitKm: number
}

export function useLogbookGapAlerts() {
  const [alerts, setAlerts] = useState<LogbookGapAlert[]>([])

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.getOptional('/alerts/logbook-gap')
      setAlerts(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('[useLogbookGapAlerts] Failed to load alerts:', err)
      setAlerts([])
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  return { alerts, refresh }
}

interface LogbookGapBannerProps {
  selectedVehicleId?: string
  labelFor?: (vehicleId: string) => string | undefined
}

export function LogbookGapBanner({ selectedVehicleId, labelFor }: LogbookGapBannerProps) {
  const { alerts } = useLogbookGapAlerts()
  const { user } = useAuth()
  // Solo: the Low assistant only looks, he can not add an expense or a reading himself
  const isLowAssistant = user?.role === 'ASSISTANT' && user?.assistantRole !== 'ASSISTANT_HIGH'

  const filteredAlerts = selectedVehicleId
    ? alerts.filter((a) => a.vehicleId === selectedVehicleId)
    : alerts

  if (filteredAlerts.length === 0) {
    return null
  }

  const getLabel = (alert: LogbookGapAlert) => labelFor?.(alert.vehicleId) || alert.registration

  return (
    <div className="space-y-2">
      {filteredAlerts.map((alert) => (
        <div
          key={`logbook-gap-${alert.vehicleId}`}
          className="flex flex-col gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 p-4"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <p className="text-sm font-semibold">Logbook far ahead of the expense readings</p>
          </div>
          <p className="text-xs text-muted-foreground">
            {getLabel(alert)}: the logbook is at {alert.logbookKm.toLocaleString()} km, but the last expense or real
            reading is {alert.evidenceKm.toLocaleString()} km ({alert.gapKm.toLocaleString()} km apart).{' '}
            {isLowAssistant
              ? 'Please ask the account owner to add a fuel expense or type the real odometer.'
              : 'Add a fuel expense or type a real odometer reading.'}
          </p>
        </div>
      ))}
    </div>
  )
}
