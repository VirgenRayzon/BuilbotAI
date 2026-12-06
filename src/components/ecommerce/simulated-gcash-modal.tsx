"use client";

import React, { useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { AlertTriangle, CheckCircle2, FlaskConical } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { resolveSimulatedPayment } from "@/app/checkout-actions";
import type { PaymentStatus, SimulatedPaymentOutcome } from "@/lib/types";
import { useUserProfile } from "@/context/user-profile";
import { useToast } from "@/hooks/use-toast";
import { PaymentModalOrderCard } from "./payment-modal-order-card";

export interface SimulatedGcashModalOrderInfo {
  orderId: string;
  orderNumber: string;
  totalPrice: number;
  paymentReference?: string | null;
  itemCount?: number;
  paymentMethod?: "gcash_simulated" | "maya_simulated";
}

interface SimulatedGcashModalProps {
  opened: boolean;
  onClose: () => void;
  order: SimulatedGcashModalOrderInfo | null;
  paymentMethod?: "gcash_simulated" | "maya_simulated";
  onOutcomeResolved?: (result: {
    outcome: SimulatedPaymentOutcome;
    paymentStatus: PaymentStatus;
    paymentReference: string | null;
    paidAt: string | null;
  }) => void;
}

export function SimulatedGcashModal({
  opened,
  onClose,
  order,
  paymentMethod,
  onOutcomeResolved,
}: SimulatedGcashModalProps) {
  const { authUser } = useUserProfile();
  const { toast } = useToast();
  const [submittingOutcome, setSubmittingOutcome] =
    useState<SimulatedPaymentOutcome | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!order) return null;

  const activeMethod =
    paymentMethod || order.paymentMethod || "gcash_simulated";
  const isMaya = activeMethod === "maya_simulated";
  const brandName = isMaya ? "Maya" : "GCash";
  const brandColor = isMaya ? "teal" : "blue";
  const logoSrc = isMaya
    ? "/images/payments/maya.png"
    : "/images/payments/gcash.png";

  const handleSimulateOutcome = async (outcome: SimulatedPaymentOutcome) => {
    if (submittingOutcome) return;
    setErrorMessage(null);

    if (!authUser) {
      setErrorMessage("Please sign in to complete payment.");
      onClose();
      return;
    }

    setSubmittingOutcome(outcome);
    try {
      const idToken = await authUser.getIdToken();
      const response = await resolveSimulatedPayment({
        orderId: order.orderId,
        outcome,
        idToken,
        paymentMethod: activeMethod,
      });

      if (!response.success || !response.paymentStatus) {
        setErrorMessage(response.error || "Could not process payment.");
        return;
      }

      if (outcome === "success") {
        toast({
          title: `${brandName} Payment Successful`,
          description: `Order ${order.orderNumber} is now marked as Paid (Ref: ${response.paymentReference}).`,
        });
      } else if (outcome === "failed") {
        toast({
          title: `${brandName} Payment Failed`,
          description: `Order ${order.orderNumber} payment was marked as Failed. You can retry anytime from Order History.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: `${brandName} Payment Cancelled`,
          description: `Payment for Order ${order.orderNumber} was cancelled.`,
        });
      }

      onOutcomeResolved?.({
        outcome,
        paymentStatus: response.paymentStatus,
        paymentReference:
          response.paymentReference ?? order.paymentReference ?? null,
        paidAt: response.paidAt ?? null,
      });
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred during payment."
      );
    } finally {
      setSubmittingOutcome(null);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={() => {
        if (!submittingOutcome) {
          void handleSimulateOutcome("failed");
        }
      }}
      size={440}
      radius="lg"
      centered
      closeOnClickOutside={!submittingOutcome}
      closeOnEscape={!submittingOutcome}
      zIndex={100005}
      overlayProps={{ backgroundOpacity: 0.6, blur: 4 }}
      title={
        <Group gap="xs" wrap="nowrap">
          <div
            className={cn(
              "h-8 px-2.5 rounded-md border flex items-center justify-center shrink-0",
              isMaya
                ? "bg-slate-900 border-slate-800"
                : "bg-white border-slate-200"
            )}
          >
            <img
              src={logoSrc}
              alt={brandName}
              className="h-4 w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <Group gap={6} wrap="nowrap">
              <Title
                order={4}
                className="font-headline text-sm sm:text-base font-bold truncate"
              >
                {brandName} Express Checkout
              </Title>
              <Badge
                size="xs"
                color={brandColor}
                variant="light"
                className="uppercase text-[9px] font-bold shrink-0"
              >
                Test Gateway
              </Badge>
            </Group>
          </div>
        </Group>
      }
      classNames={{
        content:
          "bg-white dark:bg-[#111722] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 shadow-xl rounded-xl overflow-hidden",
        header:
          "bg-slate-50/70 dark:bg-white/[0.02] border-b border-slate-200 dark:border-white/10 p-3",
        body: "!p-3",
        close:
          "text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors",
      }}
    >
      <Stack gap="sm">
        <Alert
          color={brandColor}
          variant="light"
          radius="md"
          icon={<FlaskConical size={16} />}
          className="border border-slate-200 dark:border-white/10 py-2.5 px-3 text-xs"
        >
          <Text size="xs" className="leading-relaxed">
            Complete your {brandName} payment confirmation to proceed with your
            order.
          </Text>
        </Alert>

        <PaymentModalOrderCard
          orderNumber={order.orderNumber}
          paymentReference={order.paymentReference}
          totalPrice={order.totalPrice}
          itemCount={order.itemCount}
          accentTextClass={
            isMaya
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-blue-600 dark:text-blue-400"
          }
          shieldIconClass={isMaya ? "text-emerald-500" : "text-blue-500"}
        />

        {errorMessage && (
          <Alert
            color="red"
            variant="light"
            radius="md"
            icon={<AlertTriangle size={16} />}
            className="border border-red-500/20 text-xs"
          >
            <Text size="xs">{errorMessage}</Text>
          </Alert>
        )}

        <Stack gap="xs">
          <Button
            fullWidth
            size="md"
            radius="md"
            color={brandColor}
            loading={submittingOutcome === "success"}
            disabled={Boolean(
              submittingOutcome && submittingOutcome !== "success"
            )}
            leftSection={<CheckCircle2 size={16} />}
            onClick={() => handleSimulateOutcome("success")}
            className="min-h-11 font-semibold text-xs"
          >
            Confirm &amp; Pay ({formatCurrency(order.totalPrice)})
          </Button>

          <Button
            fullWidth
            size="sm"
            radius="md"
            color="gray"
            variant="default"
            loading={submittingOutcome === "failed"}
            disabled={Boolean(
              submittingOutcome && submittingOutcome !== "failed"
            )}
            onClick={() => handleSimulateOutcome("failed")}
            className="min-h-11"
          >
            Cancel
          </Button>
        </Stack>
      </Stack>
    </Modal>
  );
}
