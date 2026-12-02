import type { ReactNode, Ref } from "react";
import { documentLabels, documents, type DocumentId, type SourcePage } from "./prototype";

export type OpenDocument = (id: DocumentId, page: SourcePage) => void;

export function SourceButton({
  id,
  page = documents[id].page,
  full = false,
  onOpen,
}: {
  id: DocumentId;
  page?: SourcePage;
  full?: boolean;
  onOpen: OpenDocument;
}) {
  return (
    <button className={full ? "doc-link" : "source"} type="button" onClick={() => onOpen(id, page)}>
      <span>{documentLabels[id]}</span> <span>p. {page}</span>
    </button>
  );
}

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
