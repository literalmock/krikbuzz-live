import { type FormEvent, useEffect, useRef, useState } from "react";
import { authenticate, logOut, useSession } from "./session.ts";

/** Log in, sign up, or see who is logged in. Sits below the score, so the match stays in view. */
export function AccountPanel({ onDone }: { onDone: () => void }) {
  const session = useSession();
  const [action, setAction] = useState<"login" | "signup">("login");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // Tells keyboard and screen-reader users that the page below the score has changed.
  useEffect(() => heading.current?.focus(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    setPending(true);
    setError(null);
    const problem = await authenticate(action, {
      email: text("email"),
      password: text("password"),
      ...(action === "signup" && { name: text("name") }),
    });
    setPending(false);
    if (problem) setError(problem);
    else onDone();
  }

  if (session) {
    return (
      <section className="section account" aria-labelledby="account-title">
        <h2 id="account-title" className="section-title" ref={heading} tabIndex={-1}>
          {session.user.name}
        </h2>
        <p className="account-email">
          {session.user.email}
          {session.user.role === "admin" && " (admin)"}
        </p>
        <div className="account-actions">
          <button type="button" className="button-main" onClick={onDone}>
            Back to the match
          </button>
          <button type="button" className="button-quiet" onClick={logOut}>
            Log out
          </button>
        </div>
      </section>
    );
  }

  const signingUp = action === "signup";
  return (
    <section className="section account" aria-labelledby="account-title">
      <h2 id="account-title" className="section-title" ref={heading} tabIndex={-1}>
        {signingUp ? "Create your account" : "Log in"}
      </h2>
      <form onSubmit={submit}>
        {signingUp && (
          <label className="field">
            <span>Name</span>
            <input name="name" type="text" autoComplete="nickname" maxLength={50} required />
          </label>
        )}
        <label className="field">
          <span>Email</span>
          <input name="email" type="email" autoComplete="email" maxLength={254} required />
        </label>
        <div className="field">
          <label htmlFor="password">Password</label>
          <div className="password">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={signingUp ? "new-password" : "current-password"}
              minLength={signingUp ? 8 : undefined}
              maxLength={200}
              aria-describedby={signingUp ? "password-hint" : undefined}
              required
            />
            <button
              type="button"
              aria-pressed={showPassword}
              aria-label="Show password"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          {signingUp && (
            <span id="password-hint" className="hint">
              At least 8 characters
            </span>
          )}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button-main" disabled={pending}>
          {pending ? "One moment…" : signingUp ? "Create account" : "Log in"}
        </button>
      </form>
      <p className="account-switch">
        {signingUp ? "Already have an account?" : "New to Krikbuzz?"}{" "}
        <button
          type="button"
          className="link"
          onClick={() => {
            setAction(signingUp ? "login" : "signup");
            setError(null);
          }}
        >
          {signingUp ? "Log in" : "Create an account"}
        </button>
      </p>
      <button type="button" className="button-quiet" onClick={onDone}>
        Back to the match
      </button>
    </section>
  );
}
