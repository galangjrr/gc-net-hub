import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getAdminSession, getMemberUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const adminSession = getAdminSession(request);
    const memberUser = adminSession ? null : await getMemberUser(request);

    if (!adminSession && !memberUser) {
      return NextResponse.json({ success: false, error: 'Autentikasi diperlukan untuk membaca obrolan.' }, { status: 401 });
    }

    let query = supabaseAdmin
      .from('chat_messages')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(100);

    if (memberUser) {
      // Member hanya boleh melihat pesan miliknya sendiri dan balasan operator
      const safeId = memberUser.id.replace(/[^a-zA-Z0-9_-]/g, '');
      query = query.or(`sender_id.eq.${safeId},sender_role.eq.operator`);
    } else if (adminSession) {
      const { searchParams } = new URL(request.url);
      const requestedSender = searchParams.get('sender_id');
      if (requestedSender) {
        const safeId = requestedSender.replace(/[^a-zA-Z0-9_-]/g, '');
        if (safeId) {
          query = query.or(`sender_id.eq.${safeId},sender_role.eq.operator`);
        }
      }
    }

    const { data, error } = await query;

    if (error) {
      if (error.code === 'PGRST205') {
        return NextResponse.json({ success: true, data: [], note: 'Table pending migration' });
      }
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, data: data || [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const adminSession = getAdminSession(request);
    const memberUser = adminSession ? null : await getMemberUser(request);

    if (!adminSession && !memberUser) {
      return NextResponse.json({ success: false, error: 'Autentikasi diperlukan untuk mengirim pesan.' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { message, sender_name } = body;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return NextResponse.json({ success: false, error: 'Pesan tidak boleh kosong' }, { status: 400 });
    }

    const sanitizedMessage = message.trim().slice(0, 1000);

    // Identitas dan role selalu ditentukan dari sesi server, bukan dari body client
    const resolvedSenderId = adminSession ? `op-${adminSession.user}` : memberUser!.id;
    const resolvedRole: 'operator' | 'member' = adminSession ? 'operator' : 'member';
    const fallbackMemberName =
      (typeof memberUser?.user_metadata?.full_name === 'string' && memberUser.user_metadata.full_name) ||
      (typeof memberUser?.user_metadata?.name === 'string' && memberUser.user_metadata.name) ||
      (typeof sender_name === 'string' && sender_name.trim()) ||
      'Member';
    const resolvedSenderName = (adminSession ? adminSession.user : fallbackMemberName).slice(0, 60);

    const { data, error } = await supabaseAdmin
      .from('chat_messages')
      .insert([
        {
          sender_id: resolvedSenderId,
          sender_name: resolvedSenderName,
          sender_role: resolvedRole,
          message: sanitizedMessage,
          is_read: false,
        },
      ])
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST205') {
        return NextResponse.json({
          success: true,
          data: {
            id: `temp-${Date.now()}`,
            sender_id: resolvedSenderId,
            sender_name: resolvedSenderName,
            sender_role: resolvedRole,
            message: sanitizedMessage,
            created_at: new Date().toISOString(),
            is_read: false,
          },
          note: 'Table pending migration',
        });
      }
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
}
