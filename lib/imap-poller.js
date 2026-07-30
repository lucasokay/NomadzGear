import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'

/**
 * Trim quoted reply history from an email body.
 * Keeps only the top portion the customer actually wrote.
 * Detects common patterns: `On <date>, <person> wrote:`, `> quoted line`,
 * `-----Original Message-----`, `From: ... Sent: ...`, etc.
 */
export function stripQuotedReply(text = '') {
  if (!text) return ''
  const lines = String(text).replace(/\r\n/g, '\n').split('\n')
  const cutIdx = lines.findIndex((raw, i) => {
    const line = raw.trim()
    // Common reply header patterns
    if (/^On .+ (wrote|schreef|napisał):?$/i.test(line)) return true
    if (/^-{3,}\s*(Original Message|Forwarded message)\s*-{3,}$/i.test(line)) return true
    if (/^From:\s.+$/i.test(line) && /^(Sent|Date):/i.test(lines[i + 1] || '')) return true
    if (/^_{6,}$/.test(line)) return true
    // Gmail's "On <date>… <name> < ... > wrote:" can span 2 lines
    if (/^On\s.+$/i.test(line) && /wrote:\s*$/i.test(lines[i + 1] || '')) return true
    return false
  })
  const kept = cutIdx >= 0 ? lines.slice(0, cutIdx) : lines
  // Also drop trailing block of lines that start with `>`
  while (kept.length && (kept[kept.length - 1].trim().startsWith('>') || kept[kept.length - 1].trim() === '')) {
    kept.pop()
  }
  const clean = kept.join('\n').trim()
  return clean || String(text).trim() // fallback to original if we stripped everything
}

/**
 * Hostinger IMAP poller — reads INBOX, returns any messages newer than the
 * saved cursor. Also matches replies back to a customer email address so the
 * caller can insert them into the right thread.
 *
 * Usage:
 *   const emails = await fetchNewInboxEmails({ sinceUid: cursor })
 *   for (const e of emails) { ...save to email_messages... }
 *
 * The caller should persist `latestUid` to survive restarts.
 */
export async function fetchNewInboxEmails({ sinceUid = 0, limit = 50 } = {}) {
  const host = process.env.IMAP_HOST
  const port = Number(process.env.IMAP_PORT || 993)
  const secure = String(process.env.IMAP_SECURE || 'true').toLowerCase() !== 'false'
  const user = process.env.IMAP_USER
  const pass = process.env.IMAP_PASS
  if (!host || !user || !pass) return { ok: false, error: 'IMAP not configured (missing IMAP_HOST/USER/PASS)' }

  const client = new ImapFlow({
    host, port, secure,
    auth: { user, pass },
    logger: false,
    // Give it a chance on flaky networks
    socketTimeout: 20_000,
  })

  try {
    await client.connect()
  } catch (e) {
    return { ok: false, error: `IMAP connect failed: ${e?.message || e}` }
  }

  const results = []
  let latestUid = sinceUid

  try {
    const lock = await client.getMailboxLock('INBOX')
    try {
      const mailbox = client.mailbox // { exists, uidNext, uidValidity, ... }
      // Fetch new UIDs — everything with UID greater than the saved cursor.
      // If no cursor yet, fetch the last N messages only.
      const range = sinceUid > 0 ? `${sinceUid + 1}:*` : `${Math.max(1, (mailbox.exists || 0) - limit + 1)}:*`
      for await (const msg of client.fetch(range, { uid: true, source: true, envelope: true, internalDate: true }, { uid: true })) {
        if (!msg?.source) continue
        if (msg.uid <= sinceUid) continue
        // Parse the raw email to extract headers, text, attachments
        let parsed
        try { parsed = await simpleParser(msg.source) } catch { parsed = null }
        if (!parsed) continue

        const fromAddr = parsed.from?.value?.[0]?.address?.toLowerCase() || null
        if (!fromAddr) continue
        // Skip anything we sent from our own account (loopback)
        if (fromAddr === String(user).toLowerCase()) { latestUid = Math.max(latestUid, msg.uid); continue }

        const subject = parsed.subject || '(no subject)'
        const textBody = parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]+>/g, ' ').trim() : '')
        const cleanBody = stripQuotedReply(textBody)

        // Attachments — we keep only the metadata (name, size, mime). File payloads
        // aren't uploaded to Cloudinary here to avoid blowing up on huge messages;
        // could be added later.
        const attachments = (parsed.attachments || []).map(a => ({
          filename: a.filename || 'attachment',
          mime: a.contentType || 'application/octet-stream',
          bytes: a.size || 0,
          contentId: a.cid || null,
        }))

        results.push({
          uid: msg.uid,
          messageId: parsed.messageId || null,
          inReplyTo: parsed.inReplyTo || null,
          references: parsed.references || null,
          from: fromAddr,
          fromName: parsed.from?.value?.[0]?.name || null,
          to: (parsed.to?.value || []).map(a => a.address).filter(Boolean),
          subject,
          text: cleanBody,
          rawText: textBody,
          html: parsed.html || null,
          attachments,
          date: parsed.date || msg.internalDate || new Date(),
        })
        latestUid = Math.max(latestUid, msg.uid)
      }
    } finally {
      lock.release()
    }
  } catch (e) {
    return { ok: false, error: `IMAP fetch failed: ${e?.message || e}`, latestUid }
  } finally {
    try { await client.logout() } catch { /* ignore logout errors */ }
  }

  return { ok: true, emails: results, latestUid }
}
