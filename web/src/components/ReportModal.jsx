import { useState } from 'react';
import { api } from '../api/client.js';
import { useToast } from '../lib/toast.jsx';
import Icon from './Icon.jsx';

export default function ReportModal({ seriesId, episodeId, onClose }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toast = useToast();
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await api(`/series/${seriesId}/report`, { method: 'POST', body: { reason, episodeId } });
      toast('Thanks. Our team will review this.', 'success');
      onClose();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="rep-t" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="between"><h2 id="rep-t">Report this title</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
        {err && <div className="error" role="alert" style={{ marginTop: 10 }}>{err}</div>}
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="rep">What's the problem?</label>
          <textarea id="rep" className="textarea" minLength={5} maxLength={500} required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: wrong subtitles, copyright concern, playback issue" />
        </div>
        <button className="btn btn-gold btn-block" disabled={busy}>{busy ? 'Sending…' : 'Submit report'}</button>
      </form>
    </div>
  );
}
