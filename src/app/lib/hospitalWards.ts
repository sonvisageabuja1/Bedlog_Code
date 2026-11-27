import { useEffect, useState } from "react";
import { fetchMediboardWards } from "./mediboard";
import { ls } from "./storage";

// ─── HOSPITAL WARDS (Trans-OUT targets) ───────────────────────────────────────
// Trans-OUT asks which ward the patient is going to, so the device needs the
// hospital's other wards. It only ever knows its own ward from onboarding,
// so the list is fetched from Mediboard and kept in localStorage: a nurse
// can still pick a ward offline, from the last list the device saw.

export interface TransferWard {
  id: string;
  name: string;
}

const STORAGE_KEY = "bl_hospital_wards";

export function useTransferWards(
  hospitalId: string | undefined,
  ownWardIds: string[],
  online: boolean,
): TransferWard[] {
  // Cached per hospital, so a device moved to another hospital never offers
  // the old one's wards.
  const [cache, setCache] = useState<{
    hospitalId?: string;
    wards: TransferWard[];
  }>(() => ls.get(STORAGE_KEY, { wards: [] }));

  // Refreshed on start-up and whenever the network comes back.
  useEffect(() => {
    if (!hospitalId || !online) return;
    let cancelled = false;
    fetchMediboardWards(hospitalId)
      .then((list) => {
        if (cancelled) return;
        const next = list
          .map((w) => ({ id: w.id, name: w.name }))
          .sort((a, b) => a.name.localeCompare(b.name));
        const entry = { hospitalId, wards: next };
        ls.set(STORAGE_KEY, entry);
        setCache(entry);
      })
      .catch((e) => {
        console.warn("Could not refresh the hospital's ward list", e);
      });
    return () => {
      cancelled = true;
    };
  }, [hospitalId, online]);

  if (!hospitalId || cache.hospitalId !== hospitalId) return [];
  const own = new Set(ownWardIds);
  return cache.wards.filter((w) => !own.has(w.id));
}
