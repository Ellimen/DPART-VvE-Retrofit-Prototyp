import type { ReactNode } from "react";
import { Icon } from "./icons";

/** Detail preferences add explanations without changing disclosure state. */
export function OptionalFields({ title = "More details", children }: { title?: string; children: ReactNode }) {
  return <details className="optional-fields field-wide">
    <summary><span>{title}</span><Icon name="chevron" /></summary>
    <div className="assessment-fields">{children}</div>
  </details>;
}
