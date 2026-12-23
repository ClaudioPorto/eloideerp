export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-12">
      <p className="text-2xl font-semibold text-primaria">
        Eloide<span className="text-acao">ERP</span>
      </p>
      <h1 className="text-4xl font-bold text-balance sm:text-5xl">
        Mais organização para quem faz acontecer.
      </h1>
      <span aria-hidden="true" className="h-1 w-24 rounded-full bg-destaque" />
      <p className="text-lg">O sistema de gestão para MEI está em desenvolvimento.</p>
    </main>
  );
}
