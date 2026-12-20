import Image from "next/image";
import { cn } from "@/lib/utils";

interface Props {
  src: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
  priority?: boolean;
  sizes?: string;
}

/**
 * Product/editorial image. Generated SVG placeholders are served unoptimised;
 * real photography (R2, M4) goes through next/image for AVIF/WebP + srcset.
 */
export function MediaImage({ src, alt, width, height, className, priority, sizes }: Props) {
  const isPlaceholder = src.startsWith("/api/media/placeholder");
  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      priority={priority}
      fetchPriority={priority ? "high" : undefined}
      sizes={sizes ?? "(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 80vw"}
      unoptimized={isPlaceholder}
      className={cn("h-full w-full object-cover", className)}
    />
  );
}
