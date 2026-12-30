import { useState } from "react";
import axios from "axios";
import { useGoogleLogin } from "@react-oauth/google";
import { AuthShell } from "../components/AuthShell";
import { GoogleButton } from "../components/UI/GoogleButton";
import { Button, Field, inputClass } from "../components/UI/kit";
import { PasswordInput, PasswordRules } from "../components/UI/PasswordInput";
import { useAuth } from "../context/AuthContext";
import { isStrong } from "../lib/password";

const USERINFO_URL = import.meta.env.VITE_GOOGLE_USERINFO_URL || "https://www.googleapis.com/oauth2/v3/userinfo";

export default function LoginView({ onHome }) {
  const { login, register, googleLogin } = useAuth();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ username: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (field) => (value) => setForm((now) => ({ ...now, [field]: value }));

  const submit = async (e) => {
    e.preventDefault();
    if (creating && !isStrong(form.password)) return setError("The password does not meet every rule yet");
    setBusy(true);
    setError("");
    const result = creating
      ? await register(form.username.trim(), form.email.trim(), form.password, "Developer")
      : await login(form.email.trim(), form.password);
    setBusy(false);
    if (!result?.success) setError(result?.error || "Sign in did not complete. Try again");
  };

  const google = useGoogleLogin({
    prompt: "select_account",
    onSuccess: async ({ access_token }) => {
      setBusy(true);
      setError("");
      try {
        const { data } = await axios.get(USERINFO_URL, { headers: { Authorization: `Bearer ${access_token}` } });
        const result = await googleLogin(data.email, data.picture, access_token);
        if (!result?.success) setError(result?.error || "Google sign in did not complete");
      } catch {
        setError("Google could not be reached. Try again");
      }
      setBusy(false);
    },
    onError: () => setError("Google sign in did not complete"),
    onNonOAuthError: () => setError("The Google window was closed or blocked"),
  });

  return (
    <AuthShell name={creating ? form.username : ""} email={form.email} status={error ? "DENIED" : busy ? "SCANNING" : creating ? "APPLYING" : "CHECK IN"} tone={error ? "denied" : busy ? "boarding" : ""} onHome={onHome}>
      <h1 className="text-[40px] leading-[1.05] heading">{creating ? "Apply for your papers" : "Anything to declare?"}</h1>
      <p className="mt-2 mb-8 text-[15px] leading-6 text-ink-2">
        {creating ? "New accounts start as developers. An administrator can change that." : "Start with const email and const password. Your authenticator app has the last word."}
      </p>
      <form onSubmit={submit} className="space-y-5">
        {creating && (
          <Field label="Username">
            <input required autoComplete="username" value={form.username} onChange={(e) => set("username")(e.target.value)} className={inputClass} />
          </Field>
        )}
        <Field label="Email">
          <input required type="email" autoComplete="email" value={form.email} onChange={(e) => set("email")(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Password">
          <PasswordInput required autoComplete={creating ? "new-password" : "current-password"} value={form.password} onChange={set("password")} />
        </Field>
        {creating && <PasswordRules value={form.password} />}
        {error && <p role="alert" className="text-sm text-deny">{error}</p>}
        <Button type="submit" variant="primary" size="lg" className="w-full text-[15px]" disabled={busy}>
          {busy ? "One moment" : creating ? "Create account" : "Continue"}
        </Button>
      </form>
      <div className="my-6 flex items-center gap-4 text-[13px] text-ink-3"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
      <GoogleButton onClick={() => google()} loading={busy} />
      <p className="mt-8 text-sm text-ink-2">
        {creating ? "Already have an account?" : "No account yet?"}{" "}
        <button type="button" className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink" onClick={() => { setCreating(!creating); setError(""); }}>
          {creating ? "Sign in" : "Create one"}
        </button>
      </p>
    </AuthShell>
  );
}
