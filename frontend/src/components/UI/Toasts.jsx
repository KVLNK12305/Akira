import { Toaster } from "sonner";

const dot = (color) => <span className="size-1.5 rounded-full" style={{ background: color }} />;

export function Toasts() {
  return (
    <Toaster
      theme="dark"
      position="bottom-right"
      icons={{ success: dot("var(--color-clear)"), error: dot("var(--color-deny)") }}
      toastOptions={{
        style: {
          background: "var(--color-raised)",
          border: "1px solid var(--color-line-strong)",
          color: "var(--color-ink)",
          fontFamily: "var(--font-sans)",
          fontSize: "14px",
          borderRadius: "12px",
        },
      }}
    />
  );
}
