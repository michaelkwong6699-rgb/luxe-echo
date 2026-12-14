import { cn } from "@/lib/utils";

export function SectionHeading({
  label,
  title,
  className,
  align = "left",
  id,
}: {
  label: string;
  title?: string;
  className?: string;
  align?: "left" | "center";
  id?: string;
}) {
  return (
    <div className={cn(align === "center" && "text-center", className)}>
      <p className="label-caps text-ink-60">{label}</p>
      {title && (
        <h2 id={id} className="display mt-4 text-[40px] md:text-[56px]">
          {title}
        </h2>
      )}
    </div>
  );
}
