export function TermsContent() {
  return (
    <div className="flex flex-col gap-3 text-sm text-slate-300">
      <p>
        <span className="font-bold text-white">What this is.</span> Spy Game is a student project made for the 42 ft_transcendence assignment. By creating an account you accept these terms.
      </p>
      <p>
        <span className="font-bold text-white">Your account.</span> You are responsible for your account and your password. Give accurate registration details, and don't use another person's account or pretend to be someone else.
      </p>
      <p>
        <span className="font-bold text-white">Fair play.</span> Don't share your role or the secret word outside the game. Don't use several accounts in the same game, automate play, or try to break or overload the service.
      </p>
      <p>
        <span className="font-bold text-white">Behaviour.</span> No insults, harassment, hate speech or illegal content in chat, clues, names or avatars. Only upload images you have the right to use.
      </p>
      <p>
        <span className="font-bold text-white">Enforcement.</span> The project team may remove content or accounts that break these rules.
      </p>
      <p>
        <span className="font-bold text-white">Availability.</span> The service is provided as is. It may be unavailable, change or lose data, and it may be shut down when the project ends.
      </p>
      <p>
        <span className="font-bold text-white">Changes.</span> These terms may be updated. Continuing to use the game means you accept the new version.
      </p>
    </div>
  );
}

export function PrivacyContent() {
  return (
    <div className="flex flex-col gap-3 text-sm text-slate-300">
      <p>
        <span className="font-bold text-white">What we store.</span> Your username, display name, email address and avatar. Your password is stored only as a hash (Argon2id), never as plain text. We also store your friends list, the rooms you join, your chat messages and your game history (role, clues, votes and results).
      </p>
      <p>
        <span className="font-bold text-white">Why.</span> Only to run your account and the game. We don't sell your data, show ads or use tracking tools.
      </p>
      <p>
        <span className="font-bold text-white">Who can see it.</span> Other players can see your name, avatar, chat messages and game actions. Friends can also see whether you are online. Your email address is not shown to other players.
      </p>
      <p>
        <span className="font-bold text-white">Cookies and local storage.</span> One session cookie keeps you logged in for up to 24 hours. Your browser also stores a few small values, such as your current room, so you can return to a game.
      </p>
      <p>
        <span className="font-bold text-white">Security.</span> The site is served over HTTPS.
      </p>
      <p>
        <span className="font-bold text-white">Your choices.</span> You can change your display name and avatar on your profile page. To have your account and data deleted, ask a member of the project team.
      </p>
      <p>
        <span className="font-bold text-white">Contact.</span> For any question about your data, contact the project team.
      </p>
    </div>
  );
}
