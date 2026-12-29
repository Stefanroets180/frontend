'use client'

import { useEffect, useRef } from 'react'

/**
 * The odometer warnings are shown in more than one place: the bell, the logbook, the vehicle page and the Tax Summary.
 * When one of them fixes something it announces it here, and the others read their warnings again straight away.
 */
const ODOMETER_CHANGED = 'odometer-changed'

export function announceOdometerChanged() {
  window.dispatchEvent(new Event(ODOMETER_CHANGED))
}

export function useOdometerChanged(onChanged: () => void) {
  const latest = useRef(onChanged)
  useEffect(() => {
    latest.current = onChanged
  })
  useEffect(() => {
    const listener = () => latest.current()
    window.addEventListener(ODOMETER_CHANGED, listener)
    return () => window.removeEventListener(ODOMETER_CHANGED, listener)
  }, [])
}
