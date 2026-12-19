export const dynamic = "force-dynamic";

export default function ClientCareLayout({ children }: { children: React.ReactNode }) {
  return <div className="container-luxe pb-24 pt-16 md:pb-36 md:pt-24">{children}</div>;
}
