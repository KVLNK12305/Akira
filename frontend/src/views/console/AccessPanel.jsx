import { useCallback, useEffect, useState } from "react";
import api from "../../api/axios";
import { Picker } from "../../components/UI/Picker";
import { Modal } from "../../components/UI/Modal";
import { Button, Face, Field, Panel, Scope, inputClass } from "../../components/UI/kit";

const ROLES = ["Admin", "Developer", "Auditor"];

export function AccessPanel({ user, isAdmin, notify, confirm, onRequestAccess }) {
  const [users, setUsers] = useState(null);
  const [requests, setRequests] = useState([]);

  const load = useCallback(async () => {
    const [u, r] = await Promise.allSettled([api.get("/users"), api.get("/access/requests")]);
    if (u.status === "fulfilled") setUsers(u.value.data);
    else setUsers((now) => now || []);
    if (r.status === "fulfilled") setRequests(r.value.data);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the requests settle
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  if (!isAdmin) {
    return (
      <Panel className="px-6 py-16 text-center">
        <h2 className="text-lg heading">Only administrators manage access</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-2">You are signed in as {user?.role || "a user"}. An administrator can approve a different role for you.</p>
        <Button variant="primary" className="mt-6" onClick={onRequestAccess}>Request access</Button>
      </Panel>
    );
  }

  // Reload whatever happens: the server is the only source of truth for a role.
  const act = async (call, done) => {
    try {
      const { data } = await call();
      notify(done || data.message);
    } catch (err) {
      const { status, data } = err.response || {};
      // A 5xx can arrive after the change was saved, so point at the reloaded list instead of claiming it failed.
      notify(status < 500 && data?.error ? data.error : "The server reported an error. The list below shows what was saved", "error");
    }
    load();
  };

  const changeRole = (target, role) => confirm({
    title: `Make ${target.username} ${role === "Developer" ? "a" : "an"} ${role.toLowerCase()}`,
    message: `Their role changes from ${target.role} immediately.`,
    confirmLabel: "Change role",
    onConfirm: () => act(() => api.put(`/users/${target._id}/role`, { role }), `${target.username} is now ${role}`),
  });

  const remove = (target) => confirm({
    title: `Delete ${target.username}`,
    message: "This removes the account and every key it owns. It cannot be undone.",
    confirmLabel: "Delete account",
    isDestructive: true,
    needsSudo: true,
    onConfirm: (sudoPassword) => act(() => api.delete(`/users/${target._id}`, { data: { sudoPassword } })),
  });

  return (
    <div className="space-y-6">
      {requests.length > 0 && (
        <Panel title="Waiting for a decision" note={`${requests.length} ${requests.length === 1 ? "person is" : "people are"} asking for a different role`}>
          <ul className="divide-y divide-line">
            {requests.map((r) => (
              <li key={r._id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{r.user?.username} <span className="font-normal text-ink-2">wants {r.requestedRole}</span></p>
                  <p className="mt-1 max-w-2xl text-sm text-ink-2">{r.reason}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => act(() => api.put(`/access/request/${r._id}`, { status: "REJECTED" }), "Request rejected")}>Reject</Button>
                  <Button size="sm" variant="primary" onClick={() => act(() => api.put(`/access/request/${r._id}`, { status: "APPROVED" }), "Request approved")}>Approve</Button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="People" note={users ? `${users.length} ${users.length === 1 ? "account" : "accounts"}` : "Loading"}>
        <ul className="divide-y divide-line">
          {(users || []).map((u) => {
            const self = u._id === user?._id || u.email === user?.email;
            return (
              <li key={u._id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3">
                <Face seed={u.email} className="size-9" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{u.username}</p>
                  <p className="truncate text-[13px] text-ink-3">{u.email}</p>
                </div>
                {self ? <span className="flex items-center gap-3 text-[13px] text-ink-3">You <Scope>{u.role}</Scope></span> : (
                  <div className="flex items-center gap-2">
                    <Picker size="sm" label={`Role for ${u.username}`} value={u.role} onChange={(role) => role !== u.role && changeRole(u, role)} options={[...new Set([...ROLES, u.role])].map((r) => [r, r])} />
                    <Button size="sm" variant="danger" onClick={() => remove(u)}>Delete</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );
}

export function RequestAccessModal({ notify, onClose }) {
  const [requestedRole, setRole] = useState("Auditor");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post("/access/request", { requestedRole, reason });
      notify(data.message);
      onClose();
    } catch (err) {
      notify(err.response?.data?.error || "The request could not be sent", "error");
      setBusy(false);
    }
  };
  return (
    <Modal title="Request access" note="An administrator will see your reason." onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Role">
          <Picker label="Role" value={requestedRole} onChange={setRole} options={[["Auditor", "Auditor: reads every key and log"], ["Admin", "Admin: full control"]]} />
        </Field>
        <Field label="Reason" hint="At least 10 characters">
          <textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || reason.trim().length < 10}>Send request</Button>
        </div>
      </form>
    </Modal>
  );
}
