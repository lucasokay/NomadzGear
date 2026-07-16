// Nodemailer wrapper for outbound SMTP (Hostinger corporate email)
// Do NOT expose SMTP credentials to the client. This is a server-only module.
import nodemailer from 'nodemailer'

let transporter = null
let lastVerifyError = null

function getTransporter() {
  if (transporter) return transporter
  const host = process.env.SMTP_HOST
  const port = Number(process.env.SMTP_PORT || 465)
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS
  if (!host || !user || !pass) return null
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: String(process.env.SMTP_SECURE || 'true') === 'true' || port === 465,
    auth: { user, pass },
  })
  return transporter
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
 * Build the premium Nomadz Gear HTML signature.
 * Kept lightweight/inline-styled for maximum email-client compatibility.
 */
export function nomadzSignature() {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const fromEmail = process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || ''
  const site = (process.env.NEXT_PUBLIC_BASE_URL || 'https://nomadzgear.com').replace(/\/$/, '')
  const ig = 'https://instagram.com/stlmadeco'
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;border-top:1px solid #e6e6e6;padding-top:16px;font-family:'Inter','Helvetica Neue',Arial,sans-serif;">
    <tr>
      <td style="padding-right:14px;vertical-align:top;">
        <div style="width:56px;height:56px;border-radius:14px;background:linear-gradient(135deg,#ff6b1a,#ff8b3d);display:inline-block;text-align:center;line-height:56px;color:#0a0a0a;font-weight:700;font-size:22px;letter-spacing:0.02em;">NZ</div>
      </td>
      <td style="vertical-align:top;line-height:1.4;">
        <div style="font-size:15px;font-weight:600;color:#0a0a0a;">Ashley · ${brand}</div>
        <div style="font-size:12px;color:#666;margin-top:2px;">Founder · Custom Apparel &amp; DTF Printing · St. Louis, MO</div>
        <div style="font-size:12px;color:#555;margin-top:8px;">
          <a href="mailto:${fromEmail}" style="color:#ff6b1a;text-decoration:none;">${fromEmail}</a>
          &nbsp;·&nbsp;
          <a href="${site}" style="color:#ff6b1a;text-decoration:none;">${site.replace(/^https?:\/\//,'')}</a>
          &nbsp;·&nbsp;
          <a href="${ig}" style="color:#ff6b1a;text-decoration:none;">@stlmadeco</a>
        </div>
        <div style="font-size:11px;color:#999;margin-top:10px;">Design · Print · Ship. Premium quality, 5–7 day turnaround.</div>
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
                  <div style="font-size:11px;letter-spacing:0.24em;text-transform:uppercase;color:#ff8b3d;font-weight:600;">${escapeHtml(brand)}</div>
                  <div style="font-size:18px;color:#ffffff;font-weight:600;margin-top:4px;">${escapeHtml(subject || 'A message from Nomadz Gear')}</div>
                </td>
                <td align="right" style="vertical-align:middle;">
                  <div style="width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#ff6b1a,#ff8b3d);display:inline-block;text-align:center;line-height:40px;color:#0a0a0a;font-weight:800;font-size:16px;">NZ</div>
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

function escapeHtml(s) {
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
  const linked = esc.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#ff6b1a;">$1</a>')
  return linked
    .split(/\n{2,}/)
    .map(p => `<p style="margin:0 0 12px 0;">${p.replace(/\n/g, '<br/>')}</p>`)
    .join('')
}

/**
 * Send an email via SMTP.
 * Returns { ok, messageId?, error? }
 */
export async function sendEmail({ to, subject, html, text, replyTo }) {
  const t = getTransporter()
  if (!t) return { ok: false, error: 'SMTP not configured (missing SMTP_HOST/USER/PASS)' }
  if (!to) return { ok: false, error: 'Missing recipient' }
  const fromEmail = process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER
  const fromName = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  try {
    const info = await t.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to,
      subject: subject || `A message from ${fromName}`,
      html,
      text: text || (html ? html.replace(/<[^>]+>/g, '').trim() : ''),
      replyTo: replyTo || fromEmail,
    })
    return { ok: true, messageId: info?.messageId }
  } catch (e) {
    return { ok: false, error: e?.message || String(e) }
  }
}

/**
 * Send a customer-facing reply email that includes the original customer message for context.
 */
export async function sendCustomerReply({ to, customerName, replyText, originalMessage, orderCode }) {
  const brand = process.env.SMTP_FROM_NAME || 'Nomadz Gear'
  const subject = orderCode ? `Re: your Nomadz Gear inquiry (${orderCode})` : `Re: your Nomadz Gear inquiry`
  const greeting = customerName ? `Hi ${escapeHtml(customerName.split(' ')[0])},` : 'Hi there,'
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">${greeting}</p>
    ${textToHtml(replyText)}
    ${originalMessage ? `
      <div style="margin-top:22px;padding:14px 16px;border-left:3px solid #ff8b3d;background:#fff7f0;border-radius:0 8px 8px 0;">
        <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#ff6b1a;font-weight:600;margin-bottom:6px;">Your original message</div>
        <div style="font-size:14px;color:#4a4a4a;white-space:pre-wrap;">${escapeHtml(originalMessage)}</div>
      </div>` : ''}
    <p style="margin:20px 0 0 0;color:#555;font-size:13px;">Just reply to this email to keep the conversation going.</p>
  `
  const html = wrapHtmlEmail({ subject, bodyHtml, previewText: replyText.slice(0, 120) })
  return sendEmail({ to, subject, html })
}

export async function smtpHealth() {
  return await verifyOnce()
}
