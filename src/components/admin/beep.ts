/**
 * The confirmation tone moved to `@/components/till/beep` (19 Ara 2026): the
 * barista panel (/barista) rings it too, and a site page should not reach
 * into the admin folder for it. Re-exported so the order list and the sound
 * toggle keep their import.
 */
export { beep } from "@/components/till/beep";
