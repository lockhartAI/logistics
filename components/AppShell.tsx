"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Sidebar, MobileNavDrawer } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { SoftPhoneProvider } from "@/components/softphone/SoftPhoneProvider";
import { SoftPhone } from "@/components/softphone/SoftPhone";
import type { DriverAccountSummary } from "@/components/AccountSwitcher";

interface AppShellProps {
  operatorName: string;
  operatorEmail: string;
  operatorInitials: string;
  isMasterAdmin: boolean;
  driverAccounts?: DriverAccountSummary[];
  children: React.ReactNode;
}

export function AppShell({
  operatorName,
  operatorEmail,
  operatorInitials,
  isMasterAdmin,
  driverAccounts,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const pathname = usePathname();

  return (
    <SoftPhoneProvider>
      <div className="flex h-full w-full overflow-hidden">
        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed((v) => !v)}
          operatorName={operatorName}
          operatorEmail={operatorEmail}
          operatorInitials={operatorInitials}
          isMasterAdmin={isMasterAdmin}
          driverAccounts={driverAccounts}
        />
        <MobileNavDrawer
          open={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
          operatorName={operatorName}
          operatorEmail={operatorEmail}
          operatorInitials={operatorInitials}
          isMasterAdmin={isMasterAdmin}
          driverAccounts={driverAccounts}
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TopBar
            onMenuClick={() => setMobileNavOpen(true)}
            operatorName={operatorName}
            operatorEmail={operatorEmail}
            operatorInitials={operatorInitials}
          />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15, ease: "easeOut" }}
              className="flex min-h-0 flex-1 flex-col"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </div>

        <SoftPhone />
      </div>
    </SoftPhoneProvider>
  );
}
