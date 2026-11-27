import { useState, type ReactNode } from "react";
import { Hospital } from "lucide-react";
import type { Bed, Patient, Ward } from "../types";
import { bedDisplayNumber } from "../lib/beds";
import type { TransferWard } from "../lib/hospitalWards";
import { BedPickerModal } from "./BedPickerModal";

// ─── DISCHARGE / TRANSFER FLOW ────────────────────────────────────────────────
// Opened by "Discharge/Transfer" on the dashboard and on an occupied bed in
// Bed Map (Figma "Bed Log Screens", iteration II b–e). A patient leaving a
// bed is one of three things:
//   - Trans-IN: moves to another bed in this ward (the stay continues);
//   - Trans-OUT: goes to another ward (the stay here closes as
//     "transferred"; the receiving ward admits them itself);
//   - Discharge: leaves the hospital.
// Every bed a patient leaves goes into Cleaning (see App.tsx).
//
// Taps use onClick, not onPointerDown, so the tap that opened a step can't
// also land on whatever appears under the finger (same reason as
// ConfirmModal).

type Step = "choose" | "in" | "out" | "discharge";

const FONT = "'Plus Jakarta Sans', sans-serif";

export function DischargeTransferModal({
  patient,
  bed,
  beds,
  ward,
  transferWards,
  onTransferIn,
  onTransferOut,
  onDischarge,
  onClose,
}: {
  patient: Patient;
  bed: Bed;
  beds: Bed[];
  // The ward the patient is in now.
  ward: Ward | undefined;
  // The hospital's other wards (Trans-OUT targets).
  transferWards: TransferWard[];
  onTransferIn: (toBedId: string) => { ok: boolean; error?: string };
  onTransferOut: (ward: TransferWard) => void;
  onDischarge: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>("choose");
  const [targetBedId, setTargetBedId] = useState("");
  const [targetWard, setTargetWard] = useState<TransferWard | null>(null);
  const [picker, setPicker] = useState<"bed" | "ward" | null>(null);
  const [error, setError] = useState("");

  const bedNumber = bedDisplayNumber(beds, bed.id);
  const hn = patient.hospitalNumber;

  const goTo = (next: Step) => {
    setError("");
    setStep(next);
  };

  const moveHere = () => {
    if (!targetBedId) return;
    const result = onTransferIn(targetBedId);
    if (!result.ok) setError(result.error ?? "Could not move the patient");
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-center justify-center p-4"
        style={{ backgroundColor: "rgba(0,0,0,0.75)" }}
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          className="bg-[#f7f7f7] rounded-[16px] w-full p-[16px] flex flex-col gap-[9px] overflow-y-auto shadow-2xl"
          style={{
            maxWidth: "780px",
            maxHeight: "calc(100vh - 32px)",
            fontFamily: FONT,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {step === "choose" && (
            <>
              <div className="flex items-center justify-between gap-[12px]">
                <div className="flex flex-col justify-center p-[10px] min-w-0">
                  <p className="font-semibold text-[#2b2b2b] text-[26px] leading-[33px]">
                    What's happening to this patient?
                  </p>
                  <p className="text-[20px] leading-[25px] text-[rgba(43,43,43,0.7)] whitespace-pre">
                    {ward ? `${ward.name}  • ` : ""}MRN {hn}
                  </p>
                </div>
                <IconButton size={48} label="Close" onClick={onClose}>
                  <CloseIcon />
                </IconButton>
              </div>

              <div className="bg-white rounded-[12px] px-[10px] py-[6px]">
                <div className="flex gap-[14px] items-stretch">
                  <ChoiceCard
                    tint="#e3e8fb"
                    color="#0a276a"
                    title="Trans-IN"
                    lines={["Move to another", "bed in this ward"]}
                    onClick={() => goTo("in")}
                  />
                  <ChoiceCard
                    tint="#fdeee6"
                    color="#ff7f0b"
                    title="Trans-OUT"
                    lines={["Transfer to", "another ward"]}
                    onClick={() => goTo("out")}
                  />
                  <ChoiceCard
                    tint="#dcf5e9"
                    color="#00bd6d"
                    title={["Discharge", "from hospital"]}
                    lines={["Patient leaves the hospital"]}
                    onClick={() => goTo("discharge")}
                  />
                </div>
              </div>
            </>
          )}

          {step === "in" && (
            <>
              <StepHeader
                title="Trans-IN"
                subtitle="Move to which bed?"
                onBack={() => goTo("choose")}
                onClose={onClose}
              />
              <StepBody
                primaryLabel="Move Patient"
                primaryDisabled={!targetBedId}
                onPrimary={moveHere}
                onCancel={onClose}
                error={error}
              >
                <PickerField
                  placeholder="Select a bed"
                  value={targetBedId ? bedDisplayNumber(beds, targetBedId) : ""}
                  onClick={() => setPicker("bed")}
                />
              </StepBody>
            </>
          )}

          {step === "out" && (
            <>
              <StepHeader
                title="Trans-OUT"
                subtitle="Transfer to which ward?"
                onBack={() => goTo("choose")}
                onClose={onClose}
              />
              <StepBody
                primaryLabel="Transfer Patient"
                primaryDisabled={!targetWard}
                onPrimary={() => targetWard && onTransferOut(targetWard)}
                onCancel={onClose}
                error={error}
              >
                <PickerField
                  placeholder="Select a ward"
                  value={targetWard?.name ?? ""}
                  onClick={() => setPicker("ward")}
                />
              </StepBody>
            </>
          )}

          {step === "discharge" && (
            <>
              <StepHeader
                title="Discharge from hospital?"
                subtitle={`HN ${hn} · Bed ${bedNumber}`}
                onBack={() => goTo("choose")}
                onClose={onClose}
              />
              <StepBody
                primaryLabel="Discharge Patient"
                onPrimary={onDischarge}
                onCancel={onClose}
                error={error}
              >
                <p className="px-[10px] pt-[6px] text-center text-[24px] leading-[30px] text-[#2b2b2b]">
                  HN <span className="font-bold">{hn}</span> will be discharged
                  from the hospital.
                  <br />
                  Bed <span className="font-bold">{bedNumber}</span> will be
                  marked for cleaning.
                </p>
              </StepBody>
            </>
          )}
        </div>
      </div>

      {/* Pickers sit outside the flow's backdrop: a tap on their own backdrop
          must close only the picker, not bubble up and close the flow. */}
      {picker === "bed" && (
        <BedPickerModal
          beds={beds}
          // Only this ward's beds: moving to another ward is Trans-OUT.
          wards={ward ? [ward] : []}
          selectedBedId={targetBedId}
          onSelect={(id) => {
            setTargetBedId(id);
            setError("");
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === "ward" && (
        <WardPickerModal
          wards={transferWards}
          selectedWardId={targetWard?.id ?? ""}
          onSelect={(w) => {
            setTargetWard(w);
            setError("");
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </>
  );
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function ChoiceCard({
  tint,
  color,
  title,
  lines,
  onClick,
}: {
  tint: string;
  color: string;
  title: string | string[];
  lines: string[];
  onClick: () => void;
}) {
  const titleLines = Array.isArray(title) ? title : [title];
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex-1 min-w-0 bg-white border-4 border-[rgba(148,163,184,0.2)] rounded-[10px] px-[10px] py-[40px] flex flex-col items-center justify-center gap-[20px] active:scale-[0.98] transition-transform"
      style={{ touchAction: "manipulation" }}
    >
      <span
        className="size-[66px] shrink-0 rounded-[8px] border border-[#e5e7eb] flex items-center justify-center"
        style={{ backgroundColor: tint }}
      >
        <Hospital size={26} color={color} strokeWidth={2.25} />
      </span>
      <span className="flex flex-col items-center gap-[4px] text-center">
        <span className="font-semibold text-[#2b2b2b] text-[24px] leading-[30px]">
          {titleLines.map((l) => (
            <span key={l} className="block">
              {l}
            </span>
          ))}
        </span>
        <span className="text-[16px] leading-[20px] text-[rgba(43,43,43,0.7)]">
          {lines.map((l) => (
            <span key={l} className="block">
              {l}
            </span>
          ))}
        </span>
      </span>
    </button>
  );
}

function StepHeader({
  title,
  subtitle,
  onBack,
  onClose,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-[12px]">
      <div className="flex items-center gap-[10px] min-w-0">
        <IconButton size={62} label="Back" onClick={onBack}>
          <svg width="24" height="24" fill="none" viewBox="0 0 24 24">
            <path
              d="M15 18l-6-6 6-6"
              stroke="#3469b2"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </IconButton>
        <div className="flex flex-col justify-center p-[10px] min-w-0">
          <p className="font-bold text-[#2b2b2b] text-[26px] leading-[33px]">
            {title}
          </p>
          <p className="text-[20px] leading-[25px] text-[rgba(43,43,43,0.7)]">
            {subtitle}
          </p>
        </div>
      </div>
      <IconButton size={62} label="Close" onClick={onClose}>
        <CloseIcon />
      </IconButton>
    </div>
  );
}

function StepBody({
  children,
  primaryLabel,
  primaryDisabled = false,
  onPrimary,
  onCancel,
  error,
}: {
  children: ReactNode;
  primaryLabel: string;
  primaryDisabled?: boolean;
  onPrimary: () => void;
  onCancel: () => void;
  error: string;
}) {
  return (
    <div className="bg-white rounded-[12px] p-[10px] flex flex-col gap-[20px]">
      {children}
      {error && (
        <p className="-mt-[8px] text-[18px] leading-[24px] text-[#dd2237] text-center">
          {error}
        </p>
      )}
      <div className="flex gap-[20px]">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 py-[18px] rounded-[8px] bg-[#f1f3f5] border border-[#e5e7eb] flex items-center justify-center active:opacity-80"
        >
          <span className="font-medium text-[#2b2b2b] text-[22px] leading-[28px]">
            Cancel
          </span>
        </button>
        <button
          type="button"
          onClick={onPrimary}
          disabled={primaryDisabled}
          className="flex-1 py-[18px] rounded-[8px] bg-[#2138bc] border border-[#2138bc] flex items-center justify-center active:opacity-80 disabled:opacity-40"
        >
          <span className="font-medium text-white text-[22px] leading-[28px]">
            {primaryLabel}
          </span>
        </button>
      </div>
    </div>
  );
}

// Looks like a dropdown, but opens a picker of large tap targets instead of a
// native list, which is too small to use on the kiosk screen.
function PickerField({
  placeholder,
  value,
  onClick,
}: {
  placeholder: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full bg-white border-2 border-[#3469b2] rounded-[10px] px-[16px] py-[26px] flex items-center justify-between gap-[12px] active:opacity-80"
    >
      <span
        className={`text-[24px] leading-[29px] font-medium text-[#0f172a] truncate ${value ? "" : "opacity-50"}`}
        style={{ fontFamily: "'Inter', sans-serif" }}
      >
        {value || placeholder}
      </span>
      <svg width="24" height="24" fill="none" viewBox="0 0 24 24" className="shrink-0">
        <path
          d="M6 9l6 6 6-6"
          stroke="#475569"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

function IconButton({
  size,
  label,
  onClick,
  children,
}: {
  size: number;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="shrink-0 bg-[#e8ecef] rounded-[10px] flex items-center justify-center active:opacity-70"
      style={{ width: size, height: size }}
    >
      {children}
    </button>
  );
}

function CloseIcon() {
  return (
    <svg width="16" height="16" fill="none" viewBox="0 0 12.5 12.5">
      <path
        d="M11.875 0.625L0.625 11.875M11.875 11.875L0.625 0.625"
        stroke="#2B2B2B"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.25"
      />
    </svg>
  );
}

// Ward choice for Trans-OUT, in the same style as the bed picker.
function WardPickerModal({
  wards,
  selectedWardId,
  onSelect,
  onClose,
}: {
  wards: TransferWard[];
  selectedWardId: string;
  onSelect: (ward: TransferWard) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.75)" }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select ward"
        className="bg-[#f7f7f7] rounded-[16px] w-full overflow-hidden shadow-2xl flex flex-col"
        style={{
          maxWidth: "780px",
          maxHeight: "calc(100vh - 32px)",
          fontFamily: FONT,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-center justify-center px-[16px] pt-[14px] pb-[8px] shrink-0">
          <p className="font-semibold text-[#2b2b2b] text-[26px] leading-[32px]">
            Select Ward
          </p>
          <button
            type="button"
            onClick={onClose}
            className="absolute right-[24px] top-[16px] size-[28px] flex items-center justify-center active:opacity-60"
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="mx-[16px] mb-[16px] mt-[12px] bg-white rounded-[12px] min-h-0 overflow-y-auto p-[16px]">
          {wards.length === 0 ? (
            <p className="text-center text-[20px] leading-[28px] text-[#94a3b8] py-[32px]">
              No other wards loaded yet. Connect the device to the internet
              and try again.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-[12px]">
              {wards.map((w) => {
                const selected = w.id === selectedWardId;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onSelect(w)}
                    className={`min-h-[72px] px-[16px] py-[12px] rounded-[10px] border-2 text-left active:scale-[0.98] transition-transform ${selected ? "border-[#3469b2] bg-[rgba(52,105,178,0.08)]" : "border-[rgba(148,163,184,0.3)] bg-white"}`}
                    style={{ touchAction: "manipulation" }}
                  >
                    <span className="font-semibold text-[#2b2b2b] text-[22px] leading-[28px]">
                      {w.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
