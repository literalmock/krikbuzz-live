import type { Ball } from "@krikbuzz/shared";
import { markerOf } from "./describe.ts";

/** A round marker for one ball. The text carries the meaning, so colour is never needed. */
export function BallMarker({ ball, isNew = false }: { ball: Ball; isNew?: boolean }) {
  const { text, tone, words } = markerOf(ball);
  return (
    <span className={`marker marker-${tone}${isNew ? " marker-new" : ""}`}>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{words}</span>
    </span>
  );
}
