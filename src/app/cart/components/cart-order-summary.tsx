"use client";

import React from "react";
import {
  Badge,
  Button,
  Divider,
  Group,
  Paper,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { Tag } from "lucide-react";
import type { AuthoritativeOrderTotals } from "@/lib/payment-methods";
import { formatCurrency } from "@/lib/utils";

interface CartOrderSummaryProps {
  selectedCount: number;
  pricing: AuthoritativeOrderTotals;
  voucherInput: string;
  onChangeVoucherInput: (val: string) => void;
  appliedVoucherCode: string | null;
  voucherMinSpendShortfall: number;
  onApplyVoucher: () => void;
  onRemoveVoucher: () => void;
  onProceedToCheckout: () => void;
}

export function CartOrderSummary({
  selectedCount,
  pricing,
  voucherInput,
  onChangeVoucherInput,
  appliedVoucherCode,
  voucherMinSpendShortfall,
  onApplyVoucher,
  onRemoveVoucher,
  onProceedToCheckout,
}: CartOrderSummaryProps) {
  const finalSubtotal = Math.max(0, pricing.subtotal - pricing.discountAmount);

  return (
    <Paper
      withBorder
      radius="lg"
      p={{ base: "md", sm: "lg" }}
      className="bg-white/85 dark:bg-[#111722] border-slate-200 dark:border-white/10 shadow-sm"
    >
      <Stack gap="md">
        <Text
          size="md"
          fw={700}
          className="text-slate-900 dark:text-slate-100"
        >
          Order Summary
        </Text>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
            <span>
              Subtotal ({selectedCount} {selectedCount === 1 ? "item" : "items"})
            </span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {formatCurrency(pricing.subtotal)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
            <span>Shipping Fee</span>
            <span className="font-medium text-slate-500 dark:text-slate-400">
              Calculated at checkout
            </span>
          </div>

          {pricing.discountAmount > 0 && (
            <div className="flex items-center justify-between gap-2 text-emerald-600 dark:text-emerald-400 font-medium">
              <span>Promotion</span>
              <span className="font-mono">
                -{formatCurrency(pricing.discountAmount)}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Group gap="xs" wrap="nowrap">
            <TextInput
              placeholder="Enter Voucher Code"
              aria-label="Enter Voucher Code"
              size="sm"
              radius="md"
              className="flex-1"
              leftSection={<Tag size={13} />}
              value={voucherInput}
              onChange={(event) => onChangeVoucherInput(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onApplyVoucher();
                }
              }}
            />
            <Button
              size="sm"
              color="cyan"
              radius="md"
              onClick={onApplyVoucher}
              className="h-11 sm:h-9 px-4 uppercase tracking-wider font-bold"
            >
              Apply
            </Button>
          </Group>

          {appliedVoucherCode && (
            <div className="space-y-1">
              <Group justify="space-between" align="center">
                <Badge size="xs" color={voucherMinSpendShortfall > 0 ? "yellow" : "teal"} variant="light">
                  Active: {appliedVoucherCode}
                </Badge>
                <button
                  type="button"
                  onClick={onRemoveVoucher}
                  className="text-xs text-rose-500 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Remove
                </button>
              </Group>
              {voucherMinSpendShortfall > 0 && (
                <Text size="xs" className="text-[11px] text-amber-600 dark:text-amber-400">
                  Add {formatCurrency(voucherMinSpendShortfall)} more in selected items to activate this voucher.
                </Text>
              )}
            </div>
          )}
        </div>

        <Divider className="border-slate-200 dark:border-white/10" />

        <div className="space-y-1">
          <Group justify="space-between" align="baseline">
            <Text size="sm" fw={600} className="text-slate-900 dark:text-slate-100">
              Subtotal
            </Text>
            <Text
              size="xl"
              fw={800}
              ff="monospace"
              className="text-emerald-600 dark:text-emerald-400"
            >
              {formatCurrency(finalSubtotal)}
            </Text>
          </Group>
          <Text size="xs" c="dimmed" className="text-right text-[11px]">
            12% PH VAT included, where applicable
          </Text>
        </div>

        <Button
          fullWidth
          size="md"
          radius="md"
          color="cyan"
          disabled={selectedCount === 0}
          onClick={onProceedToCheckout}
          className="h-11 font-bold uppercase tracking-wider"
        >
          Proceed to Checkout ({selectedCount})
        </Button>
      </Stack>
    </Paper>
  );
}
