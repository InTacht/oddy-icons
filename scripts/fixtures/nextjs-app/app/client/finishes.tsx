"use client";

import { Wallet } from "@oddy-ink/react";
import { useEffect } from "react";

const FINISHES = ["outline", "filled", "duotone", "duo-stroke", "frost"] as const;

/** Every finish twice. The hidden copy breaks the visible one if they share an id. */
export function Finishes() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);
  return FINISHES.map((variant) => (
    <section key={variant}>
      <div style={{ display: "none" }}>
        <Wallet variant={variant} />
      </div>
      <Wallet variant={variant} />
    </section>
  ));
}
