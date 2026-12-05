"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { PhotoAsset } from "@/lib/schema";

const GSI_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const PICKER_SCOPE =
  "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";
const CLIENT_ID_STORAGE_KEY = "yearzine_google_client_id";
const POLL_INTERVAL_MS = 2500;
const ENV_GOOGLE_CLIENT_ID = (
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ""
).trim();

interface TokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface TokenClientError {
  type?: string;
  message?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleOAuth2Namespace {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: TokenClientError) => void;
  }) => GoogleTokenClient;
  revoke?: (accessToken: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleOAuth2Namespace;
      };
    };
  }
}

type ModalPhase =
  | "setup"
  | "authorizing"
  | "creating_session"
  | "picking"
  | "importing";

export interface GooglePhotosPickerModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (sessionId: string, photos: PhotoAsset[]) => void;
}

let gsiLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google sign-in requires a browser."));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gsiLoadPromise) {
    return gsiLoadPromise;
  }

  gsiLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GSI_SCRIPT_SRC}"]`,
    );
    if (existing) {
      if (window.google?.accounts?.oauth2) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => {
          gsiLoadPromise = null;
          reject(new Error("Failed to load Google Identity Services script."));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.oauth2) {
        resolve();
      } else {
        gsiLoadPromise = null;
        reject(
          new Error("Google Identity Services loaded without OAuth2 support."),
        );
      }
    };
    script.onerror = () => {
      gsiLoadPromise = null;
      reject(new Error("Could not load https://accounts.google.com/gsi/client."));
    };
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

export function GooglePhotosPickerModal({
  open,
  onClose,
  onImported,
}: GooglePhotosPickerModalProps) {
  if (!open) return null;
  return (
    <GooglePhotosPickerModalInner
      onClose={onClose}
      onImported={onImported}
    />
  );
}

function GooglePhotosPickerModalInner({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (sessionId: string, photos: PhotoAsset[]) => void;
}) {
  const [storedClientId, setStoredClientId] = useState<string>(() => {
    if (ENV_GOOGLE_CLIENT_ID) return ENV_GOOGLE_CLIENT_ID;
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem(CLIENT_ID_STORAGE_KEY) ?? "";
  });

  const [phase, setPhase] = useState<ModalPhase>("setup");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pickerUri, setPickerUri] = useState<string | null>(null);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [checkingSelection, setCheckingSelection] = useState(false);
  const [pickerPopupBlocked, setPickerPopupBlocked] = useState(false);

  const accessTokenRef = useRef<string | null>(null);
  const pollIntervalRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);
  const isImportingRef = useRef(false);

  const activeClientId = (ENV_GOOGLE_CLIENT_ID || storedClientId).trim();

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current !== null) {
      window.clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }, []);

  // Preload Google Identity Services as soon as the modal opens so clicking
  // "Choose Google account" opens the popup synchronously in the user gesture.
  useEffect(() => {
    isMountedRef.current = true;
    void loadGoogleIdentityScript().catch((err) => {
      if (!isMountedRef.current) return;
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not load Google sign-in script.",
      );
    });
    return () => {
      isMountedRef.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && phase !== "importing") {
        stopPolling();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, phase, stopPolling]);

  const handleClientIdChange = (value: string) => {
    setStoredClientId(value);
    setErrorMessage(null);
    if (typeof window !== "undefined") {
      const trimmed = value.trim();
      if (trimmed) {
        window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, trimmed);
      } else {
        window.localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
      }
    }
  };

  const runImport = useCallback(
    async (sessionPickerId: string, token: string) => {
      if (isImportingRef.current) return;
      isImportingRef.current = true;
      stopPolling();

      if (!isMountedRef.current) return;
      setPhase("importing");
      setErrorMessage(null);
      setStatusMessage(
        "Downloading selected photos and restoring Google Photos timestamps...",
      );

      try {
        const res = await fetch("/api/google-photos/import", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ pickerId: sessionPickerId }),
        });

        const data = (await res.json()) as {
          sessionId?: string;
          photos?: PhotoAsset[];
          error?: string;
        };

        if (!res.ok || !data.sessionId || !Array.isArray(data.photos)) {
          throw new Error(
            data.error || `Failed to import photos (HTTP ${res.status}).`,
          );
        }

        if (!isMountedRef.current) return;
        onImported(data.sessionId, data.photos);
        onClose();
      } catch (err) {
        if (!isMountedRef.current) return;
        isImportingRef.current = false;
        setPhase("picking");
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not import photos from Google Photos.",
        );
      }
    },
    [onClose, onImported, stopPolling],
  );

  const checkSessionReady = useCallback(
    async (
      sessionPickerId: string,
      token: string,
      manualCheck: boolean,
    ): Promise<boolean> => {
      if (manualCheck) {
        setCheckingSelection(true);
        setErrorMessage(null);
      }

      try {
        const res = await fetch(
          `/api/google-photos/session/${encodeURIComponent(sessionPickerId)}`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          },
        );

        const data = (await res.json()) as {
          id?: string;
          pickerUri?: string;
          mediaItemsSet?: boolean;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(
            data.error || `Could not check picker status (HTTP ${res.status}).`,
          );
        }

        if (!isMountedRef.current) return false;

        if (data.mediaItemsSet) {
          await runImport(sessionPickerId, token);
          return true;
        }

        if (manualCheck) {
          setStatusMessage(
            "Still waiting for your selection — click Done inside the Google Photos window first.",
          );
        }
        return false;
      } catch (err) {
        if (!isMountedRef.current) return false;
        if (manualCheck) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : "Failed to check Google Photos selection status.",
          );
        }
        return false;
      } finally {
        if (manualCheck && isMountedRef.current) {
          setCheckingSelection(false);
        }
      }
    },
    [runImport],
  );

  const startPickerSession = useCallback(
    async (token: string) => {
      setPhase("creating_session");
      setErrorMessage(null);
      setStatusMessage("Creating a Google Photos Picker session...");

      try {
        const res = await fetch("/api/google-photos/session", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const data = (await res.json()) as {
          id?: string;
          pickerUri?: string;
          mediaItemsSet?: boolean;
          error?: string;
        };

        if (!res.ok || !data.id || !data.pickerUri) {
          throw new Error(
            data.error ||
              `Failed to create Google Photos Picker session (HTTP ${res.status}).`,
          );
        }

        if (!isMountedRef.current) return;

        setPickerId(data.id);
        setPickerUri(data.pickerUri);
        setPhase("picking");

        const openedPopup = window.open(
          data.pickerUri,
          "yearzine_google_picker",
          "width=1024,height=760,noopener",
        );
        const blocked = !openedPopup || openedPopup.closed;
        setPickerPopupBlocked(blocked);
        setStatusMessage(
          blocked
            ? "Your browser blocked the automatic Google Photos window. Click Open Google Photos Picker below to choose up to 60 photos."
            : "Choose up to 60 photos in the Google Photos window, then click Done there.",
        );

        if (data.mediaItemsSet) {
          await runImport(data.id, token);
          return;
        }

        stopPolling();
        const sessionPickerId = data.id;
        pollIntervalRef.current = window.setInterval(() => {
          void checkSessionReady(sessionPickerId, token, false);
        }, POLL_INTERVAL_MS);
      } catch (err) {
        if (!isMountedRef.current) return;
        setPhase("setup");
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not start Google Photos Picker session.",
        );
      }
    },
    [checkSessionReady, runImport, stopPolling],
  );

  const handleConnect = () => {
    if (!activeClientId) {
      setErrorMessage(
        "Paste your Google OAuth Web Client ID before connecting.",
      );
      return;
    }

    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      setErrorMessage(
        "Google sign-in script is still loading. Wait a moment and click Choose Google account again.",
      );
      void loadGoogleIdentityScript()
        .then(() => {
          if (!isMountedRef.current) return;
          setErrorMessage(null);
        })
        .catch((err) => {
          if (!isMountedRef.current) return;
          setErrorMessage(
            err instanceof Error
              ? err.message
              : "Could not load Google sign-in script.",
          );
        });
      return;
    }

    setErrorMessage(null);
    setPickerPopupBlocked(false);
    setPhase("authorizing");
    setStatusMessage(
      "Opening Google account chooser. If no popup appears, allow popups for this site and click Try opening sign-in again.",
    );

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: activeClientId,
        scope: PICKER_SCOPE,
        callback: (response) => {
          if (!isMountedRef.current) return;
          if (response.error || !response.access_token) {
            setPhase("setup");
            setErrorMessage(
              response.error_description ||
                response.error ||
                "Google authorization did not return an access token.",
            );
            return;
          }
          accessTokenRef.current = response.access_token;
          void startPickerSession(response.access_token);
        },
        error_callback: (err) => {
          if (!isMountedRef.current) return;
          setPhase("setup");
          if (err.type === "popup_failed_to_open") {
            setErrorMessage(
              "Your browser blocked the Google sign-in popup. Allow popups for this site in the address bar, then click Choose Google account again.",
            );
            return;
          }
          if (err.type === "popup_closed") {
            setErrorMessage(
              "Google sign-in window was closed before completing authorization. Click Choose Google account to try again.",
            );
            return;
          }
          setErrorMessage(
            err.message ||
              "Google sign-in popup was closed or blocked before granting permission.",
          );
        },
      });

      tokenClient.requestAccessToken({ prompt: "select_account" });
    } catch (err) {
      if (!isMountedRef.current) return;
      setPhase("setup");
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not initialize Google sign-in.",
      );
    }
  };

  const handleOpenPickerWindow = () => {
    if (!pickerUri) return;
    const opened = window.open(
      pickerUri,
      "yearzine_google_picker",
      "width=1024,height=760,noopener",
    );
    if (opened && !opened.closed) {
      setPickerPopupBlocked(false);
      setStatusMessage(
        "Choose up to 60 photos in the Google Photos window, then click Done there.",
      );
    }
  };

  const handleSwitchAccount = () => {
    stopPolling();
    isImportingRef.current = false;
    const previousToken = accessTokenRef.current;
    accessTokenRef.current = null;
    setPickerId(null);
    setPickerUri(null);
    setPickerPopupBlocked(false);
    setErrorMessage(null);

    if (previousToken) {
      try {
        window.google?.accounts?.oauth2?.revoke?.(previousToken);
      } catch {
        // Best-effort token revocation; select_account still forces chooser.
      }
    }

    handleConnect();
  };

  const handleManualCheck = () => {
    if (!pickerId || !accessTokenRef.current) return;
    void checkSessionReady(pickerId, accessTokenRef.current, true);
  };

  const handleCancel = () => {
    stopPolling();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-photos-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && phase !== "importing") {
          handleCancel();
        }
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        backgroundColor: "rgba(22, 21, 19, 0.42)",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "520px",
          backgroundColor: "#FAF8F3",
          color: "#161513",
          border: "1px solid #D8D0C1",
          boxShadow: "0 20px 48px rgba(22, 21, 19, 0.18)",
          padding: "24px",
          fontStyle: "normal",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "16px",
            paddingBottom: "16px",
            borderBottom: "1px solid #D8D0C1",
          }}
        >
          <div>
            <h2
              id="google-photos-modal-title"
              style={{
                margin: 0,
                fontSize: "20px",
                fontWeight: 700,
                lineHeight: 1.25,
                color: "#161513",
              }}
            >
              Connect Google Photos
            </h2>
            <p
              style={{
                margin: "6px 0 0",
                fontSize: "13px",
                lineHeight: 1.45,
                color: "#575248",
              }}
            >
              Select up to 60 photos directly from your library using the
              Google Photos Picker.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            disabled={phase === "importing"}
            aria-label="Close Google Photos modal"
            className="yz-btn"
            style={{
              padding: "6px 10px",
              fontSize: "13px",
              flexShrink: 0,
            }}
          >
            Close
          </button>
        </div>

        <div style={{ paddingTop: "18px", display: "grid", gap: "16px" }}>
          {!ENV_GOOGLE_CLIENT_ID ? (
            <div style={{ display: "grid", gap: "8px" }}>
              <label
                htmlFor="yearzine-google-client-id"
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#161513",
                }}
              >
                Google OAuth Web Client ID
              </label>
              <input
                id="yearzine-google-client-id"
                type="text"
                value={storedClientId}
                onChange={(event) => handleClientIdChange(event.target.value)}
                disabled={phase !== "setup"}
                placeholder="1234567890-abcdef.apps.googleusercontent.com"
                className="font-mono"
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  fontSize: "13px",
                  color: "#161513",
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #D8D0C1",
                  outline: "none",
                }}
              />
              <div
                style={{
                  padding: "10px 12px",
                  backgroundColor: "#F6F3EC",
                  border: "1px solid #D8D0C1",
                  fontSize: "12px",
                  lineHeight: 1.5,
                  color: "#575248",
                }}
              >
                <div>
                  1. Authorized JavaScript origin:{" "}
                  <span className="font-mono" style={{ color: "#161513" }}>
                    http://localhost:3000
                  </span>
                </div>
                <div>
                  2. Enable the Google Photos Picker API in Google Cloud Console.
                </div>
                <div>
                  3. If the Google Cloud OAuth app is in Testing mode, add that
                  email under OAuth consent screen → Test users.
                </div>
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: "10px 12px",
                backgroundColor: "#F6F3EC",
                border: "1px solid #D8D0C1",
                fontSize: "12px",
                lineHeight: 1.5,
                color: "#575248",
                display: "grid",
                gap: "4px",
              }}
            >
              <div style={{ fontSize: "13px", color: "#161513" }}>
                Google OAuth Client ID is configured via environment settings.
              </div>
              <div>
                If the Google Cloud OAuth app is in Testing mode, add that
                email under OAuth consent screen → Test users.
              </div>
            </div>
          )}

          {statusMessage && (
            <div
              style={{
                padding: "12px",
                backgroundColor: "#EFEAE0",
                border: "1px solid #D8D0C1",
                fontSize: "13px",
                lineHeight: 1.45,
                color: "#161513",
              }}
            >
              <div>{statusMessage}</div>
              {phase === "picking" && pickerUri && (
                <div
                  style={{
                    marginTop: "10px",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: "10px",
                  }}
                >
                  <button
                    type="button"
                    onClick={handleOpenPickerWindow}
                    className={
                      pickerPopupBlocked ? "yz-btn yz-btn-primary" : "yz-btn"
                    }
                    style={{
                      fontSize: "12px",
                    }}
                  >
                    Open Google Photos Picker
                  </button>
                  <span style={{ fontSize: "12px", color: "#575248" }}>
                    Checking automatically every 2.5 seconds
                  </span>
                </div>
              )}
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              style={{
                padding: "12px",
                backgroundColor: "#FAF0EE",
                border: "1px solid #D93829",
                fontSize: "13px",
                lineHeight: 1.45,
                color: "#8E1F15",
              }}
            >
              {errorMessage}
            </div>
          )}
        </div>

        <div
          style={{
            marginTop: "20px",
            paddingTop: "16px",
            borderTop: "1px solid #D8D0C1",
            display: "flex",
            justifyContent: "flex-end",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            onClick={handleCancel}
            disabled={phase === "importing"}
            className="yz-btn"
            style={{ fontSize: "13px" }}
          >
            Cancel
          </button>

          {phase === "picking" ? (
            <>
              <button
                type="button"
                onClick={handleSwitchAccount}
                disabled={checkingSelection}
                className="yz-btn"
                style={{ fontSize: "13px" }}
              >
                Choose another Google account
              </button>
              <button
                type="button"
                onClick={handleManualCheck}
                disabled={checkingSelection}
                className="yz-btn yz-btn-primary"
                style={{ fontSize: "13px" }}
              >
                {checkingSelection ? "Checking selection..." : "I finished selecting"}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleConnect}
              disabled={
                phase === "creating_session" || phase === "importing"
              }
              className="yz-btn yz-btn-primary"
              style={{ fontSize: "13px" }}
            >
              {phase === "authorizing"
                ? "Try opening sign-in again"
                : phase === "creating_session"
                  ? "Starting Picker..."
                  : phase === "importing"
                    ? "Importing photos..."
                    : "Choose Google account"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
