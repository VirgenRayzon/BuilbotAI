"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Skeleton,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { AlertTriangle, CheckCircle2, QrCode } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { resolveSimulatedPayment } from "@/app/checkout-actions";
import type { PaymentStatus, SimulatedPaymentOutcome } from "@/lib/types";
import { useUserProfile } from "@/context/user-profile";
import { useToast } from "@/hooks/use-toast";
import { PaymentModalOrderCard } from "./payment-modal-order-card";

export interface QrPhModalOrderInfo {
  orderId: string;
  orderNumber: string;
  totalPrice: number;
  paymentReference?: string | null;
  itemCount?: number;
}

interface QrPhCheckoutModalProps {
  opened: boolean;
  onClose: () => void;
  order: QrPhModalOrderInfo | null;
  onOutcomeResolved?: (result: {
    outcome: SimulatedPaymentOutcome;
    paymentStatus: PaymentStatus;
    paymentReference: string | null;
    paidAt: string | null;
  }) => void;
}

export function QrPhCheckoutModal({
  opened,
  onClose,
  order,
  onOutcomeResolved,
}: QrPhCheckoutModalProps) {
  const { authUser } = useUserProfile();
  const { toast } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [submittingOutcome, setSubmittingOutcome] =
    useState<SimulatedPaymentOutcome | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!opened || !order) {
      setQrDataUrl(null);
      return;
    }

    let active = true;
    const payload = [
      "QRPH",
      "NETCODEX-BUILDBOTAI",
      order.orderNumber,
      order.paymentReference || order.orderId,
      `PHP:${order.totalPrice.toFixed(2)}`,
    ].join("|");

    QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });

    return () => {
      active = false;
    };
  }, [opened, order]);

  if (!order) return null;

  const handleResolveOutcome = async (outcome: SimulatedPaymentOutcome) => {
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
        paymentMethod: "qrph_simulated",
      });

      if (!response.success || !response.paymentStatus) {
        setErrorMessage(response.error || "Could not process QR Ph payment.");
        return;
      }

      if (outcome === "success") {
        toast({
          title: "QR Ph Payment Successful",
          description: `Order ${order.orderNumber} is now marked as Paid (Ref: ${response.paymentReference}).`,
        });
      } else {
        toast({
          title: "QR Ph Payment Cancelled",
          description: `Payment for Order ${order.orderNumber} was cancelled. You can retry anytime.`,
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
          : "An unexpected error occurred during QR Ph payment."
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
          void handleResolveOutcome("cancelled");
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
          <div className="h-8 px-2 rounded-md border border-slate-200 bg-white flex items-center justify-center shrink-0">
            <img
              src="/images/payments/qr-ph.svg"
              alt="QR Ph"
              className="h-4 w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <Group gap={6} wrap="nowrap">
              <Title
                order={4}
                className="font-headline text-sm sm:text-base font-bold truncate"
              >
                QR Ph Checkout
              </Title>
              <Badge
                size="xs"
                color="cyan"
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
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3 gap-2.5">
          <div className="rounded-xl bg-white p-3 border border-slate-200 shadow-sm">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Ph payment code for ${order.orderNumber}`}
                className="h-48 w-48 object-contain"
              />
            ) : (
              <Skeleton height={192} width={192} radius="md" />
            )}
          </div>
          <Group gap={6} justify="center">
            <QrCode size={14} className="text-cyan-600 dark:text-cyan-400" />
            <Text size="xs" c="dimmed" ta="center">
              Scan with any QR Ph-enabled bank or e-wallet app
            </Text>
          </Group>
        </div>

        <PaymentModalOrderCard
          orderNumber={order.orderNumber}
          paymentReference={order.paymentReference}
          totalPrice={order.totalPrice}
          itemCount={order.itemCount}
          accentTextClass="text-cyan-600 dark:text-cyan-400"
          shieldIconClass="text-cyan-500"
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
            color="teal"
            loading={submittingOutcome === "success"}
            disabled={Boolean(
              submittingOutcome && submittingOutcome !== "success"
            )}
            leftSection={<CheckCircle2 size={16} />}
            onClick={() => handleResolveOutcome("success")}
            className="min-h-11 font-semibold text-xs"
          >
            Simulate Payment Successful ({formatCurrency(order.totalPrice)})
          </Button>

          <Button
            fullWidth
            size="sm"
            radius="md"
            color="gray"
            variant="default"
            loading={submittingOutcome === "cancelled"}
            disabled={Boolean(
              submittingOutcome && submittingOutcome !== "cancelled"
            )}
            onClick={() => handleResolveOutcome("cancelled")}
            className="min-h-11"
          >
            Cancel
          </Button>
        </Stack>
      </Stack>
    </Modal>
  );
}
