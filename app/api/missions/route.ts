import { requireUser } from '@/lib/auth';
import { ok, withErrorHandling } from '@/lib/http';
import { getRepository } from '@/lib/repository';

export const GET = withErrorHandling(async (req) => {
  await requireUser(req);
  const missions = await getRepository().listMissions();
  return ok({ missions });
});

export const dynamic = 'force-dynamic';
