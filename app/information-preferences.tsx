import type { ProjectState } from "./prototype";

export type InformationPreferencesValue = Pick<ProjectState, "delivery">;

export function InformationPreferences({ value, onChange, prefix }: {
  value: InformationPreferencesValue;
  onChange: (patch: Partial<InformationPreferencesValue>) => void;
  prefix: string;
}) {
  return <div className="information-preferences">
    <fieldset>
      <legend>Would you like AI suggestions?</legend>
      <label className="preference-option"><input type="radio" name={prefix + "-delivery"} checked={value.delivery === "auto"} onChange={() => onChange({ delivery: "auto" })} /><span><strong>Yes, show suggestions</strong><small>Show suggested questions and actions for Mr VvE in the current task.</small></span></label>
      <label className="preference-option"><input type="radio" name={prefix + "-delivery"} checked={value.delivery === "manual"} onChange={() => onChange({ delivery: "manual" })} /><span><strong>No, I will ask when needed</strong><small>Hide suggestions. You can still chat with Mr VvE at any time.</small></span></label>
    </fieldset>
  </div>;
}
