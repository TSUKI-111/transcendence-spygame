import { useState, useEffect } from "react";
import type { GamePhaseEvent } from "../types/game";

export function useCountdown(phaseEvent: GamePhaseEvent | null) {
  const [now, setNow] = useState(() => Date.now());
  const [totalSeconds, setTotalSeconds] = useState(1);
  const [lastEvent, setLastEvent] = useState<GamePhaseEvent | null>(null);


  if (phaseEvent && phaseEvent !== lastEvent) {
    setLastEvent(phaseEvent);
    const ms = new Date(phaseEvent.phaseEndsAt).getTime() - now;
    setTotalSeconds(Math.max(1, Math.ceil(ms / 1000)));
  }

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const secondsLeft = phaseEvent
    ? Math.max(
        0,
        Math.ceil((new Date(phaseEvent.phaseEndsAt).getTime() - now) / 1000),
      )
    : 0;

  return { secondsLeft, totalSeconds };
}