"use client";

import { useEffect, useState } from "react";

export const GEMINI_KEY_STORAGE_KEY = "yearzine_gemini_api_key";

export function readStoredGeminiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(GEMINI_KEY_STORAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

interface GeminiKeyModalProps {
  open: boolean;
  hasActiveBundle: boolean;
  onClose: () => void;
  onSaved: (apiKey: string, recurateNow: boolean) => void;
}

/**
 * Warm Archival Paper modal for inspecting server Gemini status or saving a
 * browser-local GEMINI_API_KEY in localStorage and re-curating the active archive.
 */
export function GeminiKeyModal({
  open,
  hasActiveBundle,
  onClose,
  onSaved,
}: GeminiKeyModalProps) {
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(
    null
  );
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/gemini/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (!cancelled) {
          setKeyInput(readStoredGeminiKey());
          if (data) setServerConfigured(Boolean(data.configured));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setKeyInput(readStoredGeminiKey());
          setServerConfigured(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const persistKey = (value: string) => {
    const trimmed = value.trim();
    try {
      if (trimmed) {
        window.localStorage.setItem(GEMINI_KEY_STORAGE_KEY, trimmed);
      } else {
        window.localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
    return trimmed;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gemini 4 API settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        background: "rgba(22, 21, 19, 0.42)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
    >
      <div
        style={{
          width: "min(500px, 100%)",
          background: "#FAF8F3",
          color: "#161513",
          border: "1px solid #D8D0C1",
          boxShadow: "0 20px 50px rgba(22, 21, 19, 0.16)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            padding: "16px 20px",
            background: "#EFEAE0",
            borderBottom: "1px solid #D8D0C1",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
            Gemini 4 editorial desk
          </h2>
          <button
            type="button"
            className="yz-btn"
            onClick={onClose}
            style={{ fontSize: "12px", padding: "5px 10px" }}
          >
            Close
          </button>
        </div>

        <div
          style={{
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div
            style={{
              padding: "10px 12px",
              background: "#F6F3EC",
              border: "1px solid #D8D0C1",
              fontSize: "13px",
              color: "#161513",
            }}
          >
            {serverConfigured === null
              ? "Checking server Gemini status..."
              : serverConfigured
                ? "Server GEMINI_API_KEY is configured. Any key saved below overrides it for this browser."
                : "No server GEMINI_API_KEY detected. Paste a key below to enable live Gemini 4 visual triage, story editing, art direction, and critic review."}
          </div>

          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              fontSize: "13px",
              fontWeight: 500,
              color: "#161513",
            }}
          >
            <span>Gemini API key (stored locally in your browser)</span>
            <div style={{ display: "flex", gap: "8px" }}>
              <input
                type={showKey ? "text" : "password"}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="AIza..."
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  fontSize: "13px",
                  fontFamily: "var(--font-mono), monospace",
                  background: "#FFFFFF",
                  color: "#161513",
                  border: "1px solid #B9B09E",
                }}
              />
              <button
                type="button"
                className="yz-btn"
                onClick={() => setShowKey((prev) => !prev)}
                style={{ fontSize: "12px" }}
              >
                {showKey ? "Hide" : "Show"}
              </button>
            </div>
          </label>

          <p
            style={{
              margin: 0,
              fontSize: "12px",
              color: "#575248",
              lineHeight: 1.45,
            }}
          >
            Sent only via the x-gemini-api-key request header to this local
            studio server during issue generation.
          </p>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              gap: "10px",
              paddingTop: "8px",
              borderTop: "1px solid #D8D0C1",
            }}
          >
            <button
              type="button"
              className="yz-btn"
              onClick={() => {
                setKeyInput("");
                persistKey("");
                onSaved("", false);
              }}
              style={{ fontSize: "12px" }}
            >
              Clear key
            </button>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              <button
                type="button"
                className="yz-btn"
                onClick={() => {
                  const saved = persistKey(keyInput);
                  onSaved(saved, false);
                }}
                style={{ fontSize: "12px" }}
              >
                Save key
              </button>
              {hasActiveBundle && (
                <button
                  type="button"
                  className="yz-btn yz-btn-primary"
                  onClick={() => {
                    const saved = persistKey(keyInput);
                    onSaved(saved, true);
                  }}
                  style={{ fontSize: "12px" }}
                >
                  Re-curate current archive
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
