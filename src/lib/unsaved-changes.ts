export function confirmDiscardOfUnsavedChanges(unsavedChanges: boolean): boolean {
  return !unsavedChanges || window.confirm('Discard unsaved changes?')
}
