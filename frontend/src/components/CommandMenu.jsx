import { Dialog } from "@base-ui/react/dialog";
import { Command } from "cmdk";
import { Face } from "./UI/kit";

const row = "flex h-11 cursor-default items-center gap-3 rounded-lg px-3 text-sm text-ink-2 select-none data-[selected=true]:bg-raised data-[selected=true]:text-ink";
const group = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-ink-3";

/** Jump anywhere: pages, actions and individual machines. */
export function CommandMenu({ open, onOpenChange, pages, actions, keys, onMachine }) {
  const pick = (run) => () => { onOpenChange(false); run(); };
  const item = ({ id, label, icon, run }) => {
    const Icon = icon;
    return <Command.Item key={id} value={label} onSelect={pick(run)} className={row}><Icon size={18} strokeWidth={1.5} className="text-ink-3" />{label}</Command.Item>;
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[100] bg-black/70 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup aria-label="Go to" className="fixed top-[14vh] left-1/2 z-[101] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-line-strong bg-card text-ink outline-none">
          <Command label="Go to" loop>
            <Command.Input placeholder="Where to?" className="h-14 w-full border-b border-line bg-transparent px-5 text-base outline-none placeholder:text-ink-3" />
            <Command.List className="custom-scrollbar max-h-[min(26rem,60vh)] scroll-py-2 overflow-y-auto p-2">
              <Command.Empty className="py-12 text-center text-sm text-ink-3">No such destination</Command.Empty>
              <Command.Group heading="Pages" className={group}>{pages.map(item)}</Command.Group>
              <Command.Group heading="Actions" className={group}>{actions.map(item)}</Command.Group>
              {keys.length > 0 && (
                <Command.Group heading="Machines" className={group}>
                  {keys.map((k) => (
                    <Command.Item key={k.id} value={`${k.name} ${k.id}`} keywords={k.scopes} onSelect={pick(() => onMachine(k.id))} className={row}>
                      <Face seed={k.fingerprint} className="size-6" />{k.name}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
