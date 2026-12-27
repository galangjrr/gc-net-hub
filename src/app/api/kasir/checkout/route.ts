import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { logActivity } from '@/lib/activity-log';
import { hubLockResponse } from '@/lib/hub-lock';
import { calcItemLineTotal } from '@/lib/db';

interface CheckoutCartItem {
  product: { id: string; name: string; price: number };
  qty: number;
}

export async function POST(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const locked = await hubLockResponse();
  if (locked) return locked;
  try {
    const { cart, target_pc, buyer_name } = await req.json() as {
      cart: CheckoutCartItem[];
      target_pc?: string;
      buyer_name?: string;
    };

    if (!Array.isArray(cart) || cart.length === 0) {
      return NextResponse.json({ error: 'Keranjang kasir masih kosong' }, { status: 400 });
    }

    const resolvedItems: Array<{
      id: string;
      name: string;
      qty: number;
      currentStock: number;
      lineTotal: number;
    }> = [];

    // Check stock and compute authoritative prices (including bundle/tier pricing)
    for (const item of cart) {
      const qty = Math.floor(Number(item?.qty));
      if (!item?.product?.id || !Number.isFinite(qty) || qty <= 0) {
        return NextResponse.json({ error: 'Data item keranjang tidak valid' }, { status: 400 });
      }
      const { data: inv } = await supabaseAdmin
        .from('inventory')
        .select('id, name, price, stock, bundle_qty, bundle_price')
        .eq('id', item.product.id)
        .single();
      if (!inv || inv.stock < qty) {
        return NextResponse.json(
          { error: `Stok ${item.product.name} tidak mencukupi, tersisa ${inv?.stock || 0}` },
          { status: 400 }
        );
      }
      resolvedItems.push({
        id: inv.id,
        name: inv.name,
        qty,
        currentStock: inv.stock,
        lineTotal: calcItemLineTotal(inv, qty),
      });
    }

    // Deduct stock atomically (shared with GC Net Hub POS sync, no read-modify-write race)
    for (const item of resolvedItems) {
      const { error: stockErr } = await supabaseAdmin.rpc('inventory_apply_delta', {
        p_id: item.id,
        p_delta: -item.qty,
      });
      if (stockErr) throw stockErr;
    }

    const authoritativeTotal = resolvedItems.reduce((sum, item) => sum + item.lineTotal, 0);

    // Prepare logs
    const pcTarget = (target_pc && target_pc !== 'KASIR') ? target_pc.toUpperCase() : 'KASIR';
    const playerTarget = buyer_name || (pcTarget !== 'KASIR' ? `Pemain ${pcTarget}` : 'Tamu Kasir');

    const logEntries = resolvedItems.map((item) => ({
      id: `log-kasir-${crypto.randomUUID()}`,
      player_name: playerTarget,
      pc_name: pcTarget,
      paket_name: `${item.name} x${item.qty}`,
      price: item.lineTotal,
      start_time: new Date().toISOString(),
      end_time: new Date().toISOString(),
      status: 'Selesai'
    }));

    await supabaseAdmin.from('logs').insert(logEntries);

    const itemsSummary = resolvedItems.map((i) => `${i.name} (${i.qty})`).join(', ');
    await logActivity(req, {
      action: 'Checkout Kasir F&B',
      target: pcTarget,
      details: `Total: Rp ${authoritativeTotal.toLocaleString('id-ID')} | Item: ${itemsSummary} | Pembeli: ${playerTarget}`
    });

    return NextResponse.json({ success: true, total: authoritativeTotal });
  } catch (error) {
    console.error('Checkout error:', error);
    return NextResponse.json({ error: 'Failed to process checkout' }, { status: 500 });
  }
}
