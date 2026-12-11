export function HowToPlay() {
  return (
    <div className="flex flex-col gap-3 text-sm text-slate-300">
      <p className="font-bold text-white">
        One secret word. One hidden Spy. Trust no one.
      </p>
      <p>
        Gather 3 to 8 players. One of you is the{" "}
        <span className="font-bold text-violet-400">Spy</span>, everyone else is
        a <span className="font-bold text-lime-300">Detective</span>.
      </p>
      <ul className="list-inside list-disc">
        <li>
          🔍 <span className="font-bold text-lime-300">Detectives:</span> You
          know the secret word. Find the impostor!
        </li>
        <li>
          🕵️ <span className="font-bold text-violet-400">Spy:</span> You don't
          know the word. Blend in, deceive and survive!
        </li>
      </ul>

      <h2 className="font-bold text-white">1. Drop a Clue (up to 60s)</h2>
      <p>
        Submit one clue (up to 100 characters). Every accepted clue is revealed
        instantly. Be clever, avoid duplicates and don't reveal too much!
        Discussion starts as soon as everyone has sent a clue.
      </p>

      <h2 className="font-bold text-white">2. Investigate (90s)</h2>
      <p>
        Discuss the clues, question suspicious players and defend yourself.
        Who's bluffing?
      </p>

      <h2 className="font-bold text-white">3. Cast Your Vote (up to 30s)</h2>
      <p>
        Vote secretly for a player. The player with the most votes is eliminated
        and their role is revealed. A tie or no votes means no elimination. The
        vote ends early once everyone has voted.
      </p>
      <p>No winner? Another round begins!</p>

      <h2 className="font-bold text-white">Who Wins?</h2>
      <ul className="list-inside list-disc">
        <li>
          <span className="font-bold text-lime-300">Detectives:</span> Eliminate
          the Spy.
        </li>
        <li>
          <span className="font-bold text-violet-400">Spy:</span> Survive until
          voting eliminates a Detective and only two active players remain.
        </li>
      </ul>

      <h2 className="font-bold text-white">Stay in the Game</h2>
      <p>
        Timers never pause! Reconnect before the voting deadline or risk
        permanent departure. Eliminated players can watch but cannot
        participate.
      </p>
      <p>
        If the Spy leaves permanently or departures leave fewer than three active
        players, the ongoing game ends without a winner.
      </p>
      <p className="font-bold text-white">
        Think smart. Bluff better. Trust carefully.
      </p>
    </div>
  );
}
