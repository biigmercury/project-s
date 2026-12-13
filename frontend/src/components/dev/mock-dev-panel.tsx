"use client";

import { useId, useState } from "react";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { FlaskConical, X } from "lucide-react";
import { mockControls, mockSettings } from "@/lib/api/mock/mock-client";
import { ACTIVE_BUSINESS_KEY } from "@/lib/session/session-context";
import { useLocalStorage } from "@/lib/use-local-storage";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";

/**
 * Mock-mode only (NEXT_PUBLIC_API_MODE=mock). Lets you switch users/roles and
 * simulate pipeline events so every UI state can be demoed without a backend.
 * Never rendered in "http" mode.
 */
export function MockDevPanel() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const [storedBusinessId] = useLocalStorage(ACTIVE_BUSINESS_KEY);
  const ids = { user: useId(), conv: useId(), text: useId(), latency: useId() };

  const [userId, setUserId] = useState(mockControls.getCurrentUserId());
  const [text, setText] = useState("Can I get more info on your Data Analytics Training?");
  const [latency, setLatency] = useState(mockSettings.latencyMs);
  const [failNextRequest, setFailNextRequest] = useState(false);
  const [failNextSend, setFailNextSend] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const urlConversationId = pathname.startsWith("/conversations/")
    ? pathname.split("/")[2]
    : undefined;
  const businessId = storedBusinessId ?? "biz_skillboost";
  const conversations = mockControls.conversationsFor(businessId);
  const [conversationId, setConversationId] = useState<string>("");
  const targetConversation =
    conversationId || urlConversationId || conversations[0]?.id || "";

  function flash(message: string) {
    setNotice(message);
    setTimeout(() => setNotice(null), 2500);
  }

  function refreshAll() {
    void queryClient.invalidateQueries();
  }

  return (
    <div className="fixed bottom-24 left-4 z-40 md:right-5 md:bottom-5 md:left-auto">
      {open ? (
        <div
          role="dialog"
          aria-label="Mock data controls"
          className="max-h-[calc(100dvh-8rem)] w-[min(22rem,calc(100vw-2rem))] space-y-4 overflow-y-auto rounded-card border border-line-strong bg-surface-2 p-4 shadow-2xl md:max-h-[calc(100dvh-2.5rem)]"
        >
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm font-medium">
              <FlaskConical className="size-4 text-lime-text" aria-hidden />
              Mock controls
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close mock controls"
              className="rounded-full p-1.5 text-ink-muted hover:bg-surface-3 hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={ids.user} className="text-xs font-medium text-ink-muted">
              Signed in as
            </label>
            <select
              id={ids.user}
              value={userId ?? ""}
              onChange={(event) => {
                setUserId(event.target.value);
                mockControls.setCurrentUser(event.target.value);
                queryClient.removeQueries();
                void queryClient.invalidateQueries();
              }}
              className={inputClass}
            >
              <option value="usr_amara">Amara Okafor (Owner: Skillboost · Staff: test business)</option>
              <option value="usr_ngozi">Ngozi Adeyemi (Manager: Skillboost)</option>
              <option value="usr_tunde">Tunde Bello (Staff: Skillboost)</option>
              <option value="usr_bisi">Bisi Lawal (Custom role HR: Skillboost)</option>
              <option value="usr_chidi">Chidi Eze (Owner: Isolation Test Business)</option>
            </select>
          </div>

          <fieldset className="space-y-2 rounded-2xl bg-surface p-3">
            <legend className="px-1 text-xs font-medium text-ink-muted">Simulate customer message</legend>
            <label htmlFor={ids.conv} className="sr-only">
              Conversation
            </label>
            <select
              id={ids.conv}
              value={targetConversation}
              onChange={(event) => setConversationId(event.target.value)}
              className={inputClass}
            >
              {conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <label htmlFor={ids.text} className="sr-only">
              Message text
            </label>
            <input
              id={ids.text}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className={inputClass}
            />
            <p className="text-xs text-ink-subtle">
              Course keywords get their reply; &ldquo;hi&rdquo; or anything unknown gets the menu; &ldquo;agent&rdquo;,
              &ldquo;payment&rdquo; or &ldquo;I have paid&rdquo; hand off; &ldquo;stop&rdquo; opts out.
            </p>
            <Button
              size="sm"
              variant="primary"
              disabled={!text.trim() || !targetConversation}
              onClick={() => {
                mockControls.simulateInbound(businessId, targetConversation, text);
                refreshAll();
                setTimeout(refreshAll, 1500);
                setTimeout(refreshAll, 2400);
                flash("Inbound message sent");
              }}
            >
              Send as customer
            </Button>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-ink-muted">Failure simulation</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={failNextRequest}
                onChange={(event) => {
                  setFailNextRequest(event.target.checked);
                  mockSettings.failNextRequest = event.target.checked;
                }}
                className="size-4 accent-lime"
              />
              Next API request fails (500)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={failNextSend}
                onChange={(event) => {
                  setFailNextSend(event.target.checked);
                  mockSettings.failNextSend = event.target.checked;
                }}
                className="size-4 accent-lime"
              />
              Next outbound message fails to send
            </label>
            <div className="flex items-center gap-2 text-sm">
              <label htmlFor={ids.latency} className="shrink-0">
                Latency
              </label>
              <input
                id={ids.latency}
                type="range"
                min={0}
                max={3000}
                step={50}
                value={latency}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setLatency(value);
                  mockSettings.latencyMs = value;
                }}
                className="flex-1 accent-lime"
              />
              <span className="w-14 text-right text-xs tabular-nums text-ink-muted">{latency}ms</span>
            </div>
          </fieldset>

          <Button
            size="sm"
            onClick={() => {
              const scanned = mockControls.scanQr(businessId);
              refreshAll();
              flash(scanned ? "QR code scanned: WhatsApp connected" : "No QR code waiting (connect a number in Settings first)");
            }}
          >
            Scan the WhatsApp QR code
          </Button>

          <div className="flex items-center justify-between gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                mockControls.reset();
                queryClient.removeQueries();
                void queryClient.invalidateQueries();
                flash("Mock data reset");
              }}
            >
              Reset data
            </Button>
            {notice ? (
              <span role="status" className="text-xs text-lime-text">
                {notice}
              </span>
            ) : null}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setUserId(mockControls.getCurrentUserId());
            setFailNextRequest(mockSettings.failNextRequest);
            setFailNextSend(mockSettings.failNextSend);
            setOpen(true);
          }}
          className={cn(
            "flex size-12 items-center justify-center rounded-full border border-line-strong bg-surface-2 text-lime-text shadow-xl",
            "hover:bg-surface-3",
          )}
          aria-label="Open mock data controls"
          title="Mock data controls"
        >
          <FlaskConical className="size-5" aria-hidden />
        </button>
      )}
    </div>
  );
}
