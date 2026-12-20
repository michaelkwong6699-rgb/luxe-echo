"use client";

import { useEffect } from "react";
import { reportClientError } from "@/components/error-reporter";

/** Last-resort boundary when the root layout itself fails. Plain markup: no providers are available. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, { digest: error.digest });
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "Georgia, serif", padding: "4rem 2rem", background: "#FBF9F4", color: "#121110" }}>
        <h1 style={{ fontWeight: 300, fontSize: 40 }}>Something went wrong.</h1>
        <p>Please try again, or write to care@luxeecho.com.</p>
        <button type="button" onClick={reset} style={{ marginTop: 24, padding: "12px 24px", border: "1px solid #121110", background: "transparent" }}>Try again</button>
      </body>
    </html>
  );
}
