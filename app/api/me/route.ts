import { optionalUser } from '@/lib/auth';
import { PASS } from '@/lib/constants';
import { ok, withErrorHandling } from '@/lib/http';
import { withLock } from '@/lib/lock';
import { getPaymentsMode } from '@/lib/payments';
import { getRepository } from '@/lib/repository';
import { isProActive } from '@/lib/subscription';

export const GET = withErrorHandling(async (req) => {
  const rawUser = await optionalUser(req);
  const repo = getRepository();
  const today = new Date().toISOString().slice(0, 10);

  if (!rawUser) {
    return ok({
      user: null,
      isPro: false,
      dailyFreeLeft: PASS.FREE_DAILY_CLIPS,
      paymentsMode: getPaymentsMode(),
      ledger: [],
    });
  }

  // 테스트넷·메인넷 간 앱별 uid 차이로 동일 username 계정에 분산 적립된 TK를 현재 계정으로 무손실 자동 병합
  let user = rawUser;
  const uname = (rawUser.username || '').trim().toLowerCase();
  if (uname) {
    user = await withLock(`merge-tk:${uname}`, async () => {
      const allUsers = await repo.listUsers();
      const siblings = allUsers.filter(
        (u) => u.uid !== rawUser.uid && (u.username || '').trim().toLowerCase() === uname && u.apPoints > 0,
      );
      if (siblings.length === 0) return rawUser;
      const latestSelf = (await repo.getUser(rawUser.uid)) ?? rawUser;
      let transferredTk = 0;
      const now = new Date().toISOString();
      for (const sib of siblings) {
        if (sib.apPoints > 0) {
          transferredTk += sib.apPoints;
          await repo.saveUser({ ...sib, apPoints: 0, updatedAt: now });
        }
      }
      if (transferredTk <= 0) return latestSelf;
      return repo.saveUser({
        ...latestSelf,
        apPoints: latestSelf.apPoints + transferredTk,
        updatedAt: now,
      });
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
