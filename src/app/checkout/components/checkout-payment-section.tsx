"use client";

import React from "react";
import { Text } from "@mantine/core";
import { CheckCircle2 } from "lucide-react";
import type { PaymentMethodDefinition } from "@/lib/payment-methods";
import type { PaymentMethod } from "@/lib/types";
import { cn } from "@/lib/utils";

interface CheckoutPaymentSectionProps {
  paymentMethods: PaymentMethodDefinition[];
  selectedPaymentMethod: PaymentMethod;
  onSelectPaymentMethod: (method: PaymentMethod) => void;
}

export function CheckoutPaymentSection({
  paymentMethods,
  selectedPaymentMethod,
  onSelectPaymentMethod,
}: CheckoutPaymentSectionProps) {
  return (
    <div className="space-y-3">
      <Text size="xs" fw={700} tt="uppercase" c="dimmed">
        Payment Methods
      </Text>

      <div className="space-y-2.5">
        {paymentMethods.map((pm) => {
          const active = selectedPaymentMethod === pm.id;
          const isMaya = pm.id === "maya_simulated";

          return (
            <div
              key={pm.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectPaymentMethod(pm.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectPaymentMethod(pm.id);
                }
              }}
              className={cn(
                "flex items-center justify-between gap-3 p-3 min-h-[60px] rounded-xl border cursor-pointer transition-all",
                active
                  ? "bg-cyan-50/70 dark:bg-cyan-950/25 border-cyan-500 ring-1 ring-cyan-500 shadow-sm"
                  : "bg-slate-50/60 dark:bg-white/[0.02] border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25"
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                {pm.logoSrc && (
                  <div
                    className={cn(
                      "h-9 w-24 shrink-0 rounded-lg border flex items-center justify-center px-2 py-1.5",
                      isMaya
                        ? "bg-slate-900 border-slate-800 dark:bg-[#0b1018] dark:border-white/10"
                        : "bg-white border-slate-200 dark:border-white/15"
                    )}
                  >
                    <img
                      src={pm.logoSrc}
                      alt={pm.label}
                      className="max-h-5 w-auto max-w-full object-contain"
                    />
                  </div>
                )}

                <div className="min-w-0">
                  <Text
                    size="sm"
                    fw={700}
                    className="text-slate-900 dark:text-slate-100 leading-tight"
                  >
                    {pm.label}
                  </Text>
                  <Text
                    size="11px"
                    className="text-slate-600 dark:text-slate-400 truncate mt-0.5"
                  >
                    {pm.badgeText}
                  </Text>
                </div>
              </div>

              {active ? (
                <CheckCircle2 size={18} className="text-cyan-500 shrink-0" />
              ) : (
                <span className="h-[18px] w-[18px] rounded-full border border-slate-300 dark:border-white/25 shrink-0" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
