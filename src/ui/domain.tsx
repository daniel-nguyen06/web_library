/** Các bước của wizard. */
export function Steps({ labels, current }: { labels: string[]; current: number }) {
  return (
    <ol className="steps" aria-label="Các bước" style={{ listStyle: 'none', padding: 0 }}>
      {labels.map((l, i) => (
        <li key={l} className={`step ${i === current ? 'step-on' : i < current ? 'step-done' : ''}`} aria-current={i === current ? 'step' : undefined}>
          {i + 1}. {l}
        </li>
      ))}
    </ol>
  );
}
