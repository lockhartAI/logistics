"use client";

import { useState } from "react";
import { Sidebar, MobileNavDrawer } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { SoftPhoneProvider } from "@/components/softphone/SoftPhoneProvider";
import { SoftPhone } from "@/components/softphone/SoftPhone";

interface AppShellProps {
  operatorName: string;
  operatorEmail: string;
  operatorInitials: string;
  children: React.ReactNode;
}

export function AppShell({ operatorName, operatorEmail, operatorInitials, children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <SoftPhoneProvider>
      <div className="flex h-full w-full overflow-hidden">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} />
        <MobileNavDrawer open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TopBar
            onMenuClick={() => setMobileNavOpen(true)}
            operatorName={operatorName}
            operatorEmail={operatorEmail}
            operatorInitials={operatorInitials}
          />
          {children}
        </div>

        <SoftPhone />
      </div>
    </SoftPhoneProvider>
  );
}
