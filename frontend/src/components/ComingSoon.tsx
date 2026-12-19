export function ComingSoon({ title, phase, desc }: { title: string; phase: string; desc: string }) {
  return (
    <div className="mx-auto max-w-4xl px-8 py-16">
      <h1 className="font-display text-3xl font-bold text-navy">{title}</h1>
      <div className="mt-8 rounded-xl border border-dashed border-line bg-white p-10 text-center">
        <p className="text-sm font-medium text-iris">Dhawaan · {phase}</p>
        <p className="mx-auto mt-2 max-w-md text-muted">{desc}</p>
      </div>
    </div>
  );
}
