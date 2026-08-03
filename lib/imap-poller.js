import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { resolveFolders } from './imap-actions'

/**
 * Trim quoted reply history from an email body.
 * Keeps only the top portion the customer actually wrote.
 */
export function stripQuotedReply(text = '') {
  if (!text) return ''
  const lines = String(text).replace(/\r\n/g, '\n').split('\n')
  const cutIdx = lines.findIndex((raw, i) => {
    const line = raw.trim()
    if (/^On .+ (wrote|schreef|napisał):?$/i.test(line)) return true
    if (/^-{3,}\s*(Original Message|Forwarded message)\s*-{3,}$/i.test(line)) return true
    if (/^From:\s.+$/i.test(line) && /^(Sent|Date):/i.test(lines[i + 1] || '')) return true
    if (/^_{6,}$/.test(line)) return true
    if (/^On\s.+$/i.test(line) && /wrote:\s*$/i.test(lines[i + 1] || '')) return true
    return false
  })
  const kept = cutIdx >= 0 ? lines.slice(0, cutIdx) : lines
  while (kept.length && (kept[kept.length - 1].trim().startsWith('>') || kept[kept.length - 1].trim() === '')) {
    kept.pop()
  }
  const clean = kept.join('\n').trim()
  return clean || String(text).trim()
}

// Fetch new messages from any IMAP folder (Inbox / Sent / Trash / Drafts).
// Provider-independent — the folder is resolved via SPECIAL-USE + heuristic
// (see /lib/imap-actions.js).
async function fetchFromFolder({ folderPath, sinceUid = 0, limit = 100 }) {
  const host = process.env.IMAP_HOST
  const port = Number(process.env.IMAP_PORT || 993)
  const secure = String(process.env.IMAP_SECURE || 'true').toLowerCase() !== 'false'
  const user = process.env.IMAP_USER
  const pass = process.env.IMAP_PASS
  if (!host || !user || !pass) return { ok: false, error: 'IMAP not configured' }
  const client = new ImapFlow({ host, port, secure, auth: { user, pass }, logger: false, socketTimeout: 20_000 })
  try { await client.connect() } catch (e) { return { ok: false, error: `IMAP connect failed: ${e?.message || e}` } }

  const results = []
  let latestUid = sinceUid

  try {
    const lock = await client.getMailboxLock(folderPath)
    try {
      const mailbox = client.mailbox
      const range = sinceUid > 0 ? `${sinceUid + 1}:*` : `${Math.max(1, (mailbox.exists || 0) - limit + 1)}:*`
      if (!mailbox.exists) return { ok: true, emails: [], latestUid }
      for await (const msg of client.fetch(range, { uid: true, source: true, envelope: true, internalDate: true, flags: true }, { uid: true })) {
        if (!msg?.source) continue
        if (msg.uid <= sinceUid) continue
        let parsed
        try { parsed = await simpleParser(msg.source) } catch { parsed = null }
        if (!parsed) continue
        const fromAddr = parsed.from?.value?.[0]?.address?.toLowerCase() || null
        const toAddrs = (parsed.to?.value || []).map(a => a.address?.toLowerCase()).filter(Boolean)
        const subject = parsed.subject || '(no subject)'
        const textBody = parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]+>/g, ' ').trim() : '')
        const cleanBody = stripQuotedReply(textBody)
        const attachments = (parsed.attachments || []).map(a => ({
          filename: a.filename || 'attachment',
          mime: a.contentType || 'application/octet-stream',
          bytes: a.size || 0,
          contentId: a.cid || null,
        }))
        const flags = Array.from(msg.flags || [])
        const seen = flags.includes('\\Seen')
        results.push({
          uid: msg.uid,
          messageId: parsed.messageId || null,
          inReplyTo: parsed.inReplyTo || null,
          references: parsed.references || null,
          from: fromAddr,
          fromName: parsed.from?.value?.[0]?.name || null,
          to: toAddrs,
          toName: parsed.to?.value?.[0]?.name || null,
          subject,
          text: cleanBody,
          rawText: textBody,
          html: parsed.html || null,
          attachments,
          date: parsed.date || msg.internalDate || new Date(),
          flags,
          seen,
        })
        latestUid = Math.max(latestUid, msg.uid)
      }
    } finally {
      lock.release()
    }
  } catch (e) {
    return { ok: false, error: `IMAP fetch failed: ${e?.message || e}`, latestUid }
  } finally {
    try { await client.logout() } catch { /* ignore */ }
  }
  return { ok: true, emails: results, latestUid }
}

/**
 * Legacy shim: fetch new inbox emails (kept so existing callers keep working).
 */
export async function fetchNewInboxEmails({ sinceUid = 0, limit = 50 } = {}) {
  const folders = await resolveFolders()
  const inbox = folders?.inbox || 'INBOX'
  const own = String(process.env.IMAP_USER || '').toLowerCase()
  const res = await fetchFromFolder({ folderPath: inbox, sinceUid, limit })
  if (!res.ok) return res
  // Filter out messages we sent (they'd be duplicates of the Sent-folder sync)
  const filtered = res.emails.filter(e => e.from && e.from !== own)
  return { ok: true, emails: filtered, latestUid: res.latestUid }
}

/**
 * Fetch new sent messages from the Hostinger Sent folder.
 * Direction: outbound.  From = ashley@nomadzgear.com.  threadEmail = the recipient.
 */
export async function fetchNewSentEmails({ sinceUid = 0, limit = 100 } = {}) {
  const folders = await resolveFolders()
  const sent = folders?.sent
  if (!sent) return { ok: false, error: 'sent_folder_not_found' }
  return fetchFromFolder({ folderPath: sent, sinceUid, limit })
}

/**
 * Fetch trash messages so admin can view/restore them.
 */
export async function fetchTrashEmails({ sinceUid = 0, limit = 100 } = {}) {
  const folders = await resolveFolders()
  const trash = folders?.trash
  if (!trash) return { ok: false, error: 'trash_folder_not_found' }
  return fetchFromFolder({ folderPath: trash, sinceUid, limit })
}
