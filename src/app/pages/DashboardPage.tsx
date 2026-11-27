import { useEffect, useRef, useState } from "react";
import type {
  Bed,
  DischargeType,
  Page,
  Patient,
  Ward,
} from "../types";
import { bedDisplayNumber } from "../lib/beds";
import { isAwaitingBed } from "../lib/patients";
import { timeAgo } from "../lib/time";
import { CircularStat } from "../components/CircularStat";
import { ADMITTED_TITLE, Toast } from "../components/Toast";
import { ConfirmModal } from "../components/ConfirmModal";
import { BedPickerModal } from "../components/BedPickerModal";
import { DischargeTransferModal } from "../components/DischargeTransferModal";
import type { TransferWard } from "../lib/hospitalWards";
import { KeyboardPad } from "../components/VirtualKeyboard";

// ─── DASHBOARD PAGE ───────────────────────────────────────────────────────────

// Label + button colour for the confirm step before a discharge-type update.
const ACTION_CONFIRM: Record<DischargeType, { label: string; color: string }> =
  {
    discharged: { label: "Discharged", color: "#2138bc" },
    deceased: { label: "Deceased", color: "#dd2237" },
    lama: { label: "LAMA", color: "#ff662f" },
    absconded: { label: "Absconded", color: "#808790" },
    transferred: { label: "Transferred", color: "#2138bc" },
  };

export function DashboardPage({
  beds,
  patients,
  wards,
  onAdmit,
  onAssignBed,
  onDischarge,
  onTransfer,
  transferWards,
  onNavigate,
}: {
  beds: Bed[];
  patients: Patient[];
  wards: Ward[];
  onAdmit: (
    hospitalNumber: string,
    bedId: string,
  ) => { ok: boolean; error?: string };
  // Completes an admission opened from app-client without a bed.
  onAssignBed: (
    patientId: string,
    bedId: string,
  ) => { ok: boolean; error?: string };
  onDischarge: (
    patientId: string,
    bedId: string,
    type: DischargeType,
    transferredTo?: { wardId: string; wardName: string },
  ) => void;
  // Trans-IN: moves the stay to another bed in the same ward.
  onTransfer: (
    patientId: string,
    fromBedId: string,
    toBedId: string,
  ) => { ok: boolean; error?: string };
  // The hospital's other wards, for Trans-OUT.
  transferWards: TransferWard[];
  onNavigate: (page: Page) => void;
}) {
  const [hospitalNumber, setHospitalNumber] = useState("");
  const [selectedBedId, setSelectedBedId] = useState("");
  const [toast, setToast] = useState<{
    id: number;
    msg: string;
    type: "success" | "error";
    title?: string;
  } | null>(null);
  // Hospital number entry — the only keyboard-needing field on this page —
  // opens in its own self-contained modal (large input + its own KeyboardPad)
  // rather than the global bottom-docked keyboard. This page's spacing is
  // built entirely on vh-relative clamp() so it can shrink to fit any screen
  // without ever scrolling; the global keyboard makes room for itself by
  // shrinking <main> via padding, which vh units can't detect, so opening it
  // here made the rest of this page's layout compress into itself. A modal
  // sidesteps that: it sits on its own fixed(inset-0) layer above everything,
  // so the page underneath never has to resize at all. Confirmed 2026-09-10,
  // live on real kiosk hardware.
  const [hnModalOpen, setHnModalOpen] = useState(false);
  // Bed Number opens a grid of large bed tiles instead of a native
  // dropdown, which is too fiddly on the small kiosk screen.
  const [bedModalOpen, setBedModalOpen] = useState(false);
  // "Discharge/Transfer" opens a flow: Trans-IN, Trans-OUT or discharge.
  const [exitFlowOpen, setExitFlowOpen] = useState(false);
  const [pendingAction, setPendingAction] =
    useState<DischargeType | null>(null);
  const hnModalInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (hnModalOpen) hnModalInputRef.current?.focus();
  }, [hnModalOpen]);

  const showToast = (
    msg: string,
    type: "success" | "error",
    title?: string,
  ) => {
    setToast({ id: Date.now(), msg, type, title });
  };

  const hnTrimmed = hospitalNumber.trim();

  // Match against currently admitted patients (case-insensitive)
  const existingPatient = hnTrimmed
    ? patients.find(
        (p) =>
          p.status === "admitted" &&
          p.hospitalNumber.toLowerCase() ===
            hnTrimmed.toLowerCase(),
      )
    : null;

  // Three cases for a typed hospital number:
  //  - awaiting a bed: admitted from app-client to this ward, no bed yet —
  //    the bed picker completes that admission (no discharge from here);
  //  - existing: already in a bed — bed is read-only, outcomes apply;
  //  - new: nobody admitted under that number — a fresh admission.
  const isAwaiting = !!existingPatient && isAwaitingBed(existingPatient);
  const isExisting = !!existingPatient && !isAwaiting;
  const isNew = !!hnTrimmed && !existingPatient;
  const bedFieldActive = !!hnTrimmed;

  // For existing patient: derive bed from patient record; for new: use dropdown selection
  const effectiveBedId = isExisting
    ? (existingPatient?.bedId ?? "")
    : selectedBedId;
  const selectedBed = beds.find((b) => b.id === effectiveBedId);

  const canAdmit =
    (isNew || isAwaiting) && selectedBed?.status === "available";
  const canDischarge = isExisting && !!existingPatient;

  const stats = {
    total: beds.length,
    occupied: beds.filter((b) => b.status === "occupied")
      .length,
    available: beds.filter((b) => b.status === "available")
      .length,
  };

  const handleAdmit = () => {
    if (!canAdmit) {
      showToast(
        "Select an available bed to admit the patient",
        "error",
      );
      return;
    }
    const result = isAwaiting
      ? onAssignBed(existingPatient!.id, selectedBedId)
      : onAdmit(hnTrimmed, selectedBedId);
    if (!result.ok) {
      showToast(result.error ?? "Could not admit", "error");
      return;
    }
    showToast(
      isAwaiting
        ? `Patient ${hnTrimmed} assigned to ${bedDisplayNumber(beds, selectedBed!.id)} — admission complete`
        : `Patient ${hnTrimmed} admitted to ${bedDisplayNumber(beds, selectedBed!.id)}`,
      "success",
      ADMITTED_TITLE,
    );
    setHospitalNumber("");
    setSelectedBedId("");
  };

  const handleAction = (type: DischargeType) => {
    if (!canDischarge) {
      showToast(
        "Hospital number not found in admitted patients",
        "error",
      );
      return;
    }
    setPendingAction(type);
  };

  const openExitFlow = () => {
    if (!canDischarge) {
      showToast(
        "Hospital number not found in admitted patients",
        "error",
      );
      return;
    }
    setExitFlowOpen(true);
  };

  // Shared ending for the three ways out of the Discharge/Transfer flow.
  const finishExitFlow = (msg: string) => {
    setExitFlowOpen(false);
    showToast(msg, "success");
    setHospitalNumber("");
    setSelectedBedId("");
  };

  const confirmAction = (type: DischargeType) => {
    setPendingAction(null);
    onDischarge(
      existingPatient!.id,
      // canDischarge guarantees an in-bed patient, never an awaiting one.
      existingPatient!.bedId!,
      type,
    );
    const labels: Record<DischargeType, string> = {
      discharged: "Discharged",
      deceased: "Marked Deceased",
      lama: "LAMA recorded",
      absconded: "Absconded recorded",
      transferred: "Transferred",
    };
    showToast(
      `${existingPatient!.hospitalNumber} — ${labels[type]}`,
      "success",
    );
    setHospitalNumber("");
    setSelectedBedId("");
  };

  // Reset bed selection when HN changes so stale picks don't persist
  const prevHnRef = useRef("");
  if (prevHnRef.current !== hnTrimmed) {
    prevHnRef.current = hnTrimmed;
    if (selectedBedId) setSelectedBedId("");
  }

  return (
    <div className="h-full min-h-0 flex flex-col gap-[clamp(8px,1.6vh,16px)] px-5 pt-[clamp(6px,1.2vh,10px)] pb-[clamp(6px,1.2vh,14px)] overflow-y-auto">
      {toast && (
        <Toast
          key={toast.id}
          msg={toast.msg}
          type={toast.type}
          title={toast.title}
          onClose={() => setToast(null)}
        />
      )}

      {/* Quick Admission Card — grows to absorb the leftover space between the title and the Admitting Capacity row, compresses on short screens */}
      <div
        className="flex-1 min-h-0 rounded-[14px] border border-black/10 px-[clamp(14px,2.2vw,24px)] py-[clamp(12px,2vh,20px)] flex flex-col justify-between gap-[clamp(10px,1.8vh,18px)]"
        style={{
          backgroundImage:
            "linear-gradient(90deg, rgba(52,105,178,0.2) 0%, rgba(52,105,178,0.2) 100%), linear-gradient(90deg, rgb(255,255,255) 0%, rgb(255,255,255) 100%)",
        }}
      >
        {/* Patient Hospital Number */}
        <div className="flex flex-col gap-[8px] flex-1 min-h-0">
          <p className="font-semibold leading-[26px] text-[#0a276a] text-[24px] tracking-[0.3px] uppercase shrink-0">
            Patient Hospital Number
          </p>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setHnModalOpen(true);
            }}
            className="bg-white flex-1 min-h-[44px] max-h-[88px] rounded-[10px] relative overflow-hidden border-2 border-[#3469b2] flex items-center px-[14px]"
          >
            <span
              className={`text-[18px] font-medium ${hospitalNumber ? "text-[#0f172a]" : "text-[rgba(15,23,42,0.5)]"}`}
            >
              {hospitalNumber || "e.g. 10003"}
            </span>
            {isAwaiting && (
              <span
                className="ml-auto shrink-0 text-[12px] font-semibold px-[8px] py-[2px] rounded-full"
                style={{ backgroundColor: "#fef3c7", color: "#b45309" }}
              >
                Awaiting bed
              </span>
            )}
          </button>
          {isAwaiting && (
            <p className="shrink-0 text-[12px] leading-[16px] text-[#b45309] font-medium">
              {existingPatient!.name ? `${existingPatient!.name} · ` : ""}
              admitted from Mediboards {timeAgo(existingPatient!.admittedAt)}{" "}
              without a bed — pick a bed below to complete the admission.
            </p>
          )}
        </div>

        {/* Bed Number */}
        <div className="flex flex-col gap-[8px] flex-1 min-h-0">
          <p className="font-semibold leading-[26px] text-[#0a276a] text-[24px] tracking-[0.3px] uppercase flex items-center gap-2 shrink-0">
            Bed Number
            {isExisting && selectedBed && (
              <span className="font-normal text-[#00bd6d] normal-case tracking-normal text-[12px]">
                — auto-filled
              </span>
            )}
          </p>

          {/* Existing patient: read-only populated field */}
          {isExisting ? (
            <div className="bg-white flex-1 min-h-[44px] max-h-[88px] rounded-[10px] border-2 border-[#3469b2] px-[14px] flex items-center gap-[10px]">
              <p className="text-[18px] font-semibold text-[#0f172a] flex-1">
                {selectedBed
                  ? bedDisplayNumber(beds, selectedBed.id)
                  : "—"}
              </p>
              {selectedBed && (
                <span
                  className="text-[12px] font-medium px-[8px] py-[2px] rounded-full"
                  style={{
                    backgroundColor: "#d0fae5",
                    color: "#00bd6d",
                  }}
                >
                  Occupied
                </span>
              )}
            </div>
          ) : (
            /* New patient or empty: opens the bed picker modal (disabled
               until HN is typed) */
            <button
              type="button"
              onClick={() => setBedModalOpen(true)}
              disabled={!bedFieldActive}
              className={`bg-white flex-1 min-h-[44px] max-h-[88px] rounded-[10px] border-2 relative flex items-center px-[12px] pr-[40px] transition-colors cursor-pointer disabled:cursor-not-allowed ${bedFieldActive ? "border-[#3469b2]" : "border-[#cbd5e1] opacity-50"}`}
            >
              <span
                className={`text-[18px] font-medium ${selectedBedId ? "text-[#0f172a]" : "text-[rgba(15,23,42,0.5)]"}`}
              >
                {selectedBedId
                  ? bedDisplayNumber(beds, selectedBedId)
                  : bedFieldActive
                    ? "Select available bed"
                    : "Enter HN first"}
              </span>
              <div className="absolute right-[10px] pointer-events-none">
                <svg
                  width="22"
                  height="22"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <path
                    d="M6 9l6 6 6-6"
                    stroke="#64748B"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </button>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-2 flex-1 min-h-0 items-stretch">
          {/* Admit — only relevant for new patients */}
          <button
            onClick={handleAdmit}
            className="flex-1 min-w-[100px] min-h-[56px] max-h-[110px] rounded-[10px] flex items-center justify-center active:scale-95 transition-all"
            style={{
              backgroundColor: "#156f48",
              opacity: canAdmit ? 1 : 0.35,
            }}
          >
            <span className="font-semibold leading-[30px] text-white text-[24px]">
              {isAwaiting ? "Assign bed" : "Admit"}
            </span>
          </button>
          {/* Discharge/status — only relevant for existing patients */}
          <button
            onClick={openExitFlow}
            className="flex-1 min-w-[100px] min-h-[56px] max-h-[110px] rounded-[10px] flex items-center justify-center px-[8px] active:scale-95 transition-all"
            style={{
              backgroundColor: "#2138bc",
              opacity: canDischarge ? 1 : 0.35,
              border: "0.726px solid rgba(0,0,0,0.1)",
            }}
          >
            <span className="font-semibold leading-[29px] text-white text-[24px] text-center">
              Discharge/ Transfer
            </span>
          </button>
          <button
            onClick={() => handleAction("deceased")}
            className="flex-1 min-w-[100px] min-h-[56px] max-h-[110px] rounded-[10px] flex items-center justify-center active:scale-95 transition-all"
            style={{
              backgroundColor: "#dd2237",
              opacity: canDischarge ? 1 : 0.35,
              border: "0.726px solid #dd2237",
            }}
          >
            <span className="font-semibold leading-[30px] text-white text-[24px]">
              Deceased
            </span>
          </button>
          <button
            onClick={() => handleAction("lama")}
            className="flex-1 min-w-[100px] min-h-[56px] max-h-[110px] rounded-[10px] flex items-center justify-center active:scale-95 transition-all"
            style={{
              backgroundColor: "#ff662f",
              opacity: canDischarge ? 1 : 0.35,
              border: "0.726px solid #ff662f",
            }}
          >
            <span className="font-semibold leading-[30px] text-white text-[24px]">
              LAMA
            </span>
          </button>
          <button
            onClick={() => handleAction("absconded")}
            className="flex-1 min-w-[100px] min-h-[56px] max-h-[110px] rounded-[10px] flex items-center justify-center active:scale-95 transition-all"
            style={{
              backgroundColor: "rgba(0,0,0,0.4)",
              opacity: canDischarge ? 1 : 0.35,
              border: "0.726px solid #8d9094",
            }}
          >
            <span className="font-semibold leading-[30px] text-white text-[24px]">
              Absconded
            </span>
          </button>
        </div>
      </div>

      {/* Admitting Capacity Row — responsive: wraps instead of overlapping on narrow/short kiosk screens */}
      <div className="shrink-0 bg-[rgba(52,105,178,0.05)] rounded-[10.221px] border border-black/10 px-[clamp(14px,2vw,20px)] py-[clamp(8px,1.5vh,14px)] flex flex-wrap items-center gap-x-2.5 gap-y-2">
        {/* "Admitting Capacity" label — two lines, bold */}
        <div className="shrink-0">
          <p className="font-bold text-[#0f172a] text-[22px] leading-[28px]">
            Admitting
          </p>
          <p className="font-bold text-[#0f172a] text-[22px] leading-[28px]">
            Capacity
          </p>
        </div>

        {/* White vertical divider */}
        <div className="bg-white w-px self-stretch rounded-full shrink-0 hidden sm:block" />

        {/* Total Beds */}
        <div className="flex items-center gap-3 shrink-0">
          <p
            className="text-[#2b2b2b] text-[22px] font-semibold whitespace-nowrap"
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
            }}
          >
            Total Beds
          </p>
          <CircularStat
            value={stats.total}
            total={stats.total}
            ringColor="#6969D3"
            isFull
            size={64}
            valueFontSize={23}
          />
        </div>

        {/* White divider */}
        <div className="bg-white w-px self-stretch rounded-full shrink-0 hidden sm:block" />

        {/* Occupied Beds */}
        <div className="flex items-center gap-3 shrink-0">
          <p
            className="text-[#2b2b2b] text-[22px] font-semibold whitespace-nowrap"
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
            }}
          >
            Occupied Beds
          </p>
          <CircularStat
            value={stats.occupied}
            total={stats.total}
            ringColor="#FF7F0B"
            size={64}
            valueFontSize={23}
          />
        </div>

        {/* White divider */}
        <div className="bg-white w-px self-stretch rounded-full shrink-0 hidden sm:block" />

        {/* Available Beds */}
        <div className="flex items-center gap-3 shrink-0">
          <p
            className="text-[#2b2b2b] text-[22px] font-semibold whitespace-nowrap"
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
            }}
          >
            Available Beds
          </p>
          <CircularStat
            value={stats.available}
            total={stats.total}
            ringColor="#2E7D32"
            size={64}
            valueFontSize={23}
          />
        </div>

        {/* Reports button — white bg, blue border, blue text. flex-grow on wide screens, full-width on its own line if wrapped */}
        <button
          onClick={() => onNavigate("reports")}
          className="shrink-0 ml-auto bg-white border border-[#3469b2] rounded-[10px] px-[24px] py-[14px] flex items-center justify-center active:opacity-80 transition-opacity"
          style={{ minWidth: "120px" }}
        >
          <span className="font-semibold leading-[28px] text-[#3469b2] text-[22px] whitespace-nowrap">
            Reports
          </span>
        </button>
      </div>

      {/* Hospital-number entry modal — see the note above hnModalOpen for
          why this exists instead of the global keyboard. fixed inset-0
          means it overlays the full viewport regardless of where it sits
          in the DOM, so nesting it here (rather than as a sibling of the
          root) doesn't affect anything. */}
      {hnModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0,0,0,0.75)" }}
          onPointerDown={() => setHnModalOpen(false)}
        >
          <div
            className="bg-white rounded-[16px] w-full overflow-hidden shadow-2xl flex flex-col"
            style={{ maxWidth: "1200px", maxHeight: "90vh" }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-black/10 shrink-0">
              <div className="w-5" />
              <p className="flex-1 text-center font-semibold text-[#0f172a] text-[16px]">
                Patient Hospital Number
              </p>
              <button
                type="button"
                onPointerDown={() => setHnModalOpen(false)}
                className="shrink-0 size-5 flex items-center justify-center active:opacity-60 text-[#2b2b2b] text-[18px] leading-none"
              >
                ✕
              </button>
            </div>
            <div className="p-6 shrink-0">
              <div className="bg-[#f4f6f9] h-[64px] rounded-[12px] border-2 border-[#3469b2] flex items-center px-5">
                <input
                  ref={hnModalInputRef}
                  value={hospitalNumber}
                  onChange={(e) =>
                    setHospitalNumber(e.target.value)
                  }
                  placeholder="e.g. 10003"
                  autoComplete="off"
                  className="w-full bg-transparent text-[28px] font-semibold text-[#0f172a] placeholder-[rgba(15,23,42,0.4)] focus:outline-none"
                />
              </div>
            </div>
            <KeyboardPad
              targetRef={hnModalInputRef}
              onDone={() => setHnModalOpen(false)}
            />
          </div>
        </div>
      )}

      {bedModalOpen && bedFieldActive && !isExisting && (
        <BedPickerModal
          beds={beds}
          wards={wards}
          selectedBedId={selectedBedId}
          onSelect={(bedId) => {
            setSelectedBedId(bedId);
            setBedModalOpen(false);
          }}
          onClose={() => setBedModalOpen(false)}
        />
      )}

      {exitFlowOpen && canDischarge && selectedBed && (
        <DischargeTransferModal
          patient={existingPatient!}
          bed={selectedBed}
          beds={beds}
          ward={wards.find((w) => w.id === selectedBed.wardId)}
          transferWards={transferWards}
          onTransferIn={(toBedId) => {
            const result = onTransfer(
              existingPatient!.id,
              selectedBed.id,
              toBedId,
            );
            if (result.ok) {
              finishExitFlow(
                `HN ${existingPatient!.hospitalNumber} moved to ${bedDisplayNumber(beds, toBedId)}`,
              );
            }
            return result;
          }}
          onTransferOut={(ward) => {
            onDischarge(existingPatient!.id, selectedBed.id, "transferred", {
              wardId: ward.id,
              wardName: ward.name,
            });
            finishExitFlow(
              `HN ${existingPatient!.hospitalNumber} transferred to ${ward.name}`,
            );
          }}
          onDischarge={() => {
            onDischarge(existingPatient!.id, selectedBed.id, "discharged");
            finishExitFlow(
              `HN ${existingPatient!.hospitalNumber} discharged from the hospital`,
            );
          }}
          onClose={() => setExitFlowOpen(false)}
        />
      )}

      {pendingAction && canDischarge && (
        <ConfirmModal
          message={`HN ${existingPatient!.hospitalNumber} will be marked as ${ACTION_CONFIRM[pendingAction].label}.${selectedBed ? ` Bed ${bedDisplayNumber(beds, selectedBed.id)} will be marked for cleaning.` : ""}`}
          confirmLabel={ACTION_CONFIRM[pendingAction].label}
          confirmColor={ACTION_CONFIRM[pendingAction].color}
          onConfirm={() => confirmAction(pendingAction)}
          onCancel={() => setPendingAction(null)}
        />
      )}
    </div>
  );
}
