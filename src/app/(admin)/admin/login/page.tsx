import { Wordmark } from "@/components/shop/wordmark";
import { LoginFlow } from "@/components/admin/login-flow";

export const dynamic = "force-dynamic";

export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="w-full max-w-[400px]">
        <Wordmark className="text-[16px]" />
        <h1 className="display mt-10 text-[40px]">Admin sign-in</h1>
        {expired && <p className="mt-4 text-[13px] text-ink-60">Your session ended after 15 minutes without activity. Please sign in again.</p>}
        <LoginFlow />
      </div>
    </main>
  );
}
