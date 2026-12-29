import { useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useToast } from '../lib/toast.jsx';
import { useAction, ActionError, Field } from './adminUi.jsx';
import Empty from '../components/Empty.jsx';

const blank = { name: 'Golden Wheel · Weekly', maxSpins: 5, resetMode: 'weekly', goldCardDays: 7, goldCardActivation: 'on_issue', status: 'draft',
  rewards: [
    { id: 'gold_card', type: 'gold_card', label: 'Gold Card · 7 days', amount: 0, weight: 5 },
    { id: 'dricoin_50', type: 'dricoin', label: '50 Dricoin', amount: 50, weight: 30 },
    { id: 'dricoin_150', type: 'dricoin', label: '150 Dricoin', amount: 150, weight: 15 },
    { id: 'try_again', type: 'try_again', label: 'Try Again', amount: 0, weight: 35 },
    { id: 'dricoin_20', type: 'dricoin', label: '20 Dricoin', amount: 20, weight: 15 },
  ] };

export default function WheelAdmin() {
  const { data, loading, error, reload } = useApi('/admin/wheel/campaigns', []);
  const stats = useApi('/admin/wheel/stats', []);
  const toast = useToast();
  const { busy, error: err, run } = useAction();
  const [editing, setEditing] = useState(null);

  const campaigns = data?.items || [];
  const save = () => {
    const body = { ...editing, rewards: editing.rewards.map((r) => ({ ...r, weight: Number(r.weight), amount: Number(r.amount) })) };
    const isNew = !editing.id;
    run(
      () => (isNew ? api('/admin/wheel/campaigns', { method: 'POST', body }) : api(`/admin/wheel/campaigns/${editing.id}`, { method: 'PATCH', body })),
      () => { toast('Campaign saved', 'success'); setEditing(null); reload(); },
    );
  };
  const setStatus = async (c, status) => {
    try { await api(`/admin/wheel/campaigns/${c.id}`, { method: 'PATCH', body: { ...c, status } }); toast(`Campaign ${status}`, 'success'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  };
  const resetNow = async (c) => {
    if (!window.confirm('Reset every user’s spins for this campaign now?')) return;
    try { await api(`/admin/wheel/campaigns/${c.id}`, { method: 'PATCH', body: { ...c, resetNow: true } }); toast('Spins reset for everyone', 'success'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  };

  const edit = editing;
  const setField = (k, v) => setEditing({ ...edit, [k]: v });
  const setReward = (i, k, v) => setEditing({ ...edit, rewards: edit.rewards.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
  const totalWeight = edit?.rewards?.reduce((s, r) => s + (Number(r.weight) || 0), 0) || 0;

  return (
    <>
      <div className="between"><h1>Golden Wheel</h1>
        <button className="btn btn-gold btn-sm" onClick={() => setEditing({ ...blank })}>New campaign</button></div>
      <p className="small muted">Spins per cycle are capped server-side. Changing the reset rule or pressing “Reset now” starts a new cycle for everyone.</p>
      <ActionError error={err} />
      {loading && !data && <div className="skeleton" style={{ height: 160 }} />}
      {error && <Empty title="Couldn't load campaigns" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} />}
      <div className="stack">
        {campaigns.map((c) => (
          <div key={c.id} className="card">
            <div className="between" style={{ flexWrap: 'wrap' }}>
              <div>
                <strong>{c.name}</strong> <span className={`chip ${c.status === 'active' ? 'chip-ok' : ''}`}>{c.status}</span>
                <div className="small muted">{c.maxSpins} spins · reset {c.resetMode} · Gold Card {c.goldCardDays} days · v{c.resetVersion}</div>
              </div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing({ ...c })}>Edit</button>
                {c.status !== 'active' ? <button className="btn btn-gold btn-sm" onClick={() => setStatus(c, 'active')}>Activate</button> : <button className="btn btn-ghost btn-sm" onClick={() => setStatus(c, 'paused')}>Pause</button>}
                <button className="btn btn-ghost btn-sm" onClick={() => resetNow(c)}>Reset now</button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {stats.data && (
        <section className="section">
          <div className="section-head"><h2>Statistics</h2><span className="small muted">{stats.data.spins} spins · {stats.data.goldCardsIssued} Gold Cards</span></div>
          <div className="table-wrap">
            <table className="table"><thead><tr><th scope="col">Reward</th><th scope="col">Type</th><th scope="col">Count</th></tr></thead>
              <tbody>{stats.data.distribution.length ? stats.data.distribution.map((d) => <tr key={d.label}><td>{d.label}</td><td>{d.type}</td><td>{d.count}</td></tr>) : <tr><td colSpan={3} className="muted">No spins yet</td></tr>}</tbody></table>
          </div>
        </section>
      )}

      {edit && (
        <div className="card stack" style={{ marginTop: 18 }} role="form" aria-label="Campaign editor">
          <h2>{edit.id ? 'Edit campaign' : 'New campaign'}</h2>
          <div className="grid-2">
            <Field label="Name" id="cn"><input id="cn" className="input" value={edit.name} onChange={(e) => setField('name', e.target.value)} /></Field>
            <Field label="Spins per cycle (1–50)" id="ms"><input id="ms" type="number" min={1} max={50} className="input" value={edit.maxSpins} onChange={(e) => setField('maxSpins', Number(e.target.value))} /></Field>
            <Field label="Reset" id="rm"><select id="rm" className="select" value={edit.resetMode} onChange={(e) => setField('resetMode', e.target.value)}>
              <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="event">Event</option><option value="manual">Manual</option></select></Field>
            <Field label="Gold Card days" id="gd"><input id="gd" type="number" min={1} max={60} className="input" value={edit.goldCardDays} onChange={(e) => setField('goldCardDays', Number(e.target.value))} /></Field>
            <Field label="Gold Card start" id="ga"><select id="ga" className="select" value={edit.goldCardActivation} onChange={(e) => setField('goldCardActivation', e.target.value)}>
              <option value="on_issue">Starts when won</option><option value="on_activate">User activates</option></select></Field>
          </div>
          <h2 style={{ fontSize: 15 }}>Rewards and weights</h2>
          <div className="table-wrap">
            <table className="table"><thead><tr><th scope="col">Label</th><th scope="col">Type</th><th scope="col">Amount</th><th scope="col">Weight</th><th scope="col">Chance</th></tr></thead>
              <tbody>
                {edit.rewards.map((r, i) => (
                  <tr key={i}>
                    <td><input aria-label={`Label ${i + 1}`} className="input" style={{ minHeight: 34 }} value={r.label} onChange={(e) => setReward(i, 'label', e.target.value)} /></td>
                    <td><select aria-label={`Type ${i + 1}`} className="select" style={{ minHeight: 34, width: 'auto' }} value={r.type} onChange={(e) => setReward(i, 'type', e.target.value)}>
                      <option value="gold_card">Gold Card</option><option value="dricoin">Dricoin</option><option value="try_again">Try again</option><option value="bonus">Bonus</option></select></td>
                    <td><input aria-label={`Amount ${i + 1}`} type="number" min={0} className="input" style={{ minHeight: 34, width: 90 }} value={r.amount} onChange={(e) => setReward(i, 'amount', e.target.value)} /></td>
                    <td><input aria-label={`Weight ${i + 1}`} type="number" min={0} className="input" style={{ minHeight: 34, width: 90 }} value={r.weight} onChange={(e) => setReward(i, 'weight', e.target.value)} /></td>
                    <td>{totalWeight ? `${((Number(r.weight) / totalWeight) * 100).toFixed(1)}%` : '—'}</td>
                  </tr>
                ))}
              </tbody></table>
          </div>
          <div className="row">
            <button className="btn btn-gold" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save campaign'}</button>
            <button className="btn btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
