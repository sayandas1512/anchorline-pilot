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
  const info = await smtp().sendMail({
    from: `Anchorline Pilot <${env.gmailUser}>`,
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
