"use client";

import { useEffect, useState } from "react";
import type { ConfirmationResult } from "firebase/auth";
import { useAuth } from "@/contexts/AuthContext";
import { sendSmsCode, confirmSmsCode, smsErrorMessage, smsLoginAvailable } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, LogIn, Mail, MessageSquare, Phone } from "lucide-react";

const RESEND_SECONDS = 60;
const INDIAN_MOBILE = /^[6-9]\d{9}$/;
const inputClass =
  "h-12 rounded-xl bg-muted/30 border-border/50 text-sm transition-all duration-300 focus:bg-background focus:shadow-md focus:shadow-primary/10 dark:bg-white/5 dark:border-white/10 dark:text-white dark:focus:bg-white/10";

// phone: enter number; sms: enter the Firebase SMS code; email: enter the code emailed by the backend
type Step = "phone" | "sms" | "email";

export default function PhoneLoginForm({ onSuccess }: { onSuccess: () => void }) {
  const { loginWithPhone, loginWithEmailCode } = useAuth();
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<Step>("phone");
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const phoneE164 = `+91${mobile}`;

  const checkMobile = () => {
    if (INDIAN_MOBILE.test(mobile)) return true;
    setProblem("Enter your 10-digit mobile number.");
    return false;
  };

  const sendSms = async () => {
    if (!checkMobile()) return;
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      setConfirmation(await sendSmsCode(phoneE164, "recaptcha-container"));
      setStep("sms");
      setCode("");
      setCooldown(RESEND_SECONDS);
      setNotice(`Code sent by SMS to +91 ${mobile}.`);
    } catch (error) {
      setProblem(smsErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const sendEmailCode = async () => {
    if (!checkMobile()) return;
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/otp/email/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneE164 }),
      });
      const data = await response.json();
      if (!response.ok) {
        setProblem(data.message || "Could not send the email code.");
        return;
      }
      setStep("email");
      setCode("");
      setCooldown(RESEND_SECONDS);
      setNotice(data.message);
    } catch {
      setProblem("Network error. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Without the Firebase config the code goes by email instead of SMS
    if (step === "phone") return smsLoginAvailable ? sendSms() : sendEmailCode();
    if (!/^\d{6}$/.test(code)) {
      setProblem("Enter the 6-digit code.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const ok =
        step === "sms"
          ? await loginWithPhone(await confirmSmsCode(confirmation!, code))
          : await loginWithEmailCode(phoneE164, code);
      if (ok) onSuccess();
    } catch (error) {
      setProblem(smsErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {problem && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      {notice && <p className="text-sm text-muted-foreground">{notice}</p>}

      <div className="space-y-2">
        <Label htmlFor="mobile" className="flex items-center gap-2 text-sm font-medium">
          <Phone className="h-3.5 w-3.5 text-muted-foreground" />
          Mobile Number
        </Label>
        <div className="flex gap-2">
          <span className="flex h-12 items-center rounded-xl border border-border/50 bg-muted/30 px-3 text-sm text-muted-foreground dark:bg-white/5 dark:border-white/10">
            +91
          </span>
          <Input
            id="mobile"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="10-digit mobile number"
            value={mobile}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "");
              setMobile(digits.length > 10 ? digits.slice(-10) : digits);
              setStep("phone");
            }}
            disabled={busy}
            className={inputClass}
          />
        </div>
      </div>

      {step !== "phone" && (
        <div className="space-y-2">
          <Label htmlFor="otp" className="flex items-center gap-2 text-sm font-medium">
            {step === "sms" ? (
              <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
            ) : (
              <Mail className="h-3.5 w-3.5 text-muted-foreground" />
            )}
            {step === "sms" ? "SMS code" : "Email code"}
          </Label>
          <Input
            id="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="6-digit code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            disabled={busy}
            autoFocus
            className={`${inputClass} text-center tracking-[0.4em]`}
          />
        </div>
      )}

      <Button
        type="submit"
        disabled={busy}
        className="w-full h-12 rounded-xl text-base font-semibold bg-gradient-to-r from-primary to-primary/85 hover:from-primary/90 hover:to-primary/75 shadow-lg shadow-primary/20 hover:shadow-xl hover:shadow-primary/30 transition-all duration-300"
      >
        <LogIn className="h-4 w-4" />
        {busy ? "Please wait..." : step === "phone" ? "Send code" : "Verify & sign in"}
      </Button>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {step !== "phone" && (
          <Button
            type="button"
            variant="link"
            className="h-auto px-0"
            disabled={busy || cooldown > 0}
            onClick={step === "sms" ? sendSms : sendEmailCode}
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </Button>
        )}
        {smsLoginAvailable && step !== "email" && (
          <Button type="button" variant="link" className="h-auto px-0" disabled={busy} onClick={sendEmailCode}>
            Email me a code instead
          </Button>
        )}
      </div>

      {/* Host for Firebase's invisible reCAPTCHA */}
      <div id="recaptcha-container" />
    </form>
  );
}
