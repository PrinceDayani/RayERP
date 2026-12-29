import type { Metadata } from 'next';
import { COMPANY } from '@/lib/company';
import { ContactDetails, EmailLink, LegalDocument, Section, TextLink } from '../LegalDocument';

export const metadata: Metadata = {
  title: 'Delete your account | Ray Site and RayERP',
  description: 'How to have your Ray Site or RayERP account and personal data deleted.',
};

const SUBJECT = 'Delete my Ray Site account';

export default function AccountDeletionPage() {
  return (
    <LegalDocument
      title="Delete your account"
      intro={
        <p>
          You can ask {COMPANY.legalName} to delete your Ray Site and RayERP account, and personal data we no longer need to
          keep, whether or not you still work with us. The same account is used for both.
        </p>
      }
    >
      <Section id="request" title="How to ask">
        <p>
          <strong>In the Ray Site app:</strong> open Profile &amp; settings, tap &ldquo;Delete my account&rdquo;, enter your
          password and send the request. You can cancel it there until it is carried out. We email you when it is done.
        </p>
        <p>
          <strong>If you can&rsquo;t sign in:</strong>
        </p>
        <ol>
          <li>
            Email <EmailLink subject={SUBJECT} /> with the subject &ldquo;{SUBJECT}&rdquo;, from the email address you sign
            in with if you can.
          </li>
          <li>Include your full name and, if you know it, your employee code. Never send your password.</li>
          <li>We confirm that the request is from you, delete the account and reply when it is done.</li>
        </ol>
        <p>
          If any attendance or photos are still waiting to be sent from your phone, open the app while online first so they
          are not lost. Removing the app from your phone does not delete your account.
        </p>
      </Section>

      <Section id="deleted" title="What is deleted">
        <ul>
          <li>your sign-in account: login email, login phone number and password;</li>
          <li>the link between your account and your phone, and its notification token; and</li>
          <li>other personal data that we have no legal or business need to keep.</li>
        </ul>
        <p>You will no longer be able to sign in to Ray Site or RayERP. This cannot be undone.</p>
      </Section>

      <Section id="kept" title="What we may keep">
        <p>
          We keep records needed for payroll, tax, audit, safety, disputes or other legal duties, for as long as those
          duties last. These can include employment and pay records, attendance with its locations and photos, leave,
          timesheets, site reports and safety incidents. System logs and backups are removed on the schedule in the{' '}
          <TextLink href="/privacy#retention">Privacy Policy</TextLink>.
        </p>
      </Section>

      <Section id="partial" title="Deleting some data only">
        <p>
          To have particular data corrected or deleted without closing your account, write to the same address and tell us
          what it is.
        </p>
      </Section>

      <Section id="contact" title="Contact">
        <ContactDetails subject={SUBJECT} />
      </Section>
    </LegalDocument>
  );
}
