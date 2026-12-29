import type { Metadata } from 'next';
import { COMPANY, TECHNOLOGY_PROVIDER } from '@/lib/company';
import { ContactDetails, LegalDocument, Section, TextLink } from '../LegalDocument';

export const metadata: Metadata = {
  title: 'Privacy Policy | Ray Site and RayERP',
  description: 'What personal data the Ray Site app and RayERP collect, why, who sees it and how to have it corrected or deleted.',
};

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="Privacy Policy"
      effectiveDate="30 December 2026"
      intro={
        <>
          <p>
            This policy covers the <strong>Ray Site</strong> mobile app and the <strong>RayERP</strong> website at
            erp.rayinfra.in. Both are run by {COMPANY.legalName}{' '}
            (&ldquo;Ray&rdquo;, &ldquo;we&rdquo;) for its own staff
            and the people who work with it.
          </p>
          <p>
            In short: we collect what is needed to record attendance, run projects and manage employment. We do not show
            ads, sell personal data, or track you across other companies&rsquo; apps and websites.
          </p>
        </>
      }
    >
      <Section id="collect" title="What Ray Site collects">
        <ul>
          <li>
            <strong>Account details:</strong> your name, email address, role, employee code, reporting line and, where HR
            has it, your phone number. Your password is stored only in hashed form.
          </li>
          <li>
            <strong>Precise location:</strong> taken when you check in, check out, take a site report photo or report a
            safety incident. We store the coordinates, their accuracy, the address, the time, and whether the phone
            reported a mock location. If your work location has a set boundary, we also store your distance from it. The
            app does not follow your location in the background or between these actions.
          </li>
          <li>
            <strong>Photos:</strong> the selfie or site photo you take when marking attendance, and photos you add to site
            reports and safety incidents. The app stamps them with your name, the time and the location. We do not run
            facial recognition on them. Attendance photos also carry a hidden code, so a shared copy can be traced back to
            its record. The app does not read your photo library.
          </li>
          <li>
            <strong>Work records you enter:</strong> attendance and correction requests, timesheets, leave requests and
            their reasons, daily site reports, material requests, safety incidents and announcements. A leave reason or an
            incident report can include health information if you write it there.
          </li>
          <li>
            <strong>Device and sign-in details:</strong> an identifier for your phone, which limits your account to one
            phone; basic device details such as operating system, screen size and time zone; IP address; and sign-in
            times.
          </li>
          <li>
            <strong>Notification token:</strong> if push notifications are on, a token that lets us send them to your
            phone. It is removed when you sign out.
          </li>
        </ul>
        <p>
          The app keeps an error log on your phone. It is sent to us only if you choose to share it from Profile &amp;
          settings.
        </p>
      </Section>

      <Section id="erp" title="What RayERP also holds">
        <p>Depending on your role, the RayERP website also holds:</p>
        <ul>
          <li>
            employment records: contact and emergency contact details, date of birth, qualifications, documents, salary,
            bank account, provident fund and tax details;
          </li>
          <li>attendance times imported from office attendance machines (times only, not fingerprints or face data);</li>
          <li>business contact details of clients, vendors, subcontractors and their workers;</li>
          <li>messages, files and comments you add; and</li>
          <li>a log of actions taken in the system, with the account, time and IP address.</li>
        </ul>
        <p>
          The website uses a cookie and browser storage to keep you signed in and remember your settings. It uses no
          advertising or analytics cookies.
        </p>
      </Section>

      <Section id="use" title="Why we use it">
        <ul>
          <li>to sign you in and keep accounts secure;</li>
          <li>to record and verify attendance, working hours and leave, and to run payroll;</li>
          <li>to manage projects, sites, materials and safety;</li>
          <li>to send work notifications and reminders;</li>
          <li>to find and fix faults, and prevent misuse; and</li>
          <li>to meet employment, tax, safety and other legal duties.</li>
        </ul>
        <p>
          We process this data for employment purposes, with your consent where the law requires it, and to meet legal
          obligations.
        </p>
      </Section>

      <Section id="permissions" title="Phone permissions">
        <ul>
          <li>
            <strong>Location (while using the app):</strong> needed to mark attendance on the phone. Without it, you can
            send a manual attendance request.
          </li>
          <li>
            <strong>Camera:</strong> to take attendance, site and safety photos.
          </li>
          <li>
            <strong>Notifications:</strong> optional, for reminders and work updates.
          </li>
          <li>
            <strong>Add to Photos (iPhone):</strong> optional, used only when you save a stamped photo.
          </li>
        </ul>
        <p>You can change these at any time in your phone&rsquo;s settings.</p>
      </Section>

      <Section id="share" title="Who can see it">
        <ul>
          <li>
            <strong>Inside Ray:</strong> your reporting manager, management, HR and administrators, according to their
            role. Pay and bank details need separate permission.
          </li>
          <li>
            <strong>Our technology provider:</strong> {TECHNOLOGY_PROVIDER}, which builds and maintains the software for
            us.
          </li>
          <li>
            <strong>Service providers that run the system:</strong> Railway (hosting), MongoDB Atlas (database), Google
            Firebase (push notifications and, when switched on, SMS sign-in), our email provider, and Shorebird (app
            updates, which receives basic app and device details).
          </li>
          <li>
            <strong>Apple or Google:</strong>{' '}
            your phone&rsquo;s own mapping service turns coordinates into a readable
            address.
          </li>
          <li>
            <strong>Authorities and advisers:</strong> when the law requires it, or for audit, payroll and legal work.
          </li>
        </ul>
        <p>
          If you share a stamped photo or report through WhatsApp or another app, that app&rsquo;s own privacy policy
          applies to the copy you send.
        </p>
        <p>
          Our application servers are in Singapore, and some of these providers process data in other countries, so your data may
          be handled outside India.
        </p>
      </Section>

      <Section id="retention" title="How long we keep it">
        <ul>
          <li>
            <strong>Account, attendance and employment records,</strong> including attendance locations: while
            you work with us, and afterwards for as long as they are needed for payroll, tax, audit, safety, disputes or
            other legal duties.
          </li>
          <li>
            <strong>Attendance photos:</strong> 7 days, then deleted. We keep only the code that identifies each photo.
          </li>
          <li>
            <strong>Activity logs:</strong> 90 days.
          </li>
          <li>
            <strong>Audit logs:</strong> up to seven years.
          </li>
          <li>
            <strong>Backups:</strong> deleted data can remain in backups until they are replaced, normally within a month.
          </li>
          <li>
            <strong>On your phone:</strong> temporary photos and reports are cleared when you sign out. Attendance marks
            and photos not yet sent stay on the phone until they are sent.
          </li>
        </ul>
      </Section>

      <Section id="security" title="How we protect it">
        <p>
          Data is sent over encrypted connections, passwords are hashed, sign-in tokens are kept in the phone&rsquo;s
          secure storage, and access depends on each person&rsquo;s role. No system is completely secure; if a breach
          affects your data, we will notify you and the authorities as the law requires.
        </p>
      </Section>

      <Section id="rights" title="Your rights">
        <p>
          Under Indian law, including the Digital Personal Data Protection Act, 2023 as it comes into force, you can ask
          us to:
        </p>
        <ul>
          <li>tell you what personal data we hold about you and who it has been shared with;</li>
          <li>correct, complete or update it;</li>
          <li>delete data we no longer need to keep;</li>
          <li>withdraw a consent you gave, which does not affect what was done before; and</li>
          <li>record someone to act for you if you die or cannot act yourself.</li>
        </ul>
        <p>
          Write to us using the details below. We may need to confirm who you are first. If you are not satisfied with our
          answer, you can complain to the Data Protection Board of India. To close your account, see{' '}
          <TextLink href="/account-deletion">account deletion</TextLink>.
        </p>
      </Section>

      <Section id="children" title="Children">
        <p>Ray Site and RayERP are for work and are not intended for anyone under 18.</p>
      </Section>

      <Section id="changes" title="Changes to this policy">
        <p>
          We will update this page when our practices change and change the date at the top. We will tell users about
          important changes in the app or by email.
        </p>
      </Section>

      <Section id="contact" title="Privacy questions and complaints">
        <ContactDetails subject="Privacy request" />
      </Section>
    </LegalDocument>
  );
}
