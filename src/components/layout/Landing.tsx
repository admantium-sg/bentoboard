import { SessionMenu } from '@/components/layout/SessionMenu'
import { readVersion } from '@/lib/version'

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
        {/* The session is read in the browser: a live session shows the workspace
            entry, only a real 401 shows the sign-in button. */}
        <SessionMenu variant="landing" />

        {/* The preview: a plain image, so the start page needs no image optimizer. */}
        <figure className="mb-12">
          {/* eslint-disable-next-line @next/next/no-img-element -- the app has no image optimizer, and sharp is not a dependency of the standalone build */}
          <img
            src="/app-preview.png"
            alt="BentoBoard: the projects view with the sidebar and a card for every project with the number of its tickets"
            width={944}
            height={595}
            className="w-full h-auto rounded-xl"
            style={{ border: '1px solid var(--border-subtle)' }}
          />
        </figure>

        <h2 className="text-[18px] font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>
          Four workspaces
        </h2>
        <p className="text-[13px] mb-4" style={{ color: 'var(--text-muted)' }}>
          They live in the <code>bentoboard/</code> folder of your repository. Every other file in
          the repository stays yours.
        </p>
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

        {/* The version of the build: v{major.minor.patch} • {short hash}. */}
        <footer className="mt-12 pt-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          <p className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
            {readVersion().label}
          </p>
        </footer>
      </div>
    </main>
  )
}
