import { Suspense } from "react";
import { Cached, Fresh } from "../segments";

/** Two cache entries are drawn apart from each other, so neither knows the other's ids. */
export default function Page() {
  return (
    <main>
      <Cached name="one" />
      <Cached name="two" />
      <Suspense fallback={null}>
        <Fresh />
      </Suspense>
    </main>
  );
}
