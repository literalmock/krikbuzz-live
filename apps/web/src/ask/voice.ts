import { useEffect, useRef, useState } from "react";

/** The parts of the browser's speech recognition used here. TypeScript does not know it yet. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  /** Ends listening, and still delivers what was heard. */
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | undefined {
  const names = window as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return (names.SpeechRecognition ?? names.webkitSpeechRecognition) as RecognitionClass | undefined;
}

/** An Indian language if the device is set to one. Otherwise English, as spoken in India. */
const language = () => navigator.languages.find((tag) => tag.endsWith("-IN")) ?? "en-IN";

function problemFor(error: string): string | null {
  switch (error) {
    case "aborted":
      return null;
    case "no-speech":
      return "We did not hear anything. Tap the microphone and try again.";
    case "not-allowed":
    case "service-not-allowed":
      return "The microphone is blocked. Allow it for this site in your browser's settings.";
    case "audio-capture":
      return "No microphone was found. Type your question instead.";
    default:
      return "Voice did not work. Try again, or type your question.";
  }
}

/** "88/3" is said as "88 for 3". */
export const spoken = (text: string) => text.replace(/(\d+)\/(\d+)/g, "$1 for $2");

interface Options {
  /** What has been heard so far. It can still change. */
  onHearing: (text: string) => void;
  /** The whole question, once the fan has stopped talking. */
  onHeard: (text: string) => void;
  onProblem: (problem: string | null) => void;
}

/** Turns speech into a question, and reads out its answer. */
export function useVoice(options: Options) {
  const [state, setState] = useState<"idle" | "listening" | "speaking">("idle");
  const recognition = useRef<Recognition | null>(null);
  // The fan can have typed or asked something else since listening began.
  const latest = useRef(options);
  latest.current = options;

  useEffect(
    () => () => {
      recognition.current?.abort();
      recognition.current = null;
      window.speechSynthesis?.cancel();
    },
    [],
  );

  function listen() {
    const Recognizer = recognitionClass();
    if (!Recognizer) return;
    latest.current.onProblem(null);
    // Safari only reads out later if speech was first used during a tap.
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
    const current = new Recognizer();
    recognition.current = current;
    current.lang = language();
    current.interimResults = true;
    let heard = "";
    let failed = false;
    current.onresult = ({ results }) => {
      heard = Array.from(results, (result) => result[0]?.transcript ?? "")
        .join("")
        .trim();
      latest.current.onHearing(heard);
    };
    current.onerror = ({ error }) => {
      failed = true;
      if (recognition.current === current) latest.current.onProblem(problemFor(error));
    };
    current.onend = () => {
      if (recognition.current !== current) return; // The fan has left.
      recognition.current = null;
      setState("idle");
      if (heard && !failed) latest.current.onHeard(heard);
    };
    try {
      current.start();
      setState("listening");
    } catch {
      recognition.current = null;
      latest.current.onProblem(problemFor("failed"));
    }
  }

  /** Stops listening and asks what was heard, or stops reading out. */
  function stop() {
    if (state === "listening") recognition.current?.stop();
    else {
      window.speechSynthesis?.cancel();
      setState("idle");
    }
  }

  function say(text: string) {
    if (!window.speechSynthesis) return;
    const utterance = new SpeechSynthesisUtterance(spoken(text));
    // An answer comes in the language of its question.
    utterance.lang = /\p{Script=Devanagari}/u.test(text) ? "hi-IN" : language();
    utterance.onend = utterance.onerror = () => setState("idle");
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setState("speaking");
  }

  return { supported: recognitionClass() !== undefined, state, listen, stop, say };
}
