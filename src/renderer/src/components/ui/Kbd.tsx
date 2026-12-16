export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="whitespace-nowrap rounded-md border border-line px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
      {children}
    </kbd>
  )
}
