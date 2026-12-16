import { optionalUser } from '@/lib/auth';
import { PASS } from '@/lib/constants';
import { ok, withErrorHandling } from '@/lib/http';
import { getPaymentsMode } from '@/lib/payments';
import { getRepository } from '@/lib/repository';
import { isProActive } from '@/lib/subscription';

export const GET = withErrorHandling(async (req) => {
  const user = await optionalUser(req);
  const repo = getRepository();
  const today = new Date().toISOString().slice(0, 10);

  if (!user) {
    return ok({
      user: null,
      isPro: false,
      dailyFreeLeft: PASS.FREE_DAILY_CLIPS,
      paymentsMode: getPaymentsMode(),
      ledger: [],
    });
  }

  const [usedToday, ledger] = await Promise.all([
    repo.countUserClipsToday(user.uid, today),
    repo.listLedger(user.uid, 15),
  ]);
  const isPro = isProActive(user.proExpiresAt);
  const dailyLimit = isPro ? PASS.PRO_DAILY_CLIPS : PASS.FREE_DAILY_CLIPS;
  const dailyFreeLeft = Math.max(0, dailyLimit - usedToday);

  return ok({
    user,
    isPro,
    dailyFreeLeft,
    paymentsMode: getPaymentsMode(),
    ledger,
  });
});

export const dynamic = 'force-dynamic';
