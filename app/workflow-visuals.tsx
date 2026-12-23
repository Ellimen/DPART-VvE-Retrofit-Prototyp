import { Icon } from "./icons";

export function CompletionMark({ label = "Completed" }: { label?: string }) {
  return <span className="workflow-completed" role="img" aria-label={label} title="Completed"><Icon name="check" />Completed</span>;
}

export function FlowArrow({ className = "" }: { className?: string }) {
  return <span className={"flow-arrow " + className} aria-hidden="true"><Icon name="arrowDown" /></span>;
}
