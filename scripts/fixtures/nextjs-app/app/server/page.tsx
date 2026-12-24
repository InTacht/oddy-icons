import { MapIcon, Wallet } from "@oddy-ink/react";

/** A Server Component: no "use client" here or above. */
export default function Page() {
  return (
    <main>
      <Wallet />
      <Wallet variant="duotone" corner="sharp" />
      <MapIcon />
    </main>
  );
}
