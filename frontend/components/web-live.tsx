"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { Clock3 } from "lucide-react";
import type { Source, User } from "@/lib/types";
import type { DiscussionReview } from "@/lib/discussion";
import type { LivePanelProps } from "./live-panel";
import { debriefItemsFromEntries, type DebriefSource } from "@/lib/debrief";
import { knowledgeSourcesOf, looksLikeResume, readSetup, SESSION_TYPE_LABELS, withAvailableSources, type DesktopSetup } from "@/lib/desktop-setup";
import { prefetchKnowledge } from "@/lib/knowledge-cache";
import { readStories, type Story } from "@/lib/story-bank";
import { DesktopSetupStart } from "./desktop/desktop-setup-start";
import { DesktopSetupStories } from "./desktop/desktop-setup-stories";
import { DesktopLiveOverlay } from "./desktop/desktop-live";
import { DiscussionDebrief } from "./desktop/discussion-card";
import { DesktopDebrief } from "./desktop/desktop-debrief";
import { minutesLeft, Notice } from "./desktop/desktop-ui";
import { useDesktopLive } from "./desktop/use-desktop-live";
import "./desktop/desktop.css";
import "./web-live.css";

const ClassicReader = dynamic(() => import("./live-panel").then(module => module.LivePanel));
const capabilities = { systemAudio: "none", platform: "web", version: "" } as const;
type Props = LivePanelProps & {
  onSourceAdded(source: Source): void;
  onDeleted(id: string): void;
  onBilling(): void;
};
type Step = "setup" | "stories" | "live" | "debrief" | "reader";
type Review = { kind: "discussion"; data: DiscussionReview; language: string } | { kind: "answers"; data: DebriefSource };

function read(key: string) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function microphoneIssue() {
  if (typeof window === "undefined") return "";
  if (!window.isSecureContext) return "Open InterviewWin over HTTPS to allow microphone access.";
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
    return "This browser can’t use live microphone audio. Open the page in a current version of Chrome or Safari.";
  }
  return "";
}

function initialSetup(user: User, sources: Source[], key: string): DesktopSetup {
  const stored = read(key);
  const setup = readSetup(stored, user.preferences);
  if (!stored) {
    setup.resumeId = sources.find(s => s.status === "ready" && looksLikeResume(s))?.id ?? null;
    setup.discussion.name = user.name.trim().split(/\s+/)[0].slice(0, 70);
  }
  return setup;
}

/** Use the desktop session engine inside the authenticated web workspace. A single microphone
 * hears nearby speech, including audio played through another device's speakers. */
export function WebLive(props: Props) {
  const { user, sources, mobile, visible, health, onActive, onStopReady, onViewportHeight } = props;
  const key = "iw.web.live.v1." + user.id;
  const [step, setStep] = useState<Step>("setup");
  const [settings, setSettings] = useState(() => initialSetup(user, sources, key));
  const [stories, setStories] = useState(() => readStories(read(key + ".stories")));
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review>();
  const scroll = useRef<HTMLDivElement>(null);
  const setup = useMemo<DesktopSetup>(() => {
    // A meeting can use explicitly selected references. Never attach an interview resume implicitly.
    const selected = withAvailableSources(settings.sessionType === "meeting" ? { ...settings, resumeId: null } : settings, sources);
    // A profile or a saved preference can originate on desktop. Never enter a screen-only session here.
    return { ...selected, shortcuts: false, sessionType: selected.sessionType === "mcq" ? "interview" : selected.sessionType };
  }, [settings, sources]);
  const sourceIds = knowledgeSourcesOf(setup).join(",");
  const left = minutesLeft(user.minute_limit, user.minutes_used);
  const micIssue = microphoneIssue();
  const ready = !micIssue && !!health?.ai_configured && (left === null || left >= 1);
  const live = useDesktopLive({
    onSession: props.onSession,
    onUser: props.onUser,
    onEnded(reason, stats, snapshot) {
      setStep("setup");
      setError(reason);
      if (!reason) setNotice(`Session ended · ${stats.answers} ${stats.answers === 1 ? "answer" : "answers"}${setup.saveSessions ? "" : " · Not saved"}`);
      if (snapshot.discussion) {
        if (snapshot.discussion.lines.length) {
          setReview({ kind: "discussion", data: snapshot.discussion, language: setup.language });
          setStep("debrief");
        }
        return;
      }
      const items = debriefItemsFromEntries(snapshot.entries);
      if (!items.length) return;
      const session = snapshot.session;
      setReview({ kind: "answers", data: {
        sessionId: session && !session.id.startsWith("local_") ? session.id : null,
        saved: setup.saveSessions,
        request: {
          title: session?.title || "Your session", company: setup.company, role: setup.role,
          session_type: setup.sessionType === "meeting" ? "meeting" : "interview", items,
          // A shared mic cannot establish which statements were the user's.
          candidate_lines: [],
        },
      } });
    },
  }, "web");
  const { running, stop } = live;
  const reader = step === "reader";
  useEffect(() => { if (!reader) onActive(running); }, [onActive, running, reader]);
  useEffect(() => { if (!reader) onStopReady?.(stop); }, [onStopReady, reader, stop]);
  useEffect(() => {
    if (step === "setup" && visible && sourceIds) prefetchKnowledge(sourceIds.split(","));
  }, [sourceIds, step, visible]);
  useEffect(() => {
    if (!running) return;
    const end = () => { void stop(); };
    window.addEventListener("interviewpilot:app-background", end);
    window.addEventListener("pagehide", end);
    return () => {
      window.removeEventListener("interviewpilot:app-background", end);
      window.removeEventListener("pagehide", end);
    };
  }, [running, stop]);
  useEffect(() => {
    if (!mobile || !visible || reader) return;
    const viewport = window.visualViewport;
    const resize = () => onViewportHeight(viewport?.height || window.innerHeight);
    resize();
    viewport?.addEventListener("resize", resize);
    window.addEventListener("resize", resize);
    return () => {
      viewport?.removeEventListener("resize", resize);
      window.removeEventListener("resize", resize);
    };
  }, [mobile, visible, reader, onViewportHeight]);
  useEffect(() => {
    if (!visible || reader) return;
    if (mobile) scroll.current?.scrollTo(0, 0);
    else if (step !== "setup" || notice || error) window.scrollTo(0, 0);
  }, [step, mobile, visible, reader, notice, error]);

  function editStories(next: Story[]) {
    setStories(next);
    try { window.localStorage.setItem(key + ".stories", JSON.stringify(next)); }
    catch { setError("Stories are available for this visit only. Storage is unavailable."); }
  }

  function changeSetup(next: DesktopSetup) {
    // The meeting form omits the resume picker. Keep its previous choice for the next interview.
    setSettings(current => current.sessionType === "meeting" ? { ...next, resumeId: current.resumeId } : next);
  }

  function start() {
    if (running || !visible || !ready) return;
    setReview(undefined); setNotice(""); setError("");
    setStep("live");
    live.start(setup, user, false, { stories: setup.sessionType === "interview" ? stories : [] });
    // Keep choices per account, without saving discussion content or a private meeting brief.
    try {
      const saved = { ...setup, resumeId: settings.resumeId, meetingGoal: "", discussion: { ...setup.discussion, topic: "" } };
      window.localStorage.setItem(key, JSON.stringify(saved));
    } catch { /* A private browsing session can still run. */ }
  }

  const back = () => setStep("setup");
  if (reader) return <ClassicReader {...props} onBackToSetup={back} />;
  const title = step === "live" ? SESSION_TYPE_LABELS[setup.sessionType] : step === "stories" ? "STAR stories" : step === "debrief" ? "Session review" : "Live interview";
  return <div className={`iwd web-session ${running ? "is-live" : ""}`} data-mode={running ? "overlay" : "card"}>
    <header className="web-session-head">
      {mobile && props.headerBrand}
      <h1>{title}</h1>
      {running
        ? <span role="status">{live.state.phase === "listening" ? "Live" : live.state.phase === "reconnecting" ? "Reconnecting" : "Connecting"}</span>
        : <button type="button" onClick={props.onBilling}><Clock3 size={15} />{left === null ? "Unlimited" : Math.floor(left) + " min left"}</button>}
      {mobile && props.headerMenu}
    </header>
    <div className="web-session-scroll" ref={scroll}>
      {props.alerts}
      {error && <Notice tone="error" onDismiss={() => setError("")}>{error}</Notice>}
      {step === "setup" && visible && <div className="iwd-card">
        {notice && <Notice tone="success" onDismiss={() => setNotice("")}>{notice}</Notice>}
        {review && <button className="iwd-btn iwd-btn-soft web-review" onClick={() => setStep("debrief")}>Review last session</button>}
        {!health?.ai_configured && <Notice tone="error">Live answers are unavailable right now. Please try again later.</Notice>}
        {left !== null && left < 1 && <Notice tone="error">No live minutes left. <button type="button" className="iwd-link" onClick={props.onBilling}>View plans</button></Notice>}
        <DesktopSetupStart setup={setup} sources={sources} capabilities={capabilities} minutesLeft={left}
          isFreePlan={user.plan === "free"} onChange={changeSetup} onSourceAdded={props.onSourceAdded} onActivate={start}
          storyCount={stories.length} onEditStories={() => setStep("stories")}
          web={{ enabled: ready, micIssue, profileKey: key + ".profiles", openReader: () => setStep("reader") }} />
      </div>}
      {step === "stories" && <div className="iwd-card"><DesktopSetupStories stories={stories} onChange={editStories} onDone={back} /></div>}
      {step === "live" && <DesktopLiveOverlay web live={live} user={user} setup={setup} shortcutStatus={null} platform="web" />}
      {step === "debrief" && review && <div className="iwd-card">
        {review.kind === "discussion"
          ? <DiscussionDebrief review={review.data} language={review.language} onBack={back} backLabel="Back to setup" />
          : <DesktopDebrief source={review.data} onBack={back} onDeleted={id => { props.onDeleted(id); setReview(undefined); setNotice("Session deleted."); back(); }} />}
      </div>}
    </div>
  </div>;
}
