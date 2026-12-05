"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { PhotoAsset } from "@/lib/schema";

const GSI_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const PICKER_SCOPE =
  "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";
const POLL_INTERVAL_MS = 2500;
const POLL_TIMEOUT_MS = 10 * 60 * 1000;
const STREAM_INACTIVITY_TIMEOUT_MS = 25_000;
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
  | "importing"
  | "batch_done";

type ImportStreamEvent =
  | {
      type: "heartbeat";
    }
  | {
      type: "progress";
      phase: "downloading" | "ingesting";
      current: number;
      total: number;
    }
  | {
      type: "complete";
      sessionId: string;
      photos: PhotoAsset[];
      truncatedCount?: number;
      skippedCount?: number;
    }
  | {
      type: "error";
      message: string;
      status?: number;
    };

export interface GooglePhotosPickerModalProps {
  open: boolean;
  sessionId?: string | null;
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
  sessionId,
  onClose,
  onImported,
}: GooglePhotosPickerModalProps) {
  useEffect(() => {
    try {
      window.localStorage.removeItem("yearzine_google_client_id");
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }, []);

  if (!open) return null;
  return (
    <GooglePhotosPickerModalInner
      initialSessionId={sessionId ?? null}
      onClose={onClose}
      onImported={onImported}
    />
  );
}

function GooglePhotosPickerModalInner({
  initialSessionId,
  onClose,
  onImported,
}: {
  initialSessionId: string | null;
  onClose: () => void;
  onImported: (sessionId: string, photos: PhotoAsset[]) => void;
}) {
  const [clientId, setClientId] = useState<string>(ENV_GOOGLE_CLIENT_ID);
  const [loadingConfig, setLoadingConfig] = useState<boolean>(
    !ENV_GOOGLE_CLIENT_ID,
  );

  const [phase, setPhase] = useState<ModalPhase>("setup");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pickerUri, setPickerUri] = useState<string | null>(null);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [checkingSelection, setCheckingSelection] = useState(false);
  const [pickerPopupBlocked, setPickerPopupBlocked] = useState(false);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [spentSessionError, setSpentSessionError] = useState(false);
  const [hasAccessToken, setHasAccessToken] = useState(false);
  const [addAnotherBatch, setAddAnotherBatch] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    phase: "downloading" | "ingesting";
    current: number;
    total: number;
  } | null>(null);

  const accessTokenRef = useRef<string | null>(null);
  const activeSessionIdRef = useRef<string | null>(initialSessionId);
  const addAnotherBatchRef = useRef<boolean>(false);
  const pollIntervalRef = useRef<number | null>(null);
  const pollStartedAtRef = useRef<number>(0);
  const popupRef = useRef<Window | null>(null);
  const popupClosedNotifiedRef = useRef(false);
  const importAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);
  const isImportingRef = useRef(false);

  const activeClientId = clientId.trim();

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current !== null) {
      window.clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }, []);

  const cancelAllAndClose = useCallback(() => {
    stopPolling();
    importAbortRef.current?.abort();
    importAbortRef.current = null;
    isImportingRef.current = false;
    onClose();
  }, [onClose, stopPolling]);

  // Preload Google Identity Services and resolve server GOOGLE_CLIENT_ID when
  // the modal opens so "Choose Google account" triggers synchronously on click.
  useEffect(() => {
    isMountedRef.current = true;
    const configAbort = new AbortController();

    fetch("/api/google-photos/session", {
      method: "GET",
      cache: "no-store",
      signal: configAbort.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as {
          configured?: boolean;
          clientId?: string | null;
        };
        if (!isMountedRef.current || configAbort.signal.aborted) return;
        setClientId((data.clientId ?? ENV_GOOGLE_CLIENT_ID).trim());
      })
      .catch(() => {
        // Keep initial ENV_GOOGLE_CLIENT_ID fallback if config fetch fails/aborts.
      })
      .finally(() => {
        if (isMountedRef.current && !configAbort.signal.aborted) {
          setLoadingConfig(false);
        }
      });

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
      configAbort.abort();
      stopPolling();
      importAbortRef.current?.abort();
    };
  }, [stopPolling]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        cancelAllAndClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cancelAllAndClose]);

  const runImport = useCallback(
    async (sessionPickerId: string, token: string) => {
      if (isImportingRef.current) return;
      isImportingRef.current = true;
      stopPolling();

      importAbortRef.current?.abort();
      const abortController = new AbortController();
      importAbortRef.current = abortController;

      let stalled = false;
      let watchdogTimer: number | null = null;
      const clearWatchdog = () => {
        if (watchdogTimer !== null) {
          window.clearTimeout(watchdogTimer);
          watchdogTimer = null;
        }
      };
      const resetWatchdog = () => {
        clearWatchdog();
        watchdogTimer = window.setTimeout(() => {
          stalled = true;
          abortController.abort();
        }, STREAM_INACTIVITY_TIMEOUT_MS);
      };

      if (!isMountedRef.current) return;
      setPhase("importing");
      setErrorMessage(null);
      setSpentSessionError(false);
      setNeedsReconnect(false);
      setImportProgress({ phase: "downloading", current: 0, total: 0 });
      setStatusMessage("Preparing selected photos from Google Photos...");

      try {
        resetWatchdog();
        const res = await fetch("/api/google-photos/import?stream=1", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/x-ndjson",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            pickerId: sessionPickerId,
            ...(activeSessionIdRef.current
              ? { sessionId: activeSessionIdRef.current }
              : {}),
          }),
          signal: abortController.signal,
        });
        resetWatchdog();

        const contentType = res.headers.get("content-type") ?? "";

        if (!res.ok || contentType.includes("application/json")) {
          const data = (await res.json()) as {
            sessionId?: string;
            photos?: PhotoAsset[];
            error?: string;
          };

          if (res.status === 400) {
            setPickerId(null);
            setPickerUri(null);
            setSpentSessionError(true);
            throw new Error(
              data.error ||
                "No valid photos were returned from that Google Photos selection.",
            );
          }

          if (res.status === 401 || res.status === 403 || res.status === 404) {
            setNeedsReconnect(true);
          }

          if (!res.ok || !data.sessionId || !Array.isArray(data.photos)) {
            throw new Error(
              data.error || `Failed to import photos (HTTP ${res.status}).`,
            );
          }

          if (!isMountedRef.current || abortController.signal.aborted) return;
          activeSessionIdRef.current = data.sessionId;
          isImportingRef.current = false;
          setImportProgress(null);
          onImported(data.sessionId, data.photos);
          if (addAnotherBatchRef.current) {
            setPickerId(null);
            setPickerUri(null);
            setPhase("batch_done");
            setStatusMessage(
              `Batch imported (${data.photos.length.toLocaleString()} total photos in archive). Click Continue adding to pick up to 2,000 more photos.`,
            );
            return;
          }
          onClose();
          return;
        }

        if (!res.body) {
          throw new Error("Import response stream was unavailable.");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let completed = false;

        const handleStreamEvent = (event: ImportStreamEvent) => {
          if (!isMountedRef.current || abortController.signal.aborted) return;

          if (event.type === "heartbeat") {
            return;
          }

          if (event.type === "progress") {
            setImportProgress({
              phase: event.phase,
              current: event.current,
              total: event.total,
            });
            if (event.phase === "downloading") {
              setStatusMessage(
                event.total > 0
                  ? `Downloading ${event.current} of ${event.total} photos…`
                  : "Downloading selected photos…",
              );
            } else {
              setStatusMessage(
                `Ingesting & deduplicating ${event.current} photos…`,
              );
            }
            return;
          }

          if (event.type === "error") {
            if (event.status === 400) {
              setPickerId(null);
              setPickerUri(null);
              setSpentSessionError(true);
            } else if (
              event.status === 401 ||
              event.status === 403 ||
              event.status === 404
            ) {
              setNeedsReconnect(true);
            }
            throw new Error(event.message);
          }

          if (event.type === "complete") {
            completed = true;
            activeSessionIdRef.current = event.sessionId;
            isImportingRef.current = false;
            setImportProgress(null);
            onImported(event.sessionId, event.photos);
            if (addAnotherBatchRef.current) {
              setPickerId(null);
              setPickerUri(null);
              setPhase("batch_done");
              setStatusMessage(
                `Batch imported (${event.photos.length.toLocaleString()} total photos in archive). Click Continue adding to pick up to 2,000 more photos.`,
              );
              return;
            }
            onClose();
          }
        };

        while (true) {
          resetWatchdog();
          const { done, value } = await reader.read();
          resetWatchdog();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            const parsed = JSON.parse(line) as ImportStreamEvent;
            handleStreamEvent(parsed);
          }
        }

        const trailing = buffer.trim();
        if (trailing) {
          const parsed = JSON.parse(trailing) as ImportStreamEvent;
          handleStreamEvent(parsed);
        }

        if (!completed && isMountedRef.current && !abortController.signal.aborted) {
          throw new Error("Google Photos import stream ended before completing.");
        }
      } catch (err) {
        if (stalled && isMountedRef.current) {
          isImportingRef.current = false;
          setImportProgress(null);
          setPhase("picking");
          setErrorMessage(
            "Connection to the import stream stalled. Click Retry import to resume.",
          );
          return;
        }
        if (
          abortController.signal.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        if (!isMountedRef.current) return;
        isImportingRef.current = false;
        setImportProgress(null);
        setPhase("picking");
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not import photos from Google Photos.",
        );
      } finally {
        clearWatchdog();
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

      if (
        !manualCheck &&
        pollStartedAtRef.current > 0 &&
        Date.now() - pollStartedAtRef.current >= POLL_TIMEOUT_MS
      ) {
        stopPolling();
        setPickerId(null);
        setPickerUri(null);
        setSpentSessionError(true);
        setStatusMessage(null);
        setErrorMessage(
          "Google Photos Picker session timed out after 10 minutes. Start a fresh selection session to continue.",
        );
        return false;
      }

      if (!manualCheck && popupRef.current?.closed && !popupClosedNotifiedRef.current) {
        popupClosedNotifiedRef.current = true;
        setStatusMessage(
          "Picker window closed — click 'I finished selecting' or reopen Picker.",
        );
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
          if (res.status === 401 || res.status === 403 || res.status === 404) {
            stopPolling();
            setNeedsReconnect(true);
            setErrorMessage(
              data.error ||
                `Google Photos session expired or authorization failed (HTTP ${res.status}). Reconnect your Google account.`,
            );
            return false;
          }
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
            popupRef.current?.closed
              ? "Selection is not marked done yet — reopen Picker and click Done inside Google Photos, then click 'I finished selecting'."
              : "Still waiting for your selection — click Done inside the Google Photos window first.",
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
    [runImport, stopPolling],
  );

  const startPickerSession = useCallback(
    async (token: string) => {
      setPhase("creating_session");
      setErrorMessage(null);
      setNeedsReconnect(false);
      setSpentSessionError(false);
      setImportProgress(null);
      popupClosedNotifiedRef.current = false;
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
          if (res.status === 401 || res.status === 403) {
            setNeedsReconnect(true);
          }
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
        popupRef.current = openedPopup;
        const blocked = !openedPopup || openedPopup.closed;
        setPickerPopupBlocked(blocked);
        setStatusMessage(
          blocked
            ? "Your browser blocked the automatic Google Photos window. Click Open Google Photos Picker below to choose up to 2,000 photos."
            : "Choose up to 2,000 photos in the Google Photos window, then click Done there.",
        );

        if (data.mediaItemsSet) {
          await runImport(data.id, token);
          return;
        }

        stopPolling();
        pollStartedAtRef.current = Date.now();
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
        "Google Photos import requires GOOGLE_CLIENT_ID in .env on the server.",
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

    stopPolling();
    setErrorMessage(null);
    setPickerPopupBlocked(false);
    setNeedsReconnect(false);
    setSpentSessionError(false);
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
          setHasAccessToken(true);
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
    popupRef.current = opened;
    if (opened && !opened.closed) {
      popupClosedNotifiedRef.current = false;
      setPickerPopupBlocked(false);
      setStatusMessage(
        "Choose up to 2,000 photos in the Google Photos window, then click Done there.",
      );
    }
  };

  const handleSwitchAccount = () => {
    stopPolling();
    isImportingRef.current = false;
    const previousToken = accessTokenRef.current;
    accessTokenRef.current = null;
    setHasAccessToken(false);
    popupRef.current = null;
    popupClosedNotifiedRef.current = false;
    setPickerId(null);
    setPickerUri(null);
    setPickerPopupBlocked(false);
    setNeedsReconnect(false);
    setSpentSessionError(false);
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

  const handlePickDifferentPhotos = () => {
    stopPolling();
    isImportingRef.current = false;
    setErrorMessage(null);
    setSpentSessionError(false);
    if (accessTokenRef.current) {
      void startPickerSession(accessTokenRef.current);
      return;
    }
    handleConnect();
  };

  const handleManualCheck = () => {
    if (!pickerId || !accessTokenRef.current) return;
    void checkSessionReady(pickerId, accessTokenRef.current, true);
  };

  const handleRetryImport = () => {
    if (!pickerId || !accessTokenRef.current) return;
    void runImport(pickerId, accessTokenRef.current);
  };

  const progressRatio =
    importProgress && importProgress.total > 0
      ? importProgress.phase === "ingesting"
        ? 100
        : Math.min(
            96,
            Math.round((importProgress.current / importProgress.total) * 100),
          )
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-photos-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && phase !== "importing") {
          cancelAllAndClose();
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
          maxWidth: "540px",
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
              Select up to 2,000 photos per batch (stack batches up to 12,000).
            </p>
          </div>
          <button
            type="button"
            onClick={cancelAllAndClose}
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
          {loadingConfig && !activeClientId ? (
            <div
              style={{
                padding: "12px",
                backgroundColor: "#F6F3EC",
                border: "1px solid #D8D0C1",
                fontSize: "13px",
                color: "#575248",
              }}
            >
              Checking server Google Photos configuration...
            </div>
          ) : !activeClientId ? (
            <div
              style={{
                padding: "12px",
                backgroundColor: "#F6F3EC",
                border: "1px solid #D8D0C1",
                fontSize: "13px",
                lineHeight: 1.5,
                color: "#575248",
              }}
            >
              Google Photos import requires{" "}
              <span className="font-mono" style={{ color: "#161513" }}>
                GOOGLE_CLIENT_ID
              </span>{" "}
              in{" "}
              <span className="font-mono" style={{ color: "#161513" }}>
                .env
              </span>{" "}
              on the server.
            </div>
          ) : (
            <div style={{ display: "grid", gap: "10px" }}>
              {phase === "setup" && (
                <div
                  style={{
                    padding: "12px",
                    backgroundColor: "#F6F3EC",
                    border: "1px solid #D8D0C1",
                    fontSize: "13px",
                    lineHeight: 1.5,
                    color: "#575248",
                  }}
                >
                  {initialSessionId
                    ? "Adding another batch to your current Yearzine archive. Choose a Google account to select up to 2,000 more photos."
                    : "Choose a Google account to approve read-only selection for this issue."}
                </div>
              )}
              {(phase === "setup" || phase === "picking" || phase === "batch_done") && (
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "13px",
                    color: "#161513",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={addAnotherBatch}
                    onChange={(event) => {
                      const next = event.target.checked;
                      addAnotherBatchRef.current = next;
                      setAddAnotherBatch(next);
                    }}
                    style={{ width: "15px", height: "15px", accentColor: "#161513" }}
                  />
                  <span>Import &amp; add another batch (up to 2,000/pick)</span>
                </label>
              )}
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
              {phase === "importing" && progressRatio !== null && (
                <div
                  style={{
                    marginTop: "10px",
                    height: "6px",
                    width: "100%",
                    backgroundColor: "#D8D0C1",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${progressRatio}%`,
                      backgroundColor: "#161513",
                      transition: "width 140ms ease",
                    }}
                  />
                </div>
              )}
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
                display: "grid",
                gap: "10px",
              }}
            >
              <div>{errorMessage}</div>
              {(needsReconnect ||
                spentSessionError ||
                (phase === "picking" && Boolean(pickerId) && hasAccessToken)) && (
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  {needsReconnect && (
                    <button
                      type="button"
                      onClick={handleSwitchAccount}
                      className="yz-btn yz-btn-primary"
                      style={{ fontSize: "12px" }}
                    >
                      Reconnect Google account
                    </button>
                  )}
                  {!needsReconnect &&
                    !spentSessionError &&
                    phase === "picking" &&
                    pickerId &&
                    hasAccessToken && (
                      <>
                        <button
                          type="button"
                          onClick={handleRetryImport}
                          className="yz-btn yz-btn-primary"
                          style={{ fontSize: "12px" }}
                        >
                          Retry import
                        </button>
                        <button
                          type="button"
                          onClick={handlePickDifferentPhotos}
                          className="yz-btn"
                          style={{ fontSize: "12px" }}
                        >
                          Pick different photos
                        </button>
                      </>
                    )}
                  {spentSessionError && (
                    <button
                      type="button"
                      onClick={handlePickDifferentPhotos}
                      className="yz-btn yz-btn-primary"
                      style={{ fontSize: "12px" }}
                    >
                      Pick different photos
                    </button>
                  )}
                </div>
              )}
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
            onClick={cancelAllAndClose}
            className="yz-btn"
            style={{ fontSize: "13px" }}
          >
            {phase === "batch_done" ? "Done" : "Cancel"}
          </button>

          {phase === "batch_done" ? (
            <button
              type="button"
              onClick={handlePickDifferentPhotos}
              className="yz-btn yz-btn-primary"
              style={{ fontSize: "13px" }}
            >
              Continue adding
            </button>
          ) : phase === "picking" && pickerId ? (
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
          ) : phase === "picking" && spentSessionError ? (
            <button
              type="button"
              onClick={handlePickDifferentPhotos}
              className="yz-btn yz-btn-primary"
              style={{ fontSize: "13px" }}
            >
              Pick different photos
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConnect}
              disabled={
                !activeClientId ||
                phase === "creating_session" ||
                phase === "importing"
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
