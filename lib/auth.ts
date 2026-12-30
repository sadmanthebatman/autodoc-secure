import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { sql } from './db';
import { HttpError, forbidden, invalid } from './errors';
import { security } from './security/server';
import { UserModel, type Account } from '@/models/user.model';
import type { Role } from './types';

const MAX_BODY = 1_000_000;

export interface Context {
  req: NextRequest;
  params: Record<string, string>;
  body: Record<string, any>;
  /** The signed-in user. Routes marked 'public' must not use it. */
  user: Account;
  userAgent: string;
  sessionToken: string | undefined;
  /** Sets the session cookie for this browser tab, or removes it with null. */
  setSession: (token: string | null) => void;
}

/**
 * Every API route is created with this function, so none can forget the access check.
 * `access` is 'public', 'signed-in', or the list of roles that may use the route (RBAC).
 */
export function route(access: 'public' | 'signed-in' | Role[], handler: (context: Context) => Promise<unknown>) {
  return async (req: NextRequest, { params = {} }: { params?: Record<string, string> } = {}) => {
    let session: string | null | undefined;
    const cookie = sessionCookieName(req);
    const respond = (response: NextResponse) => {
      if (cookie && session !== undefined) {
        response.cookies.set(cookie, session ?? '', {
          httpOnly: true, // page scripts cannot read the token, so XSS cannot steal it
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'strict',
          path: '/api',
          maxAge: session ? 8 * 60 * 60 : 0,
        });
      }
      response.headers.set('Cache-Control', response.headers.get('Cache-Control') ?? 'no-store');
      return response;
    };

    try {
      const context = {
        req, params, userAgent: req.headers.get('user-agent') ?? '',
        sessionToken: cookie && req.cookies.get(cookie)?.value,
        setSession: (token: string | null) => { session = token; },
      } as Context;
      if (access !== 'public') {
        context.user = await signedInUser(context);
        if (access !== 'signed-in' && !access.includes(context.user.role)) throw forbidden();
      }
      context.body = await readBody(req);
      const result = await handler(context);
      if (result instanceof NextResponse) return respond(result);
      return respond(new NextResponse(toJson({ success: true, data: result ?? null }, req), { headers: { 'Content-Type': 'application/json' } }));
    } catch (error) {
      const [status, message] = describe(error);
      if (status === 500) console.error(`${req.method} ${req.nextUrl.pathname}`, error);
      return respond(NextResponse.json({ success: false, error: message }, { status }));
    }
  };
}

/**
 * Each browser tab has its own session cookie, chosen by the X-Tab-Id header.
 * Other websites cannot send that header, so they cannot make requests in the user's name (CSRF).
 */
function tabId(req: NextRequest): string | null {
  // <img> tags cannot send headers, so photo links carry the tab id. It is not a secret.
  const id = req.headers.get('x-tab-id') ?? (req.nextUrl.pathname.startsWith('/api/photos/') ? req.nextUrl.searchParams.get('tab') : null);
  return id && /^[a-z0-9]{16,40}$/.test(id) ? id : null;
}
function sessionCookieName(req: NextRequest) {
  const id = tabId(req);
  return id ? `autodoc_${id}` : undefined;
}

async function signedInUser({ sessionToken, userAgent }: Context): Promise<Account> {
  const { sessions } = await security();
  const session = await sessions.verify(sessionToken, 'full', userAgent);
  const user = session && (await UserModel.findById(session.userId));
  if (!user) throw new HttpError(401, 'Please sign in');
  if (user.status !== 'active') throw forbidden('This account is suspended');
  return user;
}

async function readBody(req: NextRequest): Promise<Record<string, any>> {
  if (req.method === 'GET') return {};
  const text = await req.text();
  if (!text) return {};
  if (text.length > MAX_BODY) throw new HttpError(413, 'The request is too large');
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch { /* handled below */ }
  throw invalid('The request is not valid JSON');
}

/** Turns stored photo references into links that work in this tab. */
function toJson(value: unknown, req: NextRequest): string {
  const tab = tabId(req);
  return JSON.stringify(value, (_key, item) => {
    const id = typeof item === 'string' && /^photo:(photo-[0-9a-f]+)$/.exec(item)?.[1];
    return id ? `/api/photos/${id}?tab=${tab}` : item;
  });
}

function describe(error: unknown): [number, string] {
  if (error instanceof HttpError) return [error.status, error.message];
  // Compared by name, because Next.js may load a class more than once.
  if (error instanceof Error && ['ConfigError', 'IntegrityError'].includes(error.name)) return [500, error.message];
  return [500, 'Something went wrong on the server'];
}

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;

/**
 * Counts an attempt before the password or code is checked, so many guesses at once cannot slip through.
 * After five failures in a row, the account is locked for 15 minutes. Call clearAttempts() on success.
 */
export async function countAttempt(name: string): Promise<void> {
  const now = Date.now();
  const [row] = await sql`
    INSERT INTO login_attempts AS a (name, failures, locked_until) VALUES (${name}, 1, 0)
    ON CONFLICT (name) DO UPDATE SET
      failures = CASE WHEN a.locked_until > 0 AND a.locked_until <= ${now} THEN 1 ELSE a.failures + 1 END,
      locked_until = CASE
        WHEN a.locked_until > ${now} THEN a.locked_until
        WHEN a.locked_until = 0 AND a.failures >= ${MAX_FAILURES} THEN ${now + LOCK_MS}
        ELSE 0 END
    RETURNING locked_until`;
  if (Number(row.locked_until) > now) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
}

export const clearAttempts = (name: string) => sql`DELETE FROM login_attempts WHERE name = ${name}`;
