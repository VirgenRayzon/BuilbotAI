"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useEcommerce } from "@/context/ecommerce-context";
import { useSiteSettings } from "@/context/site-settings-context";
import { useUserProfile } from "@/context/user-profile";
import {
  SUPPORTED_VOUCHERS,
  calculateAuthoritativeOrderTotals,
} from "@/lib/payment-methods";
import { formatCurrency } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

export function useCartController() {
  const router = useRouter();
  const { toast } = useToast();
  const { shouldCorruptImages } = useSiteSettings();
  const { authUser } = useUserProfile();
  const {
    cart,
    cartCount,
    selectedCartItemIds,
    selectedCartItems,
    selectedCartCount,
    selectedSubtotal,
    isAllSelected,
    isPartiallySelected,
    appliedVoucherCode,
    setAppliedVoucherCode,
    clearBuyNowItem,
    toggleCartItemSelection,
    selectAllCartItems,
    removeSelectedFromCart,
    removeFromCart,
    updateQuantity,
    toggleAssemblyOption,
    setActiveReceiptOrder,
  } = useEcommerce();

  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [voucherInput, setVoucherInput] = useState("");

  useEffect(() => {
    clearBuyNowItem();
  }, [clearBuyNowItem]);

  const toggleExpandItem = (id: string) => {
    setExpandedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const pricing = useMemo(
    () =>
      calculateAuthoritativeOrderTotals({
        items: selectedCartItems.map((item) => ({
          price: item.price,
          quantity: item.quantity,
          kind: item.kind,
        })),
        shippingMethod: "store_pickup",
        voucherCode: appliedVoucherCode,
      }),
    [selectedCartItems, appliedVoucherCode]
  );

  const activeVoucherDef = appliedVoucherCode
    ? SUPPORTED_VOUCHERS[appliedVoucherCode] ?? null
    : null;

  const voucherMinSpendShortfall =
    activeVoucherDef && selectedSubtotal < activeVoucherDef.minSubtotal
      ? activeVoucherDef.minSubtotal - selectedSubtotal
      : 0;

  const handleApplyVoucher = () => {
    const code = voucherInput.trim().toUpperCase();
    if (!code) return;

    const matched = SUPPORTED_VOUCHERS[code];
    if (!matched) {
      toast({
        title: "Invalid Voucher Code",
        description:
          "Try BUILDBOT1000 (min ₱20,000), FREESHIP (min ₱15,000), or STUDENT500 (min ₱10,000).",
        variant: "destructive",
      });
      return;
    }

    if (selectedSubtotal < matched.minSubtotal) {
      toast({
        title: "Minimum Spend Not Met",
        description: `Voucher ${matched.code} requires a selected subtotal of ${formatCurrency(matched.minSubtotal)}.`,
        variant: "destructive",
      });
      return;
    }

    setAppliedVoucherCode(matched.code);
    setVoucherInput("");
    toast({
      title: "Voucher Applied",
      description: `${matched.code}: ${matched.label}`,
    });
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucherCode(null);
  };

  const handleProceedToCheckout = () => {
    if (selectedCartItems.length === 0) return;
    if (!authUser) {
      router.push("/signin?returnTo=/checkout");
      return;
    }
    setActiveReceiptOrder(null);
    router.push("/checkout");
  };

  return {
    cart,
    cartCount,
    selectedCartItemIds,
    selectedCartItems,
    selectedCartCount,
    selectedSubtotal,
    isAllSelected,
    isPartiallySelected,
    shouldCorruptImages,
    expandedItems,
    toggleExpandItem,
    voucherInput,
    setVoucherInput,
    appliedVoucherCode,
    activeVoucherDef,
    voucherMinSpendShortfall,
    pricing,
    toggleCartItemSelection,
    selectAllCartItems,
    removeSelectedFromCart,
    removeFromCart,
    updateQuantity,
    toggleAssemblyOption,
    handleApplyVoucher,
    handleRemoveVoucher,
    handleProceedToCheckout,
  };
}
