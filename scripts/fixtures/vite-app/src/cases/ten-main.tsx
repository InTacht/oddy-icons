import {
  Calendar,
  Camera,
  Gift,
  Home,
  LockIcon,
  MapIcon,
  Search,
  Trash,
  Umbrella,
  Wallet,
} from "@oddy-ink/react";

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
