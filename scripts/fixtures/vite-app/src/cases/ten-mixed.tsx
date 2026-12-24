import { Calendar, Gift, LockIcon, MapIcon, Search } from "@oddy-ink/react";
import { Camera } from "@oddy-ink/react/camera";
import Home from "@oddy-ink/react/home";
import { Trash } from "@oddy-ink/react/trash";
import { Umbrella } from "@oddy-ink/react/umbrella";
import { Wallet } from "@oddy-ink/react/wallet";

export default function App() {
  return (
    <main>
      <Wallet variant="duotone" />
      <MapIcon size={32} />
      <Calendar variant="filled" corner="sharp" />
      <Camera strokeWidth={1.75} />
      <Gift variant="duo-stroke" />
      <Home size={48} absoluteStrokeWidth />
      <LockIcon title="Locked" />
      <Search color="#0B5CFF" />
      <Trash corner="sharp" strokeWidth={1.5} />
      <Umbrella variant="filled" />
    </main>
  );
}
