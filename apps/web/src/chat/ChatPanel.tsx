import { type ApiError, type ChatMessage, MAX_CHAT_LENGTH } from "@krikbuzz/shared";
import { type FormEvent, useLayoutEffect, useRef, useState } from "react";
import { logOut, type Session, useSession } from "../account/session.ts";

/** Sends a message. Returns it, or a text to show if it did not work. */
async function send(
  matchId: string,
  session: Session,
  text: string,
): Promise<ChatMessage | string> {
  let response: Response;
  try {
    response = await fetch(`/api/matches/${matchId}/chat`, {
      method: "POST",
      headers: { authorization: `Bearer ${session.token}`, "content-type": "application/json" },
      body: JSON.stringify({ text }),
    });
  } catch {
    return "Your message was not sent. Check your connection and try again.";
  }
  const body: { message: ChatMessage } | ApiError | null = await response.json().catch(() => null);
  if (body && "message" in body) return body.message;
  switch (body?.error.code) {
    case "MESSAGE_BLOCKED":
      return "This message was not sent. Keep it friendly, with no links or phone numbers.";
    case "RATE_LIMITED":
      return `You are sending messages too fast. Try again in ${response.headers.get("retry-after")} s.`;
    case "UNAUTHENTICATED":
      logOut();
      return "Your login has ended. Log in again to chat.";
    default:
      return "Your message was not sent. Try again in a moment.";
  }
}

export function ChatPanel({
  matchId,
  messages,
  onSent,
}: {
  matchId: string;
  messages: ChatMessage[];
  onSent: (message: ChatMessage) => void;
}) {
  const session = useSession();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);
  /** Whether the newest message is in view. Someone reading older ones is not pulled away. */
  const atEnd = useRef(true);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the messages change.
  useLayoutEffect(() => {
    if (log.current && atEnd.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!session || sending || !text.trim()) return;
    setSending(true);
    const result = await send(matchId, session, text);
    setSending(false);
    if (typeof result === "string") {
      setProblem(result); // The text stays, so it can be changed or sent again.
      return;
    }
    setProblem(null);
    setText("");
    atEnd.current = true;
    onSent(result);
  }

  return (
    <section className="chat" aria-labelledby="chat-title">
      <h2 id="chat-title" className="sr-only">
        Fan chat
      </h2>
      {messages.length === 0 && (
        <p className="card empty">No messages yet. Say something about the over.</p>
      )}
      <div
        ref={log}
        className="chat-log"
        role="log"
        aria-label="Messages"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: lets the keyboard scroll it.
        tabIndex={0}
        hidden={messages.length === 0}
        onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
          atEnd.current = scrollHeight - scrollTop - clientHeight < 40;
        }}
      >
        {messages.map(({ id, user, text: body, ball }) => (
          <article key={id} className="card message">
            <header>
              <h3>{user.name}</h3>
              {ball && <span className="mono">{ball}</span>}
            </header>
            <p>{body}</p>
          </article>
        ))}
      </div>
      {session ? (
        <form className="chat-form" onSubmit={submit}>
          <label className="field">
            <span className="sr-only">Your message</span>
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={MAX_CHAT_LENGTH}
              placeholder="Say something about the over..."
              autoComplete="off"
              enterKeyHint="send"
            />
          </label>
          <button type="submit" className="button-main" disabled={sending || !text.trim()}>
            {sending ? "Sending…" : "Send"}
          </button>
        </form>
      ) : (
        <div className="chat-form">
          <a className="button-main" href="#account">
            Log in to chat
          </a>
        </div>
      )}
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
