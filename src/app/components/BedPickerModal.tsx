import type { Bed, Ward } from "../types";
import { BED_MAPS_STATUS } from "../constants";
import { bedDisplayNumber } from "../lib/beds";
import { BedMapsStatusIcon } from "./icons/BedMapsStatusIcon";

// ─── BED PICKER MODAL ─────────────────────────────────────────────────────────
// Replaces the native <select> on the dashboard's Bed Number field: a long
// dropdown is hard to use on the small kiosk screen, so available beds are
// laid out as large tap targets instead, styled like the Bed Maps tiles
// (Figma "Select Bed Modal II"). One tap picks a bed and closes the modal.
//
// Taps use onClick, not onPointerDown, so the tap that opened the modal
// can't also land on a tile or the backdrop (same reason as ConfirmModal).

export function BedPickerModal({
  beds,
  wards,
  selectedBedId,
  onSelect,
  onClose,
}: {
  beds: Bed[];
  wards: Ward[];
  selectedBedId: string;
  onSelect: (bedId: string) => void;
  onClose: () => void;
}) {
  const groups = wards
    .map((w) => ({
      ward: w,
      beds: beds.filter(
        (b) => b.wardId === w.id && b.status === "available",
      ),
    }))
    .filter((g) => g.beds.length > 0);
  // Ward headings only matter when beds from more than one ward are on offer.
  const showWardNames = groups.length > 1;
  const meta = BED_MAPS_STATUS.available;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.75)" }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select bed"
        className="bg-[#f7f7f7] rounded-[16px] w-full overflow-hidden shadow-2xl flex flex-col"
        style={{
          maxWidth: "1070px",
          maxHeight: "calc(100vh - 32px)",
          fontFamily: "'Plus Jakarta Sans', sans-serif",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Title bar — centered title, close on the right */}
        <div className="relative flex items-center justify-center px-[16px] pt-[14px] pb-[8px] shrink-0">
          <p className="font-semibold text-[#2b2b2b] text-[26px] leading-[32px]">
            Select Bed
          </p>
          <button
            type="button"
            onClick={onClose}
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

        {/* Bed grid — white card on the grey sheet, scrolls when a ward has
            more beds than fit on screen */}
        <div className="mx-[16px] mb-[16px] mt-[12px] bg-white rounded-[12px] min-h-0 overflow-y-auto p-[16px]">
          {groups.length === 0 ? (
            <p className="text-center text-[20px] text-[#94a3b8] py-[40px]">
              No available beds
            </p>
          ) : (
            <div className="flex flex-col gap-[16px]">
              {groups.map((g) => (
                <div key={g.ward.id} className="flex flex-col gap-[8px]">
                  {showWardNames && (
                    <p className="font-semibold text-[#2b2b2b] text-[20px] leading-[26px]">
                      {g.ward.name}
                    </p>
                  )}
                  <div className="grid gap-[23px] grid-cols-[repeat(auto-fill,minmax(146px,1fr))]">
                    {g.beds.map((b) => {
                      const selected = b.id === selectedBedId;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => onSelect(b.id)}
                          className={`flex flex-col items-center justify-center rounded-[10px] active:scale-95 transition-transform ${selected ? "ring-2 ring-[#3469b2] bg-[rgba(52,105,178,0.08)]" : ""}`}
                          style={{
                            height: "120px",
                            touchAction: "manipulation",
                          }}
                        >
                          <BedMapsStatusIcon
                            status={b.status}
                            color={meta.color}
                            width={72}
                          />
                          <p
                            className="text-[21px] leading-[28px] mt-[6px] font-medium whitespace-nowrap truncate max-w-full"
                            style={{ color: meta.color }}
                          >
                            {bedDisplayNumber(beds, b.id)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
