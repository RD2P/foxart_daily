export function Statistics() {
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">At a glance</p>
          <h1>Statistics</h1>
        </div>
      </header>

      <section>
        <p className="section-heading">This week</p>
        <div className="stat-grid">
          <article><span>Total time</span><strong>0h 00m</strong></article>
          <article><span>Sessions</span><strong>0</strong></article>
          <article><span>Active days</span><strong>0</strong></article>
          <article><span>Average</span><strong>0m</strong></article>
        </div>
      </section>

      <section className="monthly-section">
        <p className="section-heading">This month</p>
        <div className="month-summary">
          <div><span>Total time</span><strong>0h 00m</strong></div>
          <div><span>Sessions</span><strong>0</strong></div>
          <div><span>Active days</span><strong>0</strong></div>
          <div><span>Longest streak</span><strong>0 days</strong></div>
          <div><span>Top category</span><strong>—</strong></div>
        </div>
      </section>
    </div>
  )
}
