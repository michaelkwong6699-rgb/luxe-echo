import { Wordmark } from "@/components/shop/wordmark";

export default function AdminHome() {
  return (
    <div className="container-luxe py-24">
      <Wordmark className="text-[18px]" />
      <h1 className="display mt-10 text-[48px]">Admin</h1>
      <p className="mt-4 text-ink-60">The admin (products, orders, QC photography, customers) is delivered in milestone M4.</p>
    </div>
  );
}
