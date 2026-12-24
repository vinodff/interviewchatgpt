"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { api, ApiError, messageOf, post, setApiAuthToken } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { fetchSupabaseMe } from "@/lib/supabase-identity";
import { desktopBridge, type DesktopCapabilities, type ShortcutStatus } from "@/lib/desktop-bridge";
import { sessionEndNotice } from "@/lib/desktop-answers";
import { DEFAULT_SETUP, SETUP_STORAGE_KEY, isScreenOnly, knowledgeSourcesOf, readSetup, setupPreferences, withAvailableSources, type DesktopSetup } from "@/lib/desktop-setup";
import { forgetKnowledge, prefetchKnowledge } from "@/lib/knowledge-cache";
import { STORIES_STORAGE_KEY, readStories, type Story } from "@/lib/story-bank";
import { buildRepoIndex, parseRepoSnapshot, type RepoIndex } from "@/lib/repo-index";
import { candidateLines, debriefItemsFromEntries, type DebriefSource } from "@/lib/debrief";
import { cleanValues } from "@/lib/company-values";
import type { Session, Source, User } from "@/lib/types";
import { DesktopHeader } from "./desktop-header";
import { DesktopBubble } from "./desktop-bubble";
import { DesktopSignIn } from "./desktop-sign-in";
import { DesktopHome } from "./desktop-home";
import { DesktopSetupStart } from "./desktop-setup-start";
import { DesktopSetupStories } from "./desktop-setup-stories";
import { DesktopRepoMap } from "./desktop-repo-map";
import { DesktopDebrief } from "./desktop-debrief";
import { DesktopLiveOverlay, OVERLAY_WIDTH } from "./desktop-live";
import { minutesLabel, minutesLeft } from "./desktop-ui";
import { DiscussionDebrief } from "./discussion-card";
import type { DiscussionReview } from "@/lib/discussion";
import { useDesktopLive } from "./use-desktop-live";
import { WindowActivityProvider } from "./window-activity-provider";
import { WindowActivityStatus } from "./window-activity-status";

type Step = "home" | "setup" | "stories" | "repo" | "live" | "debrief";
type AuthState = "checking" | "signed-out" | "ready";
const CARD_WIDTH = 460;
const FALLBACK_CAPABILITIES: DesktopCapabilities = { systemAudio: "none", platform: "web", version: "" };

/** Keep the API token and the server's session cookie in step with Supabase's (refreshing) session. */
function adoptAccessToken(token: string): void {
  setApiAuthToken(token);
  void fetch("/api/auth/supabase-session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access_token: token }), credentials: "include" }).catch(() => {});
}

async function identify(): Promise<User | null> {
  if (supabase) {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) { adoptAccessToken(session.access_token); return await fetchSupabaseMe(); }
  }
  try { return await api<User>("/auth/me"); }
  catch (error) { if (error instanceof ApiError && error.status === 401) return null; throw error; }
}

export function DesktopApp() {
  return <WindowActivityProvider><DesktopAppContent /></WindowActivityProvider>;
}

function DesktopAppContent() {
  const bridge = useMemo(() => desktopBridge(), []);
  const [auth, setAuth] = useState<AuthState>("checking");
  const [authError, setAuthError] = useState("");
  const [waitingForBrowser, setWaitingForBrowser] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [capabilities, setCapabilities] = useState<DesktopCapabilities>(FALLBACK_CAPABILITIES);
  const [step, setStep] = useState<Step>("home");
  const [storedSetup, setSetup] = useState<DesktopSetup>(DEFAULT_SETUP);
  // Minimized: the window shrinks to the round logo; the card stays mounted, so nothing typed is lost.
  const [minimized, setMinimized] = useState(false);
  const [notice, setNotice] = useState("");
  const [overlayWidth, setOverlayWidth] = useState<number>(OVERLAY_WIDTH.initial);
  const [shortcutStatus, setShortcutStatus] = useState<ShortcutStatus | null>(null);
  const [stories, setStories] = useState<Story[]>([]);
  // A repository is read again each time the app starts: it can be large and change between sessions.
  const [repo, setRepo] = useState<RepoIndex | null>(null);
  const [repoOpening, setRepoOpening] = useState(false);
  const [repoError, setRepoError] = useState("");
  // The session that just ended, kept in memory for its debrief (even when it was not saved).
  const [lastDebrief, setLastDebrief] = useState<DebriefSource | null>(null);
  const [discussionReview, setDiscussionReview] = useState<DiscussionReview>();
  const [debriefSource, setDebriefSource] = useState<DebriefSource | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const setupLoaded = useRef(false);
  // Bumped when a session starts or ends, so a late shortcut report from an earlier session is ignored.
  const liveRun = useRef(0);

  const loadData = useCallback(async () => {
    const [sourceList, sessionList] = await Promise.allSettled([api<Source[]>("/sources"), api<Session[]>("/sessions")]);
    if (sourceList.status === "fulfilled") setSources(sourceList.value);
    if (sessionList.status === "fulfilled") setSessions(sessionList.value);
  }, []);

  const signedIn = useCallback((value: User) => {
    setUser(value); setAuth("ready"); setAuthError(""); setWaitingForBrowser(false);
    if (!setupLoaded.current) {
      setupLoaded.current = true;
      let stored: string | null = null;
      let storedStories: string | null = null;
      try { stored = window.localStorage.getItem(SETUP_STORAGE_KEY); storedStories = window.localStorage.getItem(STORIES_STORAGE_KEY); } catch { /* Defaults work without storage. */ }
      setSetup(readSetup(stored, value.preferences));
      setStories(readStories(storedStories));
    }
    void loadData();
  }, [loadData]);

  // Leaving the page mid-session must not leave system-wide shortcuts or click-through behind.
  useEffect(() => () => { void bridge.setLive(false); }, [bridge]);

  // Outside the desktop app (a browser preview) the transparent UI gets a visible backdrop.
  useEffect(() => { document.documentElement.dataset.iwdShell = "iwDesktop" in window ? "app" : "browser"; }, []);

  // Who is signed in: the stored Supabase session, else the server cookie.
  useEffect(() => {
    let cancelled = false;
    void bridge.capabilities().then(value => { if (!cancelled) setCapabilities(value); });
    identify().then(value => { if (cancelled) return; if (value) signedIn(value); else setAuth("signed-out"); })
      .catch(error => { if (!cancelled) { setAuth("signed-out"); setAuthError(messageOf(error)); } });
    return () => { cancelled = true; };
  }, [bridge, signedIn]);

  // Supabase refreshes the access token hourly; long sessions need the fresh one.
  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.access_token && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) adoptAccessToken(session.access_token);
      if (event === "SIGNED_IN" && session) void fetchSupabaseMe().then(signedIn).catch(error => setAuthError(messageOf(error)));
      if (event === "SIGNED_OUT") { setApiAuthToken(null); setUser(null); setAuth("signed-out"); }
    });
    return () => subscription.unsubscribe();
  }, [signedIn]);

  // The desktop app signs in with Google in the system browser and hands the session over here.
  useEffect(() => bridge.onAuth(event => {
    if (event.type === "error") { setWaitingForBrowser(false); setAuthError(event.message); return; }
    if (!supabase) { setAuthError("Sign-in is not configured on this site."); return; }
    void supabase.auth.setSession(event.session).then(({ error }) => {
      if (error) { setWaitingForBrowser(false); setAuthError("That sign-in expired. Try again."); }
    });
  }), [bridge]);

  useEffect(() => {
    if (!setupLoaded.current) return;
    try { window.localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify(storedSetup)); } catch { /* A convenience only. */ }
  }, [storedSetup]);
  function changeStories(next: Story[]) {
    setStories(next);
    try { window.localStorage.setItem(STORIES_STORAGE_KEY, JSON.stringify(next)); } catch { /* Kept for this run only. */ }
  }
  async function openRepo() {
    if (repoOpening) return;
    setRepoError(""); setRepoOpening(true);
    try {
      const result = await bridge.openRepo();
      if (result.status === "unsupported") setRepoError(typeof window !== "undefined" && "iwDesktop" in window ? "Update the InterviewWin desktop app to open a code repository." : "Opening a code folder works in the InterviewWin desktop app.");
      else if (result.status === "error") setRepoError(result.message);
      else if (result.status === "opened") {
        const snapshot = parseRepoSnapshot(result.snapshot);
        if (!snapshot || !snapshot.files.length) setRepoError("No source files were found in that folder. Pick the project's top folder.");
        else setRepo(buildRepoIndex(snapshot));
      }
    } finally { setRepoOpening(false); }
  }
  // Selections of deleted or unfinished files never reach a session.
  const setup = useMemo(() => withAvailableSources(storedSetup, sources), [storedSetup, sources]);
  // Load the chosen resume and documents during setup, so the session's first question never waits for them.
  const chosenSources = knowledgeSourcesOf(setup).join(",");
  useEffect(() => {
    if (auth === "ready" && step === "setup" && chosenSources) prefetchKnowledge(chosenSources.split(","));
  }, [auth, step, chosenSources]);

  const live = useDesktopLive({
    onUser: value => setUser(current => current && current.id === value.id ? value : current),
    onSession: session => setSessions(current => [session, ...current.filter(item => item.id !== session.id)]),
    onEnded: (reason, stats, snapshot) => {
      liveRun.current += 1;
      const items = debriefItemsFromEntries(snapshot.entries);
      // A debrief coaches spoken answers; an MCQ test has none.
      setDiscussionReview(snapshot.discussion?.lines.length ? snapshot.discussion : undefined);
      setLastDebrief(!snapshot.discussion && items.length && setup.sessionType !== "mcq" ? {
        request: { title: snapshot.session?.title || "Your session", company: setup.company, role: setup.role, session_type: setup.sessionType === "meeting" ? "meeting" : "interview", items, candidate_lines: candidateLines(snapshot.transcripts) },
        sessionId: snapshot.session && !snapshot.session.id.startsWith("local_") ? snapshot.session.id : null,
        saved: snapshot.session?.retention !== false,
      } : null);
      void bridge.setLive(false);
      setShortcutStatus(null);
      setStep(snapshot.discussion?.lines.length ? "debrief" : "home"); setMinimized(false);
      setNotice(sessionEndNotice(reason, stats, isScreenOnly(setup)));
      void identify().then(value => { if (value) setUser(value); }).catch(() => undefined);
      void loadData();
    },
  });

  // Tell the desktop window how big the content is, so it can fit itself around the card or overlay.
  const mode = step === "live" ? "overlay" : "card";
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const report = () => {
      element.style.setProperty("--iwd-available", Math.max(220, window.screen.availHeight - 106) + "px");
      const box = element.getBoundingClientRect(); bridge.layout({ mode, width: Math.ceil(box.width), height: Math.ceil(box.height) });
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => observer.disconnect();
  }, [bridge, mode]);

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const openSite = (path: string) => bridge.openExternal(`${origin}${path}`);
  async function signInWithGoogle() {
    setAuthError("");
    if (typeof window !== "undefined" && !("iwDesktop" in window)) {
      if (!supabase) { setAuthError("Google sign-in is not configured."); return; }
      await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}/desktop` } });
      return;
    }
    setWaitingForBrowser(true);
    try { await bridge.signInWithGoogle(); }
    catch (error) { setWaitingForBrowser(false); setAuthError(messageOf(error)); }
  }
  async function signOut() {
    await live.stop();
    setApiAuthToken(null); forgetKnowledge();
    if (supabase) await supabase.auth.signOut().catch(() => undefined);
    await api("/auth/logout", post()).catch(() => undefined);
    setDiscussionReview(undefined);
    setUser(null); setAuth("signed-out"); setStep("home");
  }
  function openDebrief(source: DebriefSource) { setDebriefSource(source); setStep("debrief"); }
  function sessionDeleted(id: string) {
    setSessions(current => current.filter(session => session.id !== id));
    setLastDebrief(current => current?.sessionId === id ? null : current);
    setDebriefSource(null); setStep("home"); setNotice("Session deleted.");
  }
  function activate(includeSystemAudio: boolean) {
    if (!user) return;
    setLastDebrief(null);
    // Save the session's answer settings to the profile too, so the web workspace matches.
    const preferences = setupPreferences(setup, user.preferences);
    if (setup.sessionType !== "group_discussion") void api<User>("/profile", { method: "PATCH", body: JSON.stringify({ preferences: { company: preferences.company, role: preferences.role, language: preferences.language, session_type: preferences.session_type, answer_model: preferences.answer_model, humanize: preferences.humanize, custom_instructions: preferences.custom_instructions, response_delivery: preferences.response_delivery, answer_style: preferences.answer_style, coding_help: preferences.coding_help, coding_language: setup.codingLanguage === "auto" ? "" : setup.codingLanguage, company_values: cleanValues(setup.companyValues) } }) }).catch(() => undefined);
    live.start(setup, user, includeSystemAudio, { stories, repo });
    const run = ++liveRun.current;
    void bridge.setLive(true, { shortcuts: setup.shortcuts }).then(status => { if (liveRun.current === run) setShortcutStatus(status); });
    setNotice(""); setStep("live");
  }

  if (step === "live" && user) {
    return <div className="iwd" data-mode="overlay"><div ref={frame} className="iwd-frame">
      <DesktopLiveOverlay live={live} user={user} setup={setup} overlayWidth={overlayWidth} onOverlayWidth={setOverlayWidth} shortcutStatus={shortcutStatus} platform={capabilities.platform} repo={repo} />
    </div></div>;
  }

  const left = user ? minutesLeft(user.minute_limit, user.minutes_used) : null;
  return <div className="iwd" data-mode="card"><div ref={frame} className={`iwd-frame ${minimized ? "is-bubble" : ""}`} style={minimized ? undefined : { width: CARD_WIDTH }}>
    {minimized && <DesktopBubble onOpen={() => setMinimized(false)} onMove={bridge.canMove ? bridge.moveBy : undefined} />}
    <main className="iwd-card" style={minimized ? { display: "none" } : undefined}>
      <DesktopHeader minutes={user ? minutesLabel(user.minute_limit, user.minutes_used) : null} onMinimize={() => setMinimized(true)}
        onClose={() => bridge.close()} onDashboard={() => openSite("/interview")} onBuyMinutes={() => openSite("/interview?view=billing")} onSignOut={user ? () => { void signOut(); } : null} />
      <>
        {auth === "checking" && <div className="iwd-body iwd-center"><Loader2 size={22} className="iwd-spin" aria-hidden="true" /><p className="iwd-muted">Getting things ready…</p></div>}
        {auth === "signed-out" && <DesktopSignIn onGoogle={signInWithGoogle} waitingForBrowser={waitingForBrowser} error={authError} onCreateAccount={() => openSite("/interview?signup=1")} />}
        {auth === "ready" && user && <>
          {step === "home" && <DesktopHome user={user} sessions={sessions} notice={notice} onDismissNotice={() => setNotice("")} onCreate={() => setStep("setup")} onBuyMinutes={() => openSite("/interview?view=billing")} onRefresh={() => { void loadData(); }}
            onDebrief={openDebrief} lastDebrief={lastDebrief} onOpenPracticeTest={bridge.openPracticeTest} activitySlot={<WindowActivityStatus onOpenTestPage={() => openSite("/activity-test")} />} />}
          {step === "debrief" && discussionReview && <DiscussionDebrief review={discussionReview} language={setup.language} onBack={() => { setDiscussionReview(undefined); setStep("home"); }} />}
          {step === "debrief" && !discussionReview && debriefSource && <DesktopDebrief source={debriefSource} onBack={() => setStep("home")} onDeleted={sessionDeleted} />}
          {step === "setup" && <DesktopSetupStart setup={setup} sources={sources} capabilities={capabilities} minutesLeft={left} isFreePlan={user.plan === "free"} onChange={setSetup}
            onSourceAdded={source => setSources(current => [source, ...current.filter(item => item.id !== source.id)])} onBack={() => setStep("home")} onActivate={activate}
            storyCount={stories.length} onEditStories={() => setStep("stories")}
            repo={{ repo, opening: repoOpening, error: repoError, onOpen: () => { void openRepo(); }, onView: () => setStep("repo"), onRemove: () => setRepo(null), onDismissError: () => setRepoError("") }} />}
          {step === "stories" && <DesktopSetupStories stories={stories} onChange={changeStories} onDone={() => setStep("setup")} />}
          {step === "repo" && repo && <DesktopRepoMap repo={repo} onBack={() => setStep("setup")} />}
        </>}
      </>
    </main>
  </div></div>;
}
