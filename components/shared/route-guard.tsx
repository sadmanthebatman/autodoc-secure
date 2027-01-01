'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { homeFor, useRole, type Role } from '@/lib/role-context';

const AREAS: [string, Role][] = [['/admin', 'admin'], ['/garage', 'garage'], ['/mechanic', 'mechanic']];

/** Sends visitors to the right page. The real protection is on the server, in route(). */
export function RouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { role, ready } = useRole();

  const isLogin = pathname === '/admin/login';
  const area = AREAS.find(([path]) => pathname.startsWith(path));
  const target = isLogin || !ready ? null : !role ? '/login' : area && area[1] !== role ? homeFor(role) : null;

  useEffect(() => { if (target) router.replace(target); }, [target, router]);

  if (!isLogin && (!ready || target)) return <div className="h-screen animate-pulse bg-[#F7F5F2]" aria-label="Loading" />;
  return <>{children}</>;
}
