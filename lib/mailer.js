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
  const websiteDisplay = 'nomadzgear.com'
  const websiteHref = 'https://nomadzgear.com'
  const photoUrl = `${(process.env.NEXT_PUBLIC_BASE_URL || 'https://nomadzgear.com').replace(/\/$/, '')}/brand/ashley.jpg`
  const phone = '573-944-4279'
  const ig = 'https://instagram.com/stlmadeco'
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;border-top:1px solid #e6e6e6;padding-top:16px;font-family:'Inter','Helvetica Neue',Arial,sans-serif;">
    <tr>
      <td style="padding-right:16px;vertical-align:top;">
        <img src="${photoUrl}" alt="Ashley" width="64" height="64" style="width:64px;height:64px;border-radius:50%;object-fit:cover;display:block;border:2px solid #ff8b3d;"/>
      </td>
      <td style="vertical-align:top;line-height:1.5;">
        <div style="font-size:15px;font-weight:700;color:#0a0a0a;">Ashley · ${brand}</div>
        <div style="font-size:12px;color:#666;margin-top:2px;">Founder · Custom Apparel &amp; DTF Printing · St. Louis, MO</div>
        <div style="font-size:12px;color:#333;margin-top:10px;">
          <a href="tel:${phone.replace(/-/g,'')}" style="color:#ff6b1a;text-decoration:none;font-weight:600;">${phone}</a>
          &nbsp;·&nbsp;
          <a href="mailto:${fromEmail}" style="color:#ff6b1a;text-decoration:none;">${fromEmail}</a>
        </div>
        <div style="font-size:12px;color:#555;margin-top:4px;">
          <a href="${websiteHref}" style="color:#ff6b1a;text-decoration:none;">${websiteDisplay}</a>
          &nbsp;·&nbsp;
          <a href="${ig}" style="color:#ff6b1a;text-decoration:none;">@stlmadeco</a>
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
    <div style="margin:6px 0 18px 0;padding:22px;border-radius:14px;background:linear-gradient(135deg,#ff6b1a,#ff8b3d);text-align:center;">
      <div style="font-size:10px;letter-spacing:0.28em;text-transform:uppercase;color:rgba(0,0,0,0.65);font-weight:700;">10% off · your first order</div>
      <div style="font-size:32px;font-weight:800;color:#0a0a0a;letter-spacing:0.08em;margin-top:6px;">${escapeHtml(couponCode)}</div>
      <div style="font-size:11px;color:rgba(0,0,0,0.6);margin-top:6px;">Apply this at checkout · one-time use</div>
    </div>
    <p style="margin:0 0 14px 0;">Ready to design?</p>
    <p style="margin:0 0 22px 0;"><a href="${site}/studio" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#0a0a0a;color:#ff8b3d;text-decoration:none;font-weight:600;">Open the Designer Studio →</a></p>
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
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px 0;"><tr><td style="border-radius:999px;background-color:#ff6b1a;">
      <a href="${escapeHtml(resetLink)}" target="_blank" rel="noopener" style="display:inline-block;padding:14px 28px;border-radius:999px;background-color:#ff6b1a;color:#0a0a0a;text-decoration:none;font-weight:700;font-family:'Inter','Helvetica Neue',Arial,sans-serif;">Reset my password →</a>
    </td></tr></table>
    <p style="margin:0 0 14px 0;color:#555;font-size:13px;">If the button doesn’t open, copy and paste this link into your browser:</p>
    <p style="margin:0 0 14px 0;word-break:break-all;"><a href="${escapeHtml(resetLink)}" target="_blank" rel="noopener" style="color:#ff6b1a;text-decoration:underline;font-size:13px;">${escapeHtml(resetLink)}</a></p>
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
    <div style="margin:6px 0 18px 0;padding:22px;border-radius:14px;background:linear-gradient(135deg,#ff6b1a,#ff8b3d);text-align:center;">
      <div style="font-size:10px;letter-spacing:0.28em;text-transform:uppercase;color:rgba(0,0,0,0.65);font-weight:700;">${Math.round(discountPct*100)}% off · Personal code</div>
      <div style="font-size:32px;font-weight:800;color:#0a0a0a;letter-spacing:0.08em;margin-top:6px;">${escapeHtml(couponCode)}</div>
      <div style="font-size:11px;color:rgba(0,0,0,0.6);margin-top:6px;">${escapeHtml(description || 'Use it at checkout · one-time use')}</div>
    </div>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:999px;background-color:#0a0a0a;">
      <a href="${site}/studio" target="_blank" rel="noopener" style="display:inline-block;padding:12px 22px;border-radius:999px;background-color:#0a0a0a;color:#ff8b3d;text-decoration:none;font-weight:600;font-family:'Inter','Helvetica Neue',Arial,sans-serif;">Open the Designer Studio →</a>
    </td></tr></table>
    <p style="margin:14px 0 0 0;color:#666;font-size:13px;">Reply to this email if you need anything.</p>
  `
  const html = wrapHtmlEmail({ subject, bodyHtml, previewText: `Your personal ${Math.round(discountPct*100)}% off code: ${couponCode}` })
  return sendEmail({ to, subject, html })
}

export async function smtpHealth() {
  return await verifyOnce()
}
