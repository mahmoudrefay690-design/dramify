export default function Empty({ title, text, action }) {
  return (
    <div className="empty" role="status">
      <h3>{title}</h3>
      {text && <p className="small" style={{ margin: '4px 0 0' }}>{text}</p>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}
