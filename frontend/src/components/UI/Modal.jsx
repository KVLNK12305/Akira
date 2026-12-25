import { useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Drawer } from "@base-ui/react/drawer";
import { X } from "lucide-react";
import { cn } from "../../lib/cn";
import { useMedia } from "../../lib/useMedia";
import { Button, Field, inputClass } from "./kit";

const closeClass = "-mr-2 -mt-1 rounded-lg p-2 text-ink-3 transition-colors hover:bg-raised hover:text-ink";
const backdropClass = "fixed inset-0 z-[100] bg-black/70 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0";

/** A dialog on wide screens, a sheet you can swipe away on phones. Mount it to open it. */
export function Modal({ title, note, onClose, children, className }) {
  const [open, setOpen] = useState(true);
  const popup = useRef(null);
  const sheet = useMedia("(max-width: 639px)");
  const Part = sheet ? Drawer : Dialog;
  // Respect a field that focused itself; otherwise focus the dialog, not its close button.
  const initialFocus = () => (popup.current?.contains(document.activeElement) ? document.activeElement : popup.current);
  const body = (
    <>
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <Part.Title className="text-lg heading text-ink">{title}</Part.Title>
          {note && <Part.Description className="mt-1 text-sm leading-relaxed text-ink-2">{note}</Part.Description>}
        </div>
        <Part.Close aria-label="Close" className={closeClass}><X size={18} strokeWidth={1.5} /></Part.Close>
      </div>
      {children}
    </>
  );
  return (
    <Part.Root open={open} onOpenChange={setOpen} onOpenChangeComplete={(now) => { if (!now) onClose(); }}>
      <Part.Portal>
        <Part.Backdrop className={backdropClass} />
        {sheet ? (
          <Drawer.Viewport className="fixed inset-0 z-[101] flex items-end">
            <Drawer.Popup ref={popup} initialFocus={initialFocus} className="max-h-[88svh] w-full translate-y-(--drawer-swipe-movement-y) overflow-y-auto overscroll-contain rounded-t-2xl border-t border-line-strong bg-card px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-ink outline-none transition-transform duration-300 ease-gate data-ending-style:translate-y-full data-starting-style:translate-y-full data-swiping:transition-none">
              <span className="mx-auto mb-4 block h-1 w-10 rounded-full bg-line-strong" />
              <Drawer.Content>{body}</Drawer.Content>
            </Drawer.Popup>
          </Drawer.Viewport>
        ) : (
          <Dialog.Viewport className="fixed inset-0 z-[101] flex items-center justify-center p-4">
            <Dialog.Popup ref={popup} initialFocus={initialFocus} className={cn("max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-line-strong bg-card p-6 text-ink outline-none transition-[opacity,scale] duration-200 ease-gate data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-starting-style:scale-[0.97] data-starting-style:opacity-0", className)}>
              {body}
            </Dialog.Popup>
          </Dialog.Viewport>
        )}
      </Part.Portal>
    </Part.Root>
  );
}

export function ConfirmModal({ title, message, confirmLabel = "Confirm", isDestructive, needsSudo, onConfirm, onCancel }) {
  const [password, setPassword] = useState("");
  const submit = (e) => {
    e.preventDefault();
    onConfirm(needsSudo ? password : undefined);
    onCancel();
  };
  return (
    <Modal title={title} note={message} onClose={onCancel}>
      <form onSubmit={submit} className="space-y-5">
        {needsSudo && (
          <Field label="Your administrator password">
            <input type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant={isDestructive ? "danger" : "primary"} disabled={needsSudo && !password}>{confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}
