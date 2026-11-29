import { clipLines, DEMO_ANSWERS, type ClipExchange, type DemoLine } from "./desktop-demo-script";

/**
 * Content for the home page's phone preview: the web app's mobile live screen beside a laptop call.
 * It alternates a spoken answer with a coding answer, as technical interviews often do.
 */
export type MobileAnswer = {
  /** The question as the "question in focus" card shows it. */
  question: string;
  answer: string;
  /** Topic words under the question, as the live service sends them. */
  keywords: readonly string[];
  /** Time from the question to the first words of its answer, in ms. */
  latencyMs: number;
};

function prepared(question: string): string {
  const found = DEMO_ANSWERS.find(answer => answer.question === question);
  if (!found) throw new Error(`No prepared answer for: ${question}`);
  return found.answer;
}

const DUPLICATES_ANSWER = "The quickest way is to turn the list into a set, but that loses the order. If the order matters, I'd use a dictionary, because its keys keep the order they were added in.\n\n```python\ndef remove_duplicates(items):\n    return list(dict.fromkeys(items))\n\nprint(remove_duplicates([3, 1, 3, 2, 1]))  # [3, 1, 2]\n```\n\nThat runs in O(n) time, and it works for any hashable items, like numbers or strings.";

/** Even entries are spoken answers; odd entries include Python code. */
export const MOBILE_ANSWERS: readonly MobileAnswer[] = [
  { question: "What is Python?", answer: prepared("What is Python?"), keywords: ["python", "language"], latencyMs: 680 },
  { question: "Write a function to reverse a string.", answer: prepared("Write a function to reverse a string."), keywords: ["reverse", "string", "function"], latencyMs: 740 },
  { question: "Tell me about yourself.", answer: prepared("Tell me about yourself."), keywords: ["yourself", "background"], latencyMs: 610 },
  { question: "How do you remove duplicates from a list?", answer: DUPLICATES_ANSWER, keywords: ["duplicates", "list", "python"], latencyMs: 790 },
];

/**
 * Each reply is the first words of its answer: the candidate reads the answer aloud, and the
 * reading guide on the phone follows their voice, as it does in the app.
 */
const EXCHANGES: readonly ClipExchange[] = [
  { question: "Okay, let's start with the basics. What is Python, and why use it?", asks: 0, reply: "Python is a high-level, general-purpose programming language that's known for being easy" },
  { question: "Nice. Can you write a quick function to reverse a string?", asks: 1, reply: "Sure. In Python the simplest way is slicing with a step" },
  { question: "Great. So tell me a little about yourself and your background.", asks: 2, reply: "Sure. I'm a software engineer with about four years of experience" },
  { question: "Last one. How would you remove duplicates from a list in Python?", asks: 3, reply: "The quickest way is to turn the list into a set" },
];

/** The phone preview's conversation, timed to the call clip on the laptop. It repeats while the session runs. */
export const MOBILE_LINES: readonly DemoLine[] = clipLines(EXCHANGES);
