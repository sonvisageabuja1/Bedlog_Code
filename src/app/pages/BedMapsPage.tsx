import { useContext, useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import bedMapsPaths from "@/imports/02BedMaps-1/svg-20k9unw57a";
import type { Bed, BedStatus, DischargeType, Patient, Ward } from "../types";
import { BED_MAPS_STATUS, BED_MAPS_LEGEND } from "../constants";
import { bedDisplayNumber } from "../lib/beds";
import {
  awaitingBedPatients,
  hospitalNumberChangeError,
} from "../lib/patients";
import { timeAgo } from "../lib/time";
import { KbContext } from "../lib/kbContext";
import { ADMITTED_TITLE, Toast } from "../components/Toast";
import { ConfirmModal } from "../components/ConfirmModal";
import { BedMapsStatusIcon } from "../components/icons/BedMapsStatusIcon";

// ─── BED MAPS PAGE — from 02BedMaps-1 Figma design ──────────────────────────

type DischargeAction = {
  type: DischargeType;
  label: string;
  // Outcome wording for the confirm prompt ("will be marked as …").
  status: string;
  color: string;
  toast: string;
};

const DISCHARGE_ACTIONS: DischargeAction[] = [
  { type: "discharged", label: "Discharge", status: "Discharged", color: "#2437b5", toast: "discharged" },
  { type: "deceased", label: "Deceased", status: "Deceased", color: "#dd2237", toast: "— Deceased" },
  { type: "lama", label: "LAMA", status: "LAMA", color: "#ff662f", toast: "— LAMA" },
  { type: "absconded", label: "Absconded", status: "Absconded", color: "#808790", toast: "— Absconded" },
];

// Status pill colours for the reserved / maintenance / cleaning modal.
const OTHER_STATUS_PILL: Partial<
  Record<BedStatus, { bg: string; border: string; color: string }>
> = {
  reserved: { bg: "#ede9fb", border: "#c4b5f4", color: "#8464ba" },
  maintenance: { bg: "#fff3cd", border: "#ffd97a", color: "#b45309" },
  cleaning: { bg: "#e0f4fe", border: "#9bdcfb", color: "#0284c7" },
  occupied: { bg: "#d0fae5", border: "#a4f4cf", color: "#00bd6d" },
};

export function BedMapsPage({
  beds,
  patients,
  wards,
  onAdmit,
  onAssignBed,
  onDischarge,
  onStatusChange,
  onTransfer,
  onChangeHospitalNumber,
}: {
  beds: Bed[];
  patients: Patient[];
  wards: Ward[];
  onAdmit: (
    hn: string,
    bedId: string,
  ) => { ok: boolean; error?: string };
  // Completes an admission opened from app-client without a bed.
  onAssignBed: (
    patientId: string,
    bedId: string,
  ) => { ok: boolean; error?: string };
  onDischarge: (
    pid: string,
    bid: string,
    type: DischargeType,
  ) => void;
  onStatusChange: (bedId: string, status: BedStatus) => void;
  onTransfer: (
    patientId: string,
    fromBedId: string,
    toBedId: string,
  ) => void;
  // Corrects the hospital number of the patient in a bed (see App.tsx).
  onChangeHospitalNumber: (
    patientId: string,
    newHn: string,
  ) => { ok: boolean; error?: string };
}) {
  const [search, setSearch] = useState("");
  const [wardFilter, setWardFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedBed, setSelectedBed] = useState<Bed | null>(
    null,
  );
  const [transferMode, setTransferMode] = useState(false);
  const [pendingAction, setPendingAction] =
    useState<DischargeAction | null>(null);
  const [transferTarget, setTransferTarget] = useState("");
  const [admitHn, setAdmitHn] = useState("");
  const [toast, setToast] = useState<{
    id: number;
    msg: string;
    type: "success" | "error";
    title?: string;
  } | null>(null);
  const [wardDropOpen, setWardDropOpen] = useState(false);
  const [statusDropOpen, setStatusDropOpen] = useState(false);
  // Hospital number correction on an occupied bed: locked until Edit, then
  // Save asks for confirmation (hnPending holds the number awaiting it).
  const [hnEditing, setHnEditing] = useState(false);
  const [hnDraft, setHnDraft] = useState("");
  const [hnPending, setHnPending] = useState<string | null>(null);
  const { openFor, dismiss } = useContext(KbContext);
  const searchRef = useRef<HTMLInputElement>(null);
  const admitRef = useRef<HTMLInputElement>(null);
  const hnRef = useRef<HTMLInputElement>(null);

  // Edit puts the cursor straight into the field, which brings up the
  // on-screen keyboard through its onFocus. The cursor goes after the
  // current number (the keyboard types at the cursor), so a nurse can
  // backspace a wrong digit instead of retyping everything.
  useEffect(() => {
    const el = hnRef.current;
    if (!hnEditing || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [hnEditing]);

  const resetHnEdit = () => {
    setHnEditing(false);
    setHnDraft("");
    setHnPending(null);
  };

  const showToast = (
    msg: string,
    type: "success" | "error",
    title?: string,
  ) => {
    setToast({ id: Date.now(), msg, type, title });
  };

  const ql = search.toLowerCase();
  const filteredBeds = beds.filter((b) => {
    if (wardFilter && b.wardId !== wardFilter) return false;
    if (statusFilter && b.status !== statusFilter) return false;
    if (ql) {
      const p = b.patientId
        ? patients.find((pt) => pt.id === b.patientId)
        : null;
      if (
        !bedDisplayNumber(beds, b.id)
          .toLowerCase()
          .includes(ql) &&
        !(p && p.hospitalNumber.toLowerCase().includes(ql))
      )
        return false;
    }
    return true;
  });

  const modalPatient = selectedBed?.patientId
    ? patients.find((p) => p.id === selectedBed.patientId)
    : null;
  const modalWard = selectedBed
    ? wards.find((w) => w.id === selectedBed.wardId)
    : null;
  const availableForTransfer = beds.filter(
    (b) => b.status === "available" && b.id !== selectedBed?.id,
  );
  // Patients admitted to the selected bed's ward from Mediboards who still
  // have no bed — offered in the available-bed modal as a one-tap assign.
  const awaitingInWard = selectedBed
    ? awaitingBedPatients(patients).filter(
        (p) => p.wardId === selectedBed.wardId,
      )
    : [];

  const closeModal = () => {
    setSelectedBed(null);
    setTransferMode(false);
    setTransferTarget("");
    setAdmitHn("");
    setPendingAction(null);
    resetHnEdit();
  };

  const saveHn = () => {
    if (!modalPatient) return;
    const problem = hospitalNumberChangeError(
      patients,
      beds,
      modalPatient.id,
      hnDraft,
    );
    if (problem === "unchanged") {
      dismiss();
      resetHnEdit();
      return;
    }
    if (problem) {
      showToast(problem, "error");
      return;
    }
    dismiss();
    setHnPending(hnDraft.trim());
  };

  return (
    <div
      className="flex flex-col h-full overflow-hidden"
      onPointerDown={() => {
        setWardDropOpen(false);
        setStatusDropOpen(false);
      }}
    >
      {toast && (
        <Toast
          key={toast.id}
          msg={toast.msg}
          type={toast.type}
          title={toast.title}
          onClose={() => setToast(null)}
        />
      )}

      {/* Header row — "Beds" title + legend (matches Frame20) */}
      <div className="flex-shrink-0 flex items-center justify-between px-5 py-[10px]">
        <p className="font-semibold leading-[28px] text-[#0f172a] text-[20px] whitespace-nowrap">
          Beds
        </p>
        <div className="flex items-center gap-[20px] px-[8px]">
          {BED_MAPS_LEGEND.map((l) => (
            <div
              key={l.label}
              className="flex items-center gap-[10px]"
            >
              <div
                className="rounded-[4px] shrink-0"
                style={{
                  width: "20px",
                  height: "20px",
                  backgroundColor: l.color,
                }}
              />
              <p
                className="text-[#2b2b2b] text-[16px] font-semibold whitespace-nowrap"
                style={{
                  fontFamily: "'Plus Jakarta Sans', sans-serif",
                }}
              >
                {l.label}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Main blue-tinted container (matches Container in Figma) */}
      <div
        className="flex-1 min-h-0 mx-5 mb-3 relative rounded-[14px] overflow-hidden flex flex-col"
        style={{
          backgroundImage:
            "linear-gradient(90deg, rgba(52,105,178,0.1) 0%, rgba(52,105,178,0.1) 100%), linear-gradient(90deg, rgb(255,255,255) 0%, rgb(255,255,255) 100%)",
        }}
      >
        <div
          aria-hidden
          className="absolute border-[0.726px] border-[rgba(0,0,0,0.1)] border-solid inset-0 pointer-events-none rounded-[14px] z-10"
        />

        <div className="flex flex-col gap-[12px] px-[16.726px] pt-[12px] pb-[10.726px] flex-1 min-h-0">
          {/* Search + filter row (matches Container1 / Frame1) */}
          <div className="flex-shrink-0 flex items-center gap-[10px]">
            {/* Search input — flex-1 */}
            <div className="flex-1 min-w-0 h-[40px] bg-white rounded-[10px] border border-[rgba(0,0,0,0.1)] flex items-center px-[11px] gap-[10px]">
              <input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onFocus={(e) => {
                  e.stopPropagation();
                  searchRef.current &&
                    openFor(searchRef.current);
                }}
                placeholder="Search bed, patient, MRN…"
                className="flex-1 min-w-0 bg-transparent text-[16px] text-[rgba(15,23,42,0.8)] placeholder-[rgba(15,23,42,0.5)] focus:outline-none font-normal"
              />
              <svg
                className="shrink-0"
                width="16"
                height="16"
                fill="none"
                viewBox="0 0 16 16"
              >
                <path
                  d={bedMapsPaths.p107a080}
                  stroke="#64748B"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.33333"
                />
                <path
                  d="M14 14L11.1333 11.1333"
                  stroke="#64748B"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.33333"
                />
              </svg>
            </div>

            {/* Ward dropdown (matches Dropdown in Figma) */}
            <div
              className="relative shrink-0"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                onPointerDown={() => {
                  setWardDropOpen((o) => !o);
                  setStatusDropOpen(false);
                }}
                className="bg-white h-[40px] rounded-[10px] border border-[rgba(0,0,0,0.1)] flex items-center justify-between px-[14px] gap-[8px] whitespace-nowrap"
                style={{ minWidth: "130px" }}
              >
                <p className="text-[16px] text-[rgba(15,23,42,0.5)] font-normal">
                  {wardFilter
                    ? (wards.find((w) => w.id === wardFilter)
                        ?.name ?? "All wards")
                    : "All wards"}
                </p>
                <svg
                  width="16"
                  height="16"
                  fill="none"
                  viewBox="0 0 16 16"
                  className="shrink-0"
                >
                  <path
                    d="M4 6L8 10L12 6"
                    stroke="#64748B"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.33333"
                  />
                </svg>
              </button>
              {wardDropOpen && (
                <div className="absolute top-[44px] left-0 z-20 bg-white rounded-[10px] border border-[rgba(0,0,0,0.1)] shadow-lg min-w-full overflow-hidden">
                  {[
                    { id: "", name: "All wards" },
                    ...wards,
                  ].map((w) => (
                    <button
                      key={w.id}
                      onPointerDown={() => {
                        setWardFilter(w.id);
                        setWardDropOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left text-[15px] font-medium whitespace-nowrap active:bg-[rgba(52,105,178,0.05)]"
                      style={{
                        color:
                          wardFilter === w.id
                            ? "#3469b2"
                            : "#0f172a",
                      }}
                    >
                      {w.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Status dropdown (matches Dropdown1 in Figma) */}
            <div
              className="relative shrink-0"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                onPointerDown={() => {
                  setStatusDropOpen((o) => !o);
                  setWardDropOpen(false);
                }}
                className="bg-white h-[40px] rounded-[10px] border border-[rgba(0,0,0,0.1)] flex items-center justify-between px-[14px] gap-[8px] whitespace-nowrap"
                style={{ minWidth: "120px" }}
              >
                <p className="text-[16px] text-[rgba(15,23,42,0.5)] font-normal">
                  {statusFilter
                    ? (BED_MAPS_STATUS[
                        statusFilter as BedStatus
                      ]?.label ?? "All status")
                    : "All status"}
                </p>
                <svg
                  width="16"
                  height="16"
                  fill="none"
                  viewBox="0 0 16 16"
                  className="shrink-0"
                >
                  <path
                    d="M4 6L8 10L12 6"
                    stroke="#64748B"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.33333"
                  />
                </svg>
              </button>
              {statusDropOpen && (
                <div className="absolute top-[44px] right-0 z-20 bg-white rounded-[10px] border border-[rgba(0,0,0,0.1)] shadow-lg min-w-full overflow-hidden">
                  {[
                    { id: "", label: "All status" },
                    ...Object.entries(BED_MAPS_STATUS).map(
                      ([id, m]) => ({ id, label: m.label }),
                    ),
                  ].map((s) => (
                    <button
                      key={s.id}
                      onPointerDown={() => {
                        setStatusFilter(s.id);
                        setStatusDropOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left text-[15px] font-medium whitespace-nowrap active:bg-[rgba(52,105,178,0.05)]"
                      style={{
                        color:
                          statusFilter === s.id
                            ? "#3469b2"
                            : "#0f172a",
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Bed grid container — now white (was gray, holding a separate
              white card) for better contrast against the blue-tinted panel
              behind it, and the direct scroll area — down from three
              visible layers to two (blue-tinted outer, white inner). */}
          <div className="flex-1 min-h-0 bg-white rounded-[16px] overflow-hidden">
            {/* Scroll wrapper — unstyled, just establishes the scrollable
                area. Kept as a separate element from the centering wrapper
                below rather than combining overflow-y-auto with
                justify-center on one element: that combination has a real
                CSS gotcha where overflowing content's start can end up
                clipped/unreachable by scrolling. */}
            <div className="h-full overflow-y-auto pt-[20px] px-[16px] pb-[16px]">
              {/* Tiles start from the top rather than centering vertically —
                  tested live on the real kiosk in portrait; centering left a
                  large dead gap above the grid when there were few beds,
                  which read worse than just starting at the top. */}
              <div className="min-h-full flex flex-col justify-start">
                {/* auto-fit + minmax: columns are however many actually fit
                    the real container width, and every tile in every row
                    stretches evenly to fill it — fixes the fixed-width tiles
                    leaving a dead gap on the right in narrower/portrait
                    layouts, and adapts automatically without a separate
                    portrait/landscape code path. */}
                <div className="grid gap-[12px] content-start grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
                  {filteredBeds.map((b) => {
                    const meta = BED_MAPS_STATUS[b.status];
                    return (
                      <button
                        key={b.id}
                        onPointerDown={() => {
                          setSelectedBed(b);
                          setAdmitHn("");
                          setTransferMode(false);
                          setTransferTarget("");
                          resetHnEdit();
                        }}
                        className="relative flex flex-col items-center justify-center rounded-[10px] active:scale-95 transition-transform"
                        style={{
                          height: "136px",
                          touchAction: "manipulation",
                        }}
                      >
                        {/* Icon wrapper is the badge's positioning anchor —
                            keeps the dot pinned to the icon's own corner
                            regardless of how wide the tile stretches, instead
                            of drifting out to the tile's outer edge. */}
                        <div className="relative shrink-0">
                          <BedMapsStatusIcon
                            status={b.status}
                            color={meta.color}
                          />
                          {b.status === "occupied" &&
                            b.patientId && (
                              <div
                                className="absolute top-[-4px] right-[-4px] size-[15px] rounded-full border-2 border-white"
                                style={{
                                  backgroundColor: meta.color,
                                }}
                              />
                            )}
                        </div>
                        <p
                          className="text-[21px] leading-[28px] mt-[6px] font-semibold whitespace-nowrap truncate max-w-full"
                          style={{
                            color: meta.color,
                            fontFamily:
                              "'Plus Jakarta Sans', sans-serif",
                          }}
                        >
                          {bedDisplayNumber(beds, b.id)}
                        </p>
                      </button>
                    );
                  })}
                  {filteredBeds.length === 0 && (
                    <p
                      className="col-span-full text-center text-[13px] text-[#94a3b8] py-8"
                      style={{
                        fontFamily:
                          "'Plus Jakarta Sans', sans-serif",
                      }}
                    >
                      No beds match your filters
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Available bed: wide "Update Bed Info" modal (new design) ── */}
      {selectedBed?.status === "available" && !transferMode && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0,0,0,0.75)" }}
          onPointerDown={closeModal}
        >
          <div
            className="bg-[#f7f7f7] rounded-[16px] w-full overflow-hidden shadow-2xl flex flex-col"
            style={{
              maxWidth: "780px",
              maxHeight: "calc(100vh - 32px)",
              fontFamily: "'Plus Jakarta Sans', sans-serif",
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {/* Title bar — centered title, close on the right */}
            <div className="relative flex items-center justify-center px-[16px] pt-[14px] pb-[8px]">
              <p className="font-semibold text-[#2b2b2b] text-[26px] leading-[32px]">
                Update Bed Info
              </p>
              <button
                onPointerDown={closeModal}
                className="absolute right-[24px] top-[16px] size-[28px] flex items-center justify-center active:opacity-60"
                aria-label="Close"
              >
                <svg width="16" height="16" fill="none" viewBox="0 0 12.5 12.5">
                  <path
                    d="M11.875 0.625L0.625 11.875M11.875 11.875L0.625 0.625"
                    stroke="#2B2B2B"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.25"
                  />
                </svg>
              </button>
            </div>

            {/* Bed summary — sits directly on the grey sheet */}
            <div className="px-[16px] pb-[12px] flex items-start justify-between gap-[12px]">
              <div className="flex flex-col">
                <p className="font-bold text-[#2b2b2b] text-[26px] leading-[32px]">
                  {bedDisplayNumber(beds, selectedBed.id)}
                </p>
                <p className="text-[#2b2b2b] text-[22px] leading-[28px]">
                  {modalWard?.name ?? "—"}
                </p>
              </div>
              <div
                className="shrink-0 mt-[4px] px-[14px] py-[3px] rounded-full border border-[rgba(43,43,43,0.1)]"
                style={{ backgroundColor: "#ebebeb" }}
              >
                <p className="text-[20px] font-medium leading-[26px] text-[#2b2b2b]">
                  Available
                </p>
              </div>
            </div>

            {/* Actions card */}
            <div className="mx-[8px] mb-[8px] bg-white rounded-[12px] px-[16px] py-[16px] flex flex-col gap-[16px] overflow-y-auto">
              {/* Admit patient */}
              <p className="font-semibold text-[#2b2b2b] text-[20px] leading-[26px]">
                Admit patient
              </p>
              <div className="flex flex-col gap-[10px] -mt-[8px]">
                <p className="text-[#2b2b2b] text-[20px] leading-[26px]">
                  Hospital number
                </p>
                <div className="bg-[#f1f3f5] h-[58px] rounded-[8px] border border-[#e5e7eb] flex items-center px-[14px]">
                  <input
                    ref={admitRef}
                    value={admitHn}
                    onChange={(e) => setAdmitHn(e.target.value)}
                    onFocus={() =>
                      admitRef.current && openFor(admitRef.current, true)
                    }
                    placeholder="e.g 1002"
                    className="flex-1 min-w-0 bg-transparent text-[20px] text-[#2b2b2b] placeholder-[#6b7280] focus:outline-none font-normal"
                    style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                  />
                </div>
                <button
                  onPointerDown={() => {
                    if (!admitHn.trim()) {
                      showToast("Enter hospital number", "error");
                      return;
                    }
                    const result = onAdmit(admitHn.trim(), selectedBed.id);
                    if (!result.ok) {
                      showToast(result.error ?? "Could not admit", "error");
                      return;
                    }
                    showToast(
                      `HN ${admitHn} admitted to ${bedDisplayNumber(beds, selectedBed.id)}`,
                      "success",
                      ADMITTED_TITLE,
                    );
                    closeModal();
                  }}
                  className="w-full h-[56px] rounded-[8px] flex items-center justify-center active:opacity-80"
                  style={{ backgroundColor: "#00bd6d" }}
                >
                  <span className="font-semibold text-[#0b2e1e] text-[22px]">
                    Admit
                  </span>
                </button>
              </div>

              {/* Awaiting-bed list — complete an admission opened from
                  app-client by putting that patient in THIS bed */}
              {awaitingInWard.length > 0 && (
                <>
                  <p className="font-semibold text-[#2b2b2b] text-[20px] leading-[26px]">
                    Assign to a waiting patient
                  </p>
                  <div className="flex flex-col gap-[8px] -mt-[8px] max-h-[200px] overflow-y-auto">
                    {awaitingInWard.map((p) => (
                      <button
                        key={p.id}
                        onPointerDown={() => {
                          const result = onAssignBed(p.id, selectedBed.id);
                          if (!result.ok) {
                            showToast(result.error ?? "Could not assign bed", "error");
                            return;
                          }
                          showToast(
                            `HN ${p.hospitalNumber} assigned to ${bedDisplayNumber(beds, selectedBed.id)} — admission complete`,
                            "success",
                            ADMITTED_TITLE,
                          );
                          closeModal();
                        }}
                        className="flex items-center justify-between gap-[12px] px-[14px] py-[10px] rounded-[8px] border active:opacity-80 text-left"
                        style={{
                          backgroundColor: "#fffbeb",
                          borderColor: "#fcd34d",
                        }}
                      >
                        <span className="min-w-0">
                          <span className="block font-semibold text-[#2b2b2b] text-[20px] leading-[26px] truncate">
                            HN {p.hospitalNumber}
                            {p.name ? ` · ${p.name}` : ""}
                          </span>
                          <span className="block text-[#b45309] text-[16px] leading-[22px]">
                            Awaiting bed · admitted {timeAgo(p.admittedAt)}
                          </span>
                        </span>
                        <span
                          className="shrink-0 font-semibold text-white text-[18px] px-[16px] py-[8px] rounded-[8px]"
                          style={{ backgroundColor: "#d97706" }}
                        >
                          Assign
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* Set status */}
              <p className="font-semibold text-[#2b2b2b] text-[20px] leading-[26px]">
                Set Status
              </p>
              <div className="flex gap-[8px] -mt-[8px]">
                {[
                  { label: "Maintenance", status: "maintenance" as BedStatus, bg: "#FE9A00" },
                  { label: "Reserved", status: "reserved" as BedStatus, bg: "#8464ba" },
                  { label: "Needs Cleaning", status: "cleaning" as BedStatus, bg: "#00a6f4" },
                ].map((btn) => (
                  <button
                    key={btn.status}
                    onPointerDown={() => {
                      onStatusChange(selectedBed.id, btn.status);
                      closeModal();
                    }}
                    className="flex-1 h-[70px] rounded-[8px] flex items-center justify-center active:opacity-80"
                    style={{ backgroundColor: btn.bg }}
                  >
                    <span className="font-medium text-white text-[22px] whitespace-nowrap">
                      {btn.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Occupied bed: wide "Update Bed Info" modal (new design) ── */}
      {selectedBed?.status === "occupied" && modalPatient && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0,0,0,0.75)" }}
          onPointerDown={closeModal}
        >
          <div
            className="bg-[#f7f7f7] rounded-[16px] w-full overflow-hidden shadow-2xl flex flex-col"
            style={{
              maxWidth: "780px",
              maxHeight: "calc(100vh - 32px)",
              fontFamily: "'Plus Jakarta Sans', sans-serif",
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {/* Title bar — centered title, close on the right */}
            <div className="relative flex items-center justify-center px-[16px] pt-[14px] pb-[8px]">
              <p className="font-semibold text-[#2b2b2b] text-[26px] leading-[32px]">
                Update Bed Info
              </p>
              <button
                onPointerDown={closeModal}
                className="absolute right-[24px] top-[16px] size-[28px] flex items-center justify-center active:opacity-60"
                aria-label="Close"
              >
                <svg width="16" height="16" fill="none" viewBox="0 0 12.5 12.5">
                  <path
                    d="M11.875 0.625L0.625 11.875M11.875 11.875L0.625 0.625"
                    stroke="#2B2B2B"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.25"
                  />
                </svg>
              </button>
            </div>

            {/* Bed summary — sits directly on the grey sheet */}
            <div className="px-[16px] pb-[12px] flex items-start justify-between gap-[12px]">
              <div className="flex flex-col">
                <p className="font-bold text-[#2b2b2b] text-[26px] leading-[32px]">
                  {bedDisplayNumber(beds, selectedBed.id)}
                </p>
                <p className="text-[#2b2b2b] text-[22px] leading-[28px]">
                  {modalWard?.name ?? "—"} • MRN{" "}
                  {modalPatient.hospitalNumber}
                </p>
                <p className="text-[#2b2b2b] text-[20px] leading-[26px]">
                  Admitted {timeAgo(modalPatient.admittedAt)}
                </p>
              </div>
              <div
                className="shrink-0 mt-[4px] px-[14px] py-[3px] rounded-full"
                style={{ backgroundColor: "#d0fae5" }}
              >
                <p
                  className="text-[20px] font-medium leading-[26px]"
                  style={{ color: "#00bd6d" }}
                >
                  {BED_MAPS_STATUS.occupied.label}
                </p>
              </div>
            </div>

            {/* Actions card */}
            <div className="mx-[8px] mb-[8px] bg-white rounded-[12px] px-[16px] py-[16px] flex flex-col gap-[16px] overflow-y-auto">
              {/* Hospital number — locked until Edit. A saved correction
                  is confirmed first and kept in the stay's history. */}
              {(() => {
                const edits = modalPatient.hnEdits ?? [];
                const lastEdit = edits[edits.length - 1];
                return (
                  <div className="flex flex-col gap-[8px]">
                    <div className="flex items-center justify-between gap-[12px]">
                      <p className="font-semibold text-[#2b2b2b] text-[20px] leading-[26px]">
                        Hospital number
                      </p>
                      {edits.length > 0 && (
                        <span
                          className="shrink-0 px-[12px] py-[2px] rounded-full text-[16px] font-medium leading-[22px]"
                          style={{ backgroundColor: "#fef3c7", color: "#b45309" }}
                        >
                          Edited {edits.length} {edits.length === 1 ? "time" : "times"}
                        </span>
                      )}
                    </div>
                    {hnEditing ? (
                      <div className="flex gap-[8px]">
                        <div className="flex-1 min-w-0 h-[58px] rounded-[8px] border-2 border-[#3469b2] bg-white flex items-center px-[14px]">
                          <input
                            ref={hnRef}
                            value={hnDraft}
                            onChange={(e) => setHnDraft(e.target.value)}
                            onFocus={() =>
                              hnRef.current && openFor(hnRef.current, true)
                            }
                            aria-label="New hospital number"
                            className="flex-1 min-w-0 bg-transparent text-[20px] text-[#2b2b2b] focus:outline-none font-normal"
                            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                          />
                        </div>
                        <button
                          onPointerDown={() => {
                            dismiss();
                            resetHnEdit();
                          }}
                          className="shrink-0 h-[58px] px-[20px] rounded-[8px] bg-[#f1f3f5] border border-[#e5e7eb] flex items-center justify-center active:opacity-80"
                        >
                          <span className="font-medium text-[#2b2b2b] text-[20px]">
                            Cancel
                          </span>
                        </button>
                        <button
                          onPointerDown={saveHn}
                          className="shrink-0 h-[58px] px-[24px] rounded-[8px] flex items-center justify-center active:opacity-80"
                          style={{ backgroundColor: "#3469b2" }}
                        >
                          <span className="font-medium text-white text-[20px]">
                            Save
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-[8px]">
                        <div className="flex-1 min-w-0 h-[58px] rounded-[8px] bg-[#f1f3f5] border border-[#e5e7eb] flex items-center px-[14px]">
                          <p className="text-[20px] text-[#2b2b2b] truncate">
                            {modalPatient.hospitalNumber}
                          </p>
                        </div>
                        {/* onClick, not onPointerDown: the tap must finish
                            before the field takes focus, or the button
                            takes it back. */}
                        <button
                          onClick={() => {
                            setHnDraft(modalPatient.hospitalNumber);
                            setHnEditing(true);
                          }}
                          className="shrink-0 h-[58px] px-[24px] rounded-[8px] flex items-center justify-center gap-[8px] active:opacity-80"
                          style={{ backgroundColor: "#3469b2" }}
                        >
                          <Pencil size={18} color="white" strokeWidth={2} />
                          <span className="font-medium text-white text-[20px]">
                            Edit
                          </span>
                        </button>
                      </div>
                    )}
                    {!hnEditing && lastEdit && (
                      <p className="text-[#64748b] text-[16px] leading-[22px]">
                        Changed from {lastEdit.from} {timeAgo(lastEdit.at)}. Every
                        change is listed in Admissions History.
                      </p>
                    )}
                  </div>
                );
              })()}

              <p className="font-semibold text-[#2b2b2b] text-[20px] leading-[26px]">
                Change Status
              </p>
              <div className="flex gap-[8px]">
                {DISCHARGE_ACTIONS.map((a) => (
                  <button
                    key={a.type}
                    onPointerDown={() => setPendingAction(a)}
                    className="flex-1 h-[70px] rounded-[8px] flex items-center justify-center active:opacity-80"
                    style={{ backgroundColor: a.color }}
                  >
                    <span className="font-medium text-white text-[22px]">
                      {a.label}
                    </span>
                  </button>
                ))}
              </div>

              <p className="font-semibold text-[#2b2b2b] text-[20px] leading-[26px]">
                Other Status
              </p>
              <div className="flex flex-col gap-[10px] -mt-[8px]">
                <p className="text-[#2b2b2b] text-[20px] leading-[26px]">
                  Transfer to
                </p>
                <div className="relative">
                  <select
                    value={transferTarget}
                    onChange={(e) => setTransferTarget(e.target.value)}
                    className="w-full appearance-none bg-[#f1f3f5] border border-[#e5e7eb] rounded-[8px] px-[14px] h-[58px] text-[20px] text-[#2b2b2b] pr-[40px] focus:outline-none"
                    style={{
                      fontFamily: "'Plus Jakarta Sans', sans-serif",
                      color: transferTarget ? "#2b2b2b" : "#6b7280",
                    }}
                  >
                    <option value="">Choose target bed</option>
                    {availableForTransfer.map((b) => {
                      const w = wards.find((w) => w.id === b.wardId);
                      return (
                        <option key={b.id} value={b.id}>
                          {bedDisplayNumber(beds, b.id)}
                          {w ? ` — ${w.name}` : ""}
                        </option>
                      );
                    })}
                  </select>
                  <div className="pointer-events-none absolute right-[16px] top-1/2 -translate-y-1/2">
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24">
                      <path
                        d="M6 9l6 6 6-6"
                        stroke="#6b7280"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </div>
                <button
                  onPointerDown={() => {
                    if (!transferTarget) {
                      showToast("Choose a target bed first", "error");
                      return;
                    }
                    onTransfer(modalPatient.id, selectedBed.id, transferTarget);
                    showToast(
                      `HN ${modalPatient.hospitalNumber} transferred`,
                      "success",
                    );
                    closeModal();
                  }}
                  className="w-full h-[56px] rounded-[8px] flex items-center justify-center active:opacity-80"
                  style={{ backgroundColor: "#00bd6d" }}
                >
                  <span className="font-semibold text-[#0b2e1e] text-[22px]">
                    Transfer Patient
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Reserved / maintenance / cleaning beds: wide "Update Bed Info" modal (new design) ── */}
      {selectedBed &&
        selectedBed.status !== "available" &&
        !(selectedBed.status === "occupied" && modalPatient) && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0,0,0,0.75)" }}
          onPointerDown={closeModal}
        >
          <div
            className="bg-[#f7f7f7] rounded-[16px] w-full overflow-hidden shadow-2xl flex flex-col"
            style={{
              maxWidth: "780px",
              maxHeight: "calc(100vh - 32px)",
              fontFamily: "'Plus Jakarta Sans', sans-serif",
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {/* Title bar — centered title, close on the right */}
            <div className="relative flex items-center justify-center px-[16px] pt-[14px] pb-[8px]">
              <p className="font-semibold text-[#2b2b2b] text-[26px] leading-[32px]">
                Update Bed Info
              </p>
              <button
                onPointerDown={closeModal}
                className="absolute right-[24px] top-[16px] size-[28px] flex items-center justify-center active:opacity-60"
                aria-label="Close"
              >
                <svg width="16" height="16" fill="none" viewBox="0 0 12.5 12.5">
                  <path
                    d="M11.875 0.625L0.625 11.875M11.875 11.875L0.625 0.625"
                    stroke="#2B2B2B"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.25"
                  />
                </svg>
              </button>
            </div>

            {/* Bed summary — sits directly on the grey sheet */}
            {(() => {
              const pill = OTHER_STATUS_PILL[selectedBed.status] ?? OTHER_STATUS_PILL.reserved;
              return (
                <div className="px-[16px] pb-[12px] flex items-start justify-between gap-[12px]">
                  <div className="flex flex-col">
                    <p className="font-bold text-[#2b2b2b] text-[26px] leading-[32px]">
                      {bedDisplayNumber(beds, selectedBed.id)}
                    </p>
                    <p className="text-[#2b2b2b] text-[22px] leading-[28px]">
                      {modalWard?.name ?? "—"}
                    </p>
                    {/* How long the bed has been out of use. A bed's
                        updatedAt only moves when its status does, so it
                        is the moment it entered this one. */}
                    <p className="mt-[6px] text-[#2b2b2b] text-[20px] leading-[26px]">
                      Status changed {timeAgo(selectedBed.updatedAt)}
                    </p>
                  </div>
                  <div
                    className="shrink-0 mt-[4px] px-[14px] py-[3px] rounded-full border"
                    style={{
                      backgroundColor: pill.bg,
                      borderColor: pill.border,
                    }}
                  >
                    <p
                      className="text-[20px] font-medium leading-[26px]"
                      style={{ color: pill.color }}
                    >
                      {BED_MAPS_STATUS[selectedBed.status].label}
                    </p>
                  </div>
                </div>
              );
            })()}

            {/* Actions card */}
            <div className="mx-[8px] mb-[8px] bg-white rounded-[12px] px-[16px] py-[16px] flex flex-col gap-[16px] overflow-y-auto">
              <p className="font-semibold text-[#2b2b2b] text-[20px] leading-[26px]">
                Set Status
              </p>
              <div className="flex flex-col gap-[12px] -mt-[8px]">
                {(
                  [
                    "available",
                    "maintenance",
                    "reserved",
                    "cleaning",
                  ] as BedStatus[]
                )
                  .filter((s) => s !== selectedBed.status)
                  .map((s) => {
                    const sm = BED_MAPS_STATUS[s];
                    return (
                      <button
                        key={s}
                        onPointerDown={() => {
                          onStatusChange(selectedBed.id, s);
                          closeModal();
                        }}
                        className="w-full h-[70px] rounded-[8px] flex items-center justify-center active:opacity-80"
                        style={{
                          // "available" is a pale grey in the legend; the
                          // action button needs a solid colour (mockup: green).
                          backgroundColor:
                            s === "available" ? "#00bd6d" : sm.color,
                        }}
                      >
                        <span className="font-medium text-white text-[22px] whitespace-nowrap">
                          Mark as {sm.label}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rendered outside the bed modal so taps here don't hit its
          backdrop's onPointerDown={closeModal}. */}
      {pendingAction && selectedBed && modalPatient && (
        <ConfirmModal
          message={`HN ${modalPatient.hospitalNumber} in ${bedDisplayNumber(beds, selectedBed.id)} will be marked as ${pendingAction.status}.`}
          confirmLabel={pendingAction.label}
          confirmColor={pendingAction.color}
          onConfirm={() => {
            onDischarge(modalPatient.id, selectedBed.id, pendingAction.type);
            showToast(
              `HN ${modalPatient.hospitalNumber} ${pendingAction.toast}`,
              "success",
            );
            closeModal();
          }}
          onCancel={() => setPendingAction(null)}
        />
      )}

      {hnPending && selectedBed && modalPatient && (
        <ConfirmModal
          title="Edit this patient's hospital number?"
          message={`${bedDisplayNumber(beds, selectedBed.id)}: HN ${modalPatient.hospitalNumber} will change to ${hnPending}. The change is saved in the patient's history.`}
          confirmLabel="Change number"
          onConfirm={() => {
            const from = modalPatient.hospitalNumber;
            const result = onChangeHospitalNumber(modalPatient.id, hnPending);
            setHnPending(null);
            if (!result.ok) {
              showToast(result.error ?? "Could not change the hospital number", "error");
              return;
            }
            resetHnEdit();
            showToast(`HN ${from} changed to ${hnPending}`, "success");
          }}
          onCancel={() => setHnPending(null)}
        />
      )}
    </div>
  );
}
