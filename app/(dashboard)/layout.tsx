'use client'

import { AuthProvider, useAuth } from '@/lib/contexts/auth-context'
import { BottomNav } from '@/components/navigation/bottom-nav'
import { DashboardHeader } from '@/components/navigation/dashboard-header'
import { SidebarNav } from '@/components/navigation/sidebar-nav'
import { PasswordChangeWarningDialog } from '@/components/auth/password-change-warning-dialog'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

// Solo (Stefan 28 Dec): the Low assistant only looks and exports, so the pages to add or change something send him back.
// The server refuses every change as well (ReadOnlyAssistantGuard).
const CHANGE_PAGES: [RegExp, string][] = [
  [/^\/dashboard\/expenses\/(new|[^/]+\/edit)\/?$/, '/dashboard/expenses'],
  [/^\/dashboard\/(logbook\/new|trips\/[^/]+\/edit)\/?$/, '/dashboard/logbook'],
  [/^\/dashboard\/vehicles\/[^/]+\/edit\/?$/, '/dashboard/vehicles'],
  [/^\/dashboard\/odometer-verification\/?$/, '/dashboard/settings'],
  [/^\/onboarding\//, '/dashboard'],
]

function DashboardContent({ children }: { children: React.ReactNode }) {
  const { user, isFleetMode } = useAuth()
  const [showPasswordWarning, setShowPasswordWarning] = useState(false)
  const router = useRouter()
  const pathname = usePathname()
  const isLowAssistant = user?.role === 'ASSISTANT' && user?.assistantRole !== 'ASSISTANT_HIGH'
  const sendBackTo = isLowAssistant ? CHANGE_PAGES.find(([page]) => page.test(pathname))?.[1] : undefined

  useEffect(() => {
    if (sendBackTo) router.replace(sendBackTo)
  }, [sendBackTo, router])

  useEffect(() => {
    // Show password change warning only for fleet mode users with temporary passwords
    if (user && isFleetMode && !user.passwordChanged) {
      // Only show if user was invited by admin with temporary password
      setShowPasswordWarning(true)
    }
  }, [user, isFleetMode])

  return (
    <>
      <div className="flex min-h-screen flex-col bg-background">
        <DashboardHeader />
        <div className="flex flex-1">
          <SidebarNav />
          <main className="flex-1 pb-20 md:pb-0 md:pl-0 overflow-x-hidden w-full max-w-full">
            {sendBackTo ? null : children}
          </main>
        </div>
        <BottomNav />
      </div>
      <PasswordChangeWarningDialog 
        isOpen={showPasswordWarning} 
        onClose={() => setShowPasswordWarning(false)} 
      />
    </>
  )
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <AuthProvider>
      <DashboardContent>{children}</DashboardContent>
    </AuthProvider>
  )
}
