import { useEffect, useRef, useState } from "react";
import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import { QRCodeSVG } from "qrcode.react";
import api from "../api/axios";
import { AuthShell } from "../components/AuthShell";
import { Button, Field, inputClass } from "../components/UI/kit";
import { useAuth } from "../context/AuthContext";
import { cn } from "../lib/cn";

const LENGTH = 6;
const message = (err, fallback) => err.response?.data?.error || fallback;

/** One sign-in, up to three stops: prove the inbox, scan the QR code, then a code each time. */
export function MFAView() {
  const { challenge, setStep, setAuthSuccess, logout } = useAuth();
  const [session, setSession] = useState(null);

  // Recovery codes are shown once, so the console waits until they are saved.
  const finish = (data) => (data.recoveryCodes ? setSession(data) : setAuthSuccess(data.token, data.user));

  if (session) return <RecoveryCodes email={challenge.email} codes={session.recoveryCodes} onDone={() => setAuthSuccess(session.token, session.user)} />;
  return <CodeStep key={challenge.step} challenge={challenge} onStep={setStep} onFinish={finish} onLeave={logout} />;
}

const COPY = {
  email: { title: "First, prove the inbox", status: "NEW HERE" },
  enroll: { title: "Pair your stamp", status: "ENROLLING" },
  totp: { title: "Last call for your code", status: "LAST CALL" },
};

function CodeStep({ challenge, onStep, onFinish, onLeave }) {
  const { id, step, email } = challenge;
  const [code, setCode] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  const verify = async (value) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/auth/verify-mfa", { challengeId: id, code: value });
      if (data.step) onStep(data.step);
      else onFinish(data);
    } catch (err) {
      setError(message(err, "The code could not be checked. Try again"));
      setCode("");
      setBusy(false);
      input.current?.focus();
    }
  };

  const swap = () => { setRecovering(!recovering); setCode(""); setError(""); };

  return (
    <AuthShell email={email} status={error ? "DENIED" : busy ? "SCANNING" : COPY[step].status} tone={error ? "denied" : "boarding"} onHome={onLeave}>
      <h1 className="text-[40px] leading-[1.05] heading">{recovering ? "Lost your stamp?" : COPY[step].title}</h1>
      <p className="mt-2 mb-8 text-[15px] leading-6 break-words text-ink-2">
        {step === "email" && `We sent six digits to ${email}. You only do this once.`}
        {step === "enroll" && "Scan this with an authenticator app, then enter the code it shows."}
        {step === "totp" && (recovering ? "Enter one recovery code. You will pair a new authenticator next." : "Open your authenticator app and enter the six digits for AKIRA.")}
      </p>
      {step === "enroll" && <Setup id={id} onError={setError} />}
      <form onSubmit={(e) => { e.preventDefault(); if (recovering || code.length === LENGTH) verify(code); }}>
        {recovering ? (
          <Field label="Recovery code">
            <input ref={input} required autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={19} placeholder="XXXX-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} className={cn(inputClass, "font-mono uppercase")} />
          </Field>
        ) : (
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
        )}
        {error && <p role="alert" className="mt-4 text-sm text-deny">{error}</p>}
        <Button type="submit" variant="primary" size="lg" className="mt-6 w-full text-[15px]" disabled={busy || (recovering ? !code.trim() : code.length < LENGTH)}>{busy ? "Checking" : "Verify"}</Button>
      </form>
      <div className="mt-6 flex justify-between gap-4">
        {step === "email" && <Resend id={id} onError={setError} />}
        {step === "totp" && <Button variant="quiet" size="sm" className="-ml-3" onClick={swap} disabled={busy}>{recovering ? "Use the app instead" : "Lost your phone?"}</Button>}
        <Button variant="quiet" size="sm" className="-mr-3 ml-auto" onClick={onLeave}>Use another account</Button>
      </div>
    </AuthShell>
  );
}

function Resend({ id, onError }) {
  const [wait, setWait] = useState(60);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const resend = async () => {
    onError("");
    try {
      await api.post("/auth/resend-mfa", { challengeId: id });
      setWait(60);
    } catch (err) {
      onError(message(err, "A new code could not be sent"));
    }
  };

  return <Button variant="quiet" size="sm" className="-ml-3 tabular-nums" onClick={resend} disabled={wait > 0}>{wait > 0 ? `Send again in ${wait} s` : "Send a new code"}</Button>;
}

function Setup({ id, onError }) {
  const [setup, setSetup] = useState(null);
  useEffect(() => {
    let live = true;
    api.post("/auth/mfa-setup", { challengeId: id })
      .then(({ data }) => live && setSetup(data))
      .catch((err) => live && onError(message(err, "The QR code could not be loaded. Refresh to try again")));
    return () => { live = false; };
  }, [id, onError]);

  return (
    <div className="mb-6 flex items-center gap-5">
      <div className="size-40 shrink-0 rounded-lg bg-white p-3">
        {setup && <QRCodeSVG value={setup.uri} size={136} title="QR code for your authenticator app" />}
      </div>
      <div className="min-w-0 text-[13px] leading-5 text-ink-2">
        <p>On this phone already? <a href={setup?.uri} className="font-medium text-ink underline decoration-line-strong underline-offset-4">Open your app</a> or type this key</p>
        <p className="mt-2 font-mono break-all text-ink select-all">{setup?.secret.match(/.{4}/g).join(" ")}</p>
      </div>
    </div>
  );
}

function RecoveryCodes({ email, codes, onDone }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(codes.join("\n")).then(() => setCopied(true), () => {});
  return (
    <AuthShell email={email} status="CLEARED" tone="cleared">
      <h1 className="text-[40px] leading-[1.05] heading">Keep your spare papers</h1>
      <p className="mt-2 mb-6 text-[15px] leading-6 text-ink-2">Lose your phone and one of these gets you back in. Each works once, and they are never shown again.</p>
      <ul className="grid gap-x-6 gap-y-2 rounded-lg border border-line bg-floor p-4 font-mono text-[13px] sm:grid-cols-2">
        {codes.map((code) => <li key={code}>{code}</li>)}
      </ul>
      <div className="mt-6 flex gap-2">
        <Button size="lg" className="flex-1 text-[15px]" onClick={copy}>{copied ? "Copied" : "Copy"}</Button>
        <Button variant="primary" size="lg" className="flex-1 text-[15px]" onClick={onDone}>I saved them</Button>
      </div>
    </AuthShell>
  );
}
