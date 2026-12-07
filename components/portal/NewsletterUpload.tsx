'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { publishNewsletter } from '@/lib/actions/newsletters'
import { reportPath, validatePdf } from '@/lib/pdf'
import { sessionLabel, termName, titleCase } from '@/lib/format'
import { Notice } from './kit'

const PROBLEM: Record<string, string> = {
  'Larger than 5MB': 'That file is too big (over 5MB).',
  'Not a PDF': 'That is not a PDF file.',
  'File is empty': 'That file is empty.',
}

export default function NewsletterUpload({
  classes, sessions, defaultSession,
}: { classes: { id: string; name: string }[]; sessions: string[]; defaultSession: string }) {
  const [classId, setClassId] = useState('')
  const [session, setSession] = useState(defaultSession)
  const [term, setTerm] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [notify, setNotify] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({})
  const router = useRouter()
  const [, startTransition] = useTransition()

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    setMsg({})
    if (!classId || !term) return setMsg({ error: 'Please choose the class and the term.' })
    if (!file) return setMsg({ error: 'Please choose the PDF file.' })
    const problem = await validatePdf(file)
    if (problem) return setMsg({ error: PROBLEM[problem] ?? problem })

    // The wrong class would see the wrong fees, so ask before sending.
    const name = titleCase(classes.find((c) => c.id === classId)?.name ?? '')
    const what = `"${file.name}" for ${name}, ${termName(Number(term))}, ${sessionLabel(session)}`
    if (!window.confirm(`Upload ${what}?${notify ? ' The parents of this class will be emailed.' : ''}`)) return

    setBusy(true)
    try {
      const { error } = await createClient()
        .storage.from('newsletters')
        .upload(reportPath(classId, session, Number(term)), file, { contentType: 'application/pdf', upsert: true })
      if (error) return setMsg({ error: 'The file did not upload. Please try again.' })
      const result = await publishNewsletter({ classId, session, term: Number(term), notify })
      setMsg(result)
      // Clear the class and file so the next class cannot get this one by mistake.
      setClassId('')
      setFile(null)
      const picker = form.querySelector<HTMLInputElement>('input[type="file"]')
      if (picker) picker.value = ''
      startTransition(() => router.refresh())
    } catch {
      setMsg({ error: 'Something went wrong. Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid sm:grid-cols-3 gap-5">
        <div>
          <label htmlFor="n-class" className="ks-label">Class</label>
          <select id="n-class" value={classId} onChange={(e) => setClassId(e.target.value)} className="ks-input" disabled={busy}>
            <option value="" disabled>Choose the class…</option>
            {classes.map((c) => (<option key={c.id} value={c.id}>{titleCase(c.name)}</option>))}
          </select>
        </div>
        <div>
          <label htmlFor="n-session" className="ks-label">School year</label>
          <select id="n-session" value={session} onChange={(e) => setSession(e.target.value)} className="ks-input" disabled={busy}>
            {sessions.map((s) => (<option key={s} value={s}>{sessionLabel(s)}</option>))}
          </select>
        </div>
        <div>
          <label htmlFor="n-term" className="ks-label">Term it is for</label>
          <select id="n-term" value={term} onChange={(e) => setTerm(e.target.value)} className="ks-input" disabled={busy}>
            <option value="" disabled>Choose the term…</option>
            <option value="1">First term</option>
            <option value="2">Second term</option>
            <option value="3">Third term</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="n-file" className="ks-label">The newsletter (PDF)</label>
        <input id="n-file" type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="ks-input !py-3" disabled={busy} />
        <p className="ks-hint mt-2">Uploading again for the same class and term replaces the old one.</p>
      </div>
      <label className="flex items-start gap-3 text-[1.0625rem] cursor-pointer">
        <input type="checkbox" className="ks-check mt-0.5" checked={notify} onChange={(e) => setNotify(e.target.checked)} disabled={busy} />
        <span>Send the parents an email to say it is ready</span>
      </label>
      <button type="submit" disabled={busy} className="ks-btn ks-btn-primary w-full sm:w-auto">{busy ? 'Please wait…' : 'Upload newsletter'}</button>
      <div aria-live="polite">
        {msg.error && <Notice tone="bad">{msg.error}</Notice>}
        {msg.ok && <Notice tone="ok">{msg.ok}</Notice>}
      </div>
    </form>
  )
}
