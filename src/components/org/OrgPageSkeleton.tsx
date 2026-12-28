/** Loading state shaped like the org pages, to limit layout shift. */
function Block({ className }: { className: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-gray-200 dark:bg-gray-800 ${className}`}
    />
  );
}

export function OrgPageSkeleton() {
  return (
    <main
      aria-busy="true"
      className="flex min-h-screen flex-col items-center justify-start pb-10 pt-10"
    >
      <span className="sr-only" role="status">
        Loading stats
      </span>
      <div className="grid w-full max-w-6xl grid-cols-1 gap-6 px-4">
        <Block className="h-5 w-48 justify-self-end" />
        <Block className="h-24" />
        <Block className="h-9 max-w-xl" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, tile) => (
            <Block key={tile} className="h-28" />
          ))}
        </div>
        <Block className="h-96" />
        <Block className="h-64" />
        <Block className="h-80" />
      </div>
    </main>
  );
}
