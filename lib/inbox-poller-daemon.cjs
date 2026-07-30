/**
 * CommonJS inbox poller — loaded via eval('require') inside instrumentation.js
 * so webpack never sees it. This lets us pull in Node-only packages (imapflow,
 * mailparser, mongodb) that reference built-ins like `stream`, without a bundler
 * ever inspecting them.
 */
'use strict'

const { MongoClient } = require('mongodb')
const { ImapFlow } = require('imapflow')
const { simpleParser } = require('mailparser')
const crypto = require('crypto')

const INTERVAL_MS = 2 * 60 * 1000
let started = false
let mongoClient = null
let db = null
let timer = null
let inFlight = false

function uuid() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function stripQuotedReply(text = '') {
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
  while (kept.length && (kept[kept.length - 1].trim().startsWith('>') || kept[kept.length - 1].trim() === '')) kept.pop()
  return kept.join('\n').trim() || String(text).trim()
}

async function ensureDb() {
  if (db) return db
  const url = process.env.MONGO_URL
  if (!url) throw new Error('MONGO_URL not configured')
  mongoClient = new MongoClient(url, { maxPoolSize: 5 })
  await mongoClient.connect()
  db = mongoClient.db(process.env.DB_NAME || 'nomadz_gear')
  return db
}

async function fetchNewInboxEmails({ sinceUid = 0, limit = 100 } = {}) {
  const host = process.env.IMAP_HOST
  const port = Number(process.env.IMAP_PORT || 993)
  const secure = String(process.env.IMAP_SECURE || 'true').toLowerCase() !== 'false'
  const user = process.env.IMAP_USER
  const pass = process.env.IMAP_PASS
  if (!host || !user || !pass) return { ok: false, error: 'IMAP not configured' }
  const client = new ImapFlow({ host, port, secure, auth: { user, pass }, logger: false, socketTimeout: 20000 })
  try { await client.connect() } catch (e) { return { ok: false, error: `IMAP connect failed: ${e && e.message || e}` } }
  const results = []
  let latestUid = sinceUid
  try {
    const lock = await client.getMailboxLock('INBOX')
    try {
      const mailbox = client.mailbox
      const range = sinceUid > 0 ? `${sinceUid + 1}:*` : `${Math.max(1, (mailbox.exists || 0) - limit + 1)}:*`
      for await (const msg of client.fetch(range, { uid: true, source: true, envelope: true, internalDate: true }, { uid: true })) {
        if (!msg || !msg.source || msg.uid <= sinceUid) continue
        let parsed
        try { parsed = await simpleParser(msg.source) } catch { parsed = null }
        if (!parsed) continue
        const fromAddr = parsed.from && parsed.from.value && parsed.from.value[0] && parsed.from.value[0].address ? parsed.from.value[0].address.toLowerCase() : null
        if (!fromAddr) continue
        if (fromAddr === String(user).toLowerCase()) { latestUid = Math.max(latestUid, msg.uid); continue }
        const textBody = parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]+>/g, ' ').trim() : '')
        results.push({
          uid: msg.uid,
          messageId: parsed.messageId || null,
          inReplyTo: parsed.inReplyTo || null,
          references: parsed.references || null,
          from: fromAddr,
          fromName: parsed.from && parsed.from.value && parsed.from.value[0] && parsed.from.value[0].name || null,
          to: (parsed.to && parsed.to.value || []).map(a => a.address).filter(Boolean),
          subject: parsed.subject || '(no subject)',
          text: stripQuotedReply(textBody),
          rawText: textBody,
          html: parsed.html || null,
          attachments: (parsed.attachments || []).map(a => ({ filename: a.filename || 'attachment', mime: a.contentType || 'application/octet-stream', bytes: a.size || 0 })),
          date: parsed.date || msg.internalDate || new Date(),
        })
        latestUid = Math.max(latestUid, msg.uid)
      }
    } finally { lock.release() }
  } catch (e) {
    return { ok: false, error: `IMAP fetch failed: ${e && e.message || e}`, latestUid }
  } finally {
    try { await client.logout() } catch { /* ignore */ }
  }
  return { ok: true, emails: results, latestUid }
}

async function tickOnce() {
  if (inFlight) return
  inFlight = true
  try {
    if (!process.env.IMAP_HOST || !process.env.IMAP_USER || !process.env.IMAP_PASS) return
    const database = await ensureDb()
    const cursorDoc = await database.collection('kv').findOne({ key: 'imap_inbox_cursor' })
    const sinceUid = cursorDoc && cursorDoc.value && cursorDoc.value.uid || 0
    const res = await fetchNewInboxEmails({ sinceUid, limit: 100 })
    if (!res.ok) { console.warn('[inbox-poller] fetch failed:', res.error); return }
    let imported = 0, skipped = 0
    for (const em of res.emails) {
      if (em.messageId) {
        const dup = await database.collection('email_messages').findOne({ 'imap.messageId': em.messageId })
        if (dup) { skipped++; continue }
      }
      await database.collection('email_messages').insertOne({
        id: uuid(),
        threadEmail: em.from,
        direction: 'inbound',
        subject: em.subject,
        body: em.text || '',
        rawBody: em.rawText || '',
        html: em.html || null,
        attachments: em.attachments || [],
        sentAt: new Date(em.date).toISOString(),
        by: 'customer',
        channel: 'email',
        source: 'imap_hostinger',
        read: false,
        imap: { uid: em.uid, messageId: em.messageId, inReplyTo: em.inReplyTo, references: em.references, fromName: em.fromName, to: em.to },
      })
      imported++
    }
    if (res.latestUid && res.latestUid > sinceUid) {
      await database.collection('kv').updateOne(
        { key: 'imap_inbox_cursor' },
        { $set: { key: 'imap_inbox_cursor', value: { uid: res.latestUid, at: new Date().toISOString(), source: 'daemon' } } },
        { upsert: true }
      )
    }
    if (imported > 0) console.log(`[inbox-poller] imported ${imported} new email(s) · skipped ${skipped}`)
  } catch (e) {
    console.warn('[inbox-poller] tick error:', e && e.message || e)
  } finally { inFlight = false }
}

function startInboxPoller() {
  if (started) return
  started = true
  setTimeout(() => { tickOnce() }, 15000)
  timer = setInterval(tickOnce, INTERVAL_MS)
  console.log(`[inbox-poller] started · polling every ${INTERVAL_MS / 60000}min`)
}

function stopInboxPoller() {
  if (timer) { clearInterval(timer); timer = null }
  started = false
}

module.exports = { startInboxPoller, stopInboxPoller }
