export function ShortcutHint({ keys }: { keys: string }) {
  return (
    <kbd aria-hidden="true" className="shortcut-hint">
      {keys}
    </kbd>
  )
}
