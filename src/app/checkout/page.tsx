"use client";

import React from "react";
import {
  Alert,
  Divider,
  Group,
  Paper,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { AlertTriangle, Receipt, ShieldCheck } from "lucide-react";
import { SimulatedGcashModal } from "@/components/ecommerce/simulated-gcash-modal";
import { QrPhCheckoutModal } from "@/components/ecommerce/qrph-checkout-modal";
import { useCheckoutController } from "./hooks/use-checkout-controller";
import { CheckoutAddressSection } from "./components/checkout-address-section";
import { CheckoutEmptyState } from "./components/checkout-empty-state";
import { CheckoutPackageCard } from "./components/checkout-package-card";
import { CheckoutPaymentSection } from "./components/checkout-payment-section";
import { CheckoutOrderSummary } from "./components/checkout-order-summary";
import { CheckoutOrderConfirmation } from "./components/checkout-order-confirmation";

export default function CheckoutPage() {
  const c = useCheckoutController();

  const addressSection = (
    <CheckoutAddressSection
      isStorePickup={!c.requiresDeliveryAddress}
      address={c.address}
      onChangeAddress={c.setAddress}
      savedAddresses={c.savedAddresses}
      selectedAddressId={c.selectedAddressId}
      onSelectSavedAddress={c.handleSelectSavedAddress}
      onSelectCustomAddress={c.handleSelectCustomAddress}
      onCancelCustomAddress={c.handleCancelCustomAddress}
      saveAddressToBook={c.saveAddressToBook}
      onToggleSaveAddressToBook={c.setSaveAddressToBook}
    />
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#07090e] text-slate-900 dark:text-slate-100 transition-colors pb-16 overflow-x-hidden">
      <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 pt-6">
        <div className="flex items-center justify-between pb-5 border-b border-slate-200 dark:border-white/10 mb-6">
          <Group gap="sm" align="center">
              <ThemeIcon size="lg" radius="md" color="cyan" variant="light">
                {c.activeReceiptOrder ? (
                  <Receipt size={20} />
                ) : (
                  <ShieldCheck size={20} />
                )}
              </ThemeIcon>
              <div>
                <Title
                  order={1}
                  className="font-headline text-xl sm:text-2xl font-bold tracking-tight"
                >
                  {c.activeReceiptOrder ? "Order Confirmation" : "Checkout"}
                </Title>
                {c.activeReceiptOrder && (
                  <Text size="xs" c="dimmed">
                    Order #{c.activeReceiptOrder.orderNumber}
                  </Text>
                )}
              </div>
            </Group>
        </div>

        {c.activeReceiptOrder ? (
          <CheckoutOrderConfirmation
            order={c.activeReceiptOrder}
            isAuthenticated={Boolean(c.authUser)}
            shouldCorruptImages={c.shouldCorruptImages}
            isSubmitting={c.isSubmitting}
            onRetryPayment={c.handleRetryActiveReceiptPayment}
            onSwitchToCod={c.handleSwitchActiveReceiptToCod}
            onContinueShopping={() => {
              c.setActiveReceiptOrder(null);
              c.router.push("/pre-builts");
            }}
            onViewOrderHistory={() => {
              c.setActiveReceiptOrder(null);
              c.router.push("/profile?tab=orders");
            }}
          />
        ) : c.displayItems.length === 0 ? (
          <CheckoutEmptyState cartCount={c.cart.length} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 flex flex-col gap-5">
              {c.checkoutError && (
                <Alert
                  color="red"
                  variant="light"
                  radius="md"
                  icon={<AlertTriangle size={18} />}
                  title="Checkout Issue"
                >
                  <Text size="xs">{c.checkoutError}</Text>
                </Alert>
              )}

              {c.isSplitPackages ? (
                <>
                  <Paper
                    withBorder
                    radius="lg"
                    p={{ base: "md", sm: "lg" }}
                    className="bg-white/85 dark:bg-[#111722] border-slate-200 dark:border-white/10 shadow-sm"
                  >
                    {addressSection}
                  </Paper>

                  <CheckoutPackageCard
                    packageNumber={1}
                    totalPackages={2}
                    packageLabel="Parts & Components"
                    shippingMethod={c.shippingMethod}
                    onSelectShippingMethod={c.setShippingMethod}
                    allowSameDay
                    hasBuildForCrateProtection={c.nonPrebuiltItems.some(
                      (item) => item.kind === "custom-build"
                    )}
                    includeCrateProtection={c.includeCrateProtection}
                    onToggleCrateProtection={c.setIncludeCrateProtection}
                    items={c.nonPrebuiltItems}
                    shouldCorruptImages={c.shouldCorruptImages}
                    isRetryMode={c.isRetryMode}
                    onRemoveItem={c.removeFromCart}
                  />

                  <CheckoutPackageCard
                    packageNumber={2}
                    totalPackages={2}
                    packageLabel="Prebuilt Systems"
                    shippingMethod={c.prebuiltShippingMethod}
                    onSelectShippingMethod={c.handleSelectPrebuiltShippingMethod}
                    allowSameDay={false}
                    hasBuildForCrateProtection
                    includeCrateProtection={c.includeCrateProtection}
                    onToggleCrateProtection={c.setIncludeCrateProtection}
                    items={c.prebuiltItems}
                    shouldCorruptImages={c.shouldCorruptImages}
                    isRetryMode={c.isRetryMode}
                    onRemoveItem={c.removeFromCart}
                  />
                </>
              ) : (
                <CheckoutPackageCard
                  packageNumber={1}
                  totalPackages={1}
                  packageLabel={
                    c.hasPrebuiltPackage ? "Prebuilt Systems" : undefined
                  }
                  shippingMethod={
                    c.hasPrebuiltPackage
                      ? c.prebuiltShippingMethod
                      : c.shippingMethod
                  }
                  onSelectShippingMethod={
                    c.hasPrebuiltPackage
                      ? c.handleSelectPrebuiltShippingMethod
                      : c.setShippingMethod
                  }
                  allowSameDay={!c.hasPrebuiltPackage}
                  hasBuildForCrateProtection={c.hasBuildForCrateProtection}
                  includeCrateProtection={c.includeCrateProtection}
                  onToggleCrateProtection={c.setIncludeCrateProtection}
                  items={c.displayItems}
                  shouldCorruptImages={c.shouldCorruptImages}
                  isRetryMode={c.isRetryMode}
                  onRemoveItem={c.removeFromCart}
                >
                  {addressSection}
                </CheckoutPackageCard>
              )}
            </div>

            <div className="lg:col-span-5 lg:sticky lg:top-24">
              <Paper
                withBorder
                radius="lg"
                p={{ base: "md", sm: "lg" }}
                className="bg-white/85 dark:bg-[#111722] border-slate-200 dark:border-white/10 shadow-sm"
              >
                <Stack gap="md">
                  <CheckoutPaymentSection
                    paymentMethods={c.enabledPaymentMethods}
                    selectedPaymentMethod={c.paymentMethod}
                    onSelectPaymentMethod={c.handleSelectPaymentMethod}
                  />

                  <Divider className="border-slate-200 dark:border-white/10" />

                  <CheckoutOrderSummary
                    totalItemCount={c.totalItemCount}
                    isSplitPackages={c.isSplitPackages}
                    voucherInput={c.voucherInput}
                    onChangeVoucherInput={c.setVoucherInput}
                    appliedVoucher={c.appliedVoucher}
                    onApplyVoucher={c.handleApplyVoucher}
                    onRemoveVoucher={() => c.setAppliedVoucher(null)}
                    pricing={c.pricing}
                    paymentMethod={c.paymentMethod}
                    isSubmitting={c.isSubmitting}
                    onConfirmOrder={c.handleConfirmOrder}
                  />
                </Stack>
              </Paper>
            </div>
          </div>
        )}
      </main>

      <QrPhCheckoutModal
        opened={Boolean(c.pendingQrPhOrder)}
        onClose={() => c.setPendingQrPhOrder(null)}
        order={c.pendingQrPhOrder}
        onOutcomeResolved={(res) =>
          c.resolveModalOrderOutcome("qrph_simulated", res)
        }
      />

      <SimulatedGcashModal
        opened={Boolean(c.pendingWalletOrder)}
        onClose={() => c.setPendingWalletOrder(null)}
        order={c.pendingWalletOrder}
        paymentMethod={c.pendingWalletOrder?.paymentMethod}
        onOutcomeResolved={(res) =>
          c.resolveModalOrderOutcome(
            c.pendingWalletOrder?.paymentMethod || "gcash_simulated",
            res
          )
        }
      />
    </div>
  );
}
