import emailService from '../../../services/emailService';
import { getCompanyName } from '../../organization/profile/profileService';
import { ChannelOutcome, NOT_CONFIGURED, OutgoingMessage, Recipient, SENT, failed, skipped } from '../notificationTypes';

// Same test the rest of the app uses for "SMTP is set up".
export const emailConfigured = (): boolean => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);

/** Absolute URL for an in-app path, when FRONTEND_URL is set. */
const absoluteLink = (link?: string): string | undefined => {
  const base = (process.env.FRONTEND_URL || '').replace(/\/+$/, '');
  return link && base ? `${base}${link}` : undefined;
};

export const sendEmail = async (recipient: Recipient, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  if (!emailConfigured()) return skipped(NOT_CONFIGURED);
  if (!recipient.email) return skipped('no email address');

  try {
    const company = await getCompanyName();
    const url = absoluteLink(msg.link);
    const body =
      `<p>${escapeHtml(msg.message)}</p>` +
      (url ? `<p><a href="${escapeHtml(url)}">Open in ${escapeHtml(company)}</a></p>` : '');

    // emailService has no general-purpose send; its configured transport and notice layout are
    // reused here rather than building a second SMTP transport.
    await emailService['transporter'].sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: recipient.email,
      subject: `${msg.title} - ${company}`,
      text: url ? `${msg.message}\n\n${url}` : msg.message,
      html: emailService['getNoticeTemplate'](company, escapeHtml(msg.title), body)
    });
    return SENT;
  } catch (error: any) {
    return failed(`SMTP: ${error?.message || 'send failed'}`.slice(0, 300));
  }
};
