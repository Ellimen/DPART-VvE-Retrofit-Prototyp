import type { ReactNode, Ref } from "react";

export function Dialog({
  id,
  title,
  dialogRef,
  children,
}: {
  id: string;
  title: string;
  dialogRef: Ref<HTMLDialogElement>;
  children: ReactNode;
}) {
  return (
    <dialog id={id} ref={dialogRef} aria-labelledby={id + "-title"}>
      <form method="dialog" className="dialog-head">
        <h2 id={id + "-title"}>{title}</h2>
        <button className="quiet">Close</button>
      </form>
      {children}
    </dialog>
  );
}

export function focusAfterRender(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

export function revealChat(id = "chat") {
  // Wait for the expanded conversation and its portal to finish laying out.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const chat = document.getElementById(id);
    if (!chat) return;
    const target = chat.closest<HTMLElement>(".task-assistant") ?? chat;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
    const input = document.getElementById(id + "-input") as HTMLTextAreaElement | null;
    // Help requests start generation immediately, so the input may be disabled.
    if (input && !input.disabled) input.focus({ preventScroll: true });
    else document.getElementById(id + "-title")?.focus({ preventScroll: true });
  }));
}
