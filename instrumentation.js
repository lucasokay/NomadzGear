/**
 * Next.js instrumentation hook — runs once per server process on startup.
 * Boots the IMAP inbox poller daemon so customer email replies land in the DB
 * automatically, without anyone opening the admin UI.
 *
 * We use `eval("require")(...)` on purpose: it prevents webpack from statically
 * tracing (and trying to bundle) `imapflow`, `mailparser`, etc. — those are Node-only
 * packages that reference built-ins like `stream` and `string_decoder`.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  try {
    const req = eval('require')
    const path = eval('require')('path').resolve(process.cwd(), 'lib', 'inbox-poller-daemon.cjs')
    const { startInboxPoller } = req(path)
    startInboxPoller()
  } catch (e) {
    console.warn('[instrumentation] failed to start inbox poller:', e?.message || e)
  }
}
