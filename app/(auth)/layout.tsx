import { Car } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-y-auto bg-app px-4 py-10">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
            <Car size={19} strokeWidth={2.2} />
          </div>
          <span className="text-sm font-semibold tracking-tight text-text-primary">
            Harbour City Cabs
          </span>
        </div>
        <div className="rounded-lg border border-border bg-panel p-6 shadow-sm">{children}</div>
      </div>
    </div>
  );
}
