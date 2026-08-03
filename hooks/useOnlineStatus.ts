"use client";

import { useCallback, useEffect, useState } from "react";
import { flushQueue, getQueue } from "@/lib/driver/offlineQueue";

// Tracks browser connectivity and automatically replays any queued driver
// actions (see lib/driver/offlineQueue.ts) the moment the connection
// returns.
export function useOnlineStatus() {
  // Fixed, SSR-safe defaults — `navigator.onLine` and localStorage don't
  // exist on the server, and computing them via a lazy useState initializer
  // would make the client's very first render (which reads real browser
  // state) diverge from the server-rendered HTML, causing a hydration
  // mismatch. The effect below corrects these right after mount instead,
  // which only triggers a harmless post-hydration re-render.
  const [online, setOnline] = useState(true);
  const [queueSize, setQueueSize] = useState(0);

  const refreshQueueSize = useCallback(() => setQueueSize(getQueue().length), []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safety, see note above
    setOnline(navigator.onLine);
    refreshQueueSize();

    function handleOnline() {
      setOnline(true);
      void flushQueue(() => refreshQueueSize());
    }
    function handleOffline() {
      setOnline(false);
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [refreshQueueSize]);

  return { online, queueSize, refreshQueueSize };
}
