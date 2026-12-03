import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Sends an email (a shared recipe, with its PDF attached) through Resend.
// Only signed-in WOLT Kitchen members can use it, at most 25 recipients at a time.
// Replies go to the person who sent it.
// Secrets: RESEND_API_KEY, and EMAIL_FROM (e.g. "WOLT Kitchen <kitchen@your-domain>"), which must be
// an address on a domain verified in that Resend account.

const MAX_RECIPIENTS = 25
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
    const FROM = Deno.env.get('EMAIL_FROM')
    if (!RESEND_API_KEY || !FROM) return json({ error: 'Email isn’t set up yet (RESEND_API_KEY and EMAIL_FROM).' }, 500)

    const auth = req.headers.get('Authorization') ?? ''
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: { user } } = await userClient.auth.getUser()
    if (!user) return json({ error: 'Not signed in' }, 401)
    const { data: me } = await userClient.from('profiles').select('email, full_name').eq('id', user.id).maybeSingle()
    if (!me) return json({ error: 'Not allowed' }, 403)

    const { to, subject, html, attachments } = await req.json()
    const recipients = [...new Set((Array.isArray(to) ? to : [to]).map((t: unknown) => String(t ?? '').trim()).filter(Boolean))]
    if (!recipients.length) return json({ error: 'No recipient' }, 400)
    if (recipients.length > MAX_RECIPIENTS) return json({ error: `At most ${MAX_RECIPIENTS} recipients at a time` }, 400)
    const bad = recipients.filter((r) => !EMAIL.test(r))
    if (bad.length) return json({ error: `Not an email address: ${bad.join(', ')}` }, 400)
    if (!subject || !html) return json({ error: 'subject and html are required' }, 400)

    const body: Record<string, unknown> = {
      from: FROM,
      to: recipients,
      subject: String(subject).slice(0, 200),
      html,
      reply_to: me.email || user.email,
    }
    if (Array.isArray(attachments) && attachments.length) {
      body.attachments = attachments.slice(0, 3).map((a: { filename?: string; content?: string }) => ({
        filename: String(a.filename || 'recipe.pdf').slice(0, 120), content: String(a.content || ''),
      }))
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    if (!res.ok) return json({ error: data?.message || data }, res.status)
    return json({ success: true, id: data.id })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
