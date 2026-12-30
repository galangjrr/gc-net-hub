import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { logActivity } from '@/lib/activity-log';
import { hubLockResponse } from '@/lib/hub-lock';

export async function POST(req: Request) {
  try {
    // Admin only. Public custom pakets are created by POST /api/bookings from a validated price.
    if (!isAdminRequest(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const data = await req.json();
    if (data.is_custom) {
      const { data: existing } = await supabaseAdmin
        .from('pakets')
        .select('*')
        .eq('is_custom', true)
        .eq('price', Number(data.price))
        .limit(1)
        .maybeSingle();

      if (existing) {
        return NextResponse.json(existing);
      }
    } else {
      const locked = await hubLockResponse();
      if (locked) return locked;
    }

    const newPaket = {
      id: data.id || `paket-${Date.now()}`,
      name: data.name.trim(),
      price: Number(data.price),
      duration_minutes: data.duration_minutes ? Number(data.duration_minutes) : null,
      fixed_start_time: data.fixed_start_time || null,
      fixed_end_time: data.fixed_end_time || null,
      days: Array.isArray(data.days) && data.days.length > 0 ? data.days : null,
      is_custom: Boolean(data.is_custom),
    };
    const { error } = await supabaseAdmin.from('pakets').insert(newPaket);
    if (error) throw error;

    if (!data.is_custom) {
      await logActivity(req, {
        action: 'Tambah Paket Billing',
        target: newPaket.name,
        details: `Harga: Rp ${newPaket.price.toLocaleString('id-ID')}`
      });
    }

    return NextResponse.json(newPaket);
  } catch (error) {
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const data = await req.json();
    if (!data.id) return NextResponse.json({ error: 'ID Paket wajib diisi' }, { status: 400 });

    // Hub memegang harga dan jadwal; nama yang tampil di halaman booking tetap milik web.
    const locked = await hubLockResponse();
    if (locked?.status === 409) {
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      if (!name) return NextResponse.json({ error: 'Nama paket wajib diisi' }, { status: 400 });
      const { error } = await supabaseAdmin.from('pakets').update({ name }).eq('id', data.id);
      if (error) throw error;
      await logActivity(req, { action: 'Ubah Nama Paket', target: name, details: `ID: ${data.id}` });
      return NextResponse.json({ success: true });
    }
    if (locked) return locked;

    const updatePayload: Record<string, any> = {
      name: data.name?.trim(),
      price: Number(data.price),
    };

    if (data.duration_minutes !== undefined) {
      updatePayload.duration_minutes = data.duration_minutes ? Number(data.duration_minutes) : null;
    }
    if (data.fixed_start_time !== undefined) {
      updatePayload.fixed_start_time = data.fixed_start_time || null;
    }
    if (data.fixed_end_time !== undefined) {
      updatePayload.fixed_end_time = data.fixed_end_time || null;
    }
    if (data.days !== undefined) {
      updatePayload.days = Array.isArray(data.days) && data.days.length > 0 ? data.days : null;
    }

    const { error } = await supabaseAdmin
      .from('pakets')
      .update(updatePayload)
      .eq('id', data.id);

    if (error) throw error;

    await logActivity(req, {
      action: 'Ubah Paket Billing',
      target: data.name || data.id,
      details: `Tarif: Rp ${Number(data.price).toLocaleString('id-ID')}`
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Update paket error:', error);
    return NextResponse.json({ error: error?.message || 'Failed' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: 'ID Paket wajib diisi' }, { status: 400 });

    const { data: paid } = await supabaseAdmin.from('bookings').select('id').eq('paket_id', id).eq('status', 'pending').eq('payment_status', 'paid').limit(1);
    if (paid?.length) return NextResponse.json({ error: 'Paket ini masih dipakai booking yang sudah lunas.' }, { status: 409 });

    // Clean up dependent bookings first
    await supabaseAdmin.from('bookings').delete().eq('paket_id', id);

    const { error } = await supabaseAdmin.from('pakets').delete().eq('id', id);
    if (error) throw error;

    await logActivity(req, {
      action: 'Hapus Paket Billing',
      target: id,
      details: 'Paket billing dihapus dari katalog'
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Delete paket error:', error);
    return NextResponse.json({ error: error?.message || 'Failed' }, { status: 500 });
  }
}
