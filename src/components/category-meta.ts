import {
  Bike,
  Clapperboard,
  Coffee,
  HeartPulse,
  ReceiptText,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "@/lib/types";

export interface CategoryMeta {
  icon: LucideIcon;
  tile: string;
}

/** Icon + tint per ledger category (all class names are literal for Tailwind's scanner). */
export const CATEGORY_META: Record<Category, CategoryMeta> = {
  "Food & Delivery": { icon: UtensilsCrossed, tile: "bg-orange-100 text-orange-800" },
  Groceries: { icon: ShoppingBasket, tile: "bg-emerald-100 text-emerald-800" },
  Commute: { icon: Bike, tile: "bg-sky-100 text-sky-800" },
  "Bills & Recharge": { icon: Smartphone, tile: "bg-amber-100 text-amber-900" },
  Shopping: { icon: ShoppingBag, tile: "bg-rose-100 text-rose-800" },
  Entertainment: { icon: Clapperboard, tile: "bg-violet-100 text-violet-800" },
  Health: { icon: HeartPulse, tile: "bg-red-100 text-red-800" },
  "Chai & Snacks": { icon: Coffee, tile: "bg-yellow-100 text-yellow-900" },
  Other: { icon: ReceiptText, tile: "bg-stone-200 text-stone-700" },
};
