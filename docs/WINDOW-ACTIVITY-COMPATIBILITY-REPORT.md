# Window Activity Compatibility Report

This report documents how the InterviewWin desktop application (`Electron 45.3.3`) and the local web test page (`/activity-test`) behave with standard focus, visibility, and fullscreen events.

## Scope

- **Local test website:** `frontend/app/activity-test/page.tsx` and `frontend/components/activity-test/activity-test.tsx` (observes only its own window events; exports captured transitions as Markdown).
- **Desktop application panel:** `frontend/components/desktop/window-activity-status.tsx` inside `/desktop`, backed by `frontend/lib/window-activity.ts` and `frontend/components/desktop/window-activity-provider.tsx`.
- **Electron main-process tracker:** `desktop/src/window-activity.js` wired through `desktop/src/main.js` and `desktop/src/preload.js` via `win:activity` / `window:activity`.
- **Boundaries:** No third-party websites are modified or intercepted, and no browser focus/visibility/fullscreen events are spoofed or suppressed.

## Browser vs Electron Behavior Matrix

| Event | Standard Browser | Electron Renderer | Electron Main Process (`BrowserWindow`) |
| --- | --- | --- | --- |
| `window.blur` | Fires when the tab or browser window loses focus. | Fires when the `BrowserWindow` loses focus (for example, clicking back onto the browser test page). | Emits native `blur`, tracked independently from DOM events. |
| `window.focus` | Fires when the tab or browser window regains focus. | Fires when the `BrowserWindow` gains keyboard focus. | Emits native `focus`. |
| `visibilitychange` | Fires on tab switch, minimize, or lock; updates `document.hidden` and `document.visibilityState`. | Fires when hidden or minimized. Because the overlay sets `backgroundThrottling: false`, renderer scripts continue running. | Emits `hide`, `minimize`, `show`, and `restore`. |
| `fullscreenchange` | Fires on `requestFullscreen()`, `exitFullscreen()`, or `Esc`. | Uses the HTML Fullscreen API and displays a dismissible error if the window refuses fullscreen. | Emits `enter-full-screen` / `leave-full-screen` (OS) and `enter-html-full-screen` / `leave-html-full-screen`. |

## Observed Transition Semantics

1. **Browser → Desktop app:** Clicking the focusable InterviewWin desktop window transfers OS keyboard focus away from the browser, so standard Chromium fires `window.blur` on `/activity-test` and `window.focus` / native `focus` on the Electron window.
2. **Desktop app → Browser:** Clicking back onto `/activity-test` reverses the transition (`window.blur` / native `blur` on Electron, `window.focus` on the browser).
3. **Minimize / Hide / Tab switch:** Minimizing or switching away from the browser tab triggers `visibilitychange` (`document.hidden === true`, `document.visibilityState === "hidden"`). Minimizing or hiding Electron triggers native `minimize`/`hide` plus renderer `visibilitychange`.
4. **Fullscreen:** The floating InterviewWin overlay keeps `fullscreenable: false` intentionally so existing overlay behavior is preserved. Calling `requestFullscreen()` on a window that disallows it is caught gracefully and reported via `fullscreenError`. In a regular browser tab (`/activity-test`), fullscreen toggles cleanly via `requestFullscreen()` / `exitFullscreen()` and `Esc`.

## Automated Verification Coverage

- **Electron main process:** `desktop/test/window-activity.test.js` covers initial state, focus/blur timestamps, deduplication, show/hide/minimize/restore, combined OS/HTML fullscreen, destroyed-window guards, and listener cleanup on `dispose()` / `closed`.
- **Renderer store & UI:** `frontend/tests/window-activity.test.ts` covers focus/blur, visibility (`hidden` + `visibilityState`), fullscreen transitions + error handling, bounded event logging, `clearEvents()`, ref-counted listener attachment with zero duplicates, IPC validation, Electron vs renderer separation, and report generation.

## Reproducing Live Tests

1. Start the local frontend (`http://127.0.0.1:3001`) and Electron desktop app (`desktop/`).
2. Open `http://127.0.0.1:3001/activity-test` in a browser.
3. Click **Open test page** or switch manually between `/activity-test` and InterviewWin.
4. Expand **Transitions** in InterviewWin's **Window activity** card and inspect **Recorded Transitions** on `/activity-test`.
5. Click **Generate report**, **Copy report**, or **Download .md** on `/activity-test` to save a snapshot of the actual captured timings and transitions.

## Presence Signals

`/activity-test` records four named signals, once per real transition: `window_blur`, `window_focus`, `tab_hidden`, `tab_visible`. It shows a running count of each and exports them with **Download log (.json)**.

To check them against real Chrome windows, start the frontend, then run this from `frontend/` and leave the mouse and keyboard alone for about 20 seconds:

```
node scripts/presence-events-live.mjs
```

"Unexpected transition" means the page matched the DOM, but another app took focus during the step. "Page and DOM differ" means a recording bug. Covered-window detection is turned off in the test browser, so that case is not tested.

Clean run on 2026-12-23 (four earlier runs of the same script each had steps with unexpected transitions; the page matched the DOM in all of them):

| Step | Expected | Raw DOM events | Recorded by the page | Result |
| --- | --- | --- | --- | --- |
| Focus a second window beside the page | window_blur | window_blur | window_blur | pass |
| Return to the test page window | window_focus | window_focus | window_focus | pass |
| Close the unfocused second window | none | none | none | pass |
| Switch to another tab | window_blur, tab_hidden | window_blur, tab_hidden | window_blur, tab_hidden | pass |
| Switch back to the test tab | window_focus, tab_visible | tab_visible, window_focus | window_focus, tab_visible | pass |
| Close the background tab | none | none | none | pass |
| Minimize the window | window_blur, tab_hidden | window_blur, tab_hidden | window_blur, tab_hidden | pass |
| Restore the window | window_focus, tab_visible | tab_visible, window_focus | window_focus, tab_visible | pass |
