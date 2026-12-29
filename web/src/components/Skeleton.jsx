export function PosterRowSkeleton({ count = 4 }) {
  return (
    <div className="hscroll" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="poster">
          <div className="poster-img skeleton" style={{ aspectRatio: '2/3' }} />
          <div className="skeleton" style={{ height: 12, width: '80%' }} />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ count = 4 }) {
  return (
    <div className="list" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="list-item">
          <div className="thumb skeleton" />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ height: 14, width: '70%', marginBottom: 8 }} />
            <div className="skeleton" style={{ height: 10, width: '45%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton" style={{ height: 430, borderRadius: 22, marginBottom: 20 }} />
      <PosterRowSkeleton />
    </div>
  );
}
