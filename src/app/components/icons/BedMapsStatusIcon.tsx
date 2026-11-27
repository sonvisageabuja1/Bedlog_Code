import { BED_MAPS_ICON_SRC, BED_MAPS_STATUS } from "../../constants";
import type { BedStatus } from "../../types";
import { BedMapsBedIcon } from "./BedMapsBedIcon";

export function BedMapsStatusIcon({
  status,
  color,
  width = 82,
}: {
  status: BedStatus;
  color: string;
  width?: number;
}) {
  const src = BED_MAPS_ICON_SRC[status];
  if (src) {
    return (
      <img
        src={src}
        alt={BED_MAPS_STATUS[status].label}
        draggable={false}
        style={{ width: `${width}px`, height: "auto", display: "block" }}
      />
    );
  }
  return <BedMapsBedIcon color={color} />;
}
