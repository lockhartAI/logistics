"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type SnapState = "collapsed" | "partial" | "full";

// Fraction of viewport height visible for each snap state (the rest is
// translated off-screen below). Tuned so "collapsed" still shows a
// one-line summary + drag handle, "partial" shows the primary action, and
// "full" shows everything without covering the whole map.
const SNAP_HEIGHT_VH: Record<SnapState, number> = { collapsed: 0.14, partial: 0.46, full: 0.88 };

interface BottomSheetProps {
  initial?: SnapState;
  children: React.ReactNode;
  /** Rendered inside the always-visible collapsed strip, e.g. a one-line summary. */
  summary?: React.ReactNode;
}

export function BottomSheet({ initial = "partial", children, summary }: BottomSheetProps) {
  const [snap, setSnap] = useState<SnapState>(initial);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const draggingRef = useRef(false);
  const startYRef = useRef(0);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const heightVhFor = useCallback((s: SnapState) => SNAP_HEIGHT_VH[s], []);

  function onPointerDown(e: React.PointerEvent) {
    draggingRef.current = true;
    startYRef.current = e.clientY;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!draggingRef.current) return;
    setDragOffsetPx(e.clientY - startYRef.current);
  }

  function onPointerUp() {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const vh = window.innerHeight;
    const currentPx = heightVhFor(snap) * vh - dragOffsetPx;
    const currentFrac = Math.min(1, Math.max(0, currentPx / vh));

    // Snap to whichever state's target height is closest to where the
    // drag ended, rather than requiring a full swipe gesture.
    const states: SnapState[] = ["collapsed", "partial", "full"];
    let closest: SnapState = "collapsed";
    let bestDelta = Infinity;
    for (const s of states) {
      const delta = Math.abs(SNAP_HEIGHT_VH[s] - currentFrac);
      if (delta < bestDelta) {
        bestDelta = delta;
        closest = s;
      }
    }
    setSnap(closest);
    setDragOffsetPx(0);
  }

  // Esc/back-safety: if a drag pointer is released outside the element.
  useEffect(() => {
    function onWindowPointerUp() {
      if (draggingRef.current) onPointerUp();
    }
    window.addEventListener("pointerup", onWindowPointerUp);
    return () => window.removeEventListener("pointerup", onWindowPointerUp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap]);

  const heightVh = heightVhFor(snap) * 100;

  return (
    <div
      ref={sheetRef}
      className="absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-3xl border-t border-white/10 bg-[#0a0a0a]/95 shadow-2xl backdrop-blur"
      style={{
        height: `${heightVh}vh`,
        transform: dragOffsetPx ? `translateY(${dragOffsetPx}px)` : undefined,
        transition: dragOffsetPx ? "none" : "height 0.25s ease-out",
      }}
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="flex shrink-0 cursor-grab touch-none flex-col items-center gap-2 pb-1 pt-2.5 active:cursor-grabbing"
      >
        <span className="h-1.5 w-10 rounded-full bg-white/20" />
        {snap === "collapsed" && summary && <div className="w-full px-5">{summary}</div>}
      </div>
      {snap !== "collapsed" && (
        <div className="flex-1 overflow-y-auto scroll-thin px-5 pb-4 driver-safe-bottom">{children}</div>
      )}
    </div>
  );
}
