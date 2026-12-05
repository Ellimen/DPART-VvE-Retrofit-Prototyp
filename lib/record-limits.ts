// A maintenance plan may contain many years of work for each component.
// Keep import, editor and saved-record capacity in agreement.
export const assessmentRecordLimits = {
  components: 100, maintenance: 1000, energy: 100, notes: 100, properties: 100,
} as const;
export const importRecordLimits = { facts: 30, ...assessmentRecordLimits } as const;
// Extraction runs in small sections; this is a generation limit per response,
// not the capacity of the combined document or saved maintenance plan.
export const importResponseLimits = { ...importRecordLimits, maintenance: 100 } as const;
export const maxAssessmentRequestBytes = 8 * 1024 * 1024;
