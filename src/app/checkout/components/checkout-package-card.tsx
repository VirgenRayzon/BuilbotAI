"use client";

import React from "react";
import { Badge, Divider, Paper, Stack, Text } from "@mantine/core";
import type {
  EcommerceCartItem,
  ShippingMethodId,
} from "@/context/ecommerce-context";
import { CheckoutFulfillmentSection } from "./checkout-fulfillment-section";
import { CheckoutPackageItems } from "./checkout-package-items";

interface CheckoutPackageCardProps {
  packageNumber: number;
  totalPackages: number;
  packageLabel?: string;
  shippingMethod: ShippingMethodId;
  onSelectShippingMethod: (method: ShippingMethodId) => void;
  allowSameDay?: boolean;
  hasBuildForCrateProtection: boolean;
  includeCrateProtection: boolean;
  onToggleCrateProtection: (checked: boolean) => void;
  items: EcommerceCartItem[];
  shouldCorruptImages: boolean;
  isRetryMode: boolean;
  onRemoveItem: (id: string) => void;
  children?: React.ReactNode;
}

export function CheckoutPackageCard({
  packageNumber,
  totalPackages,
  packageLabel,
  shippingMethod,
  onSelectShippingMethod,
  allowSameDay = true,
  hasBuildForCrateProtection,
  includeCrateProtection,
  onToggleCrateProtection,
  items,
  shouldCorruptImages,
  isRetryMode,
  onRemoveItem,
  children,
}: CheckoutPackageCardProps) {
  return (
    <Paper
      withBorder
      radius="lg"
      p={{ base: "md", sm: "lg" }}
      className="bg-white/85 dark:bg-[#111722] border-slate-200 dark:border-white/10 shadow-sm"
    >
      <Stack gap="md">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Text
              size="sm"
              fw={700}
              className="text-slate-900 dark:text-slate-100"
            >
              Package {packageNumber} of {totalPackages}
            </Text>
            {packageLabel && (
              <Badge size="xs" variant="light" color="cyan" radius="sm">
                {packageLabel}
              </Badge>
            )}
          </div>
        </div>

        <CheckoutFulfillmentSection
          shippingMethod={shippingMethod}
          onSelectShippingMethod={onSelectShippingMethod}
          allowSameDay={allowSameDay}
          hasBuildForCrateProtection={hasBuildForCrateProtection}
          includeCrateProtection={includeCrateProtection}
          onToggleCrateProtection={onToggleCrateProtection}
        />

        {children && (
          <>
            <Divider className="border-slate-200 dark:border-white/10" />
            {children}
          </>
        )}

        <Divider className="border-slate-200 dark:border-white/10" />

        <CheckoutPackageItems
          items={items}
          shouldCorruptImages={shouldCorruptImages}
          isRetryMode={isRetryMode}
          onRemoveItem={onRemoveItem}
        />
      </Stack>
    </Paper>
  );
}
