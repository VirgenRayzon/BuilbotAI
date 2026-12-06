"use client";

import React from "react";
import {
  Badge,
  Button,
  Divider,
  Group,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { ShieldCheck, Tag } from "lucide-react";
import type { AuthoritativeOrderTotals } from "@/lib/payment-methods";
import type { PaymentMethod } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

interface CheckoutOrderSummaryProps {
  totalItemCount: number;
  isSplitPackages?: boolean;
  voucherInput: string;
  onChangeVoucherInput: (val: string) => void;
  appliedVoucher: string | null;
  onApplyVoucher: () => void;
  onRemoveVoucher: () => void;
  pricing: AuthoritativeOrderTotals;
  paymentMethod: PaymentMethod;
  isSubmitting: boolean;
  onConfirmOrder: () => void;
}

export function CheckoutOrderSummary({
  totalItemCount,
  isSplitPackages = false,
  voucherInput,
  onChangeVoucherInput,
  appliedVoucher,
  onApplyVoucher,
  onRemoveVoucher,
  pricing,
  paymentMethod,
  isSubmitting,
  onConfirmOrder,
}: CheckoutOrderSummaryProps) {
  const buttonColor =
    paymentMethod === "gcash_simulated"
      ? "blue"
      : paymentMethod === "maya_simulated"
        ? "teal"
        : "cyan";

  const ctaLabel = `Place Order · ${formatCurrency(pricing.totalPrice)}`;

  return (
    <Stack gap="md">
      <div className="space-y-2">
        <Text size="xs" fw={700} tt="uppercase" c="dimmed">
          Voucher
        </Text>
        <Group gap="xs" wrap="nowrap">
          <TextInput
            placeholder="Enter Voucher Code"
            aria-label="Enter Voucher Code"
            size="sm"
            radius="md"
            className="flex-1"
            leftSection={<Tag size={13} />}
            value={voucherInput}
            onChange={(e) => onChangeVoucherInput(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onApplyVoucher();
              }
            }}
          />
          <Button
            size="sm"
            variant="light"
            color="cyan"
            radius="md"
            onClick={onApplyVoucher}
            className="h-11 sm:h-9 px-4"
          >
            Apply
          </Button>
        </Group>
        {appliedVoucher && (
          <Group justify="space-between" align="center">
            <Badge size="xs" color="teal" variant="light">
              Active: {appliedVoucher}
            </Badge>
            <button
              type="button"
              onClick={onRemoveVoucher}
              className="text-xs text-rose-500 hover:underline whitespace-nowrap"
            >
              Remove
            </button>
          </Group>
        )}
      </div>

      <Divider className="border-slate-200 dark:border-white/10" />

      <div className="space-y-2">
        <Text size="xs" fw={700} tt="uppercase" c="dimmed">
          Order Detail
        </Text>
        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between text-slate-600 dark:text-slate-300">
            <span>
              Subtotal ({totalItemCount} {totalItemCount === 1 ? "Item" : "Items"})
            </span>
            <span className="font-mono font-medium">
              {formatCurrency(pricing.subtotal)}
            </span>
          </div>
          {isSplitPackages ? (
            <>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Shipping (Package 1)</span>
                <span className="font-mono font-medium">
                  {pricing.package1ShippingFee === 0
                    ? "FREE"
                    : formatCurrency(pricing.package1ShippingFee)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Shipping (Package 2 · Prebuilt)</span>
                <span className="font-mono font-medium">
                  {pricing.package2ShippingFee === 0
                    ? "FREE"
                    : formatCurrency(pricing.package2ShippingFee)}
                </span>
              </div>
            </>
          ) : (
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>Shipping Fee</span>
              <span className="font-mono font-medium">
                {pricing.shippingFee === 0
                  ? "FREE"
                  : formatCurrency(pricing.shippingFee)}
              </span>
            </div>
          )}
          {pricing.protectionFee > 0 && (
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>Crate &amp; Foam Protection</span>
              <span className="font-mono font-medium">
                {formatCurrency(pricing.protectionFee)}
              </span>
            </div>
          )}
          {pricing.discountAmount > 0 && (
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
              <span>Voucher Discount</span>
              <span className="font-mono">
                -{formatCurrency(pricing.discountAmount)}
              </span>
            </div>
          )}
          <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Included 12% PH VAT</span>
            <span className="font-mono">
              {formatCurrency(pricing.vatIncludedAmount)}
            </span>
          </div>
        </div>
      </div>

      <Divider className="border-slate-200 dark:border-white/10" />

      <Group justify="space-between" align="baseline">
        <Text size="xs" fw={700} tt="uppercase">
          Total
        </Text>
        <Text
          size="xl"
          fw={900}
          ff="monospace"
          className="text-emerald-600 dark:text-emerald-400"
        >
          {formatCurrency(pricing.totalPrice)}
        </Text>
      </Group>

      <Button
        fullWidth
        color={buttonColor}
        size="md"
        radius="md"
        loading={isSubmitting}
        leftSection={<ShieldCheck size={17} />}
        onClick={onConfirmOrder}
        className="h-11 font-bold"
      >
        {ctaLabel}
      </Button>
    </Stack>
  );
}
