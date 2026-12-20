/**
 * The till's QR reader moved to `@/components/till/scan-engine`
 * (19 Ara 2026): the barista panel (/barista) reads the same QR with the same
 * engine. Re-exported so the till's imports and the old tests still resolve.
 */
export * from "@/components/till/scan-engine";
