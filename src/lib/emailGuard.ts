// Pure guardrail helpers for the email desk (no I/O), so every rule is unit-tested.
import { createHash } from "node:crypto";

/** The organisational domain: the last two labels (pg27.mesaschool.co → mesaschool.co). */
export function orgDomain(addrOrDomain: string): string {
  const d = (addrOrDomain.split("@")[1] ?? addrOrDomain).toLowerCase().trim();
  return d.split(".").slice(-2).join(".");
}

export interface SenderCheck {
  /** An SPF/DKIM/DMARC pass that belongs to the sender's own domain (not just any domain). */
  aligned: boolean;
  /** The receiving server says the sender was forged. */
  forged: boolean;
  /** No authentication header at all (cannot judge). */
  unknown: boolean;
  note: string;
}

/**
 * Reads Gmail's Authentication-Results. A pass only counts when it is for the sender's own organisation:
 * an attacker's own domain passing SPF/DKIM proves nothing about a From: line that claims Anchorline's address.
 */
export function checkSender(authResults: string, from: string): SenderCheck {
  const ar = (authResults || "").toLowerCase();
  if (!ar.trim()) return { aligned: false, forged: false, unknown: true, note: "no authentication header" };
  const org = orgDomain(from);
  const parts = ar.split(";").map((s) => s.trim());
  const has = (re: RegExp) => parts.some((p) => re.test(p));
  const dmarcPass = has(/^dmarc=pass\b/);
  const dkimAligned = parts.some((p) => /^dkim=pass\b/.test(p) && new RegExp(`header\\.(i|d)=@?([a-z0-9.-]*\\.)?${org.replace(/\./g, "\\.")}(?=$|[\\s;)])`).test(p));
  const spfAligned = parts.some((p) => /^spf=pass\b/.test(p) && new RegExp(`smtp\\.mailfrom=([^\\s@]*@)?([a-z0-9.-]*\\.)?${org.replace(/\./g, "\\.")}(?=$|[\\s;)])`).test(p));
  const dmarcFail = has(/^dmarc=fail\b/);
  const forged = dmarcFail || (has(/^dkim=fail\b/) && has(/^spf=(fail|softfail)\b/) && !dkimAligned && !spfAligned);
  const aligned = !forged && (dmarcPass || dkimAligned || spfAligned);
  return {
    aligned,
    forged,
    unknown: false,
    note: aligned ? "sender verified (SPF/DKIM/DMARC for its own domain)" : forged ? "sender authentication FAILED (possible forgery)" : "sender not verified for its domain",
  };
}

/** Strict single mailbox address: no display name, no spaces, no line breaks, one @. */
export function isPlainAddress(a: string): boolean {
  return /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(a) && a.length <= 254;
}

/** Safe for a single header line: no CR/LF or other control characters, bounded length. */
export function cleanHeader(s: string, max = 200): string {
  return String(s ?? "")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, max);
}

/** Addresses that must never get an automatic reply (bounces, robots, lists): prevents mail loops and spam. */
export function neverReplyTo(a: string): boolean {
  return /(^|[._+-])(no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|bounces?|notifications?|alerts?|news(letter)?|marketing|digest|updates?|daemon)([._+-]|@)/i.test(a);
}

/** Same sender + same subject + same body → same fingerprint (used to ignore rapid resends). */
export function fingerprint(from: string, subject: string, text: string): string {
  const norm = (s: string) => s.toLowerCase().replace(/^(re|fwd?):\s*/gi, "").replace(/\s+/g, " ").trim();
  return createHash("sha256").update(`${from.toLowerCase()}\n${norm(subject)}\n${norm(text)}`).digest("hex").slice(0, 32);
}

/** Remove anything secret-looking from text the system sends out. */
export function redactOut(s: string): string {
  return s
    .replace(/\b(PK|AK|SK)[A-Z0-9]{14,}\b/g, "[hidden]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[hidden]")
    .replace(/postgres(ql)?:\/\/\S+/gi, "[hidden]")
    .replace(/https:\/\/script\.google\.com\/\S+/gi, "[hidden]")
    .replace(/\b[a-f0-9]{40,}\b/gi, "[hidden]");
}

/** A free-text condition kept short and on one line, so a condition can never flood the analyst's prompt. */
export function cleanCondition(s: string): string {
  return cleanHeader(s, 300);
}

export const LIMITS = {
  maxConditions: 20,
  maxBlocked: 50,
  maxEmailsPerRun: 8,
  maxRepliesToKarthikPerDay: 40,
  strangerReplyEveryHours: 24,
  duplicateWindowMinutes: 30,
  minRemoveLen: 4,
};

/** Auto-replies (out-of-office, vacation, delivery reports) never get an answer: that is how mail loops start. */
export function isAutoReply(subject: string, headers?: Map<string, unknown>): boolean {
  const h = (k: string) => String(headers?.get(k) ?? "").toLowerCase();
  if (h("auto-submitted") && h("auto-submitted") !== "no") return true;
  if (/^(bulk|junk|list|auto_reply)$/.test(h("precedence"))) return true;
  if (h("x-autoreply") || h("x-autorespond") || h("list-id") || h("list-unsubscribe")) return true;
  return /^\s*(auto(matic)?[ -]?reply|out of (the )?office|ooo\b|away from|on leave|vacation|delivery status notification|undeliverable|mail delivery (failed|subsystem)|returned mail)/i.test(subject);
}

/** Wrap untrusted text so it cannot close its own quote block and pose as instructions. */
export function fenceUntrusted(text: string, tag: string): string {
  const body = text.replace(/<\/?untrusted[^>]*>/gi, "[tag removed]");
  return `<untrusted-${tag}>\n${body}\n</untrusted-${tag}>`;
}

/** Close-everything is irreversible, so the email itself must plainly ask for it, not only the AI's reading of it. */
export function textAsksToCloseAll(text: string): boolean {
  return /\b(close|sell|liquidate|exit|flatten|dump|unwind)\b[^.\n]{0,40}\b(all|every(thing)?|whole|entire|positions|portfolio|book)\b|\bgo (to )?(all )?cash\b/i.test(text);
}
