import type { ReactNode } from "react";
import { Icon } from "./icons";

/** Quick view keeps secondary inputs available behind one closed disclosure. */
export function OptionalFields({ detailed, title = "More details", children }: { detailed: boolean; title?: string; children: ReactNode }) {
  return detailed ? <>{children}</> : <details className="optional-fields field-wide">
    <summary><span>{title}</span><Icon name="chevron" /></summary>
    <div className="assessment-fields">{children}</div>
  </details>;
}
