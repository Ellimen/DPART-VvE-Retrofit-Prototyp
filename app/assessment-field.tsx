"use client";

import { cloneElement, useId, type ReactElement } from "react";

export function FieldHelp({ label, onClick, controls = "chat" }: { label: string; onClick: () => void; controls?: string }) {
  return <button type="button" className="field-help" aria-label={"Ask Mr VvE about " + label} title={"What is " + label + " and where can I find it?"} aria-controls={controls} onClick={onClick}>?</button>;
}

export function Field({ label, children, onHelp, helpControls }: { label: string; children: ReactElement<{ id?: string }>; onHelp?: () => void; helpControls?: string }) {
  const id = useId();
  return <div className="assessment-field" data-field={label}>
    <div className="assessment-field-heading"><label htmlFor={id}>{label}{/source/i.test(label) && " (optional)"}</label>{onHelp && <FieldHelp label={label} controls={helpControls} onClick={onHelp} />}</div>
    {cloneElement(children, { id })}
  </div>;
}
