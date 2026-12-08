export function TermsContent() {
  return (
    <div className="flex flex-col gap-3 text-sm text-slate-300">
      <p>Spy Game is a school project (42 ft_transcendence). By creating an account you agree to play fairly and respect other players.</p>
      <p>Offensive names or chat messages can lead to the account being removed.</p>
      <p>The service is provided as is, with no guarantee that it will always be available.</p>
    </div>
  );
}

export function PrivacyContent() {
  return (
    <div className="flex flex-col gap-3 text-sm text-slate-300">
      <p>We store the data you give us when you register: username, display name, email, and your game and chat activity.</p>
      <p>It is only used to run the game. It is not sold or shared.</p>
      <p>Ask a team member to delete your account and data.</p>
    </div>
  );
}