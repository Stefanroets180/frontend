'use client'

import { useState, useEffect, useCallback } from 'react'
import { api } from '@/lib/api/client'
import { announceOdometerChanged, useOdometerChanged } from '@/lib/hooks/use-odometer-changed'

export interface OdometerDriftAlert {
  id: string
  vehicleId: string
  vehicleRegistration: string
  storedOdometer: number
  computedOdometer: number
  isDismissed: boolean
  createdAt: string
  updatedAt: string
}

export interface UseOdometerDriftAlertsResult {
  alerts: OdometerDriftAlert[]
  activeAlerts: OdometerDriftAlert[]
  isLoading: boolean
  error: string | null
  dismissAlert: (vehicleId: string) => Promise<void>
  deleteAlert: (vehicleId: string) => Promise<void>
  recalculateOdometer: (vehicleId: string) => Promise<void>
  refreshAlerts: () => Promise<void>
  checkAllVehicles: () => Promise<number>
}

export function useOdometerDriftAlerts(): UseOdometerDriftAlertsResult {
  const [alerts, setAlerts] = useState<OdometerDriftAlert[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadAlerts = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const { data } = await api.getOptional('/alerts/odometer-drift')
      const rows = Array.isArray(data) ? data : []
      setAlerts(rows)
    } catch (err) {
      console.error('[useOdometerDriftAlerts] Failed to load alerts:', err)
      setAlerts([])
      setError(null)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAlerts()
  }, [loadAlerts])
  useOdometerChanged(loadAlerts)

  const dismissAlert = useCallback(async (vehicleId: string) => {
    try {
      await api.post(`/alerts/odometer-drift/${vehicleId}/dismiss`, {})
      await loadAlerts()
      announceOdometerChanged()
    } catch (err) {
      console.error('[useOdometerDriftAlerts] Failed to dismiss alert:', err)
      throw err
    }
  }, [loadAlerts])

  const deleteAlert = useCallback(async (vehicleId: string) => {
    try {
      await api.delete(`/alerts/odometer-drift/${vehicleId}`)
      await loadAlerts()
    } catch (err) {
      console.error('[useOdometerDriftAlerts] Failed to delete alert:', err)
      throw err
    }
  }, [loadAlerts])

  // Sets the car's km to the highest real reading and closes the warning - at any time, also for a locked car
  const recalculateOdometer = useCallback(async (vehicleId: string) => {
    try {
      await api.post(`/vehicles/${vehicleId}/recalculate-odometer`, {})
      await loadAlerts()
      announceOdometerChanged()
    } catch (err) {
      console.error('[useOdometerDriftAlerts] Failed to recalculate odometer:', err)
      throw err
    }
  }, [loadAlerts])

  const checkAllVehicles = useCallback(async () => {
    console.log('[useOdometerDriftAlerts] Starting checkAllVehicles')
    try {
      console.log('[useOdometerDriftAlerts] Calling POST /alerts/odometer-drift/check-all')
      const { data } = await api.post('/alerts/odometer-drift/check-all', {})
      console.log('[useOdometerDriftAlerts] Response data:', data)
      await loadAlerts()
      announceOdometerChanged()
      console.log('[useOdometerDriftAlerts] Alerts refreshed')
      return data.alertsCreated || 0
    } catch (err) {
      console.error('[useOdometerDriftAlerts] Failed to check all vehicles:', err)
      throw err
    }
  }, [loadAlerts])

  const activeAlerts = alerts.filter((a) => !a.isDismissed)

  return {
    alerts,
    activeAlerts,
    isLoading,
    error,
    dismissAlert,
    deleteAlert,
    recalculateOdometer,
    refreshAlerts: loadAlerts,
    checkAllVehicles,
  }
}
