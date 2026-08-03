"use client";

import { Sun, Moon } from "lucide-react";
import { applyTheme, getActiveTheme } from "@/lib/theme";

export function ThemeToggle({ className = "" }: { className?: string }) {
  function toggle() {
    const current = getActiveTheme();
    applyTheme(current === "light" ? "dark" : "light");
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle color theme"
      title="Toggle color theme"
      className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-panel-elevated hover:text-text-primary ${className}`}
    >
      <span className="theme-icon theme-icon-dark">
        <Moon size={17} />
      </span>
      <span className="theme-icon theme-icon-light">
        <Sun size={17} />
      </span>
    </button>
  );
}
