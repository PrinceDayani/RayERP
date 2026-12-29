import React from 'react';
import { COMPANY } from '@/lib/company';

interface LegalDocumentProps {
  title: string;
  intro: React.ReactNode;
  /** Shown as given, e.g. "29 December 2026". */
  effectiveDate?: string;
  children: React.ReactNode;
}

export function LegalDocument({ title, intro, effectiveDate, children }: LegalDocumentProps) {
  return (
    <article>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
      {effectiveDate && <p className="mt-2 text-sm text-muted-foreground">Effective {effectiveDate}</p>}
      <div className="mt-6 space-y-3 leading-relaxed">{intro}</div>
      {children}
    </article>
  );
}

export function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section
      id={id}
      className="mt-10 scroll-mt-6 space-y-3 leading-relaxed [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6"
    >
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

const linkClass = 'font-medium text-primary dark:text-red-400 underline underline-offset-4 break-words';

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className={linkClass}>
      {children}
    </a>
  );
}

/** Email link; [subject] pre-fills the message. */
export function EmailLink({ subject }: { subject?: string }) {
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
  return <TextLink href={`mailto:${COMPANY.email}${query}`}>{COMPANY.email}</TextLink>;
}

export function ContactDetails({ subject }: { subject?: string }) {
  return (
    <address className="rounded-lg border border-border bg-card p-4 not-italic">
      <p className="font-medium">{COMPANY.legalName}</p>
      <p>{COMPANY.address}</p>
      <p>
        Email: <EmailLink subject={subject} />
      </p>
      <p>
        Phone: <TextLink href={COMPANY.phoneHref}>{COMPANY.phone}</TextLink>
      </p>
    </address>
  );
}
