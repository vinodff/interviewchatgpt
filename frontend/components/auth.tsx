"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy, FileText, LockKeyhole, Radio, Sparkles } from "lucide-react";
import { api, messageOf, post, setApiAuthToken } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { fetchSupabaseMe } from "@/lib/supabase-identity";
import { trackSignup } from "@/lib/meta-pixel";
import { FREE_MONTHLY_MINUTES } from "@/lib/feature-tour";
import type { User } from "@/lib/types";
import { Alert, Button } from "./ui";
import { Brand } from "./brand";
export { Brand } from "./brand";

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="google-icon" style={{ flex: "none" }}>
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
      />
    </svg>
  );
}

// Instagram / Facebook / WhatsApp etc. open links in an in-app browser where Google blocks OAuth
// ("Error 403: disallowed_useragent"). Detect it so we can send people to a real browser.
function inAppBrowser(): "android" | "ios" | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent || "";
  if (!/Instagram|FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger|WhatsApp|Snapchat|LinkedInApp|Line\//i.test(ua)) return null;
  return /Android/i.test(ua) ? "android" : "ios";
}

function openInExternalBrowser() {
  const url = window.location.href;
  if (/Android/i.test(navigator.userAgent)) {
    const noScheme = url.replace(/^https?:\/\//, "");
    window.location.href = `intent://${noScheme}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  }
}

export function Auth({
  onAuthenticated,
  serviceError,
  initialRegister,
  intent = "signin",
  onResetDone,
}: {
  onAuthenticated: (user: User) => void;
  serviceError: string;
  initialRegister?: boolean;
  /** "signup" greets a visitor who came to try it as a new account; "signin" welcomes someone back. */
  intent?: "signup" | "signin";
  onResetDone?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showEmailFallback, setShowEmailFallback] = useState(false);
  const [inApp, setInApp] = useState<"android" | "ios" | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { setInApp(inAppBrowser()); }, []);
  const signup = intent === "signup" || Boolean(initialRegister);

  /** iPhone in-app browsers can't hand off to Safari, so the link goes on the clipboard to paste there. */
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setError(`Copy this address into Safari: ${window.location.href}`);
    }
  }

  // Check and sync Supabase session on mount or return from OAuth redirect
  useEffect(() => {
    let cancelled = false;

    async function syncSession() {
      try {
        if (supabase) {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user && !cancelled) {
            setBusy(true);
            if (session.access_token) {
              setApiAuthToken(session.access_token);
              void fetch("/api/auth/supabase-session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ access_token: session.access_token }),
                credentials: "include"
              }).catch(() => {});
            }
            const user = await fetchSupabaseMe();
            if (!cancelled) onAuthenticated(user);
          }
        }
      } catch (err) {
        if (!cancelled) setError(messageOf(err));
      } finally {
        if (!cancelled) setBusy(false);
      }
    }

    void syncSession();

    if (supabase) {
      const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
        if (session?.user && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") && !cancelled) {
          setBusy(true);
          try {
            if (session.access_token) {
              setApiAuthToken(session.access_token);
              void fetch("/api/auth/supabase-session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ access_token: session.access_token }),
                credentials: "include"
              }).catch(() => {});
            }
            const user = await fetchSupabaseMe();
            if (event === "SIGNED_IN") trackSignup(session.user.id, session.user.created_at);
            if (!cancelled) onAuthenticated(user);
          } catch (err) {
            if (!cancelled) setError(messageOf(err));
          } finally {
            if (!cancelled) setBusy(false);
          }
        }
      });

      return () => {
        cancelled = true;
        subscription.unsubscribe();
      };
    }

    return () => {
      cancelled = true;
    };
  }, [onAuthenticated]);

  async function handleGoogleSignIn() {
    setError("");
    const app = inAppBrowser();
    if (app === "android") { openInExternalBrowser(); return; }
    if (app === "ios") {
      setError("Google sign-in doesn't work inside the Instagram/Facebook browser. Tap ••• (top right) → \"Open in external browser\", then continue with Google.");
      return;
    }
    setBusy(true);
    if (!supabase) {
      setError("Google Sign-In is not configured. Please use email and password.");
      setBusy(false);
      return;
    }
    try {
      const isLocal = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
      const redirectUrl = isLocal
        ? `${window.location.origin}/interview`
        : (process.env.NEXT_PUBLIC_SITE_URL ? `${process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/interview` : "https://www.interviewwin.live/interview");
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl,
          queryParams: {
            access_type: "offline",
            prompt: "consent",
          },
        },
      });
      if (error) {
        if (error.message.includes("provider is not enabled") || error.message.includes("validation_failed")) {
          setError("Google Sign-In is not yet enabled in your Supabase dashboard. Please enable Google under Authentication > Providers in the Supabase console.");
        } else {
          setError(error.message);
        }
        setBusy(false);
      }
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    try {
      let authedUser: User | null = null;
      if (supabase) {
        try {
          const { error: signInError } = await supabase.auth.signInWithPassword({
            email,
            password,
          });
          if (!signInError) {
            authedUser = await fetchSupabaseMe();
          }
        } catch {
          // Fall through to backend login
        }
      }
      if (!authedUser) {
        authedUser = await api<User>("/auth/login", post({
          email,
          password,
        }));
      }
      onAuthenticated(authedUser);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-story">
        <Link href="/" className="auth-home" aria-label="InterviewWin home">
          <Brand />
        </Link>
        <div className="auth-copy">
          <p className="eyebrow">
            <span className="status-dot" /> BUILT AROUND YOUR EXPERIENCE
          </p>
          <h1>
            Your work.<br />
            In your <em>words.</em>
          </h1>
          <p>
            Bring your experience into the conversation. Live assistance grounded in the projects, documents, and contributions that are yours.
          </p>
          <div className="story-flow">
            <div><FileText size={19} /><span>Your knowledge</span></div>
            <ArrowRight size={17} />
            <div><Radio size={19} /><span>Live conversation</span></div>
            <ArrowRight size={17} />
            <div><Sparkles size={19} /><span>Grounded answers</span></div>
          </div>
        </div>
        <div className="auth-foot">
          <LockKeyhole size={17} />
          <p>
            Visible consent. Private sources.<br />
            Raw audio is processed live and never stored.
          </p>
        </div>
        <span className="decorative-orbit" aria-hidden="true" />
      </section>

      <section className="auth-form-section">
        <div className="auth-form-wrap">
          {signup ? <>
            <p className="eyebrow">FREE TO START</p>
            <h2>Create your free account.</h2>
            <p className="muted">One tap with Google. Already have an account? The same button signs you in.</p>
            <ul className="auth-perks" aria-label="Included free">
              <li><Check size={15} strokeWidth={2.6} aria-hidden="true" /> {FREE_MONTHLY_MINUTES} free live minutes every month</li>
              <li><Check size={15} strokeWidth={2.6} aria-hidden="true" /> No card needed</li>
              <li><Check size={15} strokeWidth={2.6} aria-hidden="true" /> Works on laptop and phone</li>
            </ul>
          </> : <>
            <p className="eyebrow">YOUR NEXT INTERVIEW STARTS HERE</p>
            <h2>Sign in with Google.</h2>
            <p className="muted">
              Access your interview workspace, knowledge sources, and live assistance in seconds.
            </p>
          </>}

          {inApp && (
            <div style={{ marginTop: "16px", padding: "14px 16px", borderRadius: "10px", background: "#FEF3C7", border: "1px solid #F59E0B", color: "#78350F", fontSize: "14px", lineHeight: 1.5 }}>
              <strong>Open in your browser to sign up.</strong>{" "}
              {inApp === "android"
                ? <>Google sign-in is blocked inside this app. <button type="button" onClick={openInExternalBrowser} style={{ background: "none", border: "none", padding: 0, color: "#92400E", fontWeight: 700, textDecoration: "underline", cursor: "pointer" }}>Open in Chrome →</button></>
                : <>Google sign-in is blocked inside this app. Tap <strong>•••</strong> (top right) → <strong>Open in external browser</strong>, then continue with Google. Or{" "}
                  <button type="button" onClick={() => { void copyLink(); }} className="auth-copy-link"><Copy size={13} aria-hidden="true" /> {copied ? "Link copied" : "copy the link"}</button>{" "}
                  and paste it into Safari.</>}
            </div>
          )}

          {(serviceError || error) && <Alert>{error || serviceError}</Alert>}

          <div style={{ marginTop: "32px", display: "flex", flexDirection: "column", gap: "16px" }}>
            <button
              type="button"
              id="google-signin-btn"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="google-login-btn"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "12px",
                width: "100%",
                padding: "13px 20px",
                fontSize: "15px",
                fontWeight: 600,
                color: "#1e293b",
                backgroundColor: "#ffffff",
                border: "1.5px solid #cbd5e1",
                borderRadius: "10px",
                cursor: busy ? "not-allowed" : "pointer",
                boxShadow: "0 2px 4px rgba(0,0,0,0.06)",
                transition: "all 0.18s ease-in-out",
                opacity: busy ? 0.7 : 1,
              }}
            >
              <GoogleIcon />
              <span>{busy ? "Connecting to Google…" : "Continue with Google"}</span>
            </button>
          </div>

          <div style={{ marginTop: "24px", textAlign: "center" }}>
            <button
              type="button"
              className="text-link"
              style={{ fontSize: "12px", color: "var(--muted)", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}
              onClick={() => setShowEmailFallback(!showEmailFallback)}
            >
              {showEmailFallback ? "Hide password sign in" : "Need email & password sign in?"}
            </button>
          </div>

          {showEmailFallback && (
            <form onSubmit={handleEmailSubmit} className="form-stack" style={{ marginTop: "20px" }}>
              <label>
                Email address
                <input type="email" name="email" required maxLength={320} placeholder="you@example.com" />
              </label>
              <label>
                Password
                <input type="password" name="password" required maxLength={128} placeholder="Enter your password" />
              </label>
              <Button type="submit" busy={busy} className="wide">
                Sign in with Password <ArrowRight size={17} />
              </Button>
            </form>
          )}

          <p className="auth-note" style={{ marginTop: "30px" }}>
            <Check size={15} /> Authenticated securely through Supabase. For interviews where all participants have agreed to live AI assistance.
          </p>
        </div>
        <p className="auth-bottom">Keep your voice. Bring the evidence.</p>
      </section>
    </main>
  );
}
