import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { logActivity } from '@/lib/activity-log';
import { hubLockResponse } from '@/lib/hub-lock';
import { hubActive } from '@/lib/booking-rules';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const VALID_CATEGORIES = new Set(['food', 'drink', 'other']);

function normalizeCategory(raw: unknown): 'food' | 'drink' | 'other' {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw)) {
    return raw as 'food' | 'drink' | 'other';
  }
  return 'food';
}

export async function GET(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const [{ data, error }, { data: settings }] = await Promise.all([
      supabaseAdmin
        .from('inventory')
        .select('id, name, price, cost_price, pack_size, bundle_qty, bundle_price, stock, category')
        .neq('category', 'staff_account')
        .order('name', { ascending: true }),
      supabaseAdmin.from('settings').select('hub_synced_at').eq('id', 1).maybeSingle(),
    ]);

    if (error) throw error;

    return NextResponse.json(
      { items: data || [], hub_active: hubActive(settings?.hub_synced_at) },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('Fetch inventory error:', error);
    return NextResponse.json({ error: 'Gagal memuat data stok etalase' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const locked = await hubLockResponse();
  if (locked) return locked;
  try {
    const data = await req.json();
    const name = typeof data?.name === 'string' ? data.name.trim() : '';
    const price = Number(data?.price);
    const costPrice = data?.cost_price !== undefined ? Number(data.cost_price) : 0;
    const packSize = data?.pack_size !== undefined ? Number(data.pack_size) : 1;
    const rawBundleQty = data?.bundle_qty !== undefined ? Number(data.bundle_qty) : 0;
    const rawBundlePrice = data?.bundle_price !== undefined ? Number(data.bundle_price) : 0;
    const stock = Number(data?.stock);

    if (!name) {
      return NextResponse.json({ error: 'Nama barang wajib diisi' }, { status: 400 });
    }
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: 'Harga jual tidak valid' }, { status: 400 });
    }
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      return NextResponse.json({ error: 'Harga modal tidak valid' }, { status: 400 });
    }
    if (!Number.isFinite(packSize) || packSize < 1) {
      return NextResponse.json({ error: 'Isi per pack minimal 1 pcs' }, { status: 400 });
    }
    if (!Number.isFinite(rawBundleQty) || (rawBundleQty !== 0 && rawBundleQty < 2)) {
      return NextResponse.json({ error: 'Minimal beli paket adalah 2 pcs' }, { status: 400 });
    }
    if (!Number.isFinite(rawBundlePrice) || rawBundlePrice < 0) {
      return NextResponse.json({ error: 'Harga paket tidak valid' }, { status: 400 });
    }
    if (!Number.isFinite(stock) || stock < 0) {
      return NextResponse.json({ error: 'Stok awal tidak valid' }, { status: 400 });
    }

    const hasBundle = rawBundleQty >= 2 && rawBundlePrice > 0;
    const bundleQty = hasBundle ? Math.floor(rawBundleQty) : 0;
    const bundlePrice = hasBundle ? Math.round(rawBundlePrice) : 0;

    const newItem = {
      id: `inv-${crypto.randomUUID()}`,
      name,
      price: Math.round(price),
      cost_price: Math.round(costPrice),
      pack_size: Math.floor(packSize),
      bundle_qty: bundleQty,
      bundle_price: bundlePrice,
      stock: Math.floor(stock),
      category: normalizeCategory(data?.category),
    };
    const { error } = await supabaseAdmin.from('inventory').insert(newItem);
    if (error) throw error;

    await logActivity(req, {
      action: 'Tambah Stok Etalase',
      target: newItem.name,
      details: `Stok: ${newItem.stock} | Modal: Rp ${newItem.cost_price.toLocaleString('id-ID')} | Jual: Rp ${newItem.price.toLocaleString('id-ID')}${hasBundle ? ` | Paket ${bundleQty} pcs: Rp ${bundlePrice.toLocaleString('id-ID')}` : ''}`
    });

    return NextResponse.json(newItem);
  } catch (error) {
    console.error('Create inventory error:', error);
    return NextResponse.json({ error: 'Gagal menambah barang ke etalase' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const locked = await hubLockResponse();
  if (locked) return locked;
  try {
    const data = await req.json();
    const id = typeof data?.id === 'string' ? data.id.trim() : '';
    const name = typeof data?.name === 'string' ? data.name.trim() : '';
    const price = Number(data?.price);
    const costPrice = data?.cost_price !== undefined ? Number(data.cost_price) : 0;
    const packSize = data?.pack_size !== undefined ? Number(data.pack_size) : 1;
    const rawBundleQty = data?.bundle_qty !== undefined ? Number(data.bundle_qty) : 0;
    const rawBundlePrice = data?.bundle_price !== undefined ? Number(data.bundle_price) : 0;
    const stock = Number(data?.stock);

    if (!id) {
      return NextResponse.json({ error: 'ID barang tidak valid' }, { status: 400 });
    }
    if (!name) {
      return NextResponse.json({ error: 'Nama barang wajib diisi' }, { status: 400 });
    }
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: 'Harga jual tidak valid' }, { status: 400 });
    }
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      return NextResponse.json({ error: 'Harga modal tidak valid' }, { status: 400 });
    }
    if (!Number.isFinite(packSize) || packSize < 1) {
      return NextResponse.json({ error: 'Isi per pack minimal 1 pcs' }, { status: 400 });
    }
    if (!Number.isFinite(rawBundleQty) || (rawBundleQty !== 0 && rawBundleQty < 2)) {
      return NextResponse.json({ error: 'Minimal beli paket adalah 2 pcs' }, { status: 400 });
    }
    if (!Number.isFinite(rawBundlePrice) || rawBundlePrice < 0) {
      return NextResponse.json({ error: 'Harga paket tidak valid' }, { status: 400 });
    }
    if (!Number.isFinite(stock) || stock < 0) {
      return NextResponse.json({ error: 'Jumlah stok tidak valid' }, { status: 400 });
    }

    const hasBundle = rawBundleQty >= 2 && rawBundlePrice > 0;
    const bundleQty = hasBundle ? Math.floor(rawBundleQty) : 0;
    const bundlePrice = hasBundle ? Math.round(rawBundlePrice) : 0;

    const updatedItem = {
      id,
      name,
      price: Math.round(price),
      cost_price: Math.round(costPrice),
      pack_size: Math.floor(packSize),
      bundle_qty: bundleQty,
      bundle_price: bundlePrice,
      stock: Math.floor(stock),
      category: normalizeCategory(data?.category),
    };

    const { error } = await supabaseAdmin
      .from('inventory')
      .update({
        name: updatedItem.name,
        price: updatedItem.price,
        cost_price: updatedItem.cost_price,
        pack_size: updatedItem.pack_size,
        bundle_qty: updatedItem.bundle_qty,
        bundle_price: updatedItem.bundle_price,
        stock: updatedItem.stock,
        category: updatedItem.category,
      })
      .eq('id', updatedItem.id);

    if (error) throw error;

    await logActivity(req, {
      action: 'Ubah Stok Etalase',
      target: updatedItem.name || updatedItem.id,
      details: `Stok baru: ${updatedItem.stock} | Modal: Rp ${updatedItem.cost_price.toLocaleString('id-ID')} | Jual: Rp ${updatedItem.price.toLocaleString('id-ID')}${hasBundle ? ` | Paket ${bundleQty} pcs: Rp ${bundlePrice.toLocaleString('id-ID')}` : ''}`
    });

    return NextResponse.json({ success: true, item: updatedItem });
  } catch (error: unknown) {
    console.error('Update inventory error:', error);
    const message = error instanceof Error ? error.message : 'Gagal memperbarui stok';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const locked = await hubLockResponse();
  if (locked) return locked;
  try {
    const { id } = await req.json();
    if (typeof id !== 'string' || !id.trim()) {
      return NextResponse.json({ error: 'ID barang tidak valid' }, { status: 400 });
    }
    const { error } = await supabaseAdmin.from('inventory').delete().eq('id', id.trim());
    if (error) throw error;

    await logActivity(req, {
      action: 'Hapus Item Etalase',
      target: id.trim(),
      details: 'Item F&B dihapus dari etalase kasir'
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('Delete inventory error:', error);
    const message = error instanceof Error ? error.message : 'Gagal menghapus barang';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
