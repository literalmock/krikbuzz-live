import { useEffect, useState } from "react";

type Status = "checking" | "online" | "offline";

const LABEL: Record<Status, string> = {
  checking: "Connecting…",
  online: "Server is up",
  offline: "Can't reach the server",
};

// Placeholder screen that proves web and API are connected. Milestone 5 replaces it.
export function App() {
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/health", { signal: controller.signal })
      .then((response) => setStatus(response.ok ? "online" : "offline"))
      .catch(() => {
        if (!controller.signal.aborted) setStatus("offline");
      });
    return () => controller.abort();
  }, []);

  return (
    <main>
      <h1>Krikbuzz Live</h1>
      <p role="status">{LABEL[status]}</p>
    </main>
  );
}
