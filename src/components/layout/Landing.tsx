const WORKSPACES = [
  { name: 'projects', description: 'Boards and tickets for active work.' },
  { name: 'research', description: 'Notes and findings from investigations.' },
  { name: 'inbox', description: 'Ideas and material waiting for a decision.' },
  { name: 'skills', description: 'Reusable knowledge for the project.' },
]

export function Landing() {
  return (
    <main className="min-h-screen bg-[var(--bg-base)] px-6 py-16">
      <div className="mx-auto max-w-4xl">
        <h1
          className="text-[40px] font-semibold mb-3"
          style={{ color: 'var(--text-primary)' }}
        >
          BentoBoard
        </h1>
        <p className="text-[16px] mb-8" style={{ color: 'var(--text-secondary)' }}>
          A workspace backed by your own GitHub repository.
        </p>
        <a
          href="/api/auth/github"
          className="inline-block rounded-xl px-5 py-3 text-[14px] font-medium mb-12"
          style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}
        >
          Sign in with GitHub
        </a>

        <h2 className="text-[18px] font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>
          Four workspaces
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {WORKSPACES.map((workspace) => (
            <li
              key={workspace.name}
              className="rounded-xl p-4"
              style={{ background: 'var(--glass-bg-flat)', border: '1px solid var(--border-subtle)' }}
            >
              <p className="text-[15px] font-medium" style={{ color: 'var(--text-primary)' }}>
                {workspace.name}
              </p>
              <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                {workspace.description}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}
