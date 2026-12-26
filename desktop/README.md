# InterviewWin Desktop

A floating, always-on-top InterviewWin window for live interviews and meetings. It hears the
interviewer through **system audio** (what comes out of your speakers or headphones) plus your
microphone, and shows suggested answers in a compact overlay.

The window loads the site's `/desktop` page. The page draws everything you see. The Electron
process only sizes the transparent window around it and supplies the desktop-only abilities:
system audio, screenshots for **Analyze**, the **Ctrl+G** shortcut, and Google sign-in through your
browser. Same account, same minutes, same sessions as the website.

### Windows focus behavior

The desktop window opens without taking keyboard focus. Buttons, toggles and sliders
work while another app keeps the keyboard. In Chat, click the question field to
use on-screen keys with the mouse. Click **Type** to bring keyboard focus to Chat
for physical typing. Until you do, your physical keyboard stays with the active app.
When you switch back to the other app, button clicks again leave keyboard focus there.
Opening a file picker, a sign-in page or another window can still change focus.

Run `npm run test:focus` from `desktop` on Windows to check activation requests
and focus changes between the isolated Electron fixture and a second blank window.

## The flow

1. **Sign in.** Continue with Google opens your default browser; when you finish there, the window
   signs itself in ("You're all set"). Email and password work right in the window.
2. **Home.** `Create` or `Past Sessions`. The title bar
   shows minutes left (`8 / 10 min`), a drag handle, a menu (dashboard, buy minutes, sign out),
   **minimize** and close. Minimized, the window is just a small round logo: click it to open
   everything again, drag it to move it. While live, the bubble keeps listening, shows a dot, and
   counts answers that arrived; any shortcut opens it.
3. **Set up and start, on one screen.** Pick what this is:
   - **Interview**: company, position and your resume.
   - **Meeting**: what the meeting is about, in your own words (who you are, what you offer, the
     outcome you want, e.g. "Sales call with a US client about my website service, plans from
     $499/month. Goal: close the deal today."), plus who it is with and your role. Suggestions
     answer what the other side says, including concerns and objections, not only questions, and
     steer toward your goal. When a price or commitment is missing, the reply asks for clarification.
   - **MCQ test**: no microphone and no timer. Each screenshot you analyze uses 1 minute, charged
     only when an answer comes back.

   Everything else waits under **More options**: answer language, AI model (Fast or Smart),
   reference docs, **Company values**, **STAR stories**, a **Code repository**, answer format and
   length, coding help and language, speech language, Humanize, Glance, Auto AI answer, keyboard
   shortcuts, Save to Past Sessions, custom instructions, the audio check and saved **Profiles**.
   Answers only draw on what you pick; with nothing picked, they stay technical. Tick the consent
   box (it starts unticked every session), then **Start**.
4. **Live.** A pill toolbar: listening wave, system-audio and mic toggles, **Answer** (answer the
   latest question now), **Analyze** (answer the question on your screen), **Add screen** (for a
   question longer than the screen: add it, scroll, add the next part, up to 8, then **Analyze**
   answers from all the parts plus the screen you are on), **Chat** (type a question), **Transcript**, minutes countdown, minimize, drag handle, options and End. Below it, the latest
   speech and the answer card: `‹ 2 / 5 ›` history, follow latest, hold, text size, opacity, clear,
   collapse, a resize grip, and Glance ⇄ Full answer (**Ctrl+G**). Each answer shows its question
   type (Coding, System design, Behavioral, Concept), the time to its first words, and the files it
   drew on. Its one-tap follow-ups fit the answer: **Shorter** / **More detail** / **Example** in
   general, **Approach** / **Full code** after a coding hint, **Test cases** / **Explain line by
   line** / **Optimize** under code, and **Requirements** / **Estimates** / **Trade-offs** /
   **Diagram** for system design. Plus **Copy**.
5. **After.** The home card sums up the session (`Session ended · 18 min · 6 answers`) and offers
   a **Debrief**. Past Sessions can be searched, debriefed, and copied or saved as a Markdown file.

## While you're live

- **Transcript.** What was heard, newest last. Any finished line can be answered with one click, so
  a question the AI skipped (or one heard while Auto answer was off) is never lost.
- **Keyboard shortcuts.** Registered only while a session is live, released when it ends, and listed
  under the toolbar's ⋮ → *Keyboard shortcuts* (with a note if another app already owns a key).
  Turn them off in Answer options if they clash with your editor; Ctrl+G always works. They avoid
  the Ctrl+Shift letters on purpose: Teams uses Ctrl+Shift+M to mute, +A to accept and +H to hang up.

  | Action | Windows / Linux | macOS |
  |---|---|---|
  | Answer the latest question | Ctrl+Alt+Enter | ⌘⌥↩ |
  | Analyze the question on your screen (with any added screens) | Ctrl+Alt+A | ⌘⌥A |
  | Add this screen as one part of a long question | Ctrl+Alt+S | ⌘⌥S |
  | Glance ⇄ full answer | Ctrl+G | ⌘G |
  | Hide / show the window | Ctrl+Alt+H | ⌘⌥H |
  | Click-through on / off | Ctrl+Alt+M | ⌘⌥M |
  | Scroll the answer | Ctrl+Alt+↑ / ↓ | ⌘⌥↑ / ↓ |
  | Previous / next answer | Ctrl+Alt+← / → | ⌘⌥← / → |

- **Options menu (⋮).** Switch the answer format, length and coding help mid-session (the next
  answer uses them), **Explain the code on screen** (Analyze, but a block-by-block explanation with
  any bug and its fix), and **Repo walkthrough** when a repository is open.
- **Click-through.** Clicks pass through the overlay to the app behind it (your code editor, the
  meeting window) while you keep reading. It can only be turned on when its shortcut is registered,
  because that shortcut is the way back; it also switches off by itself when the session ends.
- **Remembered position.** The setup card and the live overlay each reopen where you last dragged
  them, including after a restart. If that monitor is gone, the window goes back to the top centre.

## Answers that fit the question

- **Natural speech** is the default for new setups. Your saved format stays selected. To switch,
  choose **More options → Answer format → Natural**. Short, Medium and Detailed adjust how much
  explanation to give. A complete answer can be a single sentence at any length setting.
- **Question types.** The app uses the wording of the question to choose an answer style.
  Introductions focus on relevant work. Comparisons explain what changes the choice. System
  design answers follow a request through the system and discuss the decisions along the way.
  Coding questions follow your choice of Hints, Approach or Full code.
- **STAR stories.** Save situations, tasks, actions and results in your own words. Answers use
  the relevant facts to tell a story without speaking the labels. If an essential personal detail
  is missing, a **For you** card asks for it. This card stays out of the saved answers and debrief.
- **Follow-ups.** Shorter, More detail, Example and the other follow-ups use the answer on
  the card you selected, even when a newer answer has arrived.
- **Profiles.** Save the company, role, files and answer settings for a kind of interview and load
  them next time. Kept on this computer; the microphone choice stays per machine.
- **Repo mode.** *Open folder* reads a project from disk (take-home, your own project) and builds a
  map of its languages, folders, entry points, dependencies and functions. Questions about the code
  get answers that cite the file and lines. It is read on this computer and kept in memory for the
  session only; only the few matching excerpts are sent with a question. Dependency and build
  folders, binaries, symlinks, lock files and secret files (`.env*`, keys, credentials) are skipped,
  and API keys and tokens inside the files read are replaced with `[redacted]`. Limits: 1,500 files,
  200 KB per file, 6 MB in all.

## Debrief and privacy

- **Full page.** Start at the top of the document on the same display as InterviewWin. Select
  **Full page** in the toolbar or **Capture full page** under Session options. Choose the document
  window and check its title. Changing the selected window title or closing it can interrupt the
  capture. Drag on the preview
  to select the scrolling content. On Windows, click **Auto-scroll** and move the pointer over
  the active document within three seconds. Keep the pointer still. Moving it away stops the
  scroll. For unsupported viewers, use **Scroll myself**, scroll slowly with overlapping views,
  then select **Finish**. The page stays where the capture ended. Verify the first and last
  lines in the preview. A matching error ends the capture at the last reliable overlap.
  **Save image** exports a single JPEG. **Analyze page** sends the ordered sections together.
  Interview and Meeting also offer **Attach to Chat**. The preview is local. Auto-scroll stops
  after at most 48 views or three minutes. Manual capture has the same limits. Each capture
  is limited to eight image sections. Continue very long documents with another capture.
- **MCQ tests.** **Analyze**, **Full page** and **Add screen** are available. Each image section
  costs one minute if answered. Full page shows the charge before submission. Each answer covers every question on the
  screenshots: the number, the correct option and a one-line reason (all options for "select all
  that apply"). The toolbar shows minutes left instead of a timer, and an MCQ test is not saved to
  Past Sessions.
- **Company values.** Paste a company's values, or use the one-click preset for Amazon, Meta,
  Microsoft, Infosys, TCS or Flipkart (each taken from the company's own careers page). Behavioral
  answers name the value a story shows.
- **Debrief.** After a session, or from Past Sessions: what was covered, what to prepare next, likely
  follow-up questions, and a thank-you email to copy. Feedback on how you
  answered is given only when your own speech was recognized; it is never guessed from the
  suggested answers.
- **Mixed-language speech.** Speech recognition can listen for English plus Hindi, Telugu, Tamil,
  Kannada, Malayalam, Marathi or Bengali, for interviews that switch languages mid-sentence. If the
  speech service refuses a mix, the session still starts in English and says so.
- **Privacy.** Turn off **Save to Past Sessions** and nothing from the session is stored (the server
  refuses to keep its answers, and the title names no company or role); you can still debrief it
  before leaving the screen. A saved session can be deleted from its debrief.

## Platform support

| | Windows | macOS 15+ | macOS 14 and older, Linux |
|---|---|---|---|
| Microphone | Yes | Yes | Yes |
| System audio | Yes (loopback) | Via the macOS share picker — turn on audio | Not available; use speakers so the mic hears the interviewer |
| Analyze (screenshot) | Yes | Yes, after Screen Recording permission | Yes |
| Hidden from screenshots, recording, screen sharing | Yes (Windows 10 2004+; older Windows captures a black box) | Best effort — check with your sharing app | macOS: best effort; Linux: no |

The window uses OS content protection (`setContentProtection`): you see it, but screenshots,
screen recorders and screen-sharing apps capture whatever is behind it. It also has no taskbar
button, and on Windows it is left out of Alt+Tab and Task View. If you minimize it, launch
InterviewWin again (Start menu or desktop shortcut) to bring it back. Set `IW_ALLOW_CAPTURE=1` to
make it an ordinary, capturable window again, e.g. to record a demo video.

## What it deliberately does not do

- It does not reverse-engineer or bundle any third-party application.

## Run it

The window needs a site that has the `/desktop` page. Deploy the frontend first; until then the
app shows "An update is on its way" and reconnects by itself once the page is live.

```bash
cd desktop
npm install
npm start      # production site
npm run dev    # local frontend at http://127.0.0.1:3001 (run `npx next dev --port 3001` in ../frontend)
npm test       # unit tests: URL policy, window fitting, shortcuts, remembered position
npm run test:focus  # Windows only. Runs the sandboxed preload against local sample controls.
```

On Windows, pressing a button in the desktop card or live overlay does not request
keyboard focus. This applies to setup, toolbar actions, menus and display controls.
**After opening Chat, click the message field before typing.** The current app keeps
receiving keystrokes until you focus a field. Text fields, links, select controls and
separate windows such as file pickers or sign-in can still change focus.

The focus check counts activation requests from real Chromium pointer events. It uses
an isolated test window with no account, microphone or network connection. To verify
the full Windows interaction, focus a browser text field, adjust the overlay text size,
and confirm that typing still goes to the browser. Then open Chat, click its text
field and confirm that typing goes to Chat.

Point it elsewhere with `IW_APP_URL` (http is only allowed for 127.0.0.1/localhost):

```bash
IW_APP_URL=https://staging.example.com npm start
```

Debug helpers: `IW_DEBUG=1` logs navigation; `IW_SMOKE_SHOT=out.png` saves a screenshot of the
window after it loads and quits (it reads the page directly, so it works with content protection on);
`IW_ALLOW_CAPTURE=1` lets screen recorders see the window.

## Google sign-in setup (one time)

- **Supabase redirect URL.** In Supabase → *Authentication → URL Configuration → Redirect URLs*,
  add exactly `http://127.0.0.1:53782/auth/callback`. Change the port with `IW_LOOPBACK_PORT` and
  register that port instead.
- **Public Supabase keys.** In development they're read from `../frontend/.env.local`. For an
  installer, create `desktop/config.local.json` before building — it is now packaged into the app:

  ```json
  { "supabaseUrl": "https://<ref>.supabase.co", "supabaseAnonKey": "<anon key>" }
  ```

  These are the same public `NEXT_PUBLIC_SUPABASE_*` values the website already ships.

## Release the installers

The website's download buttons (`/download/windows`, `/download/mac`) point at the latest GitHub
release, so publishing a release is all it takes to ship a new version:

1. One time: in GitHub → *Settings → Secrets and variables → Actions → Variables*, add
   `DESKTOP_SUPABASE_ANON_KEY`, the same public value as the website's `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   The build refuses a secret or service-role key, because anyone can read a key packaged in the app.
2. Set `version` in `package.json`, commit and push, then tag that commit and push the tag:

   ```bash
   git tag desktop-v1.2.0
   git push origin desktop-v1.2.0
   ```

3. The *Desktop release* workflow builds `InterviewWin-Windows-Setup.exe` and `InterviewWin-Mac.dmg`
   (one file for Apple silicon and Intel) and publishes them. Run it by hand from the Actions tab for
   test builds that are not published.

Unsigned installers work, but Windows SmartScreen shows “Windows protected your PC” (and browsers
often show a generic file icon) until the installer is Authenticode-signed. The download page and
help center explain More info → Run anyway. After install, the Start menu uses the green wave icon
from `build/icon.ico`. To remove the SmartScreen warning for customers, add these repository secrets:

- **Mac:** `MAC_CSC_LINK` (a base64 Developer ID Application `.p12`) and `MAC_CSC_KEY_PASSWORD`, plus
  `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` to notarize.
- **Windows:** `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD`.

Once the apps are signed, remove the "Run anyway" and "Open Anyway" steps from the website. To host
the files somewhere else, set `DESKTOP_WINDOWS_DOWNLOAD_URL` and `DESKTOP_MAC_DOWNLOAD_URL` on the website.

Local builds: `npm run build:win` on Windows, and `npm run build:mac` on a Mac (add
`-- --config.mac.identity=-` when there is no Developer ID certificate).
