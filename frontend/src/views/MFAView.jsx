import { useEffect, useRef, useState } from "react";
import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import api from "../api/axios";
import { AuthShell } from "../components/AuthShell";
import { Button } from "../components/UI/kit";
import { useAuth } from "../context/AuthContext";
import { cn } from "../lib/cn";

const LENGTH = 6;

export function MFAView() {
  const { tempEmail, setAuthSuccess, logout } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(60);
  const input = useRef(null);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const verify = async (otp) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/auth/verify-mfa", { email: tempEmail, otp });
      setAuthSuccess(data.token, data.user);
    } catch (err) {
      setError(err.response?.data?.error || "The code could not be checked. Try again");
      setCode("");
      setBusy(false);
      input.current?.focus();
    }
  };

  const resend = async () => {
    setError("");
    try {
      await api.post("/auth/resend-mfa", { email: tempEmail });
      setWait(60);
    } catch (err) {
      setError(err.response?.data?.error || "A new code could not be sent");
    }
  };

  return (
    <AuthShell email={tempEmail} status={error ? "DENIED" : busy ? "SCANNING" : "LAST CALL"} tone={error ? "denied" : "boarding"} onHome={logout}>
      <h1 className="text-[40px] leading-[1.05] heading">Last call for your code</h1>
      <p className="mt-2 mb-8 text-[15px] leading-6 break-words text-ink-2">We sent six digits to {tempEmail}</p>
      <form onSubmit={(e) => { e.preventDefault(); if (code.length === LENGTH) verify(code); }}>
        <OTPInput
          ref={input}
          autoFocus
          maxLength={LENGTH}
          pattern={REGEXP_ONLY_DIGITS}
          aria-label="Six digit code"
          value={code}
          onChange={(next) => !busy && setCode(next)}
          onComplete={verify}
          containerClassName="grid grid-cols-6 gap-2"
          render={({ slots }) => slots.map((slot, i) => (
            <span key={i} className={cn("flex h-14 items-center justify-center rounded-lg border bg-floor font-mono text-2xl transition-colors", slot.isActive ? "border-signal" : "border-line")}>
              {slot.char ?? (slot.hasFakeCaret && <span className="h-6 w-px bg-ink" />)}
            </span>
          ))}
        />
        {error && <p role="alert" className="mt-4 text-sm text-deny">{error}</p>}
        <Button type="submit" variant="primary" size="lg" className="mt-6 w-full text-[15px]" disabled={busy || code.length < LENGTH}>{busy ? "Checking" : "Verify"}</Button>
      </form>
      <div className="mt-6 flex justify-between gap-4">
        <Button variant="quiet" size="sm" className="-ml-3 tabular-nums" onClick={resend} disabled={wait > 0}>{wait > 0 ? `Send again in ${wait} s` : "Send a new code"}</Button>
        <Button variant="quiet" size="sm" className="-mr-3" onClick={logout}>Use another account</Button>
      </div>
    </AuthShell>
  );
}
