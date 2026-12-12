import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ok, parseBody, withErrorHandling } from '@/lib/http';
import { approveOneTakePayment } from '@/lib/payments';

import type { PaymentMetadata } from '@/types';

const schema = z.object({
  paymentId: z.string().min(1).max(128),
  mock: z
    .object({
      amount: z.number().positive(),
      memo: z.string().min(1).max(120),
      metadata: z.custom<PaymentMetadata>(),
    })
    .optional(),
});

export const POST = withErrorHandling(async (req) => {
  const { auth } = await requireUser(req);
  const body = await parseBody(req, schema);
  const record = await approveOneTakePayment(auth, body.paymentId, body.mock);
  return ok({ payment: record });
});

export const dynamic = 'force-dynamic';
