// Hostinger IMAP action helpers — DELETE / MOVE / SEARCH / APPEND / SYNC.
// Keeps Hostinger as the single source of truth: every UI action here is
// mirrored to the real IMAP mailbox so anything the admin does inside the
// Nomadz Gear inbox also affects the real Hostinger mailbox (and vice versa).
//
// All connections here are short-lived to keep memory low. If a specific
// long-running operation is added later, convert to a persistent client.
import { ImapFlow } from 'imapflow'

// Cache of resolved mailbox paths (Hostinger uses `INBOX.Sent`, `INBOX.Drafts`,
// `INBOX.Trash` on some servers). We look them up once per process.
let __cachedFolders = null

function makeClient() {
  const host = process.env.IMAP_HOST
  const port = Number(process.env.IMAP_PORT || 993)
  const secure = String(process.env.IMAP_SECURE || 'true').toLowerCase() !== 'false'
  const user = process.env.IMAP_USER
  const pass = process.env.IMAP_PASS
  if (!host || !user || !pass) return null
  return new ImapFlow({
    host, port, secure,
    auth: { user, pass },
    logger: false,
    socketTimeout: 20_000,
  })
}

// Return resolved server-side folder paths, keyed by well-known name.
// Uses IMAP SPECIAL-USE + heuristics (case-insensitive match).
export async function resolveFolders() {
  if (__cachedFolders) return __cachedFolders
  const client = makeClient()
  if (!client) return null
  try {
    await client.connect()
    const list = await client.list({ subscribed: false, statusQuery: false })
    const byUse = {}
    const byName = {}
    for (const f of list) {
      if (f.specialUse) byUse[f.specialUse.replace('\\', '').toLowerCase()] = f.path
      byName[f.name.toLowerCase()] = f.path
      byName[f.path.toLowerCase()] = f.path
    }
    const pick = (specialUse, ...names) => {
      if (byUse[specialUse]) return byUse[specialUse]
      for (const n of names) {
        if (byName[n.toLowerCase()]) return byName[n.toLowerCase()]
        // Try INBOX.Xxx pattern that Hostinger commonly uses
        if (byName[`inbox.${n.toLowerCase()}`]) return byName[`inbox.${n.toLowerCase()}`]
      }
      return null
    }
    __cachedFolders = {
      inbox:  pick('inbox',  'INBOX') || 'INBOX',
      sent:   pick('sent',   'Sent', 'Sent Mail', 'Sent Items'),
      drafts: pick('drafts', 'Drafts'),
      trash:  pick('trash',  'Trash', 'Deleted Items', 'Deleted Messages'),
      spam:   pick('junk',   'Spam', 'Junk'),
      archive:pick('archive','Archive'),
    }
    return __cachedFolders
  } catch (e) {
    return null
  } finally {
    try { await client.logout() } catch { /* ignore */ }
  }
}

// APPEND a raw message into a folder — used to make sure every email sent from
// Nomadz Gear also appears inside Hostinger's real Sent folder (SMTP alone
// does NOT do this — servers don't self-append). Provider-independent.
export async function appendToFolder({ folder, rawRfc822, flags = ['\\Seen'] }) {
  const client = makeClient()
  if (!client) return { ok: false, error: 'IMAP not configured' }
  try {
    await client.connect()
    const target = folder || 'INBOX'
    // ImapFlow expects a Buffer or string for RFC 5322 message source.
    const info = await client.append(target, rawRfc822, flags, new Date())
    return { ok: true, uid: info?.uid || null, folder: target }
  } catch (e) {
    return { ok: false, error: String(e?.message || e).slice(0, 200) }
  } finally {
    try { await client.logout() } catch { /* ignore */ }
  }
}

// Move a message identified by IMAP UID (in a given source folder) into another folder.
export async function moveMessage({ fromFolder, uid, toFolder }) {
  if (!uid) return { ok: false, error: 'uid_required' }
  const client = makeClient()
  if (!client) return { ok: false, error: 'IMAP not configured' }
  try {
    await client.connect()
    const lock = await client.getMailboxLock(fromFolder || 'INBOX')
    try {
      const res = await client.messageMove(uid, toFolder, { uid: true })
      return { ok: true, moved: res?.uidMap?.size || 1, toFolder }
    } finally {
      lock.release()
    }
  } catch (e) {
    return { ok: false, error: String(e?.message || e).slice(0, 200) }
  } finally {
    try { await client.logout() } catch { /* ignore */ }
  }
}

// Flag a message as seen / unseen / flagged / unflagged / deleted.
export async function setFlags({ folder, uid, add = [], remove = [] }) {
  if (!uid) return { ok: false, error: 'uid_required' }
  const client = makeClient()
  if (!client) return { ok: false, error: 'IMAP not configured' }
  try {
    await client.connect()
    const lock = await client.getMailboxLock(folder || 'INBOX')
    try {
      if (add.length)    await client.messageFlagsAdd(uid, add, { uid: true })
      if (remove.length) await client.messageFlagsRemove(uid, remove, { uid: true })
      return { ok: true }
    } finally {
      lock.release()
    }
  } catch (e) {
    return { ok: false, error: String(e?.message || e).slice(0, 200) }
  } finally {
    try { await client.logout() } catch { /* ignore */ }
  }
}
