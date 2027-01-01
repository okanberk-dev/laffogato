import { llmsIndex } from "@/lib/seo/llms";
import { llmsResponse } from "@/lib/seo/llms-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** `GET /llms.txt`: written from the live site (src/lib/seo/llms.ts). */
export function GET() {
  return llmsResponse(llmsIndex);
}
