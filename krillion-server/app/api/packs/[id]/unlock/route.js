import { unlock } from '@/lib/packs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req, ctx) {
  const { id } = await ctx.params
  return unlock(req, id)
}
