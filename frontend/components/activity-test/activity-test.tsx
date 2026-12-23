"use client";
import { useState } from "react";
import Link from "next/link";
import { Activity, Copy, Download, ExternalLink, Eye, EyeOff, FileText, Focus, Maximize2, Minimize2, Trash2 } from "lucide-react";
import { COMPATIBILITY_MATRIX, PRESENCE_SIGNALS, buildCompatibilityReport, buildPresenceLog, formatActivityTime } from "@/lib/window-activity";
import { WindowActivityProvider, useWindowActivity } from "@/components/desktop/window-activity-provider";

const STATUS_RESET_MS = 2500;

function saveFile(content: string, name: string, extension: "md" | "json"): void {
  const type = extension === "json" ? "application/json" : "text/markdown;charset=utf-8";
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ActivityTestPage() {
  return (
    <WindowActivityProvider>
      <ActivityTestConsole />
    </WindowActivityProvider>
  );
}

function ActivityTestConsole() {
  const activity = useWindowActivity();
  const [report, setReport] = useState("");
  const [notice, setNotice] = useState("");
  const environment: "electron" | "browser" = activity.nativeWindow ? "electron" : "browser";
  const environmentLabel = environment === "electron" ? "Electron desktop app" : "Standard browser";
  const fullscreenAvailable = activity.fullscreenSupported || activity.isFullscreen;
  const orderedEvents = [...activity.events];

  const showNotice = (text: string) => {
    setNotice(text);
    if (typeof window !== "undefined") {
      window.setTimeout(() => setNotice(current => (current === text ? "" : current)), STATUS_RESET_MS);
    }
  };

  function generateReport(): string {
    const markdown = buildCompatibilityReport(activity, {
      environment,
      userAgent: typeof navigator === "undefined" ? undefined : navigator.userAgent,
      pageUrl: typeof window === "undefined" ? undefined : window.location.href,
    });
    setReport(markdown);
    return markdown;
  }

  async function copyReport() {
    const markdown = generateReport();
    try {
      await navigator.clipboard.writeText(markdown);
      showNotice("Compatibility report copied.");
    } catch {
      showNotice("Report generated below. Copy manually or use Download.");
    }
  }

  function downloadReport() {
    const markdown = generateReport();
    try {
      saveFile(markdown, "window-activity-report", "md");
      showNotice("Report downloaded.");
    } catch {
      showNotice("Download failed. Use Copy report instead.");
    }
  }

  function downloadLog() {
    try {
      saveFile(buildPresenceLog(activity), "presence-log", "json");
      showNotice("Event log downloaded.");
    } catch {
      showNotice("Download failed. Use Copy report instead.");
    }
  }

  return (
    <main className="at-shell">
      <header className="at-header">
        <div>
          <p className="at-eyebrow">
            <Activity size={14} aria-hidden="true" />
            Controlled Local Environment
          </p>
          <h1>Window Activity Compatibility Test</h1>
          <p className="at-subtitle">
            Observes standard <code>window.blur</code>, <code>window.focus</code>, <code>visibilitychange</code>, and <code>fullscreenchange</code> events on this local page only. No third-party websites are modified or intercepted.
          </p>
        </div>
        <span className={`at-env-badge ${environment === "electron" ? "is-electron" : ""}`}>
          {environmentLabel}
        </span>
      </header>

      <section className="at-cards" aria-label="Current activity state">
        <article className="at-card">
          <div className="at-card-label"><Focus size={15} aria-hidden="true" /> Window Focus</div>
          <div className={`at-card-state ${activity.isWindowFocused ? "is-active" : "is-inactive"}`}>
            <i aria-hidden="true" />
            <strong>{activity.isWindowFocused ? "Active" : "Inactive"}</strong>
          </div>
          <p className="at-card-meta">
            {activity.lastFocusChange !== null ? `Last changed ${formatActivityTime(activity.lastFocusChange)}` : "No change recorded yet"}
          </p>
        </article>

        <article className="at-card">
          <div className="at-card-label">
            {activity.isPageVisible ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
            Application Visibility
          </div>
          <div className={`at-card-state ${activity.isPageVisible ? "is-active" : "is-warn"}`}>
            <i aria-hidden="true" />
            <strong>{activity.isPageVisible ? "Visible" : "Hidden"}</strong>
          </div>
          <p className="at-card-meta">
            {activity.lastVisibilityChange !== null ? `Last changed ${formatActivityTime(activity.lastVisibilityChange)}` : "No change recorded yet"}
          </p>
        </article>

        <article className="at-card">
          <div className="at-card-label">
            {activity.isFullscreen ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
            Fullscreen
          </div>
          <div className={`at-card-state ${activity.isFullscreen ? "is-active" : "is-off"}`}>
            <i aria-hidden="true" />
            <strong>{activity.isFullscreen ? "Enabled" : "Disabled"}</strong>
          </div>
          <p className="at-card-meta">
            {activity.fullscreenSupported ? "HTML Fullscreen API ready" : "Not available in this window"}
          </p>
        </article>
      </section>

      <section className="at-panel" aria-label="Signal counts">
        <h2>Signal Counts</h2>
        <dl className="at-signals">
          {PRESENCE_SIGNALS.map(signal => (
            <div key={signal}>
              <dt><code>{signal}</code></dt>
              <dd data-signal={signal}>{activity.signalCounts[signal]}</dd>
            </div>
          ))}
        </dl>
      </section>

      {activity.nativeWindow && (
        <section className="at-panel" aria-label="Electron main-process state">
          <h2>Electron Main-Process State (BrowserWindow)</h2>
          <p className="at-note">
            Focus: <strong>{activity.nativeWindow.isWindowFocused ? "Focused" : "Unfocused"}</strong> ·
            Visibility: <strong>{activity.nativeWindow.isWindowVisible ? "Visible" : "Hidden"}</strong> ·
            Fullscreen: <strong>{activity.nativeWindow.isWindowFullscreen ? "Fullscreen" : "Windowed"}</strong>
          </p>
        </section>
      )}

      <section className="at-controls" aria-label="Test controls">
        <button
          type="button"
          className="at-btn at-btn-primary"
          onClick={() => { void activity.toggleFullscreen(); }}
          disabled={!fullscreenAvailable}
        >
          {activity.isFullscreen ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
          {activity.isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
        </button>

        <Link href="/desktop" target="_blank" rel="noopener noreferrer" className="at-btn">
          <ExternalLink size={15} aria-hidden="true" />
          Open /desktop preview
        </Link>

        <button type="button" className="at-btn" onClick={() => { generateReport(); showNotice("Report generated below."); }}>
          <FileText size={15} aria-hidden="true" />
          Generate report
        </button>

        <button type="button" className="at-btn" onClick={() => { void copyReport(); }}>
          <Copy size={15} aria-hidden="true" />
          Copy report
        </button>

        <button type="button" className="at-btn" onClick={downloadReport}>
          <Download size={15} aria-hidden="true" />
          Download .md
        </button>

        <button type="button" className="at-btn" onClick={downloadLog}>
          <Download size={15} aria-hidden="true" />
          Download log (.json)
        </button>

        <button type="button" className="at-btn" onClick={activity.clearEvents} disabled={!activity.events.length}>
          <Trash2 size={15} aria-hidden="true" />
          Clear log
        </button>
      </section>

      {activity.fullscreenError && (
        <div className="at-alert" role="alert">
          <span>{activity.fullscreenError}</span>
          <button type="button" onClick={activity.clearFullscreenError}>Dismiss</button>
        </div>
      )}

      {notice && <p className="at-status" role="status">{notice}</p>}

      <section className="at-panel">
        <div className="at-panel-head">
          <h2>How to test switching</h2>
        </div>
        <ol className="at-steps">
          <li>Keep this page open in your browser while the InterviewWin desktop app is running.</li>
          <li>Click the InterviewWin desktop window (or press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>H</kbd> to show/hide it). Observe <code>window.blur</code> here and <code>window.focus</code> in the desktop panel.</li>
          <li>Click back onto this page and observe <code>window.focus</code> here and <code>window.blur</code> in the desktop panel.</li>
          <li>Switch tabs or minimize the browser to verify <code>visibilitychange</code>, then click <strong>Enter fullscreen</strong> and press <kbd>Esc</kbd> to verify <code>fullscreenchange</code>.</li>
          <li>Click <strong>Generate report</strong> or <strong>Download .md</strong> to export the captured transition timeline.</li>
        </ol>
      </section>

      <section className="at-panel" aria-label="Recorded transition log">
        <div className="at-panel-head">
          <h2>Recorded Transitions ({orderedEvents.length})</h2>
          <span className="at-muted">Newest first</span>
        </div>
        {orderedEvents.length ? (
          <div className="at-table-wrap">
            <table className="at-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Delta</th>
                  <th>Source</th>
                  <th>Event</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {orderedEvents.map((event, index) => {
                  const older = orderedEvents[index + 1];
                  const delta = older ? `+${Math.max(0, event.timestamp - older.timestamp)} ms` : "—";
                  return (
                    <tr key={event.id}>
                      <td><code>{formatActivityTime(event.timestamp)}</code></td>
                      <td><code>{delta}</code></td>
                      <td><span className={`at-src ${event.source === "electron" ? "is-electron" : ""}`}>{event.source}</span></td>
                      <td><code>{event.signal ?? event.name}</code></td>
                      <td>{event.detail}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="at-note">No events captured yet. Switch windows, switch tabs, or toggle fullscreen to populate this log.</p>
        )}
      </section>

      <section className="at-panel" aria-label="Browser and Electron compatibility comparison">
        <div className="at-panel-head">
          <h2>Browser vs Electron Event Comparison</h2>
        </div>
        <div className="at-table-wrap">
          <table className="at-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Standard Browser</th>
                <th>Electron Renderer</th>
                <th>Electron Main Process</th>
              </tr>
            </thead>
            <tbody>
              {COMPATIBILITY_MATRIX.map(row => (
                <tr key={row.event}>
                  <td><code>{row.event}</code></td>
                  <td>{row.browser}</td>
                  <td>{row.electronRenderer}</td>
                  <td>{row.electronMain}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {report && (
        <section className="at-panel" aria-label="Generated compatibility report">
          <div className="at-panel-head">
            <h2>Generated Report Preview</h2>
          </div>
          <pre className="at-report">{report}</pre>
        </section>
      )}
    </main>
  );
}
