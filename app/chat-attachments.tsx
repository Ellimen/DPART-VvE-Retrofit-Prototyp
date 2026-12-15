"use client";

import { useId, useRef, useState } from "react";
import { attachmentImageUrl, type ChatAttachment } from "../lib/chat-model";

function fileSize(bytes?: number) {
  return typeof bytes === "number" && bytes > 0 ? bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB" : "";
}
function AttachmentCard({ file, onPreview, onRemove, disabled }: { file: ChatAttachment; onPreview: () => void; onRemove?: () => void; disabled?: boolean }) {
  const [unavailable, setUnavailable] = useState(false);
  const image = attachmentImageUrl(file);
  const extension = file.name.split(".").at(-1)?.toUpperCase() ?? "FILE";
  const name = /^Screenshot-\d+-\d+\.(png|jpe?g|webp)$/i.test(file.name) ? "Screenshot" : file.name;
  return <li className={"chat-file-card" + (image ? " has-image" : "")}>
    {image && !unavailable ? <button className="chat-image-button" type="button" aria-label={"Enlarge " + file.name} onClick={onPreview}><img src={image} alt={file.name} loading="lazy" onError={() => setUnavailable(true)} /></button>
      : <span className="chat-file-badge" aria-hidden="true">{extension}</span>}
    <div className="chat-file-info"><strong title={file.name}>{name}</strong><span>{[extension, fileSize(file.bytes), extension === "PDF" && Number.isInteger(file.pageCount) && file.pageCount! >= 1 && file.pageCount! <= 300 ? file.pageCount + (file.pageCount === 1 ? " page" : " pages") : ""].filter(Boolean).join(" · ")}{unavailable && " · Preview unavailable"}{file.truncated && " · Partial reading"}</span>{!image && Number.isInteger(file.characters) && file.characters! >= 0 && <small>{file.characters!.toLocaleString("en-US")} text characters</small>}</div>
    {onRemove && <button className="chat-file-remove action-danger" type="button" aria-label={"Remove " + file.name} title="Remove attachment" disabled={disabled} onClick={onRemove}>×</button>}
  </li>;
}
export function ChatAttachments({ files, onRemove, disabled = false }: { files: ChatAttachment[]; onRemove?: (index: number) => void; disabled?: boolean }) {
  const [selected, setSelected] = useState<ChatAttachment | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return <>
    <ul className="chat-files" aria-label={onRemove ? "Files to send" : "Attached files"}>{files.map((file, i) => <AttachmentCard key={(file.assetId ?? file.documentId ?? file.name) + i} file={file} disabled={disabled} onRemove={onRemove ? () => onRemove(i) : undefined} onPreview={() => { setSelected(file); requestAnimationFrame(() => dialog.current?.showModal()); }} />)}</ul>
    <dialog id={id} ref={dialog} aria-labelledby={id + "-title"}><div className="dialog-head"><h2 id={id + "-title"}>{selected?.name ?? "Image preview"}</h2><button className="quiet" type="button" onClick={() => dialog.current?.close()}>Close</button></div>{selected && <img className="chat-image-full" src={attachmentImageUrl(selected)} alt={selected.name} />}</dialog>
  </>;
}
