// Emails a fresh "set your password" link to every account that has never
// signed in (same as the "Send again to everyone" button on the Parents page).
//
//   node --env-file=.env scripts/resend-pending.mjs            # dry run: lists who would get it
//   node --env-file=.env scripts/resend-pending.mjs --send     # actually sends
//
// Set NEXT_PUBLIC_SITE_URL to the live address (e.g. https://www.kingdomscholars.com.ng)
// so the links work for parents; the script refuses to send localhost links.
import createJiti from 'jiti'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const jiti = createJiti(fileURLToPath(import.meta.url), { alias: { '@': root }, interopDefault: true })
const { listAuthUsers, buildAccountMail } = jiti(path.join(root, 'lib/accounts.ts'))
const { sendMails, siteUrl, isLocalSite } = jiti(path.join(root, 'lib/email.ts'))
const { createAdminClient } = jiti(path.join(root, 'lib/supabase/admin.ts'))

const send = process.argv.includes('--send')
if (send && isLocalSite()) {
  console.error(`Refusing to send: links would point at ${siteUrl()}.`)
  process.exit(1)
}

const [users, { data: profiles }] = await Promise.all([
  listAuthUsers(),
  createAdminClient().from('profiles').select('id, full_name, role'),
])
const byId = new Map((profiles ?? []).map((p) => [p.id, p]))
const pending = users.filter((u) => byId.has(u.id) && !u.lastSignIn)

console.log(`${new Date().toISOString()}  links go to ${siteUrl()}`)
console.log(`${pending.length} account(s) have never signed in:`)
for (const u of pending) console.log(`  - ${byId.get(u.id).role.padEnd(7)} ${u.email}`)
if (!send) {
  console.log('\nDry run only. Add --send to email them.')
  process.exit(0)
}

const mails = []
const noLink = []
for (const u of pending) {
  const mail = await buildAccountMail(u.email, byId.get(u.id).full_name, 'invite')
  if (mail) mails.push(mail)
  else noLink.push(u.email)
}
const { sent, failed, blocked } = await sendMails(mails)
if (blocked) console.error(blocked)
console.log(`\nSent: ${sent}. Failed: ${failed.length}${failed.length ? ' (' + failed.join(', ') + ')' : ''}.`)
if (noLink.length) console.log(`Could not make a link for: ${noLink.join(', ')}`)
process.exit(failed.length || blocked || noLink.length ? 1 : 0)
