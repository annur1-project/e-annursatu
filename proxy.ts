import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  SESSION_COOKIE_MAX_AGE,
  buildSupabaseCookieOptions,
  isAnnurHostname,
} from '@/lib/supabase';

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!url || !anonKey) {
    return response;
  }

  const requestHost = (
    request.headers.get('x-forwarded-host')?.split(',')[0] ||
    request.headers.get('host') ||
    request.nextUrl.hostname ||
    ''
  ).trim();
  const isProdDomain = isAnnurHostname(requestHost);
  const baseCookieOptions = buildSupabaseCookieOptions(requestHost);

  const supabase = createServerClient(url, anonKey, {
    cookieOptions: baseCookieOptions,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          const isDeleting = !value || options?.maxAge === 0;
          const mergedOptions = {
            ...options,
            ...baseCookieOptions,
            maxAge: isDeleting ? 0 : SESSION_COOKIE_MAX_AGE,
          };
          if (!isProdDomain) {
            delete mergedOptions.domain;
            delete mergedOptions.secure;
          }
          response.cookies.set(name, value, mergedOptions);
        });
      },
    },
  });

  // Auto-refresh token sesi di sisi server agar cookie 30 hari selalu diperbarui.
  // Hybrid SSO: jangan redirect paksa ke Portal bila sesi belum ada.
  try {
    await supabase.auth.getUser();
  } catch {
    // Abaikan gangguan sementara agar navigasi halaman tetap berjalan normal.
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest|json|js|css|woff2)$).*)',
  ],
};
