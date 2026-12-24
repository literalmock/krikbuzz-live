import type { useVoice } from "./voice.ts";

const LABEL = {
  idle: "Ask by voice",
  listening: "Stop listening",
  speaking: "Stop reading out",
};

/** A microphone. While listening or reading out, a square that stops it. */
export function VoiceButton({
  voice: { state, listen, stop },
  disabled,
}: {
  voice: ReturnType<typeof useVoice>;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      className={`voice-button${state === "idle" ? "" : " voice-active"}`}
      aria-label={LABEL[state]}
      title={LABEL[state]}
      disabled={disabled}
      onClick={state === "idle" ? listen : stop}
    >
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {state === "idle" ? (
          <>
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
          </>
        ) : (
          <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />
        )}
      </svg>
    </button>
  );
}
