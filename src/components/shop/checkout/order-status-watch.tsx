"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/lib/i18n/navigation";
import { useShop } from "../shop-provider";

/** On the confirmation page: re-checks a pending payment for up to a minute, and empties the bag once paid. */
export function OrderStatusWatch({ pending, paid }: { pending: boolean; paid: boolean }) {
  const router = useRouter();
  const { clearCart } = useShop();
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!pending || tries >= 30) return;
    const id = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, 2_000);
    return () => clearTimeout(id);
  }, [pending, tries, router]);

  useEffect(() => {
    if (!paid) return;
    sessionStorage.removeItem("le_checkout_key");
    void clearCart();
  }, [paid, clearCart]);

  return null;
}
