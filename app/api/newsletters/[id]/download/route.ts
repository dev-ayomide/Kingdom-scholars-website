import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return new NextResponse('Not found', { status: 404 })

  const supabase = createClient()
  const { data: auth } = await supabase.auth.getClaims()
  if (!auth?.claims?.sub) return new NextResponse('Unauthorized', { status: 401 })

  // RLS: returns nothing unless this user is an admin or has a child in the class.
  const { data: letter } = await supabase
    .from('newsletters')
    .select('file_path, session, term, classes(name)')
    .eq('id', params.id)
    .single<{ file_path: string; session: string; term: number; classes: { name: string } | null }>()
  if (!letter) return new NextResponse('Not found', { status: 404 })

  const safeName = (letter.classes?.name ?? 'class').replace(/[^a-z0-9]+/gi, '-')
  const { data: signed, error } = await supabase.storage
    .from('newsletters')
    .createSignedUrl(letter.file_path, 60, {
      download: `Newsletter-${safeName}-${letter.session}-Term${letter.term}.pdf`,
    })
  if (error || !signed) return new NextResponse('Not found', { status: 404 })

  const res = NextResponse.redirect(signed.signedUrl)
  res.headers.set('Cache-Control', 'no-store')
  return res
}
