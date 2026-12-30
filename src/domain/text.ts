// Ported from the frontend (neighborhood-fe/src/lib/i18n/mark.ts). Keep the two in step.
/** A translatable message stored in demo data (timeline steps, notifications…). */
export interface Msg {
  key: string
  params?: Record<string, string>
}

/**
 * Stored text: a Msg is translated. A plain string is shown as written (people's own words),
 * unless it is demo sample text marked with sample(), which has its own translations.
 */
export type Text = string | Msg

/** Marks English source text for the extractor without translating it (labels in config objects). */
export const m = <T extends string>(text: T) => text

/**
 * Marks demo sample content (report text, comments, alerts, messages) written by the
 * people in the demo. It is stored in English and translated by tx() when shown,
 * from the sample-fr.ts and sample-rw.ts dictionaries.
 */
export const sample = <T extends string>(text: T) => text

/**
 * Builds a stored, translatable message. Params named status, priority, category, fromCategory, role,
 * severity or level hold ids, a param named office holds an office code (see officeCode in hierarchy.ts), and a
 * param named day holds a date as YYYY-MM-DD.
 */
export const msg = (key: string, params?: Record<string, string>): Msg => (params ? { key, params } : { key })
