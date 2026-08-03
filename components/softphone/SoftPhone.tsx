"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Play,
  RefreshCw,
  Grid3x3,
} from "lucide-react";
import { useSoftPhoneContext } from "./SoftPhoneProvider";
import type { SoftPhoneStatus } from "@/hooks/useSoftPhone";

const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

function formatDuration(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const STATUS_LABEL: Record<SoftPhoneStatus, string> = {
  initializing: "Starting softphone…",
  "not-configured": "Softphone not configured",
  unsupported: "Unsupported browser",
  idle: "Softphone ready",
  incoming: "Incoming call",
  dialing: "Calling…",
  ringing: "Ringing…",
  connected: "On call",
  reconnecting: "Reconnecting…",
  disconnected: "Call ended",
  failed: "Softphone error",
};

export function SoftPhone() {
  const phone = useSoftPhoneContext();
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [manuallyExpanded, setManuallyExpanded] = useState(false);

  // Active/urgent states always expand — everything else (including
  // "not-configured", which can otherwise persist indefinitely) stays as a
  // small collapsed bar so it doesn't permanently sit on top of dashboard
  // content, but agents can tap it to see the detail on demand.
  const autoExpanded =
    phone.status === "incoming" ||
    phone.status === "dialing" ||
    phone.status === "ringing" ||
    phone.status === "connected" ||
    phone.status === "reconnecting" ||
    phone.status === "disconnected" ||
    phone.status === "failed";
  const expandable = phone.status === "not-configured" || phone.status === "unsupported";
  const isExpanded = autoExpanded || (expandable && manuallyExpanded);

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[300px] max-w-[calc(100vw-2rem)]">
      <AnimatePresence mode="wait">
        <motion.div
          key={isExpanded ? "expanded" : "collapsed"}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="overflow-hidden rounded-2xl border border-border bg-panel shadow-lg"
        >
          {isExpanded ? (
            <ExpandedPanel
              phone={phone}
              keypadOpen={keypadOpen}
              onToggleKeypad={() => setKeypadOpen((v) => !v)}
              onCollapse={expandable ? () => setManuallyExpanded(false) : undefined}
            />
          ) : (
            <CollapsedBar status={phone.status} clickable={expandable} onClick={() => setManuallyExpanded(true)} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function CollapsedBar({ status, clickable, onClick }: { status: SoftPhoneStatus; clickable: boolean; onClick: () => void }) {
  const isReady = status === "idle";
  const needsAttention = status === "not-configured" || status === "unsupported";
  const dotColor = isReady ? "bg-status-green" : needsAttention ? "bg-status-orange" : "bg-text-muted";

  const content = (
    <div className="flex items-center gap-2.5 px-4 py-2.5">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
      <span className="text-xs font-medium text-text-secondary">{STATUS_LABEL[status]}</span>
      {status === "initializing" && <Loader2 size={12} className="ml-auto animate-spin text-text-muted" />}
    </div>
  );

  if (!clickable) return content;

  return (
    <button type="button" onClick={onClick} className="block w-full text-left hover:bg-panel-elevated">
      {content}
    </button>
  );
}

interface ExpandedPanelProps {
  phone: ReturnType<typeof useSoftPhoneContext>;
  keypadOpen: boolean;
  onToggleKeypad: () => void;
  onCollapse?: () => void;
}

function ExpandedPanel({ phone, keypadOpen, onToggleKeypad, onCollapse }: ExpandedPanelProps) {
  const { status, call, error, configHint, muted, held, holdBusy, durationSec } = phone;

  return (
    <div>
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">{STATUS_LABEL[status]}</span>
        {status === "connected" && <span className="font-mono text-xs tabular-nums text-text-secondary">{formatDuration(durationSec)}</span>}
        {onCollapse && (
          <button type="button" onClick={onCollapse} className="text-[11px] font-medium text-text-muted hover:text-text-secondary">
            Dismiss
          </button>
        )}
      </div>

      <div className="px-4 py-4">
        {status === "not-configured" && (
          <ConfigMissing hint={configHint} onRetry={phone.retry} />
        )}

        {status === "unsupported" && (
          <p className="text-xs text-text-secondary">Try a recent version of Chrome, Edge, Firefox or Safari to use the softphone.</p>
        )}

        {status === "failed" && (
          <div className="space-y-3">
            <p className="flex items-start gap-1.5 text-xs text-status-red">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              {error ?? "Something went wrong."}
            </p>
            <button
              type="button"
              onClick={phone.retry}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-panel-inset px-3 py-2 text-xs font-medium text-text-secondary hover:bg-panel-elevated"
            >
              <RefreshCw size={12} />
              Retry
            </button>
          </div>
        )}

        {status === "incoming" && call && (
          <IncomingCallView label={call.label ?? call.from ?? "Unknown caller"} onAnswer={phone.answer} onReject={phone.reject} />
        )}

        {(status === "dialing" || status === "ringing") && call && (
          <DialingView label={call.label ?? call.to ?? ""} status={status} onHangUp={phone.hangUp} />
        )}

        {(status === "connected" || status === "reconnecting") && call && (
          <ConnectedView
            label={call.label ?? call.to ?? call.from ?? ""}
            reconnecting={status === "reconnecting"}
            muted={muted}
            held={held}
            holdBusy={holdBusy}
            holdAvailable={call.direction === "outgoing" && !!call.conferenceName}
            keypadOpen={keypadOpen}
            onToggleKeypad={onToggleKeypad}
            onMute={phone.toggleMute}
            onHold={phone.toggleHold}
            onHangUp={phone.hangUp}
            onDigit={phone.sendDigits}
          />
        )}

        {status === "disconnected" && call && (
          <div className="space-y-1 text-center">
            <p className="text-sm text-text-primary">{call.label ?? call.to ?? call.from}</p>
            <p className="text-xs text-text-muted">Call ended · {formatDuration(durationSec)}</p>
          </div>
        )}

        {error && status !== "failed" && (
          <p className="mt-3 flex items-start gap-1.5 text-[11px] text-status-red">
            <AlertTriangle size={11} className="mt-0.5 shrink-0" />
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function ConfigMissing({ hint, onRetry }: { hint: string | null; onRetry: () => void }) {
  return (
    <div className="space-y-2.5">
      <p className="text-xs text-text-secondary">
        The browser softphone needs a few more Twilio Console settings before it can place or receive calls.
      </p>
      {hint && <p className="rounded-md border border-border bg-panel-inset px-2.5 py-2 text-[11px] leading-relaxed text-text-muted">{hint}</p>}
      <button
        type="button"
        onClick={onRetry}
        className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-panel-inset px-3 py-2 text-xs font-medium text-text-secondary hover:bg-panel-elevated"
      >
        <RefreshCw size={12} />
        Check again
      </button>
    </div>
  );
}

function IncomingCallView({ label, onAnswer, onReject }: { label: string; onAnswer: () => void; onReject: () => void }) {
  return (
    <div className="space-y-4 text-center">
      <div className="flex flex-col items-center gap-2">
        <span className="softphone-pulse flex h-12 w-12 items-center justify-center rounded-full bg-status-green-soft text-status-green">
          <PhoneIncoming size={20} />
        </span>
        <p className="truncate text-sm font-medium text-text-primary">{label}</p>
      </div>
      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={onReject}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-status-red px-3 py-2.5 text-xs font-semibold text-white hover:opacity-90"
        >
          <PhoneOff size={14} />
          Reject
        </button>
        <button
          type="button"
          onClick={onAnswer}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-status-green px-3 py-2.5 text-xs font-semibold text-white hover:opacity-90"
        >
          <Phone size={14} />
          Answer
        </button>
      </div>
    </div>
  );
}

function DialingView({ label, status, onHangUp }: { label: string; status: "dialing" | "ringing"; onHangUp: () => void }) {
  return (
    <div className="space-y-4 text-center">
      <div className="flex flex-col items-center gap-2">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <PhoneCall size={20} className={status === "ringing" ? "animate-pulse" : undefined} />
        </span>
        <p className="truncate text-sm font-medium text-text-primary">{label}</p>
        <p className="text-xs text-text-muted">{status === "ringing" ? "Ringing…" : "Calling…"}</p>
      </div>
      <button
        type="button"
        onClick={onHangUp}
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-status-red text-white hover:opacity-90"
        aria-label="Hang up"
      >
        <PhoneOff size={16} />
      </button>
    </div>
  );
}

interface ConnectedViewProps {
  label: string;
  reconnecting: boolean;
  muted: boolean;
  held: boolean;
  holdBusy: boolean;
  holdAvailable: boolean;
  keypadOpen: boolean;
  onToggleKeypad: () => void;
  onMute: () => void;
  onHold: () => void;
  onHangUp: () => void;
  onDigit: (digit: string) => void;
}

function ConnectedView({
  label,
  reconnecting,
  muted,
  held,
  holdBusy,
  holdAvailable,
  keypadOpen,
  onToggleKeypad,
  onMute,
  onHold,
  onHangUp,
  onDigit,
}: ConnectedViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="truncate text-sm font-medium text-text-primary">{label}</p>
        {reconnecting && <p className="text-xs text-status-orange">Reconnecting…</p>}
        {held && !reconnecting && <p className="text-xs text-status-orange">On hold</p>}
      </div>

      {keypadOpen ? (
        <div className="grid grid-cols-3 gap-2">
          {KEYPAD_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onDigit(key)}
              className="rounded-lg border border-border bg-panel-inset py-2 text-sm font-medium text-text-primary hover:bg-panel-elevated"
            >
              {key}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex items-center justify-center gap-2.5">
        <ControlButton active={muted} label={muted ? "Unmute" : "Mute"} onClick={onMute} icon={muted ? <MicOff size={15} /> : <Mic size={15} />} />
        {holdAvailable && (
          <ControlButton
            active={held}
            label={held ? "Resume" : "Hold"}
            onClick={onHold}
            disabled={holdBusy}
            icon={holdBusy ? <Loader2 size={15} className="animate-spin" /> : held ? <Play size={15} /> : <Pause size={15} />}
          />
        )}
        <ControlButton active={keypadOpen} label="Keypad" onClick={onToggleKeypad} icon={<Grid3x3 size={15} />} />
        <button
          type="button"
          onClick={onHangUp}
          aria-label="Hang up"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-status-red text-white hover:opacity-90"
        >
          <PhoneOff size={15} />
        </button>
      </div>
    </div>
  );
}

function ControlButton({
  active,
  label,
  icon,
  onClick,
  disabled,
}: {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors disabled:opacity-50 ${
        active ? "border-accent bg-accent-soft text-accent" : "border-border bg-panel-inset text-text-secondary hover:bg-panel-elevated"
      }`}
    >
      {icon}
    </button>
  );
}
