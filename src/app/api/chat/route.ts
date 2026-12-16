// POST /api/chat: the dashboard's read-only assistant.
import { answerChat, allowChat, ChatRequest } from "@/lib/chat";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send JSON: { messages: [{ role: 'user', text: '...' }] }" }, { status: 400 });
  }
  const parsed = ChatRequest.safeParse(body);
  if (!parsed.success)
    return Response.json({ error: "Please keep each message under 800 characters and the conversation under 12 messages." }, { status: 400 });
  if (parsed.data.messages.at(-1)?.role !== "user") return Response.json({ error: "The last message must be the user's question." }, { status: 400 });
  const visitor = (req.headers.get("x-forwarded-for") ?? "anon").split(",")[0].trim().slice(0, 64);
  const gate = await allowChat(visitor).catch(() => ({ ok: true as const, why: undefined }));
  if (!gate.ok) return Response.json({ answer: gate.why }, { status: 429 });
  try {
    return Response.json({ answer: await answerChat(parsed.data) });
  } catch {
    return Response.json(
      { answer: "Sorry, I couldn't reach the AI service just now. Every figure is still on the dashboard pages; please try again in a moment." },
      { status: 503 },
    );
  }
}

export function GET() {
  return Response.json({ usage: "POST { messages: [{ role: 'user', text: 'How is the portfolio doing?' }] }" });
}
