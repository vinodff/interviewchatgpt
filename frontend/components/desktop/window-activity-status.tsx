"use client";
import { useState } from "react";
import { Activity, ChevronDown, ExternalLink, Eye, EyeOff, Focus, Maximize2, Minimize2, Trash2 } from "lucide-react";
import { formatActivityTime } from "@/lib/window-activity";
import { useWindowActivity } from "./window-activity-provider";
import { Notice } from "./desktop-ui";

/** Displays live window focus, page visibility, fullscreen state, and recent transition logs. */
export function WindowActivityStatus({ onOpenTestPage }: { onOpenTestPage?: () => void } = {}) {
  const [logOpen, setLogOpen] = useState(false);
  const {
    isWindowFocused,
    isPageVisible,
    isFullscreen,
    lastFocusChange,
    lastVisibilityChange,
    fullscreenError,
    fullscreenSupported,
    nativeWindow,
    events,
    toggleFullscreen,
    clearFullscreenError,
    clearEvents,
  } = useWindowActivity();

  const focusTime = formatActivityTime(lastFocusChange);
  const visibilityTime = formatActivityTime(lastVisibilityChange);
  const fullscreenAvailable = fullscreenSupported || isFullscreen;
  const environmentLabel = nativeWindow ? "Electron" : "Browser";

  return (
    <section className="iwd-activity" aria-label="Window activity">
      <div className="iwd-activity-head">
        <span className="iwd-activity-title">
          <Activity size={14} aria-hidden="true" />
          <span>Window activity</span>
          <span className="iwd-activity-env">{environmentLabel}</span>
        </span>
        <button
          type="button"
          className="iwd-btn iwd-btn-ghost iwd-small iwd-activity-btn"
          onClick={() => { void toggleFullscreen(); }}
          disabled={!fullscreenAvailable}
          title={fullscreenAvailable ? (isFullscreen ? "Exit fullscreen mode" : "Enter fullscreen mode") : "Fullscreen is not available in this window"}
        >
          {isFullscreen ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
          <span>{isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}</span>
        </button>
      </div>

      <dl className="iwd-activity-list">
        <div className="iwd-activity-row">
          <dt><Focus size={13} aria-hidden="true" /> Window Focus</dt>
          <dd>
            {focusTime && <time className="iwd-activity-time" dateTime={new Date(lastFocusChange!).toISOString()}>{focusTime}</time>}
            <span className={`iwd-activity-pill ${isWindowFocused ? "is-active" : "is-inactive"}`}>
              <i className="iwd-activity-dot" aria-hidden="true" />
              {isWindowFocused ? "Active" : "Inactive"}
            </span>
          </dd>
        </div>

        <div className="iwd-activity-row">
          <dt>{isPageVisible ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />} Application Visibility</dt>
          <dd>
            {visibilityTime && <time className="iwd-activity-time" dateTime={new Date(lastVisibilityChange!).toISOString()}>{visibilityTime}</time>}
            <span className={`iwd-activity-pill ${isPageVisible ? "is-active" : "is-warn"}`}>
              <i className="iwd-activity-dot" aria-hidden="true" />
              {isPageVisible ? "Visible" : "Hidden"}
            </span>
          </dd>
        </div>

        <div className="iwd-activity-row">
          <dt>{isFullscreen ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />} Fullscreen</dt>
          <dd>
            <span className={`iwd-activity-pill ${isFullscreen ? "is-active" : "is-off"}`}>
              <i className="iwd-activity-dot" aria-hidden="true" />
              {isFullscreen ? "Enabled" : "Disabled"}
            </span>
          </dd>
        </div>
      </dl>

      {nativeWindow && (
        <p className="iwd-activity-native">
          OS window: {nativeWindow.isWindowFocused ? "Focused" : "Unfocused"} · {nativeWindow.isWindowVisible ? "Visible" : "Hidden"} · {nativeWindow.isWindowFullscreen ? "Fullscreen" : "Windowed"}
        </p>
      )}

      <div className="iwd-activity-actions">
        <button
          type="button"
          className="iwd-activity-link"
          aria-expanded={logOpen}
          onClick={() => setLogOpen(open => !open)}
        >
          <ChevronDown size={13} className={logOpen ? "is-open" : ""} aria-hidden="true" />
          <span>Transitions ({events.length})</span>
        </button>
        {logOpen && events.length > 0 && (
          <button type="button" className="iwd-activity-link" onClick={clearEvents}>
            <Trash2 size={12} aria-hidden="true" /> Clear
          </button>
        )}
        {onOpenTestPage && (
          <button type="button" className="iwd-activity-link iwd-activity-open" onClick={onOpenTestPage}>
            <ExternalLink size={12} aria-hidden="true" /> Open test page
          </button>
        )}
      </div>

      {logOpen && (
        events.length ? (
          <ol className="iwd-activity-log" aria-label="Recorded window transitions">
            {events.map(event => (
              <li key={event.id}>
                <time dateTime={new Date(event.timestamp).toISOString()}>{formatActivityTime(event.timestamp)}</time>
                <span className={`iwd-activity-src ${event.source === "electron" ? "is-electron" : ""}`}>{event.source}</span>
                <code>{event.name}</code>
                <span>{event.detail}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="iwd-activity-empty">No transitions yet. Switch windows, minimize, or toggle fullscreen.</p>
        )
      )}

      {fullscreenError && <Notice tone="error" onDismiss={clearFullscreenError}>{fullscreenError}</Notice>}
    </section>
  );
}
