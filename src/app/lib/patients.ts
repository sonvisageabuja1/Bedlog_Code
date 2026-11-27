import type { Bed, Patient } from "../types";
import { bedDisplayNumber } from "./beds";

// An admission created from app-client with department + ward only. It is
// a real, open admission — it counts as admitted everywhere — but the
// patient has no bed yet; a nurse on this device assigns one.
export function isAwaitingBed(p: Patient): boolean {
  return p.status === "admitted" && !p.bedId;
}

// Patients in this ward still waiting for a bed, oldest admission first —
// the order a nurse would want to work through them.
export function awaitingBedPatients(patients: Patient[]): Patient[] {
  return patients
    .filter(isAwaitingBed)
    .sort((a, b) => a.admittedAt - b.admittedAt);
}

// ─── Hospital number corrections ─────────────────────────────────────────────

// Hospital numbers are compared the way Mediboard compares them: trimmed
// and case-insensitive.
export const normalizeHn = (hn: string) => hn.trim().toLowerCase();

// The number this stay was admitted under, before any correction.
export function originalHospitalNumber(p: Patient): string {
  return p.hnEdits?.[0]?.from ?? p.hospitalNumber;
}

// Every number this stay has carried other than the current one, oldest
// first, without repeats. Sent to Mediboard so it can find the stay under
// whichever of them it last heard.
export function previousHospitalNumbers(p: Patient): string[] {
  const current = normalizeHn(p.hospitalNumber);
  const seen = new Set<string>([current]);
  const out: string[] = [];
  for (const e of p.hnEdits ?? []) {
    for (const hn of [e.from, e.to]) {
      const key = normalizeHn(hn);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(hn.trim());
    }
  }
  return out;
}

// True when `hn` is this stay's current number or one it carried earlier.
export function hadHospitalNumber(p: Patient, hn: string | null | undefined): boolean {
  if (!hn) return false;
  const key = normalizeHn(hn);
  return (
    normalizeHn(p.hospitalNumber) === key ||
    previousHospitalNumbers(p).some((x) => normalizeHn(x) === key)
  );
}

// Why `newHn` can't replace this patient's hospital number, or null when
// it can. "unchanged" is not an error to show — the caller just leaves edit
// mode. Same rule as admitting: one open admission per hospital number.
export function hospitalNumberChangeError(
  patients: Patient[],
  beds: Bed[],
  patientId: string,
  newHn: string,
): string | "unchanged" | null {
  const hn = newHn.trim();
  if (!hn) return "Enter hospital number";
  const patient = patients.find((p) => p.id === patientId);
  if (!patient || patient.status !== "admitted" || !patient.bedId) {
    return "This patient is no longer in a bed";
  }
  if (normalizeHn(patient.hospitalNumber) === normalizeHn(hn)) return "unchanged";
  const other = patients.find(
    (p) =>
      p.id !== patientId &&
      p.status === "admitted" &&
      normalizeHn(p.hospitalNumber) === normalizeHn(hn),
  );
  if (other) {
    return other.bedId
      ? `HN ${hn} is already admitted to ${bedDisplayNumber(beds, other.bedId)}`
      : `HN ${hn} is already admitted and waiting for a bed`;
  }
  return null;
}
