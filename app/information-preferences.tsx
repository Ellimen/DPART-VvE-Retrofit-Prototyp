import type { ProjectState } from "./prototype";

export type InformationPreferencesValue = Pick<ProjectState, "detail" | "delivery">;

export function InformationPreferences({ value, onChange, prefix }: {
  value: InformationPreferencesValue;
  onChange: (patch: Partial<InformationPreferencesValue>) => void;
  prefix: string;
}) {
  return <div className="information-preferences">
    <fieldset>
      <legend>How would you like to view information?</legend>
      <label className="preference-option"><input type="radio" name={prefix + "-detail"} checked={value.detail === "compact"} onChange={() => onChange({ detail: "compact" })} /><span><strong>Quick view</strong><small>Show the essentials first. Open individual entries when you need more information.</small></span></label>
      <label className="preference-option"><input type="radio" name={prefix + "-detail"} checked={value.detail === "detailed"} onChange={() => onChange({ detail: "detailed" })} /><span><strong>Detailed view</strong><small>Show more context, explanations and requirements while you work.</small></span></label>
    </fieldset>
    <fieldset>
      <legend>Would you like AI suggestions?</legend>
      <label className="preference-option"><input type="radio" name={prefix + "-delivery"} checked={value.delivery === "auto"} onChange={() => onChange({ delivery: "auto" })} /><span><strong>Yes, show suggestions</strong><small>Show suggested questions and actions for Mr VvE in the current task.</small></span></label>
      <label className="preference-option"><input type="radio" name={prefix + "-delivery"} checked={value.delivery === "manual"} onChange={() => onChange({ delivery: "manual" })} /><span><strong>No, I will ask when needed</strong><small>Hide suggestions. You can still chat with Mr VvE at any time.</small></span></label>
      <p className="muted">Your next to-do always updates automatically.</p>
    </fieldset>
  </div>;
}
