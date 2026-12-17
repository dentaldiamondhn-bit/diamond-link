import { NextRequest, NextResponse } from 'next/server';
import { auth, clerkClient } from '@clerk/nextjs/server';
import { PaymentService } from '@/services/paymentService';
import { isFeeSplitManagerRole, parseFeeSplitPayoutUpdate } from '@/lib/feeSplitPayout';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ splitId: string }> },
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    const role = user.publicMetadata?.role ?? user.privateMetadata?.role ?? 'staff';
    if (!isFeeSplitManagerRole(role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { splitId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = parseFeeSplitPayoutUpdate(body);
    if ('error' in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const updated = await PaymentService.updateFeeSplitPayout(splitId, parsed.data);
    return NextResponse.json({ fee_split: updated });
  } catch (error) {
    console.error('Error updating fee split payout:', error);
    const message = error instanceof Error ? error.message : 'Failed to update fee split payout';
    if (message === 'Fee split not found') {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    return NextResponse.json(
      { error: message || 'Failed to update fee split payout' },
      { status: 500 },
    );
  }
}
