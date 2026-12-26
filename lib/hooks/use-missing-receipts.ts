'use client'

import { useState, useEffect, useCallback } from 'react'
import { api, getExpensesWithoutReceipts } from '@/lib/api/client'

export interface ExpenseWithoutReceipt {
  id: string
  category: string
  description: string
  amount: number
  expenseDate: string
  vehicleId?: string
  vehicleRegistration?: string
}

// The server sends the amount as amountZar and the car as vehicle.registrationNumber
function mapExpense(row: Record<string, unknown>): ExpenseWithoutReceipt {
  const vehicle = row.vehicle as { registrationNumber?: string } | null | undefined
  return {
    id: String(row.id),
    category: String(row.category ?? ''),
    description: String(row.description ?? ''),
    amount: Number(row.amountZar ?? 0),
    expenseDate: String(row.expenseDate ?? ''),
    vehicleId: row.vehicleId ? String(row.vehicleId) : undefined,
    vehicleRegistration: vehicle?.registrationNumber,
  }
}

export interface UseMissingReceiptsResult {
  expenses: ExpenseWithoutReceipt[]
  isLoading: boolean
  error: string | null
  refreshReceipts: () => Promise<void>
}

export function useMissingReceipts(): UseMissingReceiptsResult {
  const [expenses, setExpenses] = useState<ExpenseWithoutReceipt[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadReceipts = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const { data } = await getExpensesWithoutReceipts()
      const list = Array.isArray(data) ? data : []
      setExpenses(list.map(mapExpense))
    } catch (err) {
      console.error('Failed to load expenses without receipts:', err)
      setError('Failed to load expenses missing receipts')
      setExpenses([])
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadReceipts()

    const handleReceiptChange = () => {
      void loadReceipts()
    }
    window.addEventListener('fleetexpense:receipt-changed', handleReceiptChange)
    return () => window.removeEventListener('fleetexpense:receipt-changed', handleReceiptChange)
  }, [loadReceipts])

  return {
    expenses,
    isLoading,
    error,
    refreshReceipts: loadReceipts,
  }
}
