export function HowToPlay() {
  return (
    <div className="flex flex-col gap-3 text-sm text-slate-300">
      <p>
        3 to 8 players. One of you is the{" "}
        <span className="font-bold text-violet-400">Spy</span>, everyone else is
        a <span className="font-bold text-lime-300">Detective</span>.
      </p>
      <p>Detectives know the secret word. The Spy doesn't.</p>
      <h2 className="font-bold text-white">1. Clues (60s)</h2>
      <p>
        Everyone writes one clue (up to 100 characters) about the word.
        Detectives: be clear enough for your team, but don't give the word away.
        Spy: blend in.
      </p>
      <h2 className="font-bold text-white">2. Discussion (2 min)</h2>
      <p>Chat and analyse the clues. Who doesn't seem to know the word?</p>
      <h2 className="font-bold text-white">3. Vote (30s)</h2>
      <p>
        Vote for who you think is the Spy. The player with the most votes is
        eliminated. A tie or no votes means nobody is eliminated.
      </p>
      <h2 className="font-bold text-white">Who wins?</h2>
      <p>
        <span className="font-bold text-lime-300">Detectives</span> win if the
        Spy is eliminated. The{" "}
        <span className="font-bold text-violet-400">Spy</span> wins if only two
        players are left, the Spy included.
      </p>
    </div>
  );
}
