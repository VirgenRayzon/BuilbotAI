"use client";

import React from "react";
import { Divider, Group, Paper, Text } from "@mantine/core";
import { ShieldCheck } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

interface PaymentModalOrderCardProps {
  orderNumber: string;
  paymentReference?: string | null;
  totalPrice: number;
  itemCount?: number;
  accentTextClass: string;
  shieldIconClass: string;
}

/**
 * Shared compact order summary card used inside checkout payment modals.
 */
export function PaymentModalOrderCard({
  orderNumber,
  paymentReference,
  totalPrice,
  itemCount,
  accentTextClass,
  shieldIconClass,
}: PaymentModalOrderCardProps) {
  return (
    <Paper
      withBorder
      radius="md"
      p="sm"
      className="bg-slate-50/70 dark:bg-white/[0.02] border-slate-200 dark:border-white/10 !p-3 space-y-2"
    >
      <Group justify="space-between" align="center">
        <Text size="xs" c="dimmed" fw={600} tt="uppercase">
          Merchant
        </Text>
        <Group gap={6}>
          <ShieldCheck size={14} className={shieldIconClass} />
          <Text size="xs" fw={700}>
            BuildbotAI / Netcodex Center
          </Text>
        </Group>
      </Group>

      <Group justify="space-between" align="center">
        <Text size="xs" c="dimmed" fw={600} tt="uppercase">
          Order Number
        </Text>
        <Text size="xs" fw={700} ff="monospace">
          {orderNumber}
        </Text>
      </Group>

      {paymentReference && (
        <Group justify="space-between" align="center">
          <Text size="xs" c="dimmed" fw={600} tt="uppercase">
            Reference ID
          </Text>
          <Text size="xs" fw={700} ff="monospace" className={accentTextClass}>
            {paymentReference}
          </Text>
        </Group>
      )}

      <Divider className="border-slate-200 dark:border-white/10" />

      <Group justify="space-between" align="baseline">
        <div>
          <Text size="xs" fw={700} tt="uppercase" c="dimmed">
            Total Amount Due
          </Text>
          {itemCount !== undefined && (
            <Text size="11px" c="dimmed">
              {itemCount} {itemCount === 1 ? "item" : "items"} reserved
            </Text>
          )}
        </div>
        <Text size="lg" fw={800} ff="monospace" className={accentTextClass}>
          {formatCurrency(totalPrice)}
        </Text>
      </Group>
    </Paper>
  );
}
