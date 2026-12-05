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
  isBusy?: boolean;
  hasUserEdits?: boolean;
  onClose: () => void;
  onSaved: (apiKey: string, recurateNow: boolean) => void;
}

/**
 * Warm Archival Paper modal for inspecting server Gemini status, validating
 * a browser-local GEMINI_API_KEY via POST /api/gemini/status, and re-curating.
 */
export function GeminiKeyModal({
  open,
  hasActiveBundle,
  isBusy = false,
  hasUserEdits = false,
  onClose,
  onSaved,
}: GeminiKeyModalProps) {
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(
    null
  );
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/gemini/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (!cancelled) {
          setKeyInput(readStoredGeminiKey());
          setValidationError(null);
          if (data) setServerConfigured(Boolean(data.configured));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setKeyInput(readStoredGeminiKey());
          setValidationError(null);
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
      if (e.key === "Escape" && !validating) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, validating, onClose]);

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

  const handleValidateAndSave = async (recurateNow: boolean) => {
    const trimmed = keyInput.trim();
    setValidationError(null);

    if (!trimmed) {
      if (recurateNow && serverConfigured) {
        persistKey("");
        onSaved("", true);
        return;
      }
      setValidationError(
        "Enter a Gemini API key first, or click Clear key to remove any saved key."
      );
      return;
    }

    setValidating(true);
    try {
      const res = await fetch("/api/gemini/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: trimmed }),
      });
      const payload = (await res.json().catch(() => null)) as {
        valid?: boolean;
        error?: string;
        kind?: string;
      } | null;

      if (!res.ok || !payload?.valid) {
        setValidationError(
          payload?.error ||
            `Gemini API key validation failed (${res.status}). Check your key and try again.`
        );
        return;
      }

      const saved = persistKey(trimmed);
      onSaved(saved, recurateNow);
    } catch (err) {
      setValidationError(
        err instanceof Error
          ? err.message
          : "Could not reach /api/gemini/status to validate the key."
      );
    } finally {
      setValidating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gemini 4 API settings"
      onClick={(e) => {
        if (e.target === e.currentTarget && !validating) onClose();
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
          width: "min(520px, 100%)",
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
            disabled={validating}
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
                : "No server GEMINI_API_KEY detected. Paste a valid key below to enable live Gemini 4 visual triage, story editing, art direction, and critic review."}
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
            <span>Gemini API key (validated before saving)</span>
            <div style={{ display: "flex", gap: "8px" }}>
              <input
                type={showKey ? "text" : "password"}
                value={keyInput}
                disabled={validating}
                onChange={(e) => {
                  setKeyInput(e.target.value);
                  if (validationError) setValidationError(null);
                }}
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
                disabled={validating}
                onClick={() => setShowKey((prev) => !prev)}
                style={{ fontSize: "12px" }}
              >
                {showKey ? "Hide" : "Show"}
              </button>
            </div>
          </label>

          {validationError && (
            <div
              role="alert"
              style={{
                padding: "9px 12px",
                border: "1px solid #A8261A",
                background: "#FDF2F0",
                color: "#7A1910",
                fontSize: "12px",
                lineHeight: 1.45,
              }}
            >
              {validationError}
            </div>
          )}

          {hasActiveBundle && hasUserEdits && (
            <div
              style={{
                padding: "9px 12px",
                border: "1px solid #C9A31E",
                background: "#FCF6DF",
                color: "#3E3308",
                fontSize: "12px",
                lineHeight: 1.45,
              }}
            >
              Heads up: Re-curating the current archive will regenerate spreads
              and replace your unsaved inline text edits.
            </div>
          )}

          <p
            style={{
              margin: 0,
              fontSize: "12px",
              color: "#575248",
              lineHeight: 1.45,
            }}
          >
            Sent only via the x-gemini-api-key request header to this local
            studio server during validation and issue generation.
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
              disabled={validating}
              onClick={() => {
                setKeyInput("");
                setValidationError(null);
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
                disabled={validating}
                onClick={() => {
                  void handleValidateAndSave(false);
                }}
                style={{ fontSize: "12px" }}
              >
                {validating ? "Validating..." : "Save key"}
              </button>
              {hasActiveBundle && (
                <button
                  type="button"
                  className="yz-btn yz-btn-primary"
                  disabled={validating || isBusy}
                  onClick={() => {
                    void handleValidateAndSave(true);
                  }}
                  style={{ fontSize: "12px" }}
                >
                  {validating
                    ? "Validating..."
                    : "Re-curate current archive"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
