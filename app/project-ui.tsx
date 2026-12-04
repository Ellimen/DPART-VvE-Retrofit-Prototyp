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
