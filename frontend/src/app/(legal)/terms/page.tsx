import type { Metadata } from 'next';
import { COMPANY } from '@/lib/company';
import { ContactDetails, LegalDocument, Section, TextLink } from '../LegalDocument';

export const metadata: Metadata = {
  title: 'Terms of Use | Ray Site and RayERP',
  description: 'The terms for using the Ray Site app and RayERP.',
};

export default function TermsPage() {
  return (
    <LegalDocument
      title="Terms of Use"
      effectiveDate="29 December 2026"
      intro={
        <>
          <p>
            These terms apply to the <strong>Ray Site</strong> mobile app and the <strong>RayERP</strong> website, run by{' '}
            {COMPANY.legalName}{' '}
            (&ldquo;Ray&rdquo;, &ldquo;we&rdquo;). By using either one, you agree to them.
          </p>
          <p>
            They do not replace your employment contract or any other contract you have with Ray. If the two conflict, that
            contract applies.
          </p>
        </>
      }
    >
      <Section id="who" title="Who can use it">
        <p>
          Ray Site and RayERP are for Ray&rsquo;s staff and others Ray has authorised. You must be at least 18. An account
          works only after Ray approves it. There is no charge for the app; your mobile operator&rsquo;s data charges may
          apply.
        </p>
      </Section>

      <Section id="account" title="Your account">
        <ul>
          <li>Give correct details, and join only under your own name.</li>
          <li>Keep your password private and do not let anyone else use your account.</li>
          <li>
            A Ray Site account works on one phone at a time. If you change phones, ask your reporting manager to reset it.
          </li>
          <li>Tell us at once if your phone is lost or you think someone else has used your account.</li>
        </ul>
      </Section>

      <Section id="use" title="Using it properly">
        <p>You must not:</p>
        <ul>
          <li>mark attendance for someone else, or use a false location, time or photo;</li>
          <li>enter information you know is wrong or misleading;</li>
          <li>upload anything unlawful, abusive or that infringes someone else&rsquo;s rights;</li>
          <li>photograph people or places where you are not allowed to;</li>
          <li>share confidential company information with people who should not have it; or</li>
          <li>try to bypass security, reach data you are not authorised to see, or disrupt the service.</li>
        </ul>
        <p>Do not use the app while driving, operating machinery or anywhere it would be unsafe.</p>
      </Section>

      <Section id="emergency" title="Not an emergency service">
        <p>
          A safety report in the app does not call for help. In an emergency, call 112 and tell your site in-charge first.
        </p>
      </Section>

      <Section id="content" title="Records and ownership">
        <p>
          The software, its design and the Ray name and logo belong to Ray or its licensors. We give you a personal,
          non-transferable right to use the app for your work with Ray while you are authorised. Work records you enter are
          kept and used by Ray as described in the <TextLink href="/privacy">Privacy Policy</TextLink>.
        </p>
      </Section>

      <Section id="availability" title="Availability and changes">
        <p>
          We work to keep the service running and accurate, but cannot promise it will always be available or free of
          errors. Location accuracy depends on your phone and surroundings. If you cannot mark attendance, send a manual
          request or tell your reporting manager. We may update, change or stop features.
        </p>
      </Section>

      <Section id="ending" title="Suspending or ending access">
        <p>
          We may suspend or close an account when someone stops working with Ray, breaks these terms or puts security at
          risk. You can stop using the app at any time and ask for your account to be deleted on the{' '}
          <TextLink href="/account-deletion">account deletion</TextLink> page.
        </p>
      </Section>

      <Section id="liability" title="Liability">
        <p>
          As far as the law allows, the service is provided as it is, and Ray is not liable for indirect losses from using
          it or being unable to use it. Nothing here limits liability that cannot be limited by law, or your rights as an
          employee.
        </p>
      </Section>

      <Section id="apple" title="If you got the app from the Apple App Store">
        <ul>
          <li>These terms are between you and Ray, not Apple. Ray, not Apple, is responsible for the app and its content.</li>
          <li>
            You may use the app on Apple devices that you own or control, as the App Store&rsquo;s Usage Rules allow,
            including through Family Sharing or volume purchasing where those apply.
          </li>
          <li>Apple has no duty to provide maintenance or support for the app.</li>
          <li>
            If the app fails to meet a warranty that applies, you may tell Apple, and Apple will refund the purchase price,
            if any. As far as the law allows, Apple has no other warranty obligation.
          </li>
          <li>
            Ray, not Apple, handles any claims about the app, including product liability, legal compliance, consumer
            protection, privacy and intellectual property claims.
          </li>
          <li>
            You confirm that you are not in a country under a US Government embargo or designated as supporting terrorism,
            and are not on a US Government list of prohibited or restricted parties.
          </li>
          <li>You must follow any third-party terms that apply when you use the app, such as your mobile data plan.</li>
          <li>Apple and its subsidiaries are third-party beneficiaries of these terms and may enforce them against you.</li>
        </ul>
      </Section>

      <Section id="law" title="Governing law">
        <p>Indian law governs these terms, and the courts at Ahmedabad, Gujarat have jurisdiction.</p>
      </Section>

      <Section id="changes" title="Changes to these terms">
        <p>
          We may update these terms and will change the date at the top when we do. We will tell users about important
          changes in the app or by email.
        </p>
      </Section>

      <Section id="contact" title="Contact">
        <ContactDetails subject="Terms of Use" />
      </Section>
    </LegalDocument>
  );
}
