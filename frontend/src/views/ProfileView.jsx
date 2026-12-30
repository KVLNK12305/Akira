import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import api, { API_URL } from "../api/axios";
import { ConfirmModal } from "../components/UI/Modal";
import { Button, Face, Field, Mrz, Panel, inputClass } from "../components/UI/kit";
import { PasswordInput, PasswordRules } from "../components/UI/PasswordInput";
import { Toasts } from "../components/UI/Toasts";
import { useAuth } from "../context/AuthContext";
import { notify } from "../lib/notify";
import { isStrong } from "../lib/password";

export default function ProfileView({ onBack, onLogout }) {
  const { user, updateUser } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const fail = (err, fallback) => notify(err.response?.data?.error || fallback, "error");

  return (
    <div className="min-h-svh bg-page px-4 py-6 text-ink sm:px-6">
      <div className="mx-auto max-w-3xl">
        <Button variant="quiet" size="sm" className="-ml-3" onClick={onBack}><ArrowLeft size={16} strokeWidth={1.5} />Console</Button>
        <h1 className="mt-6 text-[28px] leading-tight heading">Your account</h1>
        <div className="mt-8 space-y-6">
          <Identity user={user} updateUser={updateUser} notify={notify} fail={fail} />
          <Password notify={notify} fail={fail} email={user?.email} />
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-4 p-5">
              <p className="text-sm text-ink-2">Signing out ends the session on this browser</p>
              <Button onClick={() => setLeaving(true)}>Sign out</Button>
            </div>
          </Panel>
        </div>
      </div>
      {leaving && <ConfirmModal title="Sign out" message="You will need a code from your authenticator app to get back in." confirmLabel="Sign out" onConfirm={onLogout} onCancel={() => setLeaving(false)} />}
      <Toasts />
    </div>
  );
}

function Identity({ user, updateUser, notify, fail }) {
  const [username, setUsername] = useState(user?.username || "");
  const [busy, setBusy] = useState(false);
  const file = useRef(null);
  const picture = user?.profilePicture?.trim();

  const save = async (changes, done) => {
    const { data } = await api.put("/users/update-profile", { username: user.username, profilePicture: user.profilePicture, ...changes });
    updateUser(data.user || changes);
    notify(done);
  };

  const rename = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await save({ username: username.trim() }, "Name saved"); } catch (err) { fail(err, "The name could not be saved"); }
    setBusy(false);
  };

  const upload = async (e) => {
    const chosen = e.target.files[0];
    e.target.value = "";
    if (!chosen) return;
    if (!/^image\/(jpeg|png)$/.test(chosen.type) || chosen.size > 5 * 1024 * 1024) return notify("Choose a JPEG or PNG under 5 MB", "error");
    setBusy(true);
    try {
      const body = new FormData();
      body.append("avatar", chosen);
      const { data } = await api.post("/users/upload-avatar", body, { headers: { "Content-Type": "multipart/form-data" } });
      await save({ profilePicture: data.imageUrl }, "Photo saved");
    } catch (err) {
      fail(err, "The photo could not be uploaded");
    }
    setBusy(false);
  };

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center gap-5 p-5">
        {picture
          ? <img src={picture.startsWith("http") ? picture : `${API_URL}${picture}`} alt="" className="size-24 rounded object-cover" />
          : <Face seed={user?.email} className="size-20 sm:size-24" />}
        <div className="min-w-0 flex-1 basis-44">
          <p className="truncate text-lg font-medium">{user?.username}</p>
          <p className="truncate text-sm text-ink-2">{user?.email}</p>
          <p className="mt-1 text-sm text-ink-3">{user?.role}</p>
        </div>
        <input ref={file} type="file" accept="image/jpeg,image/png" onChange={upload} className="hidden" aria-label="Profile photo" />
        <Button onClick={() => file.current.click()} disabled={busy}>Change photo</Button>
      </div>
      <form onSubmit={rename} className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-end">
        <div className="flex-1"><Field label="Username"><input required maxLength={40} value={username} onChange={(e) => setUsername(e.target.value)} className={inputClass} /></Field></div>
        <Button type="submit" variant="primary" disabled={busy || !username.trim() || username.trim() === user?.username}>Save name</Button>
      </form>
      <Mrz name={user?.username} id={user?._id || user?.email} className="bg-paper px-5 py-3 text-[clamp(8px,2.2vw,22px)] font-medium text-floor" />
    </section>
  );
}

function Password({ notify, fail, email }) {
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (!sent) {
        await api.post("/users/request-password-change");
        setSent(true);
        notify("Code sent to your email");
      } else {
        await api.post("/users/confirm-password-change", { otp, newPassword: password });
        setSent(false);
        setPassword("");
        setOtp("");
        notify("Password changed");
      }
    } catch (err) {
      fail(err, "The password could not be changed");
    }
    setBusy(false);
  };

  return (
    <Panel title="Password" note={sent ? `Enter the code we sent to ${email}` : "Changing it takes a code from your email"}>
      <form onSubmit={submit} className="space-y-5 p-5">
        <Field label="New password"><PasswordInput required autoComplete="new-password" value={password} onChange={setPassword} disabled={sent} /></Field>
        <PasswordRules value={password} />
        {sent && (
          <Field label="Six digit code">
            <input required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} className={inputClass} />
          </Field>
        )}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={busy || !isStrong(password) || (sent && otp.length < 6)}>{sent ? "Change password" : "Send code"}</Button>
          {sent && <Button variant="quiet" onClick={() => { setSent(false); setOtp(""); }}>Start over</Button>}
        </div>
      </form>
    </Panel>
  );
}
