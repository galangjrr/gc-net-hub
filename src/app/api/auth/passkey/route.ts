import { NextResponse } from 'next/server';
import { verifyOwnerPasskey, createOwnerPasskeyToken, isOwnerAuthorized, isAdminRequest } from '@/lib/auth';
import { logActivity } from '@/lib/activity-log';

export const dynamic = 'force-dynamic';

const passkeyAttempts = new Map<string, { count: number; lockUntil: number }>();

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') || '127.0.0.1';
}

function checkPasskeyLimit(ip: string): { allowed: boolean; waitMinutes?: number } {
  const now = Date.now();
  const rec = passkeyAttempts.get(ip);
  if (!rec) return { allowed: true };
  if (rec.lockUntil > now) {
    return { allowed: false, waitMinutes: Math.ceil((rec.lockUntil - now) / 60000) };
  }
  if (rec.lockUntil > 0 && rec.lockUntil <= now) {
    passkeyAttempts.delete(ip);
  }
  return { allowed: true };
}

function recordPasskeyFailure(ip: string) {
  const now = Date.now();
  const rec = passkeyAttempts.get(ip) || { count: 0, lockUntil: 0 };
  rec.count += 1;
  if (rec.count >= 5) rec.lockUntil = now + 15 * 60 * 1000;
  passkeyAttempts.set(ip, rec);
}

export async function GET(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ authenticated: false, authorized: false }, { status: 401 });
  }

  const authorized = isOwnerAuthorized(req);
  return NextResponse.json({ authenticated: true, authorized });
}

export async function POST(req: Request) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: 'Sesi kasir tidak valid' }, { status: 401 });
  }

  const ip = getClientIp(req);
  const limit = checkPasskeyLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak percobaan Master Passkey. Coba lagi dalam ${limit.waitMinutes} menit.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const { passkey } = body;

    if (!passkey || typeof passkey !== 'string') {
      return NextResponse.json({ error: 'Master Passkey wajib diisi' }, { status: 400 });
    }

    const isValid = verifyOwnerPasskey(passkey);
    if (!isValid) {
      recordPasskeyFailure(ip);
      await logActivity(req, {
        action: 'Gagal Buka Brankas Akun',
        target: 'Kelola Akun Staf',
        details: 'Percobaan Master Passkey tidak cocok'
      });
      return NextResponse.json({ error: 'Master Passkey salah. Akses ditolak.' }, { status: 403 });
    }

    passkeyAttempts.delete(ip);

    // Buat token passkey berlaku 1 jam (3600 detik)
    const token = createOwnerPasskeyToken(3600);

    await logActivity(req, {
      action: 'Buka Brankas Akun',
      target: 'Kelola Akun Staf',
      details: 'Otorisasi Master Passkey Pemilik berhasil'
    });

    const res = NextResponse.json({ success: true, message: 'Otorisasi Pemilik berhasil' });

    res.cookies.set('owner_passkey_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 3600,
    });

    return res;
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal memverifikasi passkey' }, { status: 500 });
  }
}
