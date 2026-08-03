// Nodemailer wrapper for outbound SMTP (Hostinger corporate email)
// Do NOT expose SMTP credentials to the client. This is a server-only module.
import nodemailer from 'nodemailer'
import { MongoClient } from 'mongodb'
import { classifyRecipient, emailDeliveryMode, sanitizeSmtpError } from './email-guard'
import { appendToFolder, resolveFolders } from './imap-actions'

// Lightweight lazy-cached mongo connection reused by the delivery log.
let __mongoClient = null
async function getDb() {
  if (!__mongoClient) __mongoClient = await MongoClient.connect(process.env.MONGO_URL || 'mongodb://localhost:27017')
  return __mongoClient.db(process.env.DB_NAME || 'nomadz_gear')
}

// Append an operational-metadata-only record to email_delivery_log. Never
// stores passwords, never stores full email bodies. Best-effort — a failing
// log write must not block an outbound send.
async function logDelivery(entry) {
  try {
    const db = await getDb()
    await db.collection('email_delivery_log').insertOne({
      _id: undefined, ...entry,
      createdAt: new Date().toISOString(),
    })
  } catch { /* swallow */ }
}

let transporter = null
let lastVerifyError = null

function getTransporter() {
  if (transporter) return transporter
  const host = process.env.SMTP_HOST
  const port = Number(process.env.SMTP_PORT || 465)
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS
  if (!host || !user || !pass) return null
  const opts = {
    host,
    port,
    secure: String(process.env.SMTP_SECURE || 'true') === 'true' || port === 465,
    auth: { user, pass },
    // Nodemailer connection pooling — one TCP connection reused for many sends,
    // improves reliability with Hostinger which throttles rapid new connections.
    pool: true,
    maxConnections: 3,
    maxMessages: 100,
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 25_000,
    // TLS — allow Hostinger's chain; enforce a modern floor.
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    // Log per-message SMTP response fully into `info.response` (default already
    // does this in nodemailer, we just make sure it's not silently dropped).
    logger: false,
    debug: false,
  }
  // Optional DKIM signing — improves inbox placement with Gmail/Yahoo/Outlook.
  // Configure via env: DKIM_DOMAIN, DKIM_SELECTOR, DKIM_PRIVATE_KEY (PEM string).
  const dkimDomain = process.env.DKIM_DOMAIN || process.env.SMTP_DKIM_DOMAIN
  const dkimSelector = process.env.DKIM_SELECTOR || process.env.SMTP_DKIM_SELECTOR
  const dkimKey = process.env.DKIM_PRIVATE_KEY || process.env.SMTP_DKIM_PRIVATE_KEY
  if (dkimDomain && dkimSelector && dkimKey) {
    opts.dkim = {
      domainName: dkimDomain,
      keySelector: dkimSelector,
      // Support both raw PEM in env and PEM with \n literals.
      privateKey: String(dkimKey).replace(/\\n/g, '\n'),
    }
  }
  transporter = nodemailer.createTransport(opts)
  return transporter
}

// Provider-independent classification of nodemailer errors into transient vs
// permanent. Used to decide whether to retry a message once.
export function classifySmtpError(err) {
  if (!err) return { permanent: false, code: null, reason: 'unknown' }
  const raw = String(err?.message || err)
  const code = err?.responseCode || Number((raw.match(/\b([245]\d{2})\b/) || [])[1]) || null
  // Nodemailer sets .code = 'ETIMEDOUT', 'ECONNECTION', 'EAUTH', 'EENVELOPE', ...
  const nodeCode = err?.code || null
  // Permanent: 5xx SMTP or auth failure
  if (code && code >= 500 && code < 600) return { permanent: true, code, nodeCode, reason: 'smtp_5xx' }
  if (nodeCode === 'EAUTH')  return { permanent: true, code, nodeCode, reason: 'auth_failed' }
  if (nodeCode === 'EENVELOPE') return { permanent: true, code, nodeCode, reason: 'envelope_rejected' }
  // Transient: 4xx SMTP, network, greylist, throttle
  if (code && code >= 400 && code < 500) return { permanent: false, code, nodeCode, reason: 'smtp_4xx' }
  if (nodeCode && ['ETIMEDOUT','ECONNECTION','ECONNREFUSED','ESOCKET','EDNS'].includes(nodeCode)) {
    return { permanent: false, code, nodeCode, reason: 'network' }
  }
  return { permanent: false, code, nodeCode, reason: 'unknown' }
}

// Called during first send to verify SMTP creds (async, non-blocking cache)
async function verifyOnce() {
  const t = getTransporter()
  if (!t) return { ok: false, error: 'SMTP not configured' }
  try {
    await t.verify()
    lastVerifyError = null
    return { ok: true }
  } catch (e) {
    lastVerifyError = e?.message || String(e)
    return { ok: false, error: lastVerifyError }
  }
}

/**
 * Build the Nomadz Gear HTML signature — text only, no photo.
 */
export function nomadzSignature() {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const fromEmail = process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || ''
  const websiteDisplay = 'nomadzgear.com'
  const websiteHref = 'https://nomadzgear.com'
  const phone = '573-944-4279'
  const ig = 'https://instagram.com/stlmadeco'
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;border-top:1px solid #e6e6e6;padding-top:16px;font-family:'Inter','Helvetica Neue',Arial,sans-serif;">
    <tr>
      <td style="vertical-align:top;line-height:1.55;">
        <div style="font-size:22px;font-weight:800;letter-spacing:0.08em;color:#7A1028;">NZ</div>
        <div style="font-size:15px;font-weight:700;color:#0a0a0a;margin-top:4px;">Ashley · ${brand}</div>
        <div style="font-size:12px;color:#666;margin-top:2px;">Founder · Custom Apparel &amp; DTF Printing · St. Louis, MO</div>
        <div style="font-size:12px;color:#333;margin-top:10px;">
          <a href="tel:${phone.replace(/-/g,'')}" style="color:#7A1028;text-decoration:none;font-weight:600;">${phone}</a>
          &nbsp;·&nbsp;
          <a href="mailto:${fromEmail}" style="color:#7A1028;text-decoration:none;">${fromEmail}</a>
        </div>
        <div style="font-size:12px;color:#555;margin-top:4px;">
          <a href="${websiteHref}" style="color:#7A1028;text-decoration:none;">${websiteDisplay}</a>
          &nbsp;·&nbsp;
          <a href="${ig}" style="color:#7A1028;text-decoration:none;">@stlmadeco</a>
        </div>
        <div style="font-size:11px;color:#999;margin-top:10px;letter-spacing:0.04em;">Design · Print · Ship. Premium quality, 5–7 day turnaround.</div>
      </td>
    </tr>
  </table>`
}

/**
 * Wrap an HTML body with a premium dark-themed frame + Nomadz signature.
 */
export function wrapHtmlEmail({ subject, bodyHtml, previewText = '' }) {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width,initial-scale=1"/>
    <title>${escapeHtml(subject || brand)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f5f5f7;font-family:'Inter','Helvetica Neue',Arial,sans-serif;color:#0a0a0a;">
    ${previewText ? `<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(previewText)}</div>` : ''}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f5f7;padding:24px 12px;">
      <tr><td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 4px 32px rgba(0,0,0,0.06);">
          <tr>
            <td style="background:linear-gradient(135deg,#0a0a0a,#171717);padding:22px 28px;">
              <table role="presentation" width="100%"><tr>
                <td style="vertical-align:middle;">
                  <div style="font-size:11px;letter-spacing:0.24em;text-transform:uppercase;color:#A52443;font-weight:600;">${escapeHtml(brand)}</div>
                  <div style="font-size:18px;color:#ffffff;font-weight:600;margin-top:4px;">${escapeHtml(subject || 'A message from Nomadz Gear')}</div>
                </td>
                <td align="right" style="vertical-align:middle;">
                  <div style="width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#7A1028,#A52443);display:inline-block;text-align:center;line-height:40px;color:#0a0a0a;font-weight:800;font-size:16px;">NZ</div>
                </td>
              </tr></table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;font-size:15px;line-height:1.6;color:#1a1a1a;">
              ${bodyHtml}
              ${nomadzSignature()}
            </td>
          </tr>
          <tr>
            <td style="background:#fafafa;padding:14px 28px;font-size:11px;color:#999;text-align:center;">
              You received this because you contacted ${escapeHtml(brand)}. Reply to this email to reach us directly.
            </td>
          </tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`
}

export function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Convert plain text with paragraphs/urls to safe HTML (single simple pass).
 */
export function textToHtml(text) {
  const esc = escapeHtml(text || '')
  const linked = esc.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#7A1028;">$1</a>')
  return linked
    .split(/\n{2,}/)
    .map(p => `<p style="margin:0 0 12px 0;">${p.replace(/\n/g, '<br/>')}</p>`)
    .join('')
}

/**
 * Send an email via SMTP.
 * Returns { ok, messageId?, providerResponse?, accepted?, rejected?, error?, code? }
 * Provider-independent: works for Gmail, Yahoo, Outlook, iCloud, AOL, Proton, custom domains.
 * Auto-retries once on transient failures (4xx / network).
 */
export async function sendEmail({ to, subject, html, text, replyTo, inReplyTo, references, headers, meta = {}, listUnsubscribe, retryAttempt = 0 }) {
  const t = getTransporter()
  const emailType = meta.emailType || 'transactional'
  const orderCode = meta.orderCode || null
  const orderId   = meta.orderId   || null

  // ── PHASE 9 · Recipient guard.  Never let placeholder recipients hit Hostinger.
  const classification = classifyRecipient(to)
  if (!classification.allowed) {
    await logDelivery({
      status: 'skipped', reason: classification.reason,
      emailType, orderCode, orderId, subject: subject || null,
      recipient: classification.normalized, blockedDomain: classification.domain || null,
    })
    // Return a soft-success so callers don't crash — but the caller can check
    // .skipped to know it wasn't delivered.
    return { ok: false, skipped: true, reason: classification.reason, recipient: classification.normalized }
  }
  const recipient = classification.normalized

  // ── PHASE 9 · Delivery mode gate.  Preview environments can be shut off entirely.
  const mode = emailDeliveryMode()
  if (mode !== 'live') {
    await logDelivery({ status: 'skipped', reason: `mode_${mode}`, emailType, orderCode, orderId, subject: subject || null, recipient })
    return { ok: false, skipped: true, reason: `mode_${mode}`, recipient }
  }

  if (!t) {
    await logDelivery({ status: 'failed', reason: 'smtp_not_configured', emailType, orderCode, orderId, subject: subject || null, recipient })
    return { ok: false, error: 'SMTP not configured (missing SMTP_HOST/USER/PASS)' }
  }
  const fromEmail = process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER
  const fromName = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const domain = String(fromEmail).split('@')[1] || 'nomadzgear.com'
  const localId = `${Date.now()}.${Math.random().toString(36).slice(2, 10)}`
  const messageId = `<${localId}@${domain}>`
  const finalHeaders = { ...(headers || {}) }
  if (inReplyTo)  finalHeaders['In-Reply-To'] = inReplyTo.startsWith('<') ? inReplyTo : `<${inReplyTo}>`
  if (references) {
    const refs = Array.isArray(references) ? references : String(references).split(/\s+/)
    finalHeaders['References'] = refs.map(r => r.startsWith('<') ? r : `<${r}>`).join(' ')
  }
  // ── Provider-independent inbox-placement headers.
  // List-Unsubscribe: helps all major providers (Gmail, Yahoo, Outlook, iCloud)
  // treat the mail correctly and reduces the spam risk. `mailto:` form is universal.
  if (listUnsubscribe !== null) {
    const unsubUrl = listUnsubscribe || `${(process.env.NEXT_PUBLIC_BASE_URL || `https://${domain}`).replace(/\/$/, '')}/unsubscribe?email=${encodeURIComponent(recipient)}`
    if (emailType !== 'admin_manual' && emailType !== 'reply') {
      finalHeaders['List-Unsubscribe'] = `<mailto:${fromEmail}?subject=unsubscribe>, <${unsubUrl}>`
      finalHeaders['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
    }
  }
  // Auto-Submitted for transactional emails so mailbox providers don't classify
  // them as manual conversation.
  if (emailType && emailType !== 'admin_manual' && emailType !== 'reply' && emailType !== 'forward') {
    finalHeaders['Auto-Submitted'] = 'auto-generated'
  }
  // Consistent branding header identifiers (helps deliverability audits).
  finalHeaders['X-Mailer'] = 'Nomadz Gear Mail'
  finalHeaders['X-Entity-Ref-ID'] = orderCode || orderId || localId

  const attemptStart = Date.now()
  try {
    const info = await t.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: recipient,
      subject: subject || `A message from ${fromName}`,
      html,
      text: text || (html ? html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() : ''),
      replyTo: replyTo || fromEmail,
      messageId,
      envelope: { from: fromEmail, to: recipient },   // Align SMTP MAIL FROM with From header
      headers: Object.keys(finalHeaders).length ? finalHeaders : undefined,
    })
    // Capture EVERYTHING the SMTP server told us so operators can audit.
    // `info.response` = final SMTP status text (e.g. "250 2.0.0 OK")
    // `info.accepted` / `info.rejected` = per-recipient outcome
    // `info.envelope` / `info.messageId` = what actually left the box.
    const providerResponse = info?.response || null
    const accepted = Array.isArray(info?.accepted) ? info.accepted : (info?.accepted ? [info.accepted] : [])
    const rejected = Array.isArray(info?.rejected) ? info.rejected : (info?.rejected ? [info.rejected] : [])
    const rejectedErrors = Array.isArray(info?.rejectedErrors) ? info.rejectedErrors.map(e => sanitizeSmtpError(e)) : []
    const durationMs = Date.now() - attemptStart
    // If SMTP accepted but a per-recipient rejection came back, treat as failed.
    if (rejected.length > 0 || accepted.length === 0) {
      await logDelivery({
        status: 'failed', reason: 'smtp_per_recipient_rejected', emailType, orderCode, orderId,
        subject: subject || null, recipient, providerMessageId: info?.messageId || messageId,
        providerResponse, accepted, rejected, rejectedErrors, durationMs, retryAttempt,
      })
      return { ok: false, error: `Recipient ${rejected.join(', ') || recipient} rejected by ${domain} SMTP: ${providerResponse || 'no response'}`, providerResponse, rejected, accepted }
    }
    await logDelivery({
      status: 'sent', emailType, orderCode, orderId,
      subject: subject || null, recipient,
      providerMessageId: info?.messageId || messageId,
      providerResponse, accepted, rejected, durationMs, retryAttempt,
      // Track From / envelope for deliverability audits
      envelopeFrom: fromEmail, headerFrom: `${fromName} <${fromEmail}>`,
      dkimSigned: !!(process.env.DKIM_DOMAIN || process.env.SMTP_DKIM_DOMAIN),
    })
    // ── Hostinger IMAP: append sent message to the real Sent folder so that
    //    Nomadz Gear stays 1:1 with the Hostinger mailbox. Fire-and-forget:
    //    a failing APPEND must not break the customer-facing send.
    ;(async () => {
      try {
        const folders = await resolveFolders()
        const sentFolder = folders?.sent
        if (!sentFolder) return
        const streamTransport = nodemailer.createTransport({ streamTransport: true, buffer: true })
        const compiled = await streamTransport.sendMail({
          from: `"${fromName}" <${fromEmail}>`,
          to: recipient,
          subject: subject || `A message from ${fromName}`,
          html, text: text || undefined,
          replyTo: replyTo || fromEmail,
          messageId, headers: Object.keys(finalHeaders).length ? finalHeaders : undefined,
          date: new Date(),
        })
        const raw = compiled?.message
        if (raw) await appendToFolder({ folder: sentFolder, rawRfc822: raw, flags: ['\\Seen'] })
      } catch (e) { /* IMAP append is best-effort */ }
    })()
    return { ok: true, messageId: info?.messageId || messageId, providerResponse, accepted }
  } catch (e) {
    const s = sanitizeSmtpError(e)
    const cls = classifySmtpError(e)
    const durationMs = Date.now() - attemptStart
    // Retry once for transient errors (4xx or network).
    if (!cls.permanent && retryAttempt === 0) {
      await logDelivery({
        status: 'retry', reason: cls.reason, emailType, orderCode, orderId,
        subject: subject || null, recipient,
        errorCode: s?.code || cls.code || null, errorMessage: s?.message || null,
        nodeErrorCode: cls.nodeCode || null, durationMs, retryAttempt,
      })
      await new Promise(r => setTimeout(r, 1500))
      return sendEmail({ to, subject, html, text, replyTo, inReplyTo, references, headers, meta, listUnsubscribe, retryAttempt: 1 })
    }
    await logDelivery({
      status: 'failed', reason: cls.reason, emailType, orderCode, orderId,
      subject: subject || null, recipient,
      errorCode: s?.code || cls.code || null, errorMessage: s?.message || null,
      nodeErrorCode: cls.nodeCode || null, permanent: cls.permanent, durationMs, retryAttempt,
    })
    return { ok: false, error: e?.message || String(e), code: s?.code || cls.code || null, permanent: cls.permanent, reason: cls.reason }
  }
}

/**
 * Send a customer-facing reply email that includes the original customer message for context.
 */
export async function sendCustomerReply({ to, customerName, replyText, originalMessage, orderCode, subject: subjectOverride, inReplyTo, references }) {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const defaultSubject = orderCode ? `Re: your Nomadz Gear inquiry (${orderCode})` : `Re: your Nomadz Gear inquiry`
  // Prefer an explicit subject override (e.g. "Re: <original customer subject>") so the
  // outbound message threads correctly inside the customer's mail client.
  const subject = subjectOverride || defaultSubject
  const greeting = customerName ? `Hi ${escapeHtml(customerName.split(' ')[0])},` : 'Hi there,'
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">${greeting}</p>
    ${textToHtml(replyText)}
    ${originalMessage ? `
      <div style="margin-top:22px;padding:14px 16px;border-left:3px solid #A52443;background:#fff7f0;border-radius:0 8px 8px 0;">
        <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#7A1028;font-weight:600;margin-bottom:6px;">Your original message</div>
        <div style="font-size:14px;color:#4a4a4a;white-space:pre-wrap;">${escapeHtml(originalMessage)}</div>
      </div>` : ''}
    <p style="margin:20px 0 0 0;color:#555;font-size:13px;">Just reply to this email to keep the conversation going.</p>
  `
  const html = wrapHtmlEmail({ subject, bodyHtml, previewText: replyText.slice(0, 120) })
  // Forward RFC threading headers so Gmail/Outlook/Apple Mail keep this reply in the same conversation.
  return sendEmail({ to, subject, html, inReplyTo, references })
}

/**
 * Send a welcome email with a personalised 10% off promo code.
 */
export async function sendWelcomeEmail({ to, customerName, couponCode = 'WELCOME10' }) {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const subject = `Welcome to ${brand} — here’s 10% off your first order 🎉`
  const site = (process.env.NEXT_PUBLIC_BASE_URL || 'https://nomadzgear.com').replace(/\/$/, '')
  const firstName = customerName ? customerName.split(' ')[0] : 'friend'
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:16px;">Hey ${escapeHtml(firstName)}, welcome to the crew. 🧡</p>
    <p style="margin:0 0 14px 0;">Thanks for signing up at <b>Nomadz Gear</b>. We’re a St. Louis studio building premium custom apparel — t-shirts, canvas tote bags and canvas wallets — with cinematic-quality DTF printing.</p>
    <p style="margin:0 0 8px 0;font-weight:600;">Your welcome gift:</p>
    <div style="margin:6px 0 18px 0;padding:22px;border-radius:14px;background:linear-gradient(135deg,#7A1028,#A52443);text-align:center;">
      <div style="font-size:10px;letter-spacing:0.28em;text-transform:uppercase;color:rgba(0,0,0,0.65);font-weight:700;">10% off · your first order</div>
      <div style="font-size:32px;font-weight:800;color:#0a0a0a;letter-spacing:0.08em;margin-top:6px;">${escapeHtml(couponCode)}</div>
      <div style="font-size:11px;color:rgba(0,0,0,0.6);margin-top:6px;">Apply this at checkout · one-time use</div>
    </div>
    <p style="margin:0 0 14px 0;">Ready to design?</p>
    <p style="margin:0 0 22px 0;"><a href="${site}/studio" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#0a0a0a;color:#A52443;text-decoration:none;font-weight:600;">Open the Designer Studio →</a></p>
    <p style="margin:0;color:#666;font-size:13px;">If you ever have questions, just reply to this email — we personally read every one.</p>
  `
  const html = wrapHtmlEmail({ subject, bodyHtml, previewText: `Welcome to ${brand}! Use ${couponCode} for 10% off.` })
  return sendEmail({ to, subject, html })
}

/**
 * Send a password reset email with a unique link.
 */
export async function sendPasswordResetEmail({ to, customerName, resetLink }) {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const subject = `Reset your ${brand} password`
  const firstName = customerName ? customerName.split(' ')[0] : 'there'
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi ${escapeHtml(firstName)},</p>
    <p style="margin:0 0 14px 0;">We received a request to reset the password for your Nomadz Gear account.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px 0;"><tr><td style="border-radius:999px;background-color:#7A1028;">
      <a href="${escapeHtml(resetLink)}" target="_blank" rel="noopener" style="display:inline-block;padding:14px 28px;border-radius:999px;background-color:#7A1028;color:#0a0a0a;text-decoration:none;font-weight:700;font-family:'Inter','Helvetica Neue',Arial,sans-serif;">Reset my password →</a>
    </td></tr></table>
    <p style="margin:0 0 14px 0;color:#555;font-size:13px;">If the button doesn’t open, copy and paste this link into your browser:</p>
    <p style="margin:0 0 14px 0;word-break:break-all;"><a href="${escapeHtml(resetLink)}" target="_blank" rel="noopener" style="color:#7A1028;text-decoration:underline;font-size:13px;">${escapeHtml(resetLink)}</a></p>
    <p style="margin:0;color:#666;font-size:13px;">This link expires in <b>1 hour</b>. If you didn’t request this, you can safely ignore this email — your password won’t change.</p>
  `
  const html = wrapHtmlEmail({ subject, bodyHtml, previewText: 'Reset your Nomadz Gear password. Link expires in 1 hour.' })
  return sendEmail({ to, subject, html })
}

/**
 * Send a private coupon to a specific customer (Ashley's marketing tool).
 */
export async function sendPrivateCouponEmail({ to, customerName, couponCode, discountPct, description, adminNote }) {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const subject = `You’ve got a special ${Math.round(discountPct*100)}% off code from ${brand} 🎁`
  const firstName = customerName ? customerName.split(' ')[0] : 'there'
  const site = (process.env.NEXT_PUBLIC_BASE_URL || 'https://nomadzgear.com').replace(/\/$/, '')
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:16px;">Hey ${escapeHtml(firstName)}, 🧡</p>
    <p style="margin:0 0 14px 0;">${adminNote ? escapeHtml(adminNote) : `Here's a special discount just for you — thanks for supporting Nomadz Gear.`}</p>
    <div style="margin:6px 0 18px 0;padding:22px;border-radius:14px;background:linear-gradient(135deg,#7A1028,#A52443);text-align:center;">
      <div style="font-size:10px;letter-spacing:0.28em;text-transform:uppercase;color:rgba(0,0,0,0.65);font-weight:700;">${Math.round(discountPct*100)}% off · Personal code</div>
      <div style="font-size:32px;font-weight:800;color:#0a0a0a;letter-spacing:0.08em;margin-top:6px;">${escapeHtml(couponCode)}</div>
      <div style="font-size:11px;color:rgba(0,0,0,0.6);margin-top:6px;">${escapeHtml(description || 'Use it at checkout · one-time use')}</div>
    </div>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:999px;background-color:#0a0a0a;">
      <a href="${site}/studio" target="_blank" rel="noopener" style="display:inline-block;padding:12px 22px;border-radius:999px;background-color:#0a0a0a;color:#A52443;text-decoration:none;font-weight:600;font-family:'Inter','Helvetica Neue',Arial,sans-serif;">Open the Designer Studio →</a>
    </td></tr></table>
    <p style="margin:14px 0 0 0;color:#666;font-size:13px;">Reply to this email if you need anything.</p>
  `
  const html = wrapHtmlEmail({ subject, bodyHtml, previewText: `Your personal ${Math.round(discountPct*100)}% off code: ${couponCode}` })
  return sendEmail({ to, subject, html })
}

export async function smtpHealth() {
  return await verifyOnce()
}

/**
 * Send a branded order confirmation email using the shared wrapHtmlEmail template + Nomadz signature.
 * Handles both Design Studio and DTF Transfer Sheet orders.
 */
export async function sendOrderConfirmationEmail({ order, paidNow = false }) {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const site = (process.env.NEXT_PUBLIC_BASE_URL || 'https://nomadzgear.com').replace(/\/$/, '')
  const to = order?.contact?.email
  if (!to) return { ok: false, error: 'No customer email on order' }
  const firstName = order?.contact?.name ? order.contact.name.split(' ')[0] : 'there'
  const isStripe = (order.method || '').toLowerCase() === 'stripe'
  const paymentStatusLabel = paidNow
    ? 'Payment received ✓'
    : (isStripe ? 'Payment pending — complete via Stripe' : `${(order.method || 'manual').toUpperCase()} confirmation received · verifying…`)

  const currency = (n) => `$${(Number(n) || 0).toFixed(2)}`
  const items = Array.isArray(order.items) ? order.items : []
  const itemRows = items.map((it, i) => {
    // Prefer the studio front mockup URL for the row image; fall back to first uploaded customer file.
    const preview = it.studioFrontMockupUrl || it.studioBackMockupUrl || it.uploadedMockups?.[0]?.url || it.uploadedMockup?.url || null
    const fCount = (it.frontLayers || it.layers || []).length
    const bCount = (it.backLayers || []).length
    const totalDesigns = fCount + bCount
    const isTransfer = !!it.transferMode
    const details = isTransfer
      ? `${it.transferSize || ''} · Qty ${it.quantity || 1}`
      : `${it.colorName || ''}${it.size ? ` · ${it.size}` : ''} · Qty ${it.quantity || 1}${totalDesigns > 0 ? ` · ${totalDesigns} design${totalDesigns !== 1 ? 's' : ''}${bCount > 0 ? ` (${fCount} front · ${bCount} back)` : ''}` : ''}`
    return `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #f0f0f0;vertical-align:top;width:70px;">
          ${preview ? `<img src="${escapeHtml(preview)}" width="60" height="60" alt="" style="border-radius:8px;object-fit:cover;background:#f5f5f5;display:block;"/>` : `<div style="width:60px;height:60px;border-radius:8px;background:linear-gradient(135deg,#f5f5f5,#e5e5e5);"></div>`}
        </td>
        <td style="padding:10px 0;border-bottom:1px solid #f0f0f0;vertical-align:top;">
          <div style="font-size:14px;font-weight:600;color:#0a0a0a;">${escapeHtml(it.productName || (isTransfer ? 'DTF Transfer Sheet' : 'Custom item'))}</div>
          <div style="font-size:12px;color:#666;margin-top:2px;">${escapeHtml(details)}</div>
          ${it.rush ? `<div style="font-size:11px;color:#A52443;margin-top:4px;font-weight:600;">RUSH order</div>` : ''}
        </td>
        <td style="padding:10px 0;border-bottom:1px solid #f0f0f0;text-align:right;vertical-align:top;">
          <div style="font-size:14px;font-weight:600;color:#0a0a0a;">${currency((it.quote?.total) || 0)}</div>
          ${it.quantity > 1 ? `<div style="font-size:11px;color:#888;">${currency(it.quote?.unitPrice || 0)} each</div>` : ''}
        </td>
      </tr>`
  }).join('')

  const totals = order.totals || {}
  const delivery = order.delivery || {}
  const addr = delivery.shippingAddress
  const deliveryBlock = delivery.needsShipping && addr ? `
    <div style="margin-top:22px;padding:14px 16px;border-radius:10px;background:#fafafa;border:1px solid #eee;">
      <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#7A1028;font-weight:700;margin-bottom:8px;">📦 Shipping to</div>
      <div style="font-size:14px;color:#0a0a0a;line-height:1.5;">
        ${escapeHtml(order.contact?.name || '')}<br/>
        ${escapeHtml(addr.line1)}${addr.line2 ? '<br/>' + escapeHtml(addr.line2) : ''}<br/>
        ${escapeHtml(addr.city)}, ${escapeHtml(addr.state)} ${escapeHtml(addr.zip)}
      </div>
    </div>` : delivery.needsPickup ? `
    <div style="margin-top:22px;padding:14px 16px;border-radius:10px;background:#fafafa;border:1px solid #eee;">
      <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#7A1028;font-weight:700;margin-bottom:8px;">📍 Local pickup</div>
      <div style="font-size:14px;color:#0a0a0a;">Method: <b>${delivery.pickupMethod === 'meetup' ? 'Meet Up' : 'Porch Pickup'}</b></div>
      ${delivery.pickupNote ? `<div style="font-size:12px;color:#666;margin-top:4px;font-style:italic;">Note: ${escapeHtml(delivery.pickupNote)}</div>` : ''}
    </div>` : ''

  const subject = `Order confirmed · ${order.code} · ${brand}`
  const bodyHtml = `
    <p style="margin:0 0 6px 0;font-size:16px;">Hi ${escapeHtml(firstName)}, 🧡</p>
    <p style="margin:0 0 16px 0;">Thanks for ordering with ${escapeHtml(brand)}! Your order is in and we're getting it ready. Here's a summary for your records.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0 8px 0;padding:14px 16px;background:linear-gradient(135deg,#0a0a0a,#171717);border-radius:12px;">
      <tr><td style="color:#ffffff;">
        <div style="font-size:10px;letter-spacing:0.24em;text-transform:uppercase;color:#A52443;font-weight:700;">Order</div>
        <div style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:0.06em;margin-top:2px;">${escapeHtml(order.code)}</div>
        <div style="font-size:12px;color:#B7B7B7;margin-top:4px;">${new Date(order.createdAt || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })} · ${escapeHtml(paymentStatusLabel)}</div>
      </td></tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 4px 0;">
      ${itemRows}
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;">
      <tr><td style="padding:4px 0;font-size:13px;color:#555;">Subtotal</td><td style="padding:4px 0;font-size:13px;color:#0a0a0a;text-align:right;">${currency(totals.subtotal)}</td></tr>
      ${(totals.discount || 0) > 0 ? `<tr><td style="padding:4px 0;font-size:13px;color:#7A1028;">Discount${order.coupon ? ` (${escapeHtml(order.coupon.code)})` : ''}</td><td style="padding:4px 0;font-size:13px;color:#7A1028;text-align:right;">−${currency(totals.discount)}</td></tr>` : ''}
      ${(totals.shipping || 0) > 0 ? `<tr><td style="padding:4px 0;font-size:13px;color:#555;">Shipping</td><td style="padding:4px 0;font-size:13px;color:#0a0a0a;text-align:right;">${currency(totals.shipping)}</td></tr>` : ''}
      ${(totals.tax || 0) > 0 ? `<tr><td style="padding:4px 0;font-size:13px;color:#555;">Sales Tax</td><td style="padding:4px 0;font-size:13px;color:#0a0a0a;text-align:right;">${currency(totals.tax)}</td></tr>` : ''}
      <tr><td style="padding:10px 0 4px 0;font-size:15px;color:#0a0a0a;font-weight:700;border-top:2px solid #0a0a0a;">Total</td><td style="padding:10px 0 4px 0;font-size:15px;color:#0a0a0a;font-weight:700;text-align:right;border-top:2px solid #0a0a0a;">${currency(totals.total)}</td></tr>
    </table>
    ${deliveryBlock}
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 4px 0;"><tr><td style="border-radius:999px;background-color:#7A1028;">
      <a href="${site}/account" style="display:inline-block;padding:12px 22px;border-radius:999px;background-color:#7A1028;color:#ffffff;text-decoration:none;font-weight:700;">View order in my account →</a>
    </td></tr></table>
    <p style="margin:18px 0 0 0;color:#666;font-size:13px;">Have questions or want to add something? Just reply to this email — we personally read every one.</p>
  `
  const html = wrapHtmlEmail({ subject, bodyHtml, previewText: `Order ${order.code} confirmed — ${currency(totals.total)}` })
  return sendEmail({ to, subject, html })
}

/**
 * Order status update email (shipped, in production, ready for pickup, etc.).
 */
export async function sendOrderStatusEmail({ order, statusLabel, note }) {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const site = (process.env.NEXT_PUBLIC_BASE_URL || 'https://nomadzgear.com').replace(/\/$/, '')
  const to = order?.contact?.email
  if (!to) return { ok: false, error: 'No customer email on order' }
  const firstName = order?.contact?.name ? order.contact.name.split(' ')[0] : 'there'
  const subject = `${statusLabel} · Order ${order.code} · ${brand}`
  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:16px;">Hi ${escapeHtml(firstName)},</p>
    <p style="margin:0 0 16px 0;">A quick update on your order <b>${escapeHtml(order.code)}</b>:</p>
    <div style="margin:6px 0 18px 0;padding:20px;border-radius:12px;background:linear-gradient(135deg,#7A1028,#A52443);text-align:center;">
      <div style="font-size:11px;letter-spacing:0.24em;text-transform:uppercase;color:rgba(0,0,0,0.65);font-weight:700;">Status</div>
      <div style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:0.04em;margin-top:6px;">${escapeHtml(statusLabel)}</div>
    </div>
    ${note ? textToHtml(note) : ''}
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 4px 0;"><tr><td style="border-radius:999px;background-color:#0a0a0a;">
      <a href="${site}/account" style="display:inline-block;padding:12px 22px;border-radius:999px;background-color:#0a0a0a;color:#A52443;text-decoration:none;font-weight:700;">View order →</a>
    </td></tr></table>
  `
  const html = wrapHtmlEmail({ subject, bodyHtml, previewText: `${statusLabel} — Order ${order.code}` })
  return sendEmail({ to, subject, html })
}

/**
 * Post-payment review request email — two clear CTAs:
 * 1) Google Business review link (external)
 * 2) On-site review with a signed token (customer doesn't need to sign in)
 */
export async function sendReviewRequestEmail({ order, siteReviewUrl, googleReviewUrl }) {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const to = order?.contact?.email || order?.customerEmail
  if (!to) return { ok: false, error: 'No customer email on order' }
  const firstName = (order?.contact?.name || order?.customerName || 'there').split(' ')[0]
  const subject = `How did we do? · Order ${order.code}`
  const items = Array.isArray(order.items) ? order.items : []
  const itemsSummary = items.slice(0, 3).map(it => escapeHtml(it.productName || it.name || 'Custom item')).join(' · ')
  const gLink = googleReviewUrl || 'https://maps.app.goo.gl/8zvDRCruZYydsqnS7'
  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:16px;">Hi ${escapeHtml(firstName)},</p>
    <p style="margin:0 0 14px 0;">Thanks again for choosing ${escapeHtml(brand)}! Your order <b>${escapeHtml(order.code)}</b>${itemsSummary ? ` (${itemsSummary})` : ''} is paid and being handled with love. 🧡</p>
    <p style="margin:0 0 18px 0;">If we made your day, would you take 30 seconds to leave a review? It genuinely helps this small St. Louis studio keep going.</p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 18px 0;padding:18px 20px;background:linear-gradient(135deg,#0a0a0a,#171717);border-radius:12px;">
      <tr><td align="center" style="color:#ffffff;">
        <div style="font-size:11px;letter-spacing:0.24em;text-transform:uppercase;color:#A52443;font-weight:700;">Two easy ways</div>
        <div style="font-size:18px;font-weight:700;margin-top:6px;">Leave a review — 30 seconds</div>
      </td></tr>
    </table>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td align="center" style="padding:6px 8px;">
        <a href="${gLink}" target="_blank" style="display:inline-block;padding:14px 26px;border-radius:999px;background:#7A1028;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;">★ Leave a Google Review</a>
        <div style="font-size:11px;color:#666;margin-top:6px;">Opens Google Business — takes 30s.</div>
      </td>
    </tr><tr>
      <td align="center" style="padding:12px 8px 6px 8px;">
        <a href="${siteReviewUrl}" target="_blank" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#ffffff;border:2px solid #7A1028;color:#7A1028;text-decoration:none;font-weight:700;font-size:14px;">Or leave a review on our site →</a>
        <div style="font-size:11px;color:#666;margin-top:6px;">Attach a photo of your finished piece — we love those.</div>
      </td>
    </tr></table>

    <p style="margin:20px 0 0 0;color:#666;font-size:13px;">Either way — thank you for supporting a small business. If something wasn't perfect, just reply to this email and I'll make it right personally.</p>
    <p style="margin:6px 0 0 0;color:#666;font-size:13px;">— Ashley</p>
  `
  const html = wrapHtmlEmail({ subject, bodyHtml, previewText: `Order ${order.code} — mind leaving a quick review?` })
  return sendEmail({ to, subject, html })
}

