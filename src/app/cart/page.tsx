"use client";

import React from "react";
import {
  Badge,
  Divider,
  Group,
  Paper,
  Stack,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { ShoppingCart } from "lucide-react";
import { useCartController } from "./hooks/use-cart-controller";
import { CartToolbar } from "./components/cart-toolbar";
import { CartItemRow } from "./components/cart-item-row";
import { CartOrderSummary } from "./components/cart-order-summary";
import { CartEmptyState } from "./components/cart-empty-state";

export default function CartPage() {
  const c = useCartController();
  const selectedIdSet = new Set(c.selectedCartItemIds);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#07090e] text-slate-900 dark:text-slate-100 transition-colors pb-16 overflow-x-hidden">
      <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-200 dark:border-white/10 mb-6">
          <Group gap="sm" align="center">
            <ThemeIcon size="lg" radius="md" color="cyan" variant="light">
              <ShoppingCart size={20} />
            </ThemeIcon>
            <div className="flex items-center gap-2.5">
              <Title
                order={1}
                className="font-headline text-xl sm:text-2xl font-bold tracking-tight"
              >
                Shopping Cart
              </Title>
              <Badge size="sm" color="cyan" variant="light" className="font-mono">
                {c.cartCount}
              </Badge>
            </div>
          </Group>
        </div>

        {c.cart.length === 0 ? (
          <CartEmptyState />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8">
              <Stack gap="md">
                <CartToolbar
                  totalItemCount={c.cartCount}
                  selectedLineCount={c.selectedCartItems.length}
                  isAllSelected={c.isAllSelected}
                  isPartiallySelected={c.isPartiallySelected}
                  onSelectAll={c.selectAllCartItems}
                  onDeleteSelected={c.removeSelectedFromCart}
                />

                <Paper
                  withBorder
                  radius="lg"
                  className="bg-white/85 dark:bg-[#111722] border-slate-200 dark:border-white/10 shadow-sm overflow-hidden"
                >
                  <div>
                    {c.cart.map((item, idx) => (
                      <React.Fragment key={item.id}>
                        {idx > 0 && (
                          <Divider className="border-slate-200 dark:border-white/10" />
                        )}
                        <CartItemRow
                          item={item}
                          checked={selectedIdSet.has(item.id)}
                          isExpanded={Boolean(c.expandedItems[item.id])}
                          shouldCorruptImages={c.shouldCorruptImages}
                          onToggleSelect={() => c.toggleCartItemSelection(item.id)}
                          onToggleExpand={() => c.toggleExpandItem(item.id)}
                          onToggleAssembly={() => c.toggleAssemblyOption(item.id)}
                          onUpdateQuantity={(qty) => c.updateQuantity(item.id, qty)}
                          onRemove={() => c.removeFromCart(item.id)}
                        />
                      </React.Fragment>
                    ))}
                  </div>
                </Paper>
              </Stack>
            </div>

            <div className="lg:col-span-4 lg:sticky lg:top-24">
              <CartOrderSummary
                selectedCount={c.selectedCartCount}
                pricing={c.pricing}
                voucherInput={c.voucherInput}
                onChangeVoucherInput={c.setVoucherInput}
                appliedVoucherCode={c.appliedVoucherCode}
                voucherMinSpendShortfall={c.voucherMinSpendShortfall}
                onApplyVoucher={c.handleApplyVoucher}
                onRemoveVoucher={c.handleRemoveVoucher}
                onProceedToCheckout={c.handleProceedToCheckout}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
