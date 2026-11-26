import type { RefineKind } from "./desktop-answers";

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
  followups: Readonly<Record<RefineKind, string>>;
};

export type DemoLine = {
  role: "interviewer" | "user";
  /** What the speaker says, as the transcript shows it. */
  text: string;
  /** Index into DEMO_ANSWERS when this line asks a question the AI answers. */
  asks?: number;
  /** Silence before this line starts, in ms. */
  pauseBefore: number;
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

/** The scripted conversation that plays after Start session. It repeats while the session runs. */
export const DEMO_LINES: readonly DemoLine[] = [
  { role: "interviewer", text: "Hi! Thanks for joining us today.", pauseBefore: 700 },
  { role: "interviewer", text: "Let's start simple. Can you tell me about yourself?", asks: 0, pauseBefore: 600 },
  { role: "user", text: "Sure. I'm a software engineer with about four years of experience, mostly building web products.", pauseBefore: 3400 },
  { role: "interviewer", text: "Great. So, what is Python, and why do so many teams use it?", asks: 1, pauseBefore: 2200 },
  { role: "user", text: "Python is a high-level language that's known for being really easy to read and write.", pauseBefore: 3600 },
  { role: "interviewer", text: "Okay. What's the difference between a list and a tuple?", asks: 2, pauseBefore: 2200 },
  { role: "user", text: "The main difference is that a list is mutable and a tuple is immutable.", pauseBefore: 3400 },
  { role: "interviewer", text: "Nice. Can you write a quick function to reverse a string?", asks: 3, pauseBefore: 2200 },
  { role: "user", text: "Sure. In Python the simplest way is slicing with a step of minus one.", pauseBefore: 3400 },
  { role: "interviewer", text: "Last one. Why do you want to work here?", asks: 4, pauseBefore: 2200 },
  { role: "user", text: "Honestly, it's the mix of the product and the team.", pauseBefore: 3600 },
];

/** Shown for a typed question the preview has no answer for. */
export const DEMO_FALLBACK_ANSWER = "This is a preview, so its answers are written in advance. In the desktop app, InterviewWin answers anything you type or hear, using your resume and the role you set up.\n\nHere, try asking “What is Python?” or “What's your biggest weakness?”";
