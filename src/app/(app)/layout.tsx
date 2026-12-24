import { Sidebar } from '@/components/layout/Sidebar'
import { MobileNav } from '@/components/layout/MobileNav'
import { DataProvider } from '@/components/layout/DataProvider'
import { AuthRedirect } from '@/components/layout/AuthRedirect'
import SidebarPaddingSync from '@/components/layout/SidebarPaddingSync'
import { ContentWidth } from '@/components/layout/ContentWidth'

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <DataProvider>
      <AuthRedirect />
      <div className="flex h-full min-h-screen">
        {/* Desktop sidebar */}
        <div className="hidden md:block">
          <Sidebar />
        </div>

        {/* Main content */}
        <main
          className="flex-1 min-w-0 overflow-y-auto transition-all duration-300"
          id="main-content"
          style={{ paddingLeft: 'var(--sidebar-width, 0)' }}
        >
          <SidebarPaddingSync />
          <ContentWidth>{children}</ContentWidth>
        </main>

        {/* Mobile bottom nav */}
        <MobileNav />
      </div>
    </DataProvider>
  )
}
