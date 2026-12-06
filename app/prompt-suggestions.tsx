import type { StepPrompt } from "../lib/step-prompts";

export function PromptSuggestions({ prompts, disabled, onAsk }: { prompts: StepPrompt[]; disabled: boolean; onAsk: (text: string) => void }) {
  if (!prompts.length) return null;
  return <div className="step-prompt-suggestions" role="group" aria-label="Suggested prompts for this task">
    {prompts.map(item => <button type="button" className="secondary" key={item.label} disabled={disabled} onClick={() => onAsk(item.prompt)} title={item.prompt}>{item.label}</button>)}
  </div>;
}
