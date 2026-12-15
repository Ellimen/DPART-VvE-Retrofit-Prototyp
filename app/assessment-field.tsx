"use client";

import { cloneElement, createContext, useContext, useId, type ReactElement, type ReactNode } from "react";

const TaskReadOnlyContext = createContext(false);
export function TaskEditScope({ readOnly, children }: { readOnly: boolean; children: ReactNode }) {
  return <TaskReadOnlyContext.Provider value={readOnly}>{children}</TaskReadOnlyContext.Provider>;
}
export const useTaskReadOnly = () => useContext(TaskReadOnlyContext);

export function FieldHelp({ label, onClick, controls = "chat" }: { label: string; onClick: () => void; controls?: string }) {
  return <button type="button" className="field-help" aria-label={"Ask Mr VvE about " + label} title={"What is " + label + " and where can I find it?"} aria-controls={controls} onClick={onClick}>?</button>;
}

export function Field({ label, children, onHelp, helpControls }: { label: string; children: ReactElement<{ id?: string; disabled?: boolean }>; onHelp?: () => void; helpControls?: string }) {
  const id = useId();
  const readOnly = useTaskReadOnly();
  return <div className="assessment-field" data-field={label}>
    <div className="assessment-field-heading"><label htmlFor={id}>{label}{/source/i.test(label) && " (optional)"}</label>{onHelp && <FieldHelp label={label} controls={helpControls} onClick={onHelp} />}</div>
    {cloneElement(children, { id, disabled: readOnly || children.props.disabled })}
  </div>;
}
