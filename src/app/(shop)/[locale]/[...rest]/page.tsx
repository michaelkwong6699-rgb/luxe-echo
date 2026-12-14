import { notFound } from "next/navigation";

/** Routes not yet built (M2+) and unknown paths render the localized 404. */
export default function CatchAll() {
  notFound();
}
