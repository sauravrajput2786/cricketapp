import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { currentSubscription, pushSupported, turnOffPush, turnOnPush } from '../lib/push.js';
import { Button, Card, ErrorText } from './ui.jsx';

export default function WicketAlerts({ matchId, user, onSignIn }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (pushSupported) currentSubscription().then((sub) => setOn(Boolean(sub)), () => {});
  }, []);
  if (!pushSupported) return null;

  async function toggle() {
    if (!user) return onSignIn();
    setBusy(true);
    setError('');
    try {
      await (on ? turnOffPush() : turnOnPush(matchId));
      setOn(!on);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <Card
      id="alerts"
      title="Wicket alerts"
      icon={<Bell aria-hidden="true" className="size-5 text-red-700" />}
      action={
        <Button look="quiet" disabled={busy} onClick={toggle}>
          {on ? 'Turn off' : 'Turn on'}
        </Button>
      }
    >
      <p className="text-slate-600">Get a notification when a wicket falls, even with the app closed.</p>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
