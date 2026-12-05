export const runtime = 'edge';

import { NextRequest, NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { resolveD1Binding } from '@/lib/d1-remote';
import { ensurePushSubscriptionTable } from '@/lib/web-push';

function getD1(req?: NextRequest) {
  let d1Binding: any = resolveD1Binding();
  let runtimeEnv: any = null;
  try {
    runtimeEnv = getRequestContext()?.env;
    d1Binding = runtimeEnv?.DB || d1Binding;
  } catch {
    // Local Node/Dev fallback
  }
  return { d1Binding, runtimeEnv };
}

export async function GET() {
  const { runtimeEnv } = getD1();
  const publicKey =
    runtimeEnv?.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    runtimeEnv?.VAPID_PUBLIC_KEY ||
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    process.env.VAPID_PUBLIC_KEY ||
    '';

  return NextResponse.json({ publicKey });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { subscription, orderNumber } = body || {};

    if (
      !subscription ||
      typeof subscription.endpoint !== 'string' ||
      !subscription.keys?.p256dh ||
      !subscription.keys?.auth
    ) {
      return NextResponse.json({ error: 'Invalid push subscription payload' }, { status: 400 });
    }

    const cleanOrderNumber = typeof orderNumber === 'string' ? orderNumber.trim() : '';
    if (!cleanOrderNumber) {
      return NextResponse.json({ error: 'Order number is required' }, { status: 400 });
    }

    const { d1Binding } = getD1(req);
    if (!d1Binding) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    }

    await ensurePushSubscriptionTable(d1Binding);

    // Verify order exists
    const orderRow = (await d1Binding
      .prepare('SELECT id, orderNumber FROM [Order] WHERE orderNumber = ? OR id = ?')
      .bind(cleanOrderNumber, cleanOrderNumber)
      .first()) as { id: string; orderNumber: string } | null;

    if (!orderRow) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const userAgent = req.headers.get('user-agent')?.slice(0, 250) || null;

    await d1Binding
      .prepare(
        `INSERT INTO PushSubscription (id, role, orderNumber, endpoint, p256dh, auth, userAgent, createdAt, updatedAt)
         VALUES (?, 'CUSTOMER', ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint, COALESCE(orderNumber, 'ADMIN')) DO UPDATE SET
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           userAgent = excluded.userAgent,
           updatedAt = excluded.updatedAt`
      )
      .bind(
        id,
        orderRow.orderNumber,
        subscription.endpoint,
        subscription.keys.p256dh,
        subscription.keys.auth,
        userAgent,
        now,
        now
      )
      .run();

    return NextResponse.json({ success: true, orderNumber: orderRow.orderNumber });
  } catch (err) {
    console.error('Customer push subscribe error:', err);
    return NextResponse.json({ error: 'Failed to subscribe' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json();
    const { endpoint, orderNumber } = body || {};
    if (!endpoint) {
      return NextResponse.json({ error: 'Endpoint required' }, { status: 400 });
    }

    const { d1Binding } = getD1(req);
    if (!d1Binding) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    }

    if (orderNumber) {
      await d1Binding
        .prepare("DELETE FROM PushSubscription WHERE role = 'CUSTOMER' AND endpoint = ? AND orderNumber = ?")
        .bind(endpoint, String(orderNumber).trim())
        .run();
    } else {
      await d1Binding
        .prepare("DELETE FROM PushSubscription WHERE role = 'CUSTOMER' AND endpoint = ?")
        .bind(endpoint)
        .run();
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Customer push unsubscribe error:', err);
    return NextResponse.json({ error: 'Failed to unsubscribe' }, { status: 500 });
  }
}
