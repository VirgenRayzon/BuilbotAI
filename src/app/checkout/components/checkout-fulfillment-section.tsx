"use client";

import React from "react";
import { Badge, Checkbox, Text } from "@mantine/core";
import { CheckCircle2, Store, Truck, Zap } from "lucide-react";
import type { ShippingMethodId } from "@/context/ecommerce-context";
import { CRATE_PROTECTION_FEE } from "@/lib/payment-methods";
import { cn, formatCurrency } from "@/lib/utils";
import { SHIPPING_METHODS } from "../checkout-constants";

interface CheckoutFulfillmentSectionProps {
  shippingMethod: ShippingMethodId;
  onSelectShippingMethod: (method: ShippingMethodId) => void;
  allowSameDay?: boolean;
  hasBuildForCrateProtection: boolean;
  includeCrateProtection: boolean;
  onToggleCrateProtection: (checked: boolean) => void;
}

export function CheckoutFulfillmentSection({
  shippingMethod,
  onSelectShippingMethod,
  allowSameDay = true,
  hasBuildForCrateProtection,
  includeCrateProtection,
  onToggleCrateProtection,
}: CheckoutFulfillmentSectionProps) {
  const isStorePickup = shippingMethod === "store_pickup";
  const availableMethods = allowSameDay
    ? SHIPPING_METHODS
    : SHIPPING_METHODS.filter((m) => m.id !== "sameday_express");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Text size="xs" fw={700} tt="uppercase" c="dimmed">
          Fulfillment Method
        </Text>
        {!allowSameDay && (
          <Badge size="xs" variant="light" color="gray" radius="sm">
            Same-Day Express unavailable for prebuilts
          </Badge>
        )}
      </div>

      <div
        className={cn(
          "grid grid-cols-1 gap-3",
          availableMethods.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"
        )}
      >
        {availableMethods.map((method) => {
          const selected = shippingMethod === method.id;
          const Icon =
            method.id === "store_pickup"
              ? Store
              : method.id === "sameday_express"
                ? Zap
                : Truck;

          return (
            <div
              key={method.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectShippingMethod(method.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectShippingMethod(method.id);
                }
              }}
              className={cn(
                "flex flex-col justify-between gap-2.5 p-3 min-h-[112px] rounded-xl border text-left cursor-pointer transition-all",
                selected
                  ? "bg-cyan-50/70 dark:bg-cyan-950/25 border-cyan-500 ring-1 ring-cyan-500 shadow-sm"
                  : "bg-slate-50/60 dark:bg-white/[0.02] border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Icon
                    size={15}
                    className={cn(
                      selected
                        ? "text-cyan-600 dark:text-cyan-400"
                        : "text-slate-400"
                    )}
                  />
                  <Text
                    size="xs"
                    fw={800}
                    ff="monospace"
                    className={cn(
                      method.fee === 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-900 dark:text-slate-100"
                    )}
                  >
                    {method.fee === 0 ? "FREE" : formatCurrency(method.fee)}
                  </Text>
                </div>

                {selected ? (
                  <CheckCircle2 size={16} className="text-cyan-500 shrink-0" />
                ) : (
                  <span className="h-4 w-4 rounded-full border border-slate-300 dark:border-white/20 shrink-0" />
                )}
              </div>

              <div className="space-y-1">
                <Text
                  size="sm"
                  fw={700}
                  className="text-slate-900 dark:text-slate-100 leading-tight"
                >
                  {method.title}
                </Text>
                <Text
                  size="11px"
                  className="text-slate-600 dark:text-slate-400 leading-snug"
                >
                  {method.courier}
                </Text>
              </div>

              <Text
                size="11px"
                fw={600}
                className={cn(
                  selected
                    ? "text-cyan-700 dark:text-cyan-300"
                    : "text-slate-500 dark:text-slate-400"
                )}
              >
                {method.eta}
              </Text>
            </div>
          );
        })}
      </div>

      {!isStorePickup && hasBuildForCrateProtection && (
        <Checkbox
          color="cyan"
          size="sm"
          checked={includeCrateProtection}
          onChange={(e) => onToggleCrateProtection(e.currentTarget.checked)}
          className="pt-1"
          label={
            <Text size="xs" fw={600} className="text-slate-800 dark:text-slate-200">
              Crate &amp; GPU Foam Protection (+{formatCurrency(CRATE_PROTECTION_FEE)})
            </Text>
          }
        />
      )}
    </div>
  );
}
