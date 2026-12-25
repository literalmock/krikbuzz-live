import type { ApiError } from "@krikbuzz/shared";
import { type FormEvent, useState } from "react";
import { logOut, type Session, useSession } from "../account/session.ts";
import { VoiceButton } from "./VoiceButton.tsx";
import { useVoice } from "./voice.ts";

const MAX_LENGTH = 300;
const EXAMPLES = ["Top scorer?", "Last wicket?", "How did the last over go?", "Best bowler?"];

export interface Answered {
  id: number;
  question: string;
  answer: string;
}

async function ask(
  matchId: string,
  session: Session,
  question: string,
  /** Oldest first, so that follow-up questions make sense. */
  history: { question: string; answer: string }[],
): Promise<{ answer: string } | { problem: string }> {
  let response: Response;
  try {
    response = await fetch(`/api/matches/${matchId}/ask`, {
      method: "POST",
      headers: { authorization: `Bearer ${session.token}`, "content-type": "application/json" },
      body: JSON.stringify({ question, history }),
    });
  } catch {
    return { problem: "Your question was not sent. Check your connection and try again." };
  }
  const body: { answer: string } | ApiError | null = await response.json().catch(() => null);
  if (body && "answer" in body) return body;
  switch (body?.error.code) {
    case "RATE_LIMITED": {
      const wait = response.headers.get("retry-after");
      return { problem: `You are asking too fast. Try again in ${wait} s.` };
    }
    case "UNAUTHENTICATED":
      logOut();
      return { problem: "Your login has ended. Log in again to ask." };
    default:
      return { problem: "Your question was not answered. Try again in a moment." };
  }
}

export function AskPanel({
  matchId,
  answers,
  onAnswer,
}: {
  matchId: string;
  /** Newest first. */
  answers: Answered[];
  onAnswer: (answered: Answered) => void;
}) {
  const session = useSession();
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const voice = useVoice({
    onHearing: setText,
    onHeard: (question) => void submit(question.slice(0, MAX_LENGTH), true),
    onProblem: setProblem,
  });

  async function submit(question: string, aloud = false) {
    if (!session || asking || !question.trim()) return;
    setAsking(true);
    setProblem(null);
    const result = await ask(
      matchId,
      session,
      question,
      answers
        .slice(0, 5)
        .reverse()
        .map(({ question: asked, answer }) => ({ question: asked, answer })),
    );
    setAsking(false);
    if ("problem" in result) {
      setProblem(result.problem);
      return;
    }
    setText("");
    if (aloud) voice.say(result.answer);
    onAnswer({ id: Date.now(), question: question.trim(), answer: result.answer });
  }

  return (
    <section className="ask" aria-labelledby="ask-title">
      <header>
        <h2 id="ask-title">Ask the match</h2>
        <p className="ask-intro">
          Answers from this match only, checked against every stored ball.
        </p>
      </header>
      {session ? (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields. */}
          <div className="chips" role="group" aria-label="Example questions">
            {EXAMPLES.map((question) => (
              <button
                key={question}
                type="button"
                disabled={asking}
                onClick={() => {
                  setText(question);
                  void submit(question);
                }}
              >
                {question}
              </button>
            ))}
          </div>
          <form
            className="ask-form"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              void submit(text);
            }}
          >
            <div className={`ask-box${voice.supported ? " ask-box-voice" : ""}`}>
              <label className="field">
                <span className="sr-only">Your question</span>
                <input
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  maxLength={MAX_LENGTH}
                  placeholder={
                    voice.state === "listening"
                      ? "Listening…"
                      : "Ask about scores, overs, or wickets..."
                  }
                  autoComplete="off"
                  enterKeyHint="send"
                />
              </label>
              {voice.supported && <VoiceButton voice={voice} disabled={asking} />}
            </div>
            <button type="submit" className="button-main" disabled={asking || !text.trim()}>
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M7 1.5 8.6 6l4.4 1.5L8.6 9 7 13.5 5.4 9 1 7.5 5.4 6zM13 10l.7 1.8 1.8.7-1.8.7L13 15l-.7-1.8-1.8-.7 1.8-.7z"
                />
              </svg>
              {asking ? "Asking…" : "Ask"}
            </button>
          </form>
          {!voice.supported && (
            <p className="ask-intro">
              This browser cannot turn speech into text. To ask by voice, open this page in Chrome.
            </p>
          )}
        </>
      ) : (
        <div>
          <a className="button-main" href="#account">
            Log in to ask
          </a>
        </div>
      )}
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      {/* While an answer is read out, a screen reader would talk over it. */}
      <div className="answers" aria-live={voice.state === "speaking" ? "off" : "polite"}>
        {answers.map(({ id, question, answer }) => (
          <article key={id} className="answer">
            <h3>{question}</h3>
            <p>{answer}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
