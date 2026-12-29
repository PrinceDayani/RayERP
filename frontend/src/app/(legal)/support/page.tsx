import type { Metadata } from 'next';
import { ContactDetails, LegalDocument, Section, TextLink } from '../LegalDocument';

export const metadata: Metadata = {
  title: 'Support | Ray Site and RayERP',
  description: 'Help with the Ray Site app and RayERP: signing in, attendance, location and contact details.',
};

export default function SupportPage() {
  return (
    <LegalDocument
      title="Support"
      intro={
        <p>
          Ray Site is the attendance and site reporting app for Ray Infrastructures staff. It works with the RayERP website.
          Most problems can be solved with the steps below.
        </p>
      }
    >
      <Section id="join" title="Joining for the first time">
        <ol>
          <li>Get the joining login from HR.</li>
          <li>In the app, tap &ldquo;First time? Join Ray Site&rdquo;, then find your name.</li>
          <li>Set your own email and password.</li>
          <li>Wait for your reporting manager to approve you, then sign in.</li>
        </ol>
      </Section>

      <Section id="sign-in" title="I can’t sign in">
        <ul>
          <li>
            <strong>Forgotten password:</strong> contact us or your RayERP administrator to have it reset.
          </li>
          <li>
            <strong>&ldquo;Locked to another phone&rdquo;:</strong> ask your reporting manager to reset your phone, then sign
            in on the new one.
          </li>
          <li>
            <strong>&ldquo;Not approved yet&rdquo;:</strong> your reporting manager still has to approve your account.
          </li>
        </ul>
      </Section>

      <Section id="location" title="The app can’t get my location">
        <ul>
          <li>Turn on location services, and allow location while using the app.</li>
          <li>Turn on Precise Location for Ray Site in your phone&rsquo;s settings.</li>
          <li>Step outside or near a window and try again.</li>
          <li>If the signal is still weak, send a manual attendance request from the app.</li>
        </ul>
      </Section>

      <Section id="offline" title="I had no network">
        <p>
          Check in or out as usual. The app saves the mark and sends it when you are back online. Open the app within 24
          hours; an older mark is sent as a manual request for approval instead.
        </p>
      </Section>

      <Section id="error-log" title="Something else went wrong">
        <p>
          Open Profile &amp; settings, tap &ldquo;Share error log&rdquo; and send us the file by email, with a short
          description of what happened.
        </p>
      </Section>

      <Section id="contact" title="Contact us">
        <ContactDetails subject="Ray Site support" />
        <p>
          For your data, see the <TextLink href="/privacy">Privacy Policy</TextLink> or{' '}
          <TextLink href="/account-deletion">delete your account</TextLink>.
        </p>
      </Section>
    </LegalDocument>
  );
}
