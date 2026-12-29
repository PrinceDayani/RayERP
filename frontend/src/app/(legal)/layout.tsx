import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { COMPANY } from '@/lib/company';

const pages = [
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms of Use' },
  { href: '/account-deletion', label: 'Account deletion' },
  { href: '/support', label: 'Support' },
];

/** Public pages, readable without signing in: the app stores link to them. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4 sm:px-6">
          <Link href="/support" className="flex items-center gap-3 self-start">
            <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-border bg-white p-1.5">
              <Image src="/RAYlogo.webp" alt="" width={36} height={36} className="object-contain" />
            </span>
            <span className="font-semibold">Ray Site and RayERP</span>
          </Link>
          <nav aria-label="Legal and support" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {pages.map((page) => (
              <Link key={page.href} href={page.href} className="py-1 text-muted-foreground hover:text-foreground hover:underline">
                {page.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">{children}</main>
      <footer className="border-t border-border">
        <p className="mx-auto max-w-3xl px-4 py-6 text-sm text-muted-foreground sm:px-6">{COMPANY.legalName}</p>
      </footer>
    </div>
  );
}
