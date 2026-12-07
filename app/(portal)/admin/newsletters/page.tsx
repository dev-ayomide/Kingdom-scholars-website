import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { currentSession, sessionLabel, sessionOptions, termName, titleCase } from '@/lib/format'
import { deleteNewsletter } from '@/lib/actions/newsletters'
import PortalFrame from '@/components/portal/PortalFrame'
import NewsletterUpload from '@/components/portal/NewsletterUpload'
import ConfirmSubmit from '@/components/portal/ConfirmSubmit'
import { Container, Notice, PageHeader, Section } from '@/components/portal/kit'

export const metadata: Metadata = {
  title: 'Newsletters',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export default async function NewslettersPage() {
  const supabase = createClient()
  const [{ profile }, { data: classes }, { data: letters, error }] = await Promise.all([
    requireRole(['admin']),
    supabase.from('classes').select('id, name').order('name'),
    supabase.from('newsletters').select('id, term, session, classes(name)').order('created_at', { ascending: false }),
  ])
  const list = (letters ?? []) as unknown as { id: string; term: number; session: string; classes: { name: string } | null }[]

  return (
    <PortalFrame role={profile.role} name={profile.full_name}>
      <PageHeader
        title="Newsletters"
        intro="Write the email, attach the PDF and send it to one class. Only parents with a child in that class can see it."
      />
      <Container className="py-8 space-y-8">
        {error ? (
          <Notice tone="warn" lead="Newsletters are not set up yet.">
            The database step in supabase/migrations/0002_newsletters.sql has not been run.
          </Notice>
        ) : (
          <>
            <Section id="upload" title="Write a newsletter">
              <NewsletterUpload classes={classes ?? []} sessions={sessionOptions()} defaultSession={currentSession()} />
            </Section>
            <Section id="list" title="Uploaded newsletters">
              {list.length === 0 ? (
                <p className="ks-muted">None yet.</p>
              ) : (
                <ul className="divide-y divide-[#E3E7EC]">
                  {list.map((n) => {
                    const name = `${titleCase(n.classes?.name ?? '')}: ${termName(n.term)}, ${sessionLabel(n.session)}`
                    return (
                      <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <span className="font-semibold">{name}</span>
                        <span className="inline-flex items-center gap-3">
                          <a href={`/api/newsletters/${n.id}/download`} className="ks-btn ks-btn-quiet ks-btn-small">View</a>
                          <form action={deleteNewsletter}>
                            <input type="hidden" name="newsletterId" value={n.id} />
                            <ConfirmSubmit label="Remove" message={`Remove ${name}? Parents will no longer be able to download it.`} />
                          </form>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Section>
          </>
        )}
      </Container>
    </PortalFrame>
  )
}
