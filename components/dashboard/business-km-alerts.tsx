'use client'

/**
 * OPEN-ITEMS 2.6 (Stefan 8 Dec): business km more than total km.
 * More than 100% business use is not accepted by SARS, so the backend gives no tax result for that vehicle and tax
 * year until it is fixed. This alert tells the user what is wrong and where to fix it. It is worked out fresh by the
 * backend on every call (GET /alerts/business-km) and disappears by itself once the trips or the odometer readings
 * are corrected.
 */

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { api } from '@/lib/api/client'

export interface BusinessKmAlert {
  vehicleId: string
  vehicleRegistration: string
  taxYear: number
  taxYearLabel: string
  businessKm: number
  totalKm: number
  distanceSource: string | null
}

export function useBusinessKmAlerts() {
  const [alerts, setAlerts] = useState<BusinessKmAlert[]>([])

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.getOptional('/alerts/business-km')
      setAlerts(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('[useBusinessKmAlerts] Failed to load alerts:', err)
      setAlerts([])
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  return { alerts, refresh }
}

interface BusinessKmAlertsProps {
  alerts: BusinessKmAlert[]
}

export function BusinessKmAlerts({ alerts }: BusinessKmAlertsProps) {
  if (alerts.length === 0) {
    return null
  }

  return (
    <>
      {alerts.map((item) => (
        <div
          key={`business-km-${item.vehicleId}-${item.taxYear}`}
          className="flex flex-col gap-2 p-3 rounded-lg border border-red-500/40 bg-card"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-full bg-red-500/20">
                <AlertTriangle className="h-4 w-4 text-red-600" />
              </div>
              <div>
                <p className="text-sm font-medium">{item.vehicleRegistration}</p>
                <p className="text-xs text-muted-foreground">
                  Business trips: {item.businessKm.toLocaleString()} km - total km driven (odometer):{' '}
                  {item.totalKm.toLocaleString()} km.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-xs bg-red-500/10 text-red-700 border-red-500/30">
              {item.taxYearLabel}
            </Badge>
          </div>
          <p className="text-xs">
            That is more than 100% business use, which SARS does not accept. No tax deduction is calculated for the{' '}
            {item.taxYearLabel} tax year until this is fixed.
          </p>
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">What to check:</span> a business trip with a wrong distance or
            odometer (or a trip logged twice), or a wrong opening / closing odometer reading for this tax year.
          </p>
          <div className="flex gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 h-8 text-xs"
              onClick={() => (window.location.href = `/dashboard/logbook?vehicleId=${item.vehicleId}`)}
            >
              <ExternalLink className="h-3 w-3 mr-1" />
              Fix trips
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 h-8 text-xs"
              onClick={() => (window.location.href = '/dashboard/tax-summary')}
            >
              <ExternalLink className="h-3 w-3 mr-1" />
              Fix odometer readings
            </Button>
          </div>
        </div>
      ))}
    </>
  )
}
