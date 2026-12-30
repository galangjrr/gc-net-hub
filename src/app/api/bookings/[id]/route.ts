import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import { logActivity } from '@/lib/activity-log';
import { inQueue, isExpired, queueTime, slotTakenMessage, unpaidExpiresAt, wibTodayIso } from '@/lib/booking-rules';
import { closeBooking } from '@/lib/booking-store';
import { sendBookingInvoice } from '@/lib/invoice';
import { isValidBookingId } from '@/lib/booking-id';

// Public status for /booking/[id]. Same fields the public queue already shows, never the e-mail.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!isValidBookingId(id)) return NextResponse.json({ error: 'Kode booking tidak valid.' }, { status: 400 });

    const { data: booking } = await supabaseAdmin
      .from('bookings')
      .select('id, pc_id, paket_id, player_name, status, created_at, payment_status, payment_method, paid_at, paid_amount, customer_email, invoice_sent_at, booking_type, scheduled_at, start_time, proof_at, proof_reason, proof_rejected_at, pcs(name), pakets(name, price, duration_minutes)')
      .eq('id', id)
      .maybeSingle();
    if (!booking) {
      return NextResponse.json({ error: 'Booking tidak ditemukan.' }, { status: 404 });
    }
    if (isExpired(booking)) {
      return NextResponse.json({ error: 'Waktu bayar booking ini sudah habis.', expired: true }, { status: 410 });
    }

    // Position among paid bookings for the same PC, by payment time. Scheduled slots run on their own clock.
    let queuePosition: number | null = null;
    const isSlot = booking.booking_type === 'slot' || booking.booking_type === 'scheduled';
    if (inQueue(booking) && booking.status === 'pending' && !isSlot) {
      const { data: others } = await supabaseAdmin
        .from('bookings')
        .select('id, status, payment_status, created_at, paid_at, booking_type')
        .eq('pc_id', booking.pc_id)
        .eq('status', 'pending')
        .eq('payment_status', 'paid')
        .eq('booking_type', 'queue')
        .is('skipped_at', null);
      queuePosition = (others || []).filter(o => queueTime(o) <= queueTime(booking)).length || 1;
    }

    const { pcs, pakets, customer_email, invoice_sent_at, ...rest } = booking;
    const pc = Array.isArray(pcs) ? pcs[0] : pcs;
    const paket = Array.isArray(pakets) ? pakets[0] : pakets;
    return NextResponse.json(
      {
        ...rest,
        pc_name: pc?.name ?? booking.pc_id,
        paket_name: paket?.name ?? '-',
        price: Number(paket?.price) || 0,
        duration_minutes: paket?.duration_minutes ?? null,
        expires_at: unpaidExpiresAt(booking),
        queue_position: queuePosition,
        has_email: Boolean(customer_email),
        invoice_sent: Boolean(invoice_sent_at),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('Get booking error:', err);
    return NextResponse.json({ error: 'Gagal memuat booking.' }, { status: 500 });
  }
}

function updateFailed(err: { code?: string; message: string; details?: string | null }, status: number) {
  const taken = slotTakenMessage(err);
  return NextResponse.json({ error: taken ?? err.message }, { status: taken ? 409 : status });
}

const EXTRA_FIRST = 'Ada uang lebih yang belum dikembalikan ke pemain. Selesaikan dulu dari Hub.';

// Helper to safely clean up custom package only if no other bookings reference it
async function cleanupCustomPaket(paketId: string, excludeBookingId?: string) {
  if (!paketId) return;
  const { data: pkt } = await supabaseAdmin.from('pakets').select('is_custom').eq('id', paketId).single();
  if (!pkt?.is_custom) return;

  let query = supabaseAdmin.from('bookings').select('id').eq('paket_id', paketId);
  if (excludeBookingId) {
    query = query.neq('id', excludeBookingId);
  }
  const { data: activeRefs } = await query;
  if (!activeRefs || activeRefs.length === 0) {
    await supabaseAdmin.from('pakets').delete().eq('id', paketId);
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await params;
    const body = await req.json();
    const { action, reason, customName, customPrice } = body;
    
    // Fetch target booking
    const { data: booking } = await supabaseAdmin.from('bookings').select('*').eq('id', id).single();
    if (!booking) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    // Fetch related paket & pc
    const { data: paket } = await supabaseAdmin.from('pakets').select('*').eq('id', booking.paket_id).single();
    const { data: pc } = await supabaseAdmin.from('pcs').select('*').eq('id', booking.pc_id).single();

    if (action === 'mark_paid') {
      // OP received cash at the desk: the booking joins the queue from this moment.
      if (booking.payment_status === 'paid') {
        return NextResponse.json({ error: 'Booking ini sudah lunas.' }, { status: 409 });
      }
      const { data: updated, error: payErr } = await supabaseAdmin
        .from('bookings')
        .update({ payment_status: 'paid', payment_method: 'kasir', paid_at: new Date().toISOString(), proof_at: null })
        .eq('id', id)
        .eq('payment_status', 'unpaid')
        .select('id');
      if (payErr) return updateFailed(payErr, 500);
      if (!updated?.length) return NextResponse.json({ error: 'Booking ini sudah lunas.' }, { status: 409 });

      await logActivity(req, {
        action: 'Terima Bayar Tunai',
        target: pc?.name || booking.pc_id,
        details: `Pemain: ${booking.player_name} | Paket: ${paket?.name || 'Paket'} | Rp ${Number(paket?.price || 0).toLocaleString('id-ID')}`
      });
      await sendBookingInvoice(id);
    } else if (action === 'approve') {
      // Seating an unpaid player means OP took the cash at the desk.
      const activatePayload = booking.payment_status === 'paid'
        ? { status: 'active' }
        : { status: 'active', payment_status: 'paid', payment_method: 'kasir', paid_at: new Date().toISOString() };
      const isTargetScheduled = booking.booking_type === 'slot' || booking.booking_type === 'scheduled' || Boolean(booking.scheduled_at || booking.start_time);

      const { data: existingActive } = await supabaseAdmin
        .from('bookings')
        .select('id, player_name, booking_type, scheduled_at, start_time')
        .eq('pc_id', booking.pc_id)
        .eq('status', 'active')
        .neq('id', id)
        .maybeSingle();

      if (existingActive) {
        const isExistingScheduled = existingActive.booking_type === 'slot' || existingActive.booking_type === 'scheduled' || Boolean(existingActive.scheduled_at || existingActive.start_time);

        if (!isTargetScheduled && isExistingScheduled) {
          await supabaseAdmin.from('bookings').update({ status: 'pending' }).eq('id', existingActive.id);
          const { error: updateErr } = await supabaseAdmin.from('bookings').update(activatePayload).eq('id', id);
          if (updateErr) {
            console.error('Approve update error:', updateErr);
            return updateFailed(updateErr, 500);
          }
        } else {
          return NextResponse.json(
            { error: `${pc?.name || booking.pc_id} masih aktif di antrean pertama atas nama ${existingActive.player_name}. Tandai ${existingActive.player_name} masuk/selesai dulu sebelum memasukkan ${booking.player_name}.` },
            { status: 409 }
          );
        }
      } else {
        const { error: updateErr } = await supabaseAdmin.from('bookings').update(activatePayload).eq('id', id);
        if (updateErr) {
          console.error('Approve update error:', updateErr);
          return updateFailed(updateErr, 500);
        }
      }

      await logActivity(req, {
        action: 'Konfirmasi Booking',
        target: pc?.name || booking.pc_id,
        details: `Pemain: ${booking.player_name} | Paket: ${paket?.name || 'Paket'}`
      });
      if (booking.payment_status !== 'paid') await sendBookingInvoice(id);
    } else if (action === 'reject') {
      if (booking.payment_status === 'paid' && booking.payment_method === 'online') {
        return NextResponse.json(
          { error: 'Booking yang sudah lunas online tidak bisa ditolak langsung.' },
          { status: 400 }
        );
      }
      // Cash bookings are refunded in full at the desk; the Hub books the money in and out again.
      if (await closeBooking(id, 'cancelled') === 'extra') return NextResponse.json({ error: EXTRA_FIRST }, { status: 409 });

      // Auto-promote next paid pending queue booking on the same PC when the active one leaves
      if (booking.status === 'active') {
        const { data: nextInLine } = await supabaseAdmin
          .from('bookings')
          .select('id')
          .eq('pc_id', booking.pc_id)
          .eq('status', 'pending')
          .eq('payment_status', 'paid')
          .order('paid_at', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (nextInLine) {
          await supabaseAdmin.from('bookings').update({ status: 'active' }).eq('id', nextInLine.id);
        }
      }

      // Check if there are other bookings for this PC, if not clear timer
      const { data: remainingBookings } = await supabaseAdmin.from('bookings').select('id').eq('pc_id', booking.pc_id);
      if (!remainingBookings || remainingBookings.length === 0) {
        await supabaseAdmin.from('pcs').update({
          expected_empty_time: null,
          status: 'available'
        }).eq('id', booking.pc_id);
      }

      // Clean up custom paket safely
      await cleanupCustomPaket(booking.paket_id, id);

      let resolvedPrice = paket?.price || 0;
      let resolvedName = paket?.name || 'Paket Booking';
      if (!resolvedPrice && booking.paket_id?.startsWith('custom-')) {
        resolvedPrice = parseInt(booking.paket_id.replace('custom-', '')) || 0;
        resolvedName = `Paket Custom Rp ${resolvedPrice.toLocaleString('id-ID')}`;
      }

      // Add to logs
      const log = {
        id: `log-batal-${crypto.randomUUID()}`,
        player_name: booking.player_name,
        pc_name: pc?.name || booking.pc_id,
        paket_name: resolvedName,
        price: resolvedPrice,
        start_time: booking.created_at,
        end_time: new Date().toISOString(),
        status: 'Batal'
      };
      await supabaseAdmin.from('logs').insert(log);

      await logActivity(req, {
        action: 'Batalkan Booking',
        target: pc?.name || booking.pc_id,
        details: `Pemain: ${booking.player_name} | Alasan: ${reason || 'Dibatalkan Kasir'}`
      });

    } else if (action === 'complete') {
      if (await closeBooking(id, 'completed') === 'extra') return NextResponse.json({ error: EXTRA_FIRST }, { status: 409 });

      // Auto-promote next paid pending queue booking on the same PC when the active one leaves
      if (booking.status === 'active') {
        const { data: nextInLine } = await supabaseAdmin
          .from('bookings')
          .select('id')
          .eq('pc_id', booking.pc_id)
          .eq('status', 'pending')
          .eq('payment_status', 'paid')
          .order('paid_at', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (nextInLine) {
          await supabaseAdmin.from('bookings').update({ status: 'active' }).eq('id', nextInLine.id);
        }
      }

      // Clear PC expected_empty_time and set status to available
      await supabaseAdmin.from('pcs').update({
        expected_empty_time: null,
        status: 'available'
      }).eq('id', booking.pc_id);

      // Clean up custom paket safely
      await cleanupCustomPaket(booking.paket_id, id);

      let resolvedPrice = paket?.price || 0;
      let resolvedName = paket?.name || 'Paket Booking';
      if (!resolvedPrice && booking.paket_id?.startsWith('custom-')) {
        resolvedPrice = parseInt(booking.paket_id.replace('custom-', '')) || 0;
        resolvedName = `Paket Custom Rp ${resolvedPrice.toLocaleString('id-ID')}`;
      }

      // Add to logs
      const log = {
        id: `log-selesai-${crypto.randomUUID()}`,
        player_name: booking.player_name,
        pc_name: pc?.name || booking.pc_id,
        paket_name: resolvedName,
        price: resolvedPrice,
        start_time: booking.created_at,
        end_time: new Date().toISOString(),
        status: 'Selesai'
      };
      await supabaseAdmin.from('logs').insert(log);

      await logActivity(req, {
        action: 'Tandai Masuk',
        target: pc?.name || booking.pc_id,
        details: `Pemain: ${booking.player_name} masuk ke unit PC | Paket: ${resolvedName}`
      });

    } else if (action === 'edit_paket' && customName && customPrice !== undefined) {
      await cleanupCustomPaket(booking.paket_id, id);

      const customPaketId = `paket-custom-${crypto.randomUUID()}`;
      await supabaseAdmin.from('pakets').insert({
        id: customPaketId,
        name: customName,
        price: Number(customPrice),
        is_custom: true
      });

      await supabaseAdmin.from('bookings').update({ paket_id: customPaketId }).eq('id', id);

      await logActivity(req, {
        action: 'Ubah Paket Booking',
        target: pc?.name || booking.pc_id,
        details: `Pemain: ${booking.player_name} | Paket Baru: ${customName} (Rp ${Number(customPrice).toLocaleString('id-ID')})`
      });
    } else if (action === 'edit_booking') {
      const { pc_id, player_name, paket_id, booking_type, scheduled_at, start_time } = body;
      const updates: any = {};
      if (pc_id) updates.pc_id = pc_id;
      if (player_name) updates.player_name = player_name;
      
      const isSlot = booking_type === 'slot' || booking_type === 'scheduled';

      // Convert time string to valid ISO timestamptz
      let validIso: string | null = null;
      if (scheduled_at) {
        validIso = scheduled_at;
      } else if (start_time && typeof start_time === 'string') {
        if (start_time.includes('T')) {
          validIso = start_time;
        } else if (start_time.includes(':')) {
          try {
            validIso = wibTodayIso(start_time);
          } catch (_) {}
        }
      }

      if (isSlot) {
        updates.booking_type = 'slot';
        updates.scheduled_at = validIso;
        updates.start_time = validIso;
      } else if (booking_type === 'queue') {
        updates.booking_type = 'queue';
        updates.scheduled_at = null;
        updates.start_time = null;
      } else {
        if (scheduled_at !== undefined) updates.scheduled_at = validIso;
        if (start_time !== undefined) updates.start_time = validIso;
      }

      if (paket_id) {
        if (paket_id !== booking.paket_id) {
          await cleanupCustomPaket(booking.paket_id, id);
        }
        updates.paket_id = paket_id;

        // Auto update booking_type jika paket baru punya fixed_start_time
        const { data: newPkt } = await supabaseAdmin.from('pakets').select('fixed_start_time').eq('id', paket_id).single();
        if (newPkt?.fixed_start_time && !booking_type) {
          updates.booking_type = 'slot';
          try {
            updates.scheduled_at = wibTodayIso(newPkt.fixed_start_time);
            updates.start_time = updates.scheduled_at;
          } catch (_) {}
        }
      }

      const { error: updateErr } = await supabaseAdmin.from('bookings').update(updates).eq('id', id);
      if (updateErr) {
        console.error('Update booking error:', updateErr);
        return updateFailed(updateErr, 400);
      }

      await logActivity(req, {
        action: 'Ubah Data Booking',
        target: pc?.name || booking.pc_id,
        details: `Pemain: ${player_name || booking.player_name}`
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await params;
    const { data: booking } = await supabaseAdmin.from('bookings').select('*').eq('id', id).single();
    if (booking) {
      if (await closeBooking(id, 'completed') === 'extra') return NextResponse.json({ error: EXTRA_FIRST }, { status: 409 });
      await cleanupCustomPaket(booking.paket_id, id);

      const { data: rem } = await supabaseAdmin.from('bookings').select('id').eq('pc_id', booking.pc_id);
      if (!rem || rem.length === 0) {
        await supabaseAdmin.from('pcs').update({ expected_empty_time: null, status: 'available' }).eq('id', booking.pc_id);
      }

      await logActivity(req, {
        action: 'Hapus Antrean',
        target: booking.pc_id,
        details: `Pemain: ${booking.player_name} dihapus dari antrean`
      });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Delete booking error:', err);
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 });
  }
}
