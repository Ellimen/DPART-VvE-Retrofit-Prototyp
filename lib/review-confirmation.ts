export function reviewConfirmationHelp(state: { saved: boolean; checked?: boolean; dirty?: boolean; complete: boolean }) {
  if (state.complete) return "This task is completed. No further confirmation is needed. Use **Reopen this step** only if you want to change its data.";
  const checked = state.checked ?? state.saved;
  if (!checked) return "Select **Open review confirmation** in the Current to-do box, or choose **Go to review confirmation** in the left navigation. Select the checkbox **I have reviewed the building information.** below the summary. Then choose **Save feasibility data** and **Complete 2.1.1** in the bottom bar.";
  if (!state.saved || state.dirty) return "The review checkbox is selected in your current form. Choose **Save feasibility data**, then **Complete 2.1.1** in the bottom bar. The task is still open until you complete it.";
  return "Your review confirmation is saved. Choose **Complete 2.1.1** in the bottom bar to finish this task. No further save is needed unless you make changes.";
}
export function asksAboutReviewConfirmation(question: string) {
  return /(?:where|how|wo|wie|waar|hoe).{0,90}(?:confirm|bestätig|bestaetig|bevestig)|(?:confirm|bestätig|bevestig).{0,80}(?:where|how|wo|wie|waar|hoe)|review confirmation|review status|bereits bestätigt/i.test(question);
}
