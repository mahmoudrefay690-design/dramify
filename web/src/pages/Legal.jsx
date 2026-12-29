import { Link, useParams } from 'react-router-dom';

const DOCS = {
  terms: { title: 'Terms of Service', body: [
    'Dramify provides access to short drama series. Content is licensed from its rights holders or produced by Dramify.',
    'Dricoin is a virtual in-app currency. It has no cash value, cannot be withdrawn, and is not cryptocurrency or an investment.',
    'Subscriptions renew automatically unless cancelled in the App Store or Google Play account settings.',
    'Gold Card access is temporary and covers only eligible content. It is not transferable.',
    'The Golden Wheel is free to play. Each spin uses one of your spins for the reward cycle. Odds are shown in the app.',
  ] },
  privacy: { title: 'Privacy Policy', body: [
    'We collect account details, watch progress, purchases and reward activity to run the service.',
    'Payments are processed by app stores or payment providers; we do not store card numbers.',
    'You can request deletion of your account in Settings. Records we must keep by law are retained as described here.',
    'You can change notification preferences in Settings at any time.',
  ] },
  refunds: { title: 'Refund & Cancellation Policy', body: [
    'Subscriptions: cancelling stops renewal. Access continues until the end of the paid period.',
    'Refunds for app-store purchases follow the rules of the store where you bought them.',
    'Dricoin purchases are credited once a payment is confirmed. Contact support for missing Dricoin.',
  ] },
};

export function Legal() {
  const { doc } = useParams();
  const d = DOCS[doc];
  if (!d) return <div className="page"><h1>Not found</h1><Link to="/" className="btn">Home</Link></div>;
  return (
    <div className="page" style={{ maxWidth: 720, margin: '0 auto' }}>
      <h1>{d.title}</h1>
      <p className="small muted">Last updated: 2026-01-01. Replace with reviewed legal text before launch.</p>
      {d.body.map((p) => <p key={p} style={{ lineHeight: 1.7 }}>{p}</p>)}
      <Link to="/settings" className="btn btn-ghost">Back to settings</Link>
    </div>
  );
}
