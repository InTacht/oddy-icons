import { Calendar } from "@oddy-ink/react/calendar";
import { Camera } from "@oddy-ink/react/camera";
import { Gift } from "@oddy-ink/react/gift";
import { Home } from "@oddy-ink/react/home";
import { LockIcon } from "@oddy-ink/react/lock";
import { MapIcon } from "@oddy-ink/react/map";
import Search from "@oddy-ink/react/search";
import { Trash } from "@oddy-ink/react/trash";
import Umbrella from "@oddy-ink/react/umbrella";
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
