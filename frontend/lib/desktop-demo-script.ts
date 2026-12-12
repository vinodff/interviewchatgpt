import type { BasicRefineKind } from "./desktop-answers";

/**
 * Content for the home page preview of the desktop app. Answers are written the way the live
 * service answers in its default "natural" delivery: first person, short spoken paragraphs.
 */
export type DemoAnswer = {
  /** The question as the answer card shows it. */
  question: string;
  answer: string;
  /** Words that identify this question when a visitor types or picks it. */
  keywords: readonly string[];
  followups: Readonly<Record<BasicRefineKind, string>>;
};

export type DemoLine = {
  role: "interviewer" | "user";
  /** What the speaker says, as the transcript shows it. */
  text: string;
  /** Index into DEMO_ANSWERS when this line asks a question the AI answers. */
  asks?: number;
  /** Silence before this line starts, in ms. */
  pauseBefore: number;
  /** How long saying the line takes, in ms. Without it, each word takes DEMO_TIMING.wordMs. */
  durationMs?: number;
};

type Span = { from: number; to: number };

/**
 * The sample call behind the preview is a short clip that loops: the interviewer asks, then the
 * candidate replies. Times are in ms from the start of the clip (public/scene/interview-call.mp4).
 */
export const DEMO_CLIP: { loopMs: number; interviewer: Span; candidate: Span } = {
  loopMs: 10_000,
  interviewer: { from: 150, to: 5150 },
  candidate: { from: 5650, to: 9750 },
};

/** The first five play in the scripted interview; the rest answer questions a visitor types. */
export const DEMO_ANSWERS: readonly DemoAnswer[] = [
  {
    question: "Tell me about yourself.",
    keywords: ["yourself", "about you", "introduce", "background", "walk me through"],
    answer: "Sure. I'm a software engineer with about four years of experience, mostly building web products with Python and React.\n\nAt my last company I worked on the support platform, where I built an order-tracking dashboard that cut status tickets by about thirty percent.\n\nI enjoy work where I sit with the people using a tool and make their day easier, and I'm looking for a team where I can own features end to end.",
    followups: {
      shorter: "I'm a full-stack engineer with four years in Python and React. I love building tools that make people's day easier, and I want to own features end to end.",
      detail: "Before that, I spent a year on a payments team, which is where I learned to care about reliability: timeouts, retries, and what happens when a dependency goes down.\n\nOutside work I mentor two junior developers, which has made me much better at explaining my decisions.",
      example: "A good example is the dashboard project: I talked to support, shipped a small version to five agents, and improved it based on what they actually used.",
    },
  },
  {
    question: "What's your greatest strength?",
    keywords: ["strength", "strongest", "strong point", "good at", "best at"],
    answer: "I'd say my biggest strength is turning a vague problem into something we can actually ship.\n\nWhen a request comes in fuzzy, I talk to the people who raised it, agree on what done looks like, and break the work into small pieces we can release one at a time.\n\nAt my last job, that's how a stalled \"improve onboarding\" project became three small releases, and sign-up completion went up by about twenty percent.",
    followups: {
      shorter: "My biggest strength is turning vague problems into small, shippable steps. That's how a stalled onboarding project became three releases and lifted sign-ups by about twenty percent.",
      detail: "Part of it is asking the right questions early: who is this for, what does success look like, and what can we leave out of the first version.\n\nThe other part is writing it down. A one-page plan everyone has agreed on saves a lot of back-and-forth later.",
      example: "For example, support once asked us to \"make the admin panel faster\". After a few calls, it turned out they only needed one slow search fixed, so I shipped that in two days instead of starting a two-month rewrite.",
    },
  },
  {
    question: "Tell me about a challenge you faced at work.",
    keywords: ["challenge", "challenging", "faced", "difficult", "obstacle", "went wrong"],
    answer: "Sure. Two weeks before a big release, we found that our new checkout was failing for about five percent of customers.\n\nI went through the logs with a teammate and traced it to one bank whose responses were very slow. We added a short timeout with a single retry, and I wrote a test that reproduced the problem so it couldn't quietly come back.\n\nWe still shipped on time, and failed payments dropped to almost zero. My lesson was to test with real-world traffic much earlier.",
    followups: {
      shorter: "Two weeks before a release, checkout was failing for five percent of customers. I traced it to one slow bank, added a timeout and a retry, and we still shipped on time.",
      detail: "The tricky part was that it only happened under real traffic, so it never showed up in testing.\n\nI set up a small replay of production requests in our staging environment, which let us reproduce it in an hour instead of guessing. We kept that setup, and it has caught two more issues since.",
      example: "For instance, the logs showed checkouts from one bank taking over eight seconds while everything else took under one. That single pattern pointed us straight to the fix.",
    },
  },
  {
    question: "Where do you see yourself in five years?",
    keywords: ["five years", "5 years", "see yourself", "future", "long term", "long-term", "career goals"],
    answer: "In five years, I'd like to be someone the team relies on for the hardest problems, and ideally leading a small group of engineers.\n\nRight now I'm getting stronger at system design and at mentoring, because I think the best leads stay close to the code.\n\nMost of all, I'd like to grow somewhere like this, taking on more ownership step by step instead of jumping between companies.",
    followups: {
      shorter: "In five years I'd like to be leading a small engineering team, and I'd love to grow into that here, step by step.",
      detail: "To get there, I'm working on two things: system design, so I can make good calls on bigger projects, and mentoring, which I already do with two junior developers.\n\nI also want to understand the business side better, so the work I lead is tied to what customers actually need.",
      example: "For example, I pair with two junior developers every week, and one of them just shipped her first feature on her own. That's the part of leading I'd like to do more of.",
    },
  },
  {
    question: "Why should we hire you?",
    keywords: ["hire", "why should we", "over other candidates", "candidates", "stand out", "what makes you", "best fit"],
    answer: "Because I've already done the core parts of this job. I've built full-stack features in Python and React, owned them in production, and worked closely with the people using them.\n\nI also care about the unglamorous things that keep a product healthy, like careful code reviews, good tests, and fixing what breaks quickly.\n\nAnd I learn fast. In my last role, I picked up our payments system in a few weeks and joined its on-call rotation within a month.",
    followups: {
      shorter: "I've already done the core of this job, building and owning full-stack features, and I learn fast. I picked up our payments system in a few weeks.",
      detail: "From the job description, you need someone who can own features end to end and keep them reliable. That's what I've done for the last four years, from talking to users to watching the release.\n\nI'd also bring the habit of measuring results, so we know a feature actually helped.",
      example: "For example, the order-tracking dashboard I built cut support tickets by about thirty percent. That's the kind of measurable result I'd aim for here.",
    },
  },
  {
    question: "Why do you want to work here?",
    keywords: ["work here", "why do you want", "this company", "join us", "this role"],
    answer: "Honestly, it's the mix of the product and the team. I've used your app myself, and I like that engineers here work close to customers instead of just taking tickets.\n\nThe role also fits where I want to grow. I've done a lot of full-stack work, and here I'd get to own features end to end, from talking to users to shipping and measuring the result.\n\nI also really liked what I heard about how the team does code reviews and mentoring.",
    followups: {
      shorter: "I like the product, the team works close to customers, and this role lets me own features end to end, which is exactly how I want to grow.",
      detail: "I read your engineering blog post about moving to weekly releases, and that's the pace I enjoy: small changes, shipped often, measured properly.\n\nLong term, I'd love to grow into leading a small product area, and a team that invests in mentoring makes that realistic.",
      example: "For example, at my last job I spent a day each month on support calls, and two of my best features came straight from those calls. I'd love that kind of customer contact here.",
    },
  },
  {
    question: "What's your biggest weakness?",
    keywords: ["weakness", "weaknesses", "improve", "struggle"],
    answer: "Honestly, I used to say yes to too many things at once. I'd pick up small requests from other teams and my own project would slip.\n\nWhat helped was making my work visible. I keep a short list of priorities that my manager can see, and when a new request comes in, I ask which existing item it should replace.\n\nIt's not perfect, but in my last two quarters I hit every planned deadline, and people still knew they could come to me for help.",
    followups: {
      shorter: "I used to take on too many requests at once. Now I keep a visible priority list and ask what a new request should replace.",
      detail: "The turning point was a release I delayed by a week because I'd quietly helped three other teams. Since then I block focus time, batch small requests into one slot a day, and flag trade-offs early instead of absorbing them.",
      example: "Last quarter a team asked me to build an export feature mid-sprint. Instead of just saying yes, I showed my manager the list, and we agreed to schedule it for the next sprint.",
    },
  },
  {
    question: "Why are you leaving your current job?",
    keywords: ["leaving", "leave your", "current job", "why are you looking", "new job", "move on"],
    answer: "Honestly, I'm not running away from anything. I've learned a lot there, and I like my team.\n\nBut I've grown as much as I can in my current role. The product is mature, so most of my work is maintenance now, and I want to build new things and own them end to end.\n\nThis role offers exactly that, which is why I applied.",
    followups: {
      shorter: "I like my current team, but I've outgrown the role. I want to build new things and own them end to end, which this job offers.",
      detail: "I've talked about it openly with my manager, and we agreed a bigger scope isn't opening up soon.\n\nSo rather than wait, I'm looking for a team that's still building, where I can take on more responsibility as I earn it.",
      example: "For example, last quarter most of my time went to small fixes on a stable system. That work matters, but I'm most useful when I'm building something new.",
    },
  },
  {
    question: "Do you have any questions for us?",
    keywords: ["questions for us", "any questions", "questions for me", "ask us"],
    answer: "Yes, a few. What does success look like for this role in the first six months?\n\nI'd also love to hear how the team decides what to build next, and how engineers work with product and design day to day.\n\nAnd finally, what do you enjoy most about working here?",
    followups: {
      shorter: "Yes: what does success look like in the first six months, and what do you enjoy most about working here?",
      detail: "If there's time, I'd also ask how on-call and incidents are handled, and what the team's biggest technical challenge is this year.\n\nThose answers tell me a lot about how a team works under pressure.",
      example: "For example, I might ask: \"If I joined tomorrow, what's the first problem you'd want me to help with?\" It usually leads to a really useful conversation.",
    },
  },
  {
    question: "Tell me about a project you're really proud of.",
    keywords: ["project", "proud", "accomplishment", "achievement"],
    answer: "So the one I'm proudest of is the order-tracking dashboard I built at my last company. Support had no single view of an order, so customers were waiting on long email threads just to get a status.\n\nI started by sitting with the support team for two days to see where they lost time. Then I designed one timeline view and built it in React, with a small Node API on top of our existing order service.\n\nWithin two months, average reply time dropped from a few hours to under fifteen minutes, and order-status tickets fell by about thirty percent.",
    followups: {
      shorter: "I built an order-tracking dashboard that gave support one view of every order. Reply times went from hours to under fifteen minutes.",
      detail: "The hard part wasn't the UI, it was the data. Order events lived in three services with different IDs, so I added a small mapping table and a nightly backfill to join them.\n\nI shipped it to five support agents first, watched how they used it for a week, and cut two screens nobody opened.",
      example: "For example, a customer once wrote in three times about a delayed laptop. After the dashboard, the first agent saw the carrier delay on the timeline, replied in two minutes, and closed the ticket.",
    },
  },
  {
    question: "What is Python?",
    keywords: ["python", "what is python", "programming language"],
    answer: "Python is a high-level, general-purpose programming language that's known for being easy to read and write.\n\nIt's dynamically typed and interpreted, so you can get something working quickly without a lot of boilerplate. It also has a huge ecosystem, like Django and FastAPI for web apps, and pandas and NumPy for data work.\n\nThat's why it's used for everything from automation scripts to machine learning. The trade-off is raw speed, but for most applications developer speed matters more.",
    followups: {
      shorter: "Python is a high-level, easy-to-read programming language with a huge ecosystem. It's used for web apps, automation, data and machine learning.",
      detail: "Under the hood, CPython compiles your code to bytecode and runs it on a virtual machine, and memory is managed with reference counting plus a garbage collector.\n\nThe GIL means only one thread runs Python bytecode at a time, so for CPU-heavy work I'd use multiprocessing or native libraries, while threads and asyncio work well for I/O.",
      example: "For example, averaging a column in a CSV takes two lines with pandas: read it with pd.read_csv, then call .mean() on the column. In Java that would be a lot more code.",
    },
  },
  {
    question: "What's the difference between a list and a tuple?",
    keywords: ["list", "tuple", "difference", "mutable"],
    answer: "The main difference is that a list is mutable and a tuple is immutable.\n\nSo with a list you can add, remove or change items after you create it, while a tuple stays fixed. Because tuples can't change, they can be used as dictionary keys, and they're a little faster and lighter.\n\nIn practice, I use a list for a collection that grows, like results from a query, and a tuple for a fixed record, like a pair of coordinates.",
    followups: {
      shorter: "Lists are mutable, tuples are immutable. I use lists for collections that change, and tuples for fixed records like coordinates or dictionary keys.",
      detail: "Lists over-allocate memory so appends are cheap, which is why they use a bit more space. A tuple's size is fixed, so Python stores it more compactly.\n\nOne gotcha: a tuple is only shallowly immutable. If it holds a list, that inner list can still change, and then the tuple can't be a dictionary key anymore.",
      example: "For example, point = (3, 4) is a good tuple, because a coordinate shouldn't change. But a shopping cart is a list, because the user keeps adding items with cart.append(\"lamp\").",
    },
  },
  {
    question: "Write a function to reverse a string.",
    keywords: ["reverse", "string", "function", "code", "coding"],
    answer: "Sure. In Python the simplest way is slicing with a step of minus one.\n\n```python\ndef reverse_string(text):\n    return text[::-1]\n\nprint(reverse_string(\"hello\"))  # olleh\n```\n\nThat runs in O(n) time. If you'd like it without slicing, I'd use \"\".join(reversed(text)), or loop from the end and build the result, which is also O(n).",
    followups: {
      shorter: "I'd use slicing: return text[::-1]. It's one line and runs in linear time.",
      detail: "Strings are immutable in Python, so any approach builds a new string, which is O(n) time and space.\n\nIf I had to do it by hand, I'd turn it into a list, swap characters with two pointers moving toward the middle, then join it back. That's also how you'd reverse in place in a language like C.",
      example: "For example, reverse_string(\"racecar\") returns \"racecar\", which gives you a quick palindrome check: text == text[::-1].",
    },
  },
  {
    question: "How would you make an API more reliable when a downstream service keeps timing out?",
    keywords: ["api", "reliable", "reliability", "timeout", "timing", "downstream", "outage"],
    answer: "First, I'd find out where the time actually goes, so I'd look at traces and the p99 latency of that downstream call rather than the average.\n\nThen I'd protect the API from it. Every outbound call gets a tight timeout, and retries are bounded, with backoff and jitter, and only on idempotent requests. If the dependency keeps failing, a circuit breaker trips, so we fail fast instead of piling up threads.\n\nFinally, I'd alert on error rate and tail latency, so we know the fix is actually working.",
    followups: {
      shorter: "I'd measure the slow call first, then add tight timeouts, bounded retries with backoff, and a circuit breaker, with a cached fallback where it makes sense.",
      detail: "I'd set timeouts from the downstream's real p99 plus a small margin, and keep the total budget below our own SLA.\n\nRetries: at most two, with jitter, and only for idempotent calls, otherwise a retry can double-charge a customer. An idempotency key fixes that for writes.",
      example: "At a previous job our payment API kept timing out on a fraud-check service. We added a 300 ms timeout, one retry, and a breaker that fell back to a lighter rules check. Checkout errors dropped from four percent to under half a percent.",
    },
  },
];

/** One loop of the call clip: the interviewer asks (`asks` indexes the answer list in use), and the candidate starts to reply. */
export type ClipExchange = { question: string; asks: number; reply: string };

/** Lines timed to the call clip, so each plays while that person is talking: one exchange per loop. */
export function clipLines(exchanges: readonly ClipExchange[]): DemoLine[] {
  return exchanges.flatMap(({ question, asks, reply }): DemoLine[] => [
    {
      role: "interviewer", text: question, asks,
      pauseBefore: DEMO_CLIP.loopMs - DEMO_CLIP.candidate.to + DEMO_CLIP.interviewer.from,
      durationMs: DEMO_CLIP.interviewer.to - DEMO_CLIP.interviewer.from,
    },
    {
      role: "user", text: reply,
      pauseBefore: DEMO_CLIP.candidate.from - DEMO_CLIP.interviewer.to,
      durationMs: DEMO_CLIP.candidate.to - DEMO_CLIP.candidate.from,
    },
  ]);
}

/** Questions nearly every candidate is asked, whatever the role. */
const EXCHANGES: readonly ClipExchange[] = [
  { question: "Let's start simple. Can you tell me a little about yourself?", asks: 0, reply: "Sure. I'm a software engineer with about four years of experience." },
  { question: "Great, thank you. So what would you say is your greatest strength?", asks: 1, reply: "I'd say it's turning vague problems into things we can ship." },
  { question: "Tell me about a time you faced a real challenge at work.", asks: 2, reply: "Sure. Two weeks before a big release, our checkout started failing." },
  { question: "That's helpful. And where do you see yourself in five years?", asks: 3, reply: "Ideally leading a small team, and still close to the code." },
  { question: "Last question from me. Why should we hire you over other candidates?", asks: 4, reply: "Because I've already done the core parts of this job." },
];

/** The scripted conversation that plays after Start session, timed to the call clip. It repeats while the session runs. */
export const DEMO_LINES: readonly DemoLine[] = clipLines(EXCHANGES);

/** Shown for a typed question the preview has no answer for. */
export const DEMO_FALLBACK_ANSWER = "This is a preview, so its answers are written in advance. In the desktop app, InterviewWin answers anything you type or hear, using your resume and the role you set up.\n\nHere, try asking “Why should we hire you?” or “What's your biggest weakness?”";
