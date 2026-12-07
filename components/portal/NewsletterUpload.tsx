'use client'

import { useRef, useState, useTransition } from 'react'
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

const TOOLS: { label: string; command: string; value?: string }[] = [
  { label: 'Bold', command: 'bold' },
  { label: 'Italic', command: 'italic' },
  { label: 'Underline', command: 'underline' },
  { label: 'Heading', command: 'formatBlock', value: 'h3' },
  { label: 'Normal text', command: 'formatBlock', value: 'div' },
  { label: 'Bullet list', command: 'insertUnorderedList' },
  { label: 'Numbered list', command: 'insertOrderedList' },
]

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
  const [subject, setSubject] = useState('')
  const [testTo, setTestTo] = useState('')
  const editor = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  async function send(test: boolean) {
    setMsg({})
    if (!classId || !term) return setMsg({ error: 'Please choose the class and the term.' })
    if ((notify || test) && !subject.trim()) return setMsg({ error: 'Please type a subject for the email.' })
    if (test && !testTo.trim()) return setMsg({ error: 'Please type your email address for the test.' })
    if (!file) return setMsg({ error: 'Please choose the PDF file.' })
    const problem = await validatePdf(file)
    if (problem) return setMsg({ error: PROBLEM[problem] ?? problem })

    // The wrong class would see the wrong fees, so ask before sending.
    const name = titleCase(classes.find((c) => c.id === classId)?.name ?? '')
    const what = `"${file.name}" for ${name}, ${termName(Number(term))}, ${sessionLabel(session)}`
    if (!test && !window.confirm(`Upload ${what}?${notify ? ' The parents of this class will be emailed now.' : ''}`)) return

    setBusy(true)
    try {
      const { error } = await createClient()
        .storage.from('newsletters')
        .upload(test ? `${classId}/test.pdf` : reportPath(classId, session, Number(term)), file, { contentType: 'application/pdf', upsert: true })
      if (error) return setMsg({ error: 'The file did not upload. Please try again.' })
      const result = await publishNewsletter({
        classId, session, term: Number(term), notify, subject,
        message: editor.current?.innerHTML ?? '',
        testTo: test ? testTo : undefined,
      })
      setMsg(result)
      if (test || result.error) return
      // Clear the class and file so the next class cannot get this one by mistake.
      setClassId('')
      setFile(null)
      setSubject('')
      if (editor.current) editor.current.innerHTML = ''
      const picker = formRef.current?.querySelector<HTMLInputElement>('input[type="file"]')
      if (picker) picker.value = ''
      startTransition(() => router.refresh())
    } catch {
      setMsg({ error: 'Something went wrong. Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form ref={formRef} onSubmit={(e) => { e.preventDefault(); send(false) }} className="space-y-5">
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
        <label htmlFor="n-subject" className="ks-label">Email subject</label>
        <input id="n-subject" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className="ks-input" maxLength={150} disabled={busy} />
      </div>
      <div>
        <p id="n-message-l" className="ks-label">Message</p>
        <div className="flex flex-wrap gap-2 mb-2">
          {TOOLS.map((t) => (
            <button
              key={t.label}
              type="button"
              className="ks-btn ks-btn-quiet ks-btn-small"
              // mousedown, so the selected words stay selected
              onMouseDown={(e) => { e.preventDefault(); document.execCommand(t.command, false, t.value) }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div
          ref={editor}
          contentEditable={!busy}
          role="textbox"
          aria-multiline="true"
          aria-labelledby="n-message-l"
          onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')) }}
          className="ks-input !h-auto min-h-[14rem] !py-3 [&_h3]:text-[1.25rem] [&_h3]:font-bold [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6"
        />
        <p className="ks-hint mt-2">The email starts with &ldquo;Hello&rdquo; and the parent&apos;s name, so you do not need to type that.</p>
      </div>
      <div>
        <label htmlFor="n-file" className="ks-label">Attach the newsletter (PDF)</label>
        <input id="n-file" type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="ks-input !py-3" disabled={busy} />
        <p className="ks-hint mt-2">Uploading again for the same class and term replaces the old one.</p>
      </div>
      <label className="flex items-start gap-3 text-[1.0625rem] cursor-pointer">
        <input type="checkbox" className="ks-check mt-0.5" checked={notify} onChange={(e) => setNotify(e.target.checked)} disabled={busy} />
        <span>Email it to the parents of this class</span>
      </label>
      <button type="submit" disabled={busy} className="ks-btn ks-btn-primary w-full sm:w-auto">{busy ? 'Please wait…' : notify ? 'Send to this class' : 'Upload without emailing'}</button>
      <div className="border-t border-[#E3E7EC] pt-5">
        <label htmlFor="n-test" className="ks-label">Try it first: send a test to yourself only</label>
        <div className="flex flex-wrap gap-3">
          <input id="n-test" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="your email address" className="ks-input !w-auto flex-1 min-w-[14rem]" disabled={busy} />
          <button type="button" onClick={() => send(true)} disabled={busy} className="ks-btn ks-btn-quiet">Send test</button>
        </div>
      </div>
      <div aria-live="polite">
        {msg.error && <Notice tone="bad">{msg.error}</Notice>}
        {msg.ok && <Notice tone="ok">{msg.ok}</Notice>}
      </div>
    </form>
  )
}
