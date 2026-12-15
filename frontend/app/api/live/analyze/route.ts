import type { NextRequest } from "next/server";
import { POST as handleApi } from "../../[...path]/route";

/**
 * Screen analysis has its own route only for its time limit. Think mode (a bug in a project, a hard
 * problem) reasons for up to about two minutes, longer than the 30 s every other API route keeps.
 * The handling is the shared API handler's.
 */
export const maxDuration = 150;

export function POST(request: NextRequest): Promise<Response> {
  return handleApi(request, { params: Promise.resolve({ path: ["live", "analyze"] }) });
}
