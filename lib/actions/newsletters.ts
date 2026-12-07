'use server'

import { requireRole } from '@/lib/auth'
import { listAuthUsers } from '@/lib/accounts'
import { createAdminClient } from '@/lib/supabase/admin'
import { newsletterMail, sendMails } from '@/lib/email'
import { reportPath, SESSION_RE } from '@/lib/pdf'
import { sessionLabel, termName, titleCase } from '@/lib/format'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Called after the browser has uploaded the PDF. Saves it, then (if asked)
// emails every parent with a child in that class, once each.
export async function publishNewsletter(input: {
  classId: string
  session: string
  term: number
  notify: boolean
}): Promise<{ ok?: string; error?: string }> {
  const { supabase } = await requireRole(['admin'])
  const { classId, session, term, notify } = input
  if (!UUID.test(classId) || !SESSION_RE.test(session) || ![1, 2, 3].includes(term)) {
    return { error: 'Please choose the class, year and term.' }
  }

  // Same {id}/{session}-T{term}.pdf layout as report sheets.
  const path = reportPath(classId, session, term)
  const fileName = path.split('/')[1]
  const { data: files } = await supabase.storage.from('newsletters').list(classId, { search: fileName, limit: 5 })
  if (!files?.some((f) => f.name === fileName)) return { error: 'The file did not upload. Please try again.' }

  const { error } = await supabase
    .from('newsletters')
    .upsert({ class_id: classId, session, term, file_path: path }, { onConflict: 'class_id,session,term' })
  if (error) return { error: 'The file uploaded but could not be saved. Please try again.' }
  if (!notify) return { ok: 'Saved. No emails were sent.' }

  const service = createAdminClient()
  const [{ data: cls }, { data: students }] = await Promise.all([
    service.from('classes').select('name').eq('id', classId).single<{ name: string }>(),
    service.from('students').select('id').eq('class_id', classId),
  ])
  const { data: links } = await service
    .from('parent_students')
    .select('parent_id')
    .in('student_id', (students ?? []).map((s) => s.id as string))
  const parentIds = [...new Set((links ?? []).map((l) => l.parent_id as string))]
  if (parentIds.length === 0) return { ok: 'Saved. No parents are connected to this class, so no emails were sent.' }

  const [{ data: parents }, users] = await Promise.all([
    service.from('profiles').select('id, full_name').in('id', parentIds),
    listAuthUsers(),
  ])
  const emailOf = new Map(users.map((u) => [u.id, u.email]))
  const className = titleCase(cls?.name ?? 'your child’s class')
  const label = `${termName(term)}, ${sessionLabel(session)}`
  const mails = (parents ?? []).flatMap((p) => {
    const to = emailOf.get(p.id as string)
    return to ? [newsletterMail(to, p.full_name as string, className, label)] : []
  })

  const { sent, failed, blocked } = await sendMails(mails)
  if (blocked) return { error: `Saved, but ${blocked}` }
  if (failed.length) return { error: `Saved. ${sent} emailed, but ${failed.length} could not be sent. The daily email limit may have been reached.` }
  return { ok: `Saved. ${sent} parent${sent === 1 ? ' was' : 's were'} emailed.` }
}

export async function deleteNewsletter(formData: FormData) {
  const { supabase } = await requireRole(['admin'])
  const id = String(formData.get('newsletterId') ?? '')
  if (!UUID.test(id)) return
  const { data } = await supabase.from('newsletters').delete().eq('id', id).select('file_path')
  if (data?.length) await supabase.storage.from('newsletters').remove([data[0].file_path as string])
}
