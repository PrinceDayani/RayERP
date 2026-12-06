// Firebase Phone Auth for phone + OTP login. Firebase only proves the user owns the number;
// the RayERP session comes from POST /api/auth/login/phone with the resulting ID token.
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, signOut, type ConfirmationResult } from 'firebase/auth';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/** SMS sign-in is on only when the Firebase web config was provided at build time. */
export const smsLoginAvailable = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

const firebaseAuth = () => getAuth(getApps()[0] ?? initializeApp(firebaseConfig));

let recaptcha: RecaptchaVerifier | null = null;

/** Sends the SMS code to an E.164 number. containerId is an empty element that hosts the invisible reCAPTCHA. */
export async function sendSmsCode(phoneE164: string, containerId: string): Promise<ConfirmationResult> {
  const auth = firebaseAuth();
  recaptcha ??= new RecaptchaVerifier(auth, containerId, { size: 'invisible' });
  try {
    return await signInWithPhoneNumber(auth, phoneE164, recaptcha);
  } catch (error) {
    // A reCAPTCHA widget cannot be reused after a failed attempt
    recaptcha.clear();
    recaptcha = null;
    throw error;
  }
}

/** Checks the SMS code and returns the Firebase ID token to exchange for a RayERP session. */
export async function confirmSmsCode(confirmation: ConfirmationResult, code: string): Promise<string> {
  const credential = await confirmation.confirm(code);
  const idToken = await credential.user.getIdToken();
  // The RayERP session takes over; do not leave a Firebase session in the browser
  await signOut(firebaseAuth());
  return idToken;
}

/** Firebase error code -> message for staff. */
export function smsErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code;
  switch (code) {
    case 'auth/invalid-phone-number':
      return 'That mobile number is not valid.';
    case 'auth/too-many-requests':
      return 'Too many attempts from this device. Try again later or use the email code.';
    case 'auth/invalid-verification-code':
      return 'Wrong code. Check the SMS and try again.';
    case 'auth/code-expired':
      return 'The code has expired. Send a new one.';
    case 'auth/quota-exceeded':
      return 'SMS limit reached for today. Use the email code or your password.';
    default:
      return 'Could not verify the phone number. Try again or use the email code.';
  }
}
