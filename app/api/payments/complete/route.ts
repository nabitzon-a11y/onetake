import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ok, parseBody, withErrorHandling } from '@/lib/http';
import { completeOneTakePayment } from '@/lib/payments';

const schema = z.object({
  paymentId: z.string().min(1).max(128),
  txid: z.string().min(1).max(200),
});

export const POST = withErrorHandling(async (req) => {
  const { auth } = await requireUser(req);
  const body = await parseBody(req, schema);
  const res = await completeOneTakePayment(auth, body.paymentId, body.txid);
  return ok(res);
});

export const dynamic = 'force-dynamic';
