/**
 * Anchorline pilot: Gmail bridge (Google Apps Script). No password leaves Google.
 *
 * Least privilege: uses the Gmail API advanced service with exactly two permissions, declared in
 * appsscript.json: gmail.readonly (view) and gmail.send (send). It cannot compose drafts, change labels or delete.
 *
 * Install: script.google.com → New project → paste this file into Code.gs and bridge/appsscript.json into the
 * manifest (Project Settings → "Show appsscript.json") → set SECRET below to GMAIL_BRIDGE_SECRET →
 * Deploy → New deployment → Web app → Execute as: Me · Who has access: Anyone → Deploy → authorize.
 * Give the app the web-app URL (ends in /exec) as GMAIL_BRIDGE_URL.
 *
 * Privacy: the bridge only ever lists either (a) every message delivered TO the bot's plus-address
 * (e.g. you+anchorline@gmail.com), or (b) messages FROM the school's domain. Nothing else in the mailbox is read.
 */
const SECRET = "PASTE_GMAIL_BRIDGE_SECRET_HERE";
const ALLOWED_DOMAIN = "mesaschool.co"; // fallback mode: this domain and its subdomains (pg27.mesaschool.co)

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return out({ ok: false, error: "bad json" });
  }
  if (!body || body.secret !== SECRET) return out({ ok: false, error: "unauthorized" });
  try {
    if (body.action === "send") return out(send(body));
    if (body.action === "list") return out(list(body));
    if (body.action === "ping") return out({ ok: true, me: myAddress(), aliases: aliases() });
    return out({ ok: false, error: "unknown action" });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function doGet() {
  return out({ ok: true, service: "anchorline gmail bridge" });
}

function myAddress() {
  return Gmail.Users.getProfile("me").emailAddress.toLowerCase();
}

function aliases() {
  const r = Gmail.Users.Settings.SendAs.list("me");
  return (r.sendAs || []).map((s) => s.sendAsEmail.toLowerCase());
}

function b64(s) {
  return Utilities.base64Encode(s, Utilities.Charset.UTF_8);
}

function wrap76(s) {
  return s.replace(/(.{76})/g, "$1\r\n");
}

function encWord(s) {
  return /^[\x20-\x7e]*$/.test(s) ? s : "=?UTF-8?B?" + b64(s) + "?=";
}

function send(b) {
  const me = myAddress();
  let from = me;
  if (b.fromAddress && aliases().indexOf(String(b.fromAddress).toLowerCase()) >= 0) from = b.fromAddress;
  const name = b.fromName || "Anchorline Pilot";
  let subject = b.subject || "";
  let threadId = null;
  const extra = [];
  // Reply in the same thread when we know the original message.
  if (b.inReplyTo) {
    const hits = Gmail.Users.Messages.list("me", { q: "rfc822msgid:" + b.inReplyTo, maxResults: 1 });
    if (hits.messages && hits.messages.length) {
      threadId = hits.messages[0].threadId;
      extra.push("In-Reply-To: " + b.inReplyTo, "References: " + b.inReplyTo);
      if (!/^re:/i.test(subject)) subject = "Re: " + subject;
    }
  }
  const boundary = "anc-" + Utilities.getUuid();
  const headers = [
    "From: " + encWord(name) + " <" + from + ">",
    "To: " + b.to,
    b.cc && b.cc.length ? "Cc: " + b.cc.join(", ") : null,
    b.fromAddress ? "Reply-To: " + b.fromAddress : null,
    "Subject: " + encWord(subject),
    "MIME-Version: 1.0",
  ]
    .concat(extra)
    .filter((h) => h);
  let mime;
  if (b.html) {
    mime = headers.join("\r\n") + "\r\nContent-Type: multipart/alternative; boundary=\"" + boundary + "\"\r\n\r\n" +
      "--" + boundary + "\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" + wrap76(b64(b.text || "")) + "\r\n" +
      "--" + boundary + "\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" + wrap76(b64(b.html)) + "\r\n" +
      "--" + boundary + "--";
  } else {
    mime = headers.join("\r\n") + "\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" + wrap76(b64(b.text || ""));
  }
  const msg = { raw: Utilities.base64EncodeWebSafe(mime) };
  if (threadId) msg.threadId = threadId;
  const sent = Gmail.Users.Messages.send(msg, "me");
  return { ok: true, messageId: "gmail-" + sent.id, from: from };
}

function fromAllowedDomain(addr) {
  return addr.endsWith("@" + ALLOWED_DOMAIN) || addr.endsWith("." + ALLOWED_DOMAIN);
}

function header(msg, name) {
  const h = (msg.payload.headers || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : "";
}

function bodyText(part) {
  // Prefer text/plain; fall back to text/html with tags stripped.
  let plain = "";
  let html = "";
  (function walk(p) {
    if (!p) return;
    const data = p.body && p.body.data;
    if (data && p.mimeType === "text/plain" && !plain) plain = decode(data);
    if (data && p.mimeType === "text/html" && !html) html = decode(data);
    (p.parts || []).forEach(walk);
  })(part);
  if (plain) return plain;
  return html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+\n/g, "\n");
}

function decode(data) {
  return Utilities.newBlob(Utilities.base64DecodeWebSafe(data)).getDataAsString("UTF-8");
}

function list(b) {
  const days = Math.min(Number(b.days || 3), 14);
  const to = b.to && String(b.to).indexOf("+") > 0 ? String(b.to).toLowerCase() : "";
  // Plus-address mode: every sender, but only mail delivered to the bot. Otherwise: only the school's domain.
  const query = (to ? "deliveredto:" + to : "from:" + ALLOWED_DOMAIN) + " newer_than:" + days + "d";
  const res = Gmail.Users.Messages.list("me", { q: query, maxResults: 40 });
  const me = myAddress();
  const items = [];
  (res.messages || []).forEach((ref) => {
    const m = Gmail.Users.Messages.get("me", ref.id, { format: "full" });
    const rawFrom = header(m, "From");
    const from = (rawFrom.match(/<([^>]+)>/) || [null, rawFrom])[1].trim().toLowerCase();
    if (from === me || (to && from === to)) return;
    if (to) {
      const delivered = (header(m, "Delivered-To") + "," + header(m, "To") + "," + header(m, "Cc")).toLowerCase();
      if (delivered.indexOf(to) < 0) return;
    } else if (!fromAllowedDomain(from)) return;
    items.push({
      id: m.id,
      messageId: header(m, "Message-ID") || "gmail-" + m.id,
      from: from,
      subject: header(m, "Subject"),
      text: bodyText(m.payload).slice(0, 8000),
      date: new Date(Number(m.internalDate)).toISOString(),
      authResults: header(m, "Authentication-Results") || header(m, "ARC-Authentication-Results") || "",
    });
  });
  items.sort((a, b2) => (a.date < b2.date ? -1 : 1));
  return { ok: true, items: items };
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
