import { Wallet } from "@oddy-ink/react";
import { connection } from "next/server";

/** Drawn once, then served from the cache. `name` makes separate cache entries. */
export async function Cached({ name }: { name: string }) {
  "use cache";
  return (
    <section data-cached={`${name} ${Date.now()}`}>
      <Wallet variant="duotone" />
    </section>
  );
}

/** Drawn again for every request. */
export async function Fresh() {
  await connection();
  return (
    <section data-fresh={Date.now()}>
      <Wallet variant="duotone" />
    </section>
  );
}
