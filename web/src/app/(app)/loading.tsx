export default function Loading() {
  return (
    <main className="mx-auto max-w-5xl" aria-busy="true" aria-live="polite">
      <div className="h-3 w-24 animate-pulse rounded bg-line" />
      <div className="mt-3 h-10 w-72 animate-pulse rounded bg-line" />
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-lg bg-line" />)}
      </div>
    </main>
  );
}
