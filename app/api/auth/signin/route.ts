import { randomUUID } from 'crypto';
import { z } from 'zod';
import { issueAuthToken } from '@/lib/auth';
import { DEMO_MODE_ALLOWED } from '@/lib/constants';
import { HttpError, ok, parseBody, withErrorHandling } from '@/lib/http';
import * as pi from '@/lib/piPlatform';
import { getRepository } from '@/lib/repository';
import type { OneTakeUser } from '@/types';

const schema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('pi'), accessToken: z.string().min(10).max(2048) }),
  z.object({ mode: z.literal('demo'), username: z.string().min(2).max(32).optional() }),
]);

export const POST = withErrorHandling(async (req) => {
  const body = await parseBody(req, schema);
  const repo = getRepository();
  const now = new Date().toISOString();

  let uid: string;
  let username: string;
  let mode: 'pi' | 'demo';

  if (body.mode === 'pi') {
    const me = await pi.fetchPiUser(body.accessToken);
    uid = me.uid;
    username = me.username || `pioneer_${me.uid.slice(0, 6)}`;
    mode = 'pi';
  } else {
    if (!DEMO_MODE_ALLOWED) throw new HttpError(403, 'Demo mode disabled.', 'DEMO_DISABLED');
    const clean = (body.username || 'demo_pioneer').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'demo_pioneer';
    uid = `demo_${clean}`;
    username = clean;
    mode = 'demo';
  }

  let user = await repo.getUser(uid);
  if (!user) {
    user = {
      uid,
      username,
      mode,
      proExpiresAt: null,
      apPoints: 50, // Welcome bonus AP
      streakDays: 1,
      lastActiveDate: now.slice(0, 10),
      clipsUploaded: 0,
      reviewsDone: 0,
      createdAt: now,
      updatedAt: now,
    } satisfies OneTakeUser;
    await repo.saveUser(user);
    await repo.addLedgerEntry({
      id: randomUUID(),
      uid,
      type: 'ap_reward',
      amountPi: 0,
      amountAp: 50,
      memo: 'Welcome Pioneer Bonus',
      createdAt: now,
    });
  } else {
    user = await repo.saveUser({ ...user, username, mode, updatedAt: now });
  }

  const token = issueAuthToken(uid, username, mode);
  return ok({ token, user });
});

export const dynamic = 'force-dynamic';
