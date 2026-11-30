import Legal from "@/components/Legal";

export default function Privacy() {
  return (
    <Legal title="Privacy">
      <h2>What we store</h2>
      <p>Your account (name, email), your Brand Brain (what you tell us about yourself and the posts you paste), your brand kit images, drafts, and the videos you upload or record.</p>
      <h2>Why</h2>
      <p>Only to write, design and edit your content. We don&apos;t sell your data or use it to advertise to you.</p>
      <h2>AI processing</h2>
      <p>When AI writing is on, the parts of your Brain needed for a request are sent to Anthropic&apos;s API to generate drafts. Videos are processed on our own servers.</p>
      <h2>Retention</h2>
      <p>Source videos are deleted 30 days after upload unless you mark them to keep. Finished content stays until you delete it.</p>
      <h2>Your rights</h2>
      <p>You can export or correct your data, and delete your account and everything in it from Settings at any time. Deletion is permanent.</p>
    </Legal>
  );
}
