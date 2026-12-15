/**
 * Anchorline pilot: Gmail bridge (Google Apps Script). No password leaves Google.
 *
 * Install: script.google.com → New project → paste this file → set SECRET below to the value of
 * GMAIL_BRIDGE_SECRET → Deploy → New deployment → Web app → Execute as: Me · Who has access: Anyone → Deploy.
 * Give the app the web-app URL (ends in /exec) as GMAIL_BRIDGE_URL.
 *
 * Privacy: the bridge only ever lists either (a) every message sent TO the bot's plus-address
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
    if (body.action === "ping") return out({ ok: true, me: Session.getEffectiveUser().getEmail() });
    return out({ ok: false, error: "unknown action" });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function doGet() {
  return out({ ok: true, service: "anchorline gmail bridge" });
}

function send(b) {
  const opts = { name: b.fromName || "Anchorline Pilot", htmlBody: b.html || undefined };
  if (b.fromAddress) {
    // Send as the bot's plus-address if it is set up as a "Send mail as" alias; replies go to it either way.
    const aliases = GmailApp.getAliases().map((a) => a.toLowerCase());
    if (aliases.indexOf(String(b.fromAddress).toLowerCase()) >= 0) opts.from = b.fromAddress;
    opts.replyTo = b.fromAddress;
  }
  if (b.cc && b.cc.length) opts.cc = b.cc.join(",");
  // Reply in the same thread when we know the original message.
  if (b.inReplyTo) {
    const hits = GmailApp.search("rfc822msgid:" + b.inReplyTo, 0, 1);
    if (hits.length) {
      const msgs = hits[0].getMessages();
      const orig = msgs.find((m) => m.getHeader("Message-ID") === b.inReplyTo) || msgs[msgs.length - 1];
      const ro = { htmlBody: b.html || undefined, name: opts.name };
      if (opts.from) ro.from = opts.from;
      if (opts.replyTo) ro.replyTo = opts.replyTo;
      orig.reply(b.text, ro);
      return { ok: true, messageId: "reply-" + orig.getId() + "-" + Date.now() };
    }
  }
  GmailApp.sendEmail(b.to, b.subject, b.text, opts);
  return { ok: true, messageId: "sent-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) };
}

function fromAllowedDomain(addr) {
  return addr.endsWith("@" + ALLOWED_DOMAIN) || addr.endsWith("." + ALLOWED_DOMAIN);
}

function list(b) {
  const days = Math.min(Number(b.days || 3), 14);
  const to = b.to && String(b.to).indexOf("+") > 0 ? String(b.to).toLowerCase() : "";
  // Plus-address mode: every sender, but only mail addressed to the bot. Otherwise: only the school's domain.
  const query = (to ? "deliveredto:" + to : "from:" + ALLOWED_DOMAIN) + " newer_than:" + days + "d";
  const threads = GmailApp.search(query, 0, 30);
  const me = Session.getEffectiveUser().getEmail().toLowerCase();
  const items = [];
  threads.forEach((t) =>
    t.getMessages().forEach((m) => {
      const from = (m.getFrom().match(/<([^>]+)>/) || [null, m.getFrom()])[1].trim().toLowerCase();
      if (from === me || (to && from === to)) return;
      if (to) {
        // The search matched the thread; keep only messages actually delivered to the bot's address.
        const delivered = (m.getHeader("Delivered-To") + "," + m.getTo() + "," + m.getCc()).toLowerCase();
        if (delivered.indexOf(to) < 0) return;
      } else if (!fromAllowedDomain(from)) return;
      items.push({
        id: m.getId(),
        messageId: m.getHeader("Message-ID") || "gmail-" + m.getId(),
        from: from,
        subject: m.getSubject(),
        text: m.getPlainBody().slice(0, 8000),
        date: m.getDate().toISOString(),
        authResults: m.getHeader("Authentication-Results") || m.getHeader("ARC-Authentication-Results") || "",
      });
    }),
  );
  items.sort((a, b2) => (a.date < b2.date ? -1 : 1));
  return { ok: true, items: items };
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
