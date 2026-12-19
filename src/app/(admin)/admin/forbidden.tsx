import Link from "next/link";

export default function AdminForbidden() {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="max-w-[440px]">
        <p className="label-caps text-ink-60">403</p>
        <h1 className="display mt-3 text-[40px]">Not available for your role</h1>
        <p className="mt-4 text-[14px] text-ink-60">Ask an owner if you need access to this part of the admin.</p>
        <Link href="/admin" className="link-hair mt-8 inline-block text-[14px]">Back to the dashboard</Link>
      </div>
    </main>
  );
}
