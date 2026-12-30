import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { logActivity } from '@/lib/activity-log';

export async function GET() {
  try {
    const { data: pcs, error } = await supabaseAdmin.from('pcs').select('*').order('id', { ascending: true });
    if (error) throw error;
    return NextResponse.json(pcs, {
      headers: {
        'Cache-Control': 'public, s-maxage=3, stale-while-revalidate=10',
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to fetch PCs' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const data = await req.json();
    const cleanId = (data.id || '').trim().toLowerCase();
    if (!cleanId) return NextResponse.json({ error: 'ID PC wajib diisi' }, { status: 400 });

    const payload = {
      id: cleanId,
      name: data.name || cleanId,
      status: data.status || 'available',
      expected_empty_time: data.expected_empty_time || null,
      specs: data.specs || {},
      image: data.image || null
    };

    const { data: inserted, error } = await supabaseAdmin.from('pcs').upsert(payload).select().single();
    if (error) throw error;

    await logActivity(req, {
      action: 'Simpan Data PC',
      target: payload.name,
      details: `Status: ${payload.status}`
    });

    return NextResponse.json(inserted);
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to save PC' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const data = await req.json();
    const cleanId = (data.id || '').trim().toLowerCase();
    if (!cleanId) return NextResponse.json({ error: 'ID PC wajib diisi' }, { status: 400 });

    const updates: any = {};
    if (data.name !== undefined) updates.name = data.name;
    if (data.status !== undefined) updates.status = data.status;
    if (data.expected_empty_time !== undefined) {
      updates.expected_empty_time = data.expected_empty_time ? data.expected_empty_time : null;
      // Auto adjust status if timer is set
      if (data.expected_empty_time) {
        updates.status = 'occupied';
      }
    }
    if (data.specs !== undefined) updates.specs = data.specs;
    if (data.image !== undefined) updates.image = data.image;

    const { data: updated, error } = await supabaseAdmin
      .from('pcs')
      .update(updates)
      .eq('id', cleanId)
      .select()
      .single();

    if (error) throw error;

    await logActivity(req, {
      action: 'Ubah Data PC',
      target: updated?.name || cleanId,
      details: updates.status ? `Status diubah ke ${updates.status}` : 'Spesifikasi/informasi diperbarui'
    });

    return NextResponse.json({ success: true, pc: updated });
  } catch (err: any) {
    console.error('Update PC error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to update PC' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await req.json();
    const cleanId = (id || '').trim().toLowerCase();
    if (!cleanId) return NextResponse.json({ error: 'ID PC wajib diisi' }, { status: 400 });

    const { data: paid } = await supabaseAdmin.from('bookings').select('id').eq('pc_id', cleanId).eq('status', 'pending').eq('payment_status', 'paid').limit(1);
    if (paid?.length) return NextResponse.json({ error: 'PC ini masih punya booking lunas. Pindahkan atau batalkan dulu.' }, { status: 409 });

    // Clean up dependent bookings first to avoid foreign key conflict
    await supabaseAdmin.from('bookings').delete().eq('pc_id', cleanId);

    const { error } = await supabaseAdmin.from('pcs').delete().eq('id', cleanId);
    if (error) throw error;

    await logActivity(req, {
      action: 'Hapus Unit PC',
      target: cleanId,
      details: 'Unit PC dan antrean terkait dihapus dari sistem'
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Delete PC error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to delete PC' }, { status: 500 });
  }
}
