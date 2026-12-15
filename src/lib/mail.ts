// Sending email through the bot's Gmail account (SMTP with an App Password). Every sent mail is logged.
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "./config";
import { q } from "./db";

let transport: Transporter | null = null;
function smtp() {
  if (!transport)
    transport = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: env.gmailUser, pass: env.gmailPass },
    });
  return transport;
}

/** Call the Apps Script Gmail bridge (no password: the script runs inside the Gmail account). */
export async function bridge<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(env.gmailBridgeUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: env.gmailBridgeSecret, action, ...payload }),
    redirect: "follow",
    cache: "no-store",
  });
  const text = await res.text();
  let j: { ok?: boolean; error?: string } & Record<string, unknown>;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error(`Gmail bridge ${res.status}: not JSON (is the web app deployed with access "Anyone"?) ${text.slice(0, 120)}`);
  }
  if (!j.ok) throw new Error(`Gmail bridge: ${j.error ?? "failed"}`);
  return j as T;
}

export const mailConfigured = () => !!env.gmailUser && (!!env.gmailBridgeUrl || !!env.gmailPass);

export async function sendMail(m: {
  to: string;
  cc?: string[];
  subject: string;
  html: string;
  text: string;
  inReplyTo?: string;
  references?: string;
  classification: string;
}): Promise<string> {
  const info = env.gmailBridgeUrl
    ? await bridge<{ messageId: string }>("send", {
        to: m.to,
        cc: m.cc ?? [],
        subject: m.subject,
        html: m.html,
        text: m.text,
        inReplyTo: m.inReplyTo,
        fromName: "Anchorline Pilot",
        fromAddress: env.inboxAddress || undefined,
      })
    : await smtp().sendMail({
        from: `Anchorline Pilot <${env.inboxAddress || env.gmailUser}>`,
        replyTo: env.inboxAddress || undefined,
        to: m.to,
        cc: m.cc?.length ? m.cc : undefined,
        subject: m.subject,
        html: m.html,
        text: m.text,
        inReplyTo: m.inReplyTo,
        references: m.references,
      });
  await q(
    `insert into emails (message_id, direction, from_addr, to_addr, subject, body, authenticated, classification, action_taken)
     values ($1,'out',$2,$3,$4,$5,true,$6,'sent') on conflict (message_id) do nothing`,
    [info.messageId, env.gmailUser, [m.to, ...(m.cc ?? [])].join(", "), m.subject, m.text.slice(0, 20000), m.classification],
  );
  return info.messageId;
}

export function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
