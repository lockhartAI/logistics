import { WifiOff } from "lucide-react";

export function OfflineBanner({ queueSize }: { queueSize: number }) {
  return (
    <div className="flex items-center justify-center gap-2 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-300">
      <WifiOff size={13} />
      <span>
        You&apos;re offline{queueSize > 0 ? ` — ${queueSize} update${queueSize === 1 ? "" : "s"} waiting to sync` : " — your current job is still visible"}
      </span>
    </div>
  );
}
