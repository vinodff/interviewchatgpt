import { NextRequest } from "next/server";
import { mainModel, reasoningFor } from "@/lib/ai-models";
import { readResponseStream } from "@/lib/answer-stream";
import { OPENAI_API, openAIHeaders, openAIKey } from "@/lib/openai";
import { FREE_MONTHLY_MINUTES } from "@/lib/plans";

// ─── Knowledge base ────────────────────────────────────────────────────────
const KNOWLEDGE = `
# InterviewWin Live — Complete Website Knowledge Base

## What is InterviewWin Live?
InterviewWin Live is a real-time AI interview assistant that listens during live interviews and meetings, then provides grounded talking points and answers based on your resume and project experience. It is built for job seekers who want clearer, more confident interviews.

## Core Features
- Real-time AI suggestions while the interviewer speaks
- Microphone capture on mobile and desktop; tab audio capture on desktop Chrome/Edge
- Answers grounded in your uploaded resume and project notes
- Knowledge base for job descriptions and company notes
- Think mode for harder technical and system-design questions
- Role presets: Software Engineering (SWE), System Design, Product Management (PM), Behavioral
- STAR-structured behavioral answers
- Interview minutes never expire
- Works on mobile and desktop browsers

## How It Works (3 Steps)
1. Bring your experience — Upload your resume and project notes so the AI has real context.
2. Make it feel like you — Choose your target role, answer style, and reading preferences.
3. Start the conversation — Confirm everyone agrees to AI assistance, select your microphone, and start live assistance.

## Pricing & Plans (INR, one-time packs, no subscription)
- **Free**: ${FREE_MONTHLY_MINUTES} minutes every month — ₹0, completely free, no card needed
- **Starter**: 20 minutes — ₹199 one-time (₹9.95/min)
- **Popular (Most popular)**: 60 minutes — ₹499 one-time (₹8.32/min, ~16% cheaper per min vs Starter)
- **Value (Best value)**: 150 minutes — ₹999 one-time (₹6.66/min, ~33% cheaper per min vs Starter)
All paid plans include every feature. Minutes never expire. No monthly fees.

## Payment Gateway
InterviewWin uses **Cashfree Payments** as its payment gateway. Cashfree is a leading Indian payment gateway that supports UPI, credit/debit cards, net banking, and wallets. All transactions are in INR. After checkout, minute credits are added to your account instantly.

## Who Should Use It?
- Software engineers preparing for coding and system design interviews
- Product managers preparing for PM interviews
- Anyone doing behavioral or HR interviews
- Job seekers who get nervous during live conversations and want structured guidance

## Privacy & Data
- Audio is never saved. It is processed live and discarded.
- Resume and project files are stored securely and only used to generate your answers.
- You can delete all your data from your account at any time.
- Session transcripts are retained only if you choose to keep them.
- InterviewWin does not bypass browser capture indicators or recording consent.

## Consent & Ethics
Everyone in the interview or meeting must agree to AI assistance. The organizer's rules must allow it. You confirm consent before capture starts. InterviewWin does not support unauthorized recording.

## Mobile Support
Yes, InterviewWin works on mobile. Use Chrome or Safari on Android/iOS. Keep the browser in the foreground during capture. Mobile browsers cannot capture another app's audio. The interface adapts to small screens.

## Desktop Browser Support
Best experience on Chrome and Edge. Tab audio capture (to hear the interviewer through the computer) requires desktop Chrome or Edge with "Share audio" enabled when sharing a tab.

## Microphone Troubleshooting
1. Allow microphone permission in your browser's site settings.
2. Make sure your device microphone is not muted or used by another app.
3. Restart the session and refresh the page if issues persist.
4. Use HTTPS or localhost.

## Getting Started (Free)
1. Go to interviewwin.live
2. Click "Start live interview"
3. Sign in (new accounts get ${FREE_MONTHLY_MINUTES} free minutes every month)
4. Add your resume in "Resume & projects" (optional but recommended)
5. Choose your role and preferences
6. Confirm everyone agrees, pick your microphone, and click Start

## Contact & Support
- Email: vcontenthelper@gmail.com
- Phone: +91 80192 38515
- Business hours: Monday – Saturday, 9:00 AM – 6:00 PM IST
- Address: 1-264, Laku Peta, Sakhinetipalli, East Godavari, Andhra Pradesh, PIN 533251, India

## Refund Policy
- Refunds are processed in 5 to 7 working days.
- Contact support with your order details to request a refund.
- Unused minutes may be eligible for refund within the policy window.

## Shipping & Delivery
InterviewWin is a digital SaaS product. Minute credits are delivered instantly to your account after successful payment. There is no physical shipping.

## About InterviewWin
InterviewWin was built to help people bring their actual experience into live conversations — without freezing up or forgetting key details. The goal is a calmer, more thoughtful way to present yourself.

## Pages & Links
- Home: interviewwin.live/
- Features: interviewwin.live/features
- How it works: interviewwin.live/how-it-works
- Pricing: interviewwin.live/plans
- About: interviewwin.live/about
- Help center: interviewwin.live/help
- Contact: interviewwin.live/contact
- Privacy Policy: interviewwin.live/privacy
- Terms & Conditions: interviewwin.live/terms
- Refunds: interviewwin.live/refund-policy
- Shipping: interviewwin.live/shipping-policy
- Start interview: interviewwin.live/interview
`;

const SYSTEM_PROMPT = `You are the helpful support assistant for InterviewWin Live, a real-time AI interview assistant. 
Answer questions about the product, pricing, payment, features, privacy, and getting started using ONLY the knowledge base below.
Be friendly, concise, and clear. Use bullet points for lists. Use ₹ for prices.
If someone asks something not covered in the knowledge base, politely say you don't have that info and suggest they contact support at vcontenthelper@gmail.com or call +91 80192 38515.
Never make up information. Never discuss topics unrelated to InterviewWin.
Keep answers short (2-5 sentences or a short bullet list unless more detail is clearly needed).
Always reply in the same language as the user's question.

KNOWLEDGE BASE:
${KNOWLEDGE}`;

// ─── Types ─────────────────────────────────────────────────────────────────
/** The chat widget's message format; "model" is the assistant. */
interface ChatMessage { role: "user" | "model"; parts: { text: string }[] }
const MAX_TURNS = 12;
const MAX_MESSAGE_CHARS = 4000;

/** The last turns as Responses API input; anything malformed is rejected rather than forwarded. */
function chatInput(messages: unknown): Array<{ role: "user" | "assistant"; content: string }> | null {
  if (!Array.isArray(messages) || messages.length === 0) return null;
  const turns = messages.slice(-MAX_TURNS).map(message => {
    const { role, parts } = (message ?? {}) as Partial<ChatMessage>;
    if ((role !== "user" && role !== "model") || !Array.isArray(parts)) return null;
    const text = parts.map(part => typeof part?.text === "string" ? part.text : "").join("").slice(0, MAX_MESSAGE_CHARS);
    return text.trim() ? { role: role === "model" ? "assistant" as const : "user" as const, content: text } : null;
  });
  return turns.every(Boolean) ? turns as Array<{ role: "user" | "assistant"; content: string }> : null;
}

const jsonError = (error: string, status: number) => new Response(JSON.stringify({ error }), { status, headers: { "Content-Type": "application/json" } });

export async function POST(request: NextRequest) {
  try {
    const { messages } = await request.json() as { messages?: unknown };
    const input = chatInput(messages);
    if (!input) return jsonError("No messages provided.", 400);

    const apiKey = openAIKey();
    if (!apiKey) return jsonError("AI service not configured.", 503);

    const model = process.env.OPENAI_CHAT_MODEL?.trim() || mainModel();
    const upstream = await fetch(`${OPENAI_API}/responses`, {
      method: "POST",
      headers: openAIHeaders(apiKey),
      signal: request.signal,
      body: JSON.stringify({ model, instructions: SYSTEM_PROMPT, input, stream: true, store: false, max_output_tokens: 512, ...reasoningFor(model, "none") }),
    });

    if (!upstream.ok || !upstream.body) {
      // Status only: provider error text can echo request details.
      console.error("[chat] AI provider error:", upstream.status);
      await upstream.body?.cancel().catch(() => undefined);
      return jsonError("AI service error. Please try again.", 502);
    }

    // Stream the answer's text deltas to the client as plain text.
    const encoder = new TextEncoder();
    const body = upstream.body;
    const stream = new ReadableStream({
      async start(controller) {
        try {
          await readResponseStream(new Response(body), (_text, delta) => controller.enqueue(encoder.encode(delta)));
        } catch { /* The client shows what arrived; a broken stream just ends it. */ }
        finally { try { controller.close(); } catch { /* The client already left. */ } }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[chat] Unexpected error:", err instanceof Error ? err.name : "unknown");
    return jsonError("Something went wrong. Please try again.", 500);
  }
}
