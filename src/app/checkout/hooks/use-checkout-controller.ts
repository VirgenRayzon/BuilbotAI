"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  useEcommerce,
  type ShippingAddress,
  type ShippingMethodId,
  type MockEcommerceOrder,
} from "@/context/ecommerce-context";
import { useSiteSettings } from "@/context/site-settings-context";
import { useUserProfile } from "@/context/user-profile";
import { useAddressBook } from "@/hooks/use-address-book";
import { formatCurrency } from "@/lib/utils";
import {
  CHECKOUT_PAYMENT_METHODS,
  PAYMENT_METHOD_REGISTRY,
  SUPPORTED_VOUCHERS,
  calculateAuthoritativeOrderTotals,
  cartSupportsCrateProtection,
  isPrebuiltLineItem,
  normalizePrebuiltShippingMethod,
} from "@/lib/payment-methods";
import type { PaymentMethod, PaymentStatus, SavedAddress } from "@/lib/types";
import {
  createCheckoutOrder,
  switchOrderPaymentToCod,
} from "@/app/checkout-actions";
import type { SimulatedGcashModalOrderInfo } from "@/components/ecommerce/simulated-gcash-modal";
import type { QrPhModalOrderInfo } from "@/components/ecommerce/qrph-checkout-modal";
import { useToast } from "@/hooks/use-toast";
import {
  NETCODEX_STORE_LOCATION,
  PH_REGIONS,
  SHIPPING_METHODS,
  mapPaymentStatusLabel,
  type PendingReceiptSnapshot,
} from "../checkout-constants";

function createFallbackShippingAddress(
  profile?: { name?: string | null; email?: string | null } | null,
  authUser?: { displayName?: string | null; email?: string | null } | null
): ShippingAddress {
  if (!authUser) {
    return {
      fullName: "",
      phone: "",
      email: "",
      region: PH_REGIONS[0],
      city: "",
      barangay: "",
      streetAddress: "",
      postalCode: "",
      notes: "",
    };
  }
  return {
    fullName: profile?.name || authUser.displayName || "",
    phone: "",
    email: profile?.email || authUser.email || "",
    region: PH_REGIONS[0],
    city: "",
    barangay: "",
    streetAddress: "",
    postalCode: "",
    notes: "",
  };
}

export function useCheckoutController() {
  const { shouldCorruptImages } = useSiteSettings();
  const { profile, authUser } = useUserProfile();
  const {
    addresses: savedAddresses,
    defaultAddress,
    loading: addressBookLoading,
    addAddress,
  } = useAddressBook();
  const { toast } = useToast();
  const router = useRouter();
  const {
    cart,
    selectedCartItems,
    buyNowItem,
    clearBuyNowItem,
    appliedVoucherCode,
    setAppliedVoucherCode,
    activeReceiptOrder,
    setActiveReceiptOrder,
    placeMockOrder,
    removeFromCart,
  } = useEcommerce();

  const [retryOrder, setRetryOrder] = useState<MockEcommerceOrder | null>(null);
  const [retryVoucherCode, setRetryVoucherCode] = useState<string | null>(null);
  const [shippingMethod, setShippingMethod] =
    useState<ShippingMethodId>("store_pickup");
  const [prebuiltShippingMethod, setPrebuiltShippingMethod] = useState<
    "store_pickup" | "standard_courier"
  >("store_pickup");
  const [includeCrateProtection, setIncludeCrateProtection] = useState(false);
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("qrph_simulated");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [pendingQrPhOrder, setPendingQrPhOrder] =
    useState<QrPhModalOrderInfo | null>(null);
  const [pendingWalletOrder, setPendingWalletOrder] =
    useState<SimulatedGcashModalOrderInfo | null>(null);
  const [pendingReceiptSnapshot, setPendingReceiptSnapshot] =
    useState<PendingReceiptSnapshot | null>(null);
  const operationIdRef = useRef<string | null>(null);

  const [voucherInput, setVoucherInput] = useState("");
  const appliedVoucher = retryOrder ? retryVoucherCode : appliedVoucherCode;
  const setAppliedVoucher = (code: string | null) => {
    if (retryOrder) return;
    setAppliedVoucherCode(code);
  };

  const [address, setAddress] = useState<ShippingAddress>(() =>
    createFallbackShippingAddress(profile, authUser)
  );

  const [selectedAddressId, setSelectedAddressId] = useState<string | "custom">(
    "auto"
  );
  const [saveAddressToBook, setSaveAddressToBook] = useState(false);
  const lastAddressUidRef = useRef<string | undefined>(authUser?.uid);

  useEffect(() => {
    const previousUid = lastAddressUidRef.current;
    const nextUid = authUser?.uid;
    if (previousUid === nextUid) return;

    lastAddressUidRef.current = nextUid;
    operationIdRef.current = null;

    if (previousUid && retryOrder) {
      if (typeof window !== "undefined") {
        sessionStorage.removeItem("buildbot_checkout_retry_order");
      }
      setRetryOrder(null);
      setSelectedAddressId("auto");
      setSaveAddressToBook(false);
      setAddress(createFallbackShippingAddress(profile, authUser));
      return;
    }

    if (!retryOrder) {
      setSelectedAddressId("auto");
      setSaveAddressToBook(false);
      setAddress(createFallbackShippingAddress(profile, authUser));
    }
  }, [authUser, profile, retryOrder]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") !== "retry-payment") {
      return;
    }

    const storedRetryOrder = sessionStorage.getItem(
      "buildbot_checkout_retry_order"
    );
    if (!storedRetryOrder) return;

    try {
      const parsed = JSON.parse(storedRetryOrder) as MockEcommerceOrder;
      if (
        !parsed.id ||
        !Array.isArray(parsed.items) ||
        !parsed.shippingAddress ||
        (parsed.paymentMethod !== "qrph_simulated" &&
          parsed.paymentMethod !== "gcash_simulated" &&
          parsed.paymentMethod !== "maya_simulated" &&
          parsed.paymentMethod !== "paymongo_simulated")
      ) {
        throw new Error("Invalid retry order");
      }

      setRetryOrder(parsed);
      setShippingMethod(parsed.shippingMethod);
      setPrebuiltShippingMethod(
        normalizePrebuiltShippingMethod(
          parsed.prebuiltShippingMethod || parsed.shippingMethod
        ) as "store_pickup" | "standard_courier"
      );
      setIncludeCrateProtection(parsed.includeCrateProtection);
      setPaymentMethod(
        parsed.paymentMethod === "paymongo_simulated"
          ? "qrph_simulated"
          : parsed.paymentMethod
      );
      setAddress(parsed.shippingAddress);
      setSelectedAddressId("custom");
      setSaveAddressToBook(false);
      setVoucherInput(parsed.voucherCode || "");
      setRetryVoucherCode(parsed.voucherCode || null);
    } catch {
      sessionStorage.removeItem("buildbot_checkout_retry_order");
      setCheckoutError(
        "This payment retry could not be restored. Please return to To Pay and try again."
      );
    }
  }, []);

  useEffect(() => {
    if (addressBookLoading) return;
    if (savedAddresses.length > 0 && selectedAddressId === "auto") {
      const target = defaultAddress || savedAddresses[0];
      if (target) {
        setSelectedAddressId(target.id);
        setAddress({
          fullName:
            target.fullName ||
            profile?.name ||
            authUser?.displayName ||
            authUser?.email?.split("@")[0] ||
            "",
          phone: target.phone || "",
          email: target.email || profile?.email || authUser?.email || "",
          region: target.region || PH_REGIONS[0],
          city: target.city || "",
          barangay: target.barangay || "",
          streetAddress: target.streetAddress || "",
          postalCode: target.postalCode || "",
          notes: target.notes || "",
        });
      }
    }
  }, [
    addressBookLoading,
    savedAddresses,
    defaultAddress,
    selectedAddressId,
    profile,
    authUser,
  ]);

  const handleSelectSavedAddress = (saved: SavedAddress) => {
    setSelectedAddressId(saved.id);
    setAddress({
      fullName: saved.fullName,
      phone: saved.phone,
      email: saved.email || profile?.email || authUser?.email || "",
      region: saved.region,
      city: saved.city,
      barangay: saved.barangay,
      streetAddress: saved.streetAddress,
      postalCode: saved.postalCode,
      notes: saved.notes || "",
    });
    setSaveAddressToBook(false);
  };

  const handleSelectCustomAddress = () => {
    setSelectedAddressId("custom");
    setSaveAddressToBook(true);
    setAddress(createFallbackShippingAddress(profile, authUser));
  };

  const handleCancelCustomAddress = () => {
    const defaultOrFirst = defaultAddress || savedAddresses[0];
    if (defaultOrFirst) handleSelectSavedAddress(defaultOrFirst);
  };

  const checkoutSourceItems = useMemo(
    () => (buyNowItem ? [buyNowItem] : selectedCartItems),
    [buyNowItem, selectedCartItems]
  );

  const displayItems = useMemo(
    () => (retryOrder ? retryOrder.items : checkoutSourceItems),
    [retryOrder, checkoutSourceItems]
  );

  const nonPrebuiltItems = useMemo(
    () => displayItems.filter((item) => !isPrebuiltLineItem(item)),
    [displayItems]
  );

  const prebuiltItems = useMemo(
    () => displayItems.filter((item) => isPrebuiltLineItem(item)),
    [displayItems]
  );

  const hasPartsPackage = nonPrebuiltItems.length > 0;
  const hasPrebuiltPackage = prebuiltItems.length > 0;
  const isSplitPackages = hasPartsPackage && hasPrebuiltPackage;

  const effectivePrimaryShipping: ShippingMethodId = hasPartsPackage
    ? shippingMethod
    : prebuiltShippingMethod;

  const effectivePrebuiltShipping: "store_pickup" | "standard_courier" | undefined =
    isSplitPackages ? prebuiltShippingMethod : undefined;

  const requiresDeliveryAddress =
    (hasPartsPackage && shippingMethod !== "store_pickup") ||
    (hasPrebuiltPackage && prebuiltShippingMethod !== "store_pickup");

  const selectedShippingObj = useMemo(
    () =>
      SHIPPING_METHODS.find((m) => m.id === effectivePrimaryShipping) ||
      SHIPPING_METHODS[0],
    [effectivePrimaryShipping]
  );

  const handleSelectPrebuiltShippingMethod = (method: ShippingMethodId) => {
    setPrebuiltShippingMethod(
      method === "standard_courier" ? "standard_courier" : "store_pickup"
    );
  };

  const hasBuildForCrateProtection = useMemo(
    () =>
      cartSupportsCrateProtection(
        displayItems.map((item) => ({
          price: item.price,
          quantity: item.quantity,
          kind: item.kind,
        }))
      ),
    [displayItems]
  );

  const crateProtectionAvailable = useMemo(() => {
    const customBuildUsesCourier =
      nonPrebuiltItems.some((item) => item.kind === "custom-build") &&
      shippingMethod !== "store_pickup";
    const prebuiltUsesCourier =
      hasPrebuiltPackage && prebuiltShippingMethod !== "store_pickup";
    return customBuildUsesCourier || prebuiltUsesCourier;
  }, [nonPrebuiltItems, shippingMethod, hasPrebuiltPackage, prebuiltShippingMethod]);

  useEffect(() => {
    if (!hasBuildForCrateProtection) {
      setIncludeCrateProtection(false);
    }
  }, [hasBuildForCrateProtection]);

  const pricing = useMemo(() => {
    if (retryOrder) {
      return {
        subtotal: retryOrder.subtotal,
        shippingFee: retryOrder.shippingFee,
        package1ShippingFee: retryOrder.shippingFee,
        package2ShippingFee: 0,
        protectionFee: retryOrder.protectionFee,
        discountAmount: retryOrder.discountAmount,
        appliedVoucherCode: retryOrder.voucherCode || null,
        vatIncludedAmount: retryOrder.vatAmount,
        totalPrice: retryOrder.total,
      };
    }

    return calculateAuthoritativeOrderTotals({
      items: checkoutSourceItems.map((i) => ({
        price: i.price,
        quantity: i.quantity,
        kind: i.kind,
      })),
      shippingMethod: effectivePrimaryShipping,
      prebuiltShippingMethod: effectivePrebuiltShipping,
      includeCrateProtection: crateProtectionAvailable && includeCrateProtection,
      voucherCode: appliedVoucher,
    });
  }, [
    retryOrder,
    checkoutSourceItems,
    effectivePrimaryShipping,
    effectivePrebuiltShipping,
    crateProtectionAvailable,
    includeCrateProtection,
    appliedVoucher,
  ]);

  const totalItemCount = useMemo(
    () => displayItems.reduce((sum, item) => sum + item.quantity, 0),
    [displayItems]
  );

  const handleApplyVoucher = () => {
    if (retryOrder) return;
    const code = voucherInput.trim().toUpperCase();
    if (!code) return;
    const matched = SUPPORTED_VOUCHERS[code];
    if (!matched) {
      toast({
        title: "Invalid Voucher Code",
        description:
          "Try BUILDBOT1000 (min ₱20,000) or STUDENT500 (min ₱10,000).",
        variant: "destructive",
      });
      return;
    }
    if (pricing.subtotal < matched.minSubtotal) {
      toast({
        title: "Minimum Spend Not Met",
        description: `Voucher ${code} requires a minimum subtotal of ${formatCurrency(matched.minSubtotal)}.`,
        variant: "destructive",
      });
      return;
    }
    setAppliedVoucher(matched.code);
    setVoucherInput("");
    toast({
      title: "Voucher Applied",
      description: `${matched.code}: ${matched.label}`,
    });
  };

  const resolvedOrderAddress: ShippingAddress = useMemo(() => {
    if (!requiresDeliveryAddress) {
      return {
        fullName: address.fullName,
        phone: address.phone,
        email: address.email,
        streetAddress: NETCODEX_STORE_LOCATION.streetAddress,
        barangay: NETCODEX_STORE_LOCATION.barangay,
        city: NETCODEX_STORE_LOCATION.city,
        region: NETCODEX_STORE_LOCATION.region,
        postalCode: NETCODEX_STORE_LOCATION.postalCode,
        notes: `In-Store Pickup at ${NETCODEX_STORE_LOCATION.storeName} (${NETCODEX_STORE_LOCATION.hours})`,
      };
    }
    return address;
  }, [requiresDeliveryAddress, address]);

  const handleSelectPaymentMethod = (methodId: PaymentMethod) => {
    setPaymentMethod(methodId);
    operationIdRef.current = null;
  };

  const dispatchPaymentModal = (
    method: PaymentMethod,
    orderInfo: {
      orderId: string;
      orderNumber: string;
      totalPrice: number;
      paymentReference?: string | null;
      itemCount: number;
    }
  ) => {
    if (method === "qrph_simulated") {
      setPendingQrPhOrder(orderInfo);
      return;
    }
    setPendingWalletOrder({
      ...orderInfo,
      paymentMethod:
        method === "maya_simulated" ? "maya_simulated" : "gcash_simulated",
    });
  };

  const handleConfirmOrder = async () => {
    if (displayItems.length === 0 || isSubmitting) return;
    setCheckoutError(null);

    if (!authUser) {
      toast({
        title: "Sign In Required",
        description:
          "Please sign in with your customer account to place an order.",
        variant: "destructive",
      });
      router.push("/signin?returnTo=/checkout");
      return;
    }

    setIsSubmitting(true);
    try {
      if (retryOrder) {
        const activeRetryMethod: PaymentMethod =
          paymentMethod === "qrph_simulated" ||
          paymentMethod === "maya_simulated" ||
          paymentMethod === "gcash_simulated"
            ? paymentMethod
            : "qrph_simulated";

        const retrySnapshot: PendingReceiptSnapshot = {
          items: [...retryOrder.items],
          shippingMethod: retryOrder.shippingMethod,
          courierName: retryOrder.courierName,
          estimatedDelivery: retryOrder.estimatedDelivery,
          shippingAddress: retryOrder.shippingAddress,
          includeCrateProtection: retryOrder.includeCrateProtection,
          voucherCode: retryOrder.voucherCode,
          subtotal: retryOrder.subtotal,
          shippingFee: retryOrder.shippingFee,
          protectionFee: retryOrder.protectionFee,
          discountAmount: retryOrder.discountAmount,
          vatAmount: retryOrder.vatAmount,
          total: retryOrder.total,
        };

        setPendingReceiptSnapshot(retrySnapshot);
        dispatchPaymentModal(activeRetryMethod, {
          orderId: retryOrder.firestoreOrderId || retryOrder.id,
          orderNumber: retryOrder.orderNumber,
          totalPrice: retryOrder.total,
          paymentReference: retryOrder.paymentReference,
          itemCount: retryOrder.items.reduce(
            (sum, item) => sum + item.quantity,
            0
          ),
        });
        return;
      }

      const idToken = await authUser.getIdToken();
      operationIdRef.current ??= crypto.randomUUID();

      const cartSnapshot = [...checkoutSourceItems];
      const checkoutSource: "cart" | "buy_now" = buyNowItem ? "buy_now" : "cart";
      const result = await createCheckoutOrder({
        idToken,
        operationId: operationIdRef.current,
        cartItems: cartSnapshot.map((item) => ({
          id: item.id,
          productId: item.productId,
          kind: item.kind,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          category: item.category,
          imageUrl: item.imageUrl,
          tier: item.tier,
          components: item.components,
        })),
        paymentMethod,
        shippingMethod: effectivePrimaryShipping,
        prebuiltShippingMethod: effectivePrebuiltShipping,
        shippingAddress: resolvedOrderAddress,
        includeCrateProtection:
          crateProtectionAvailable && includeCrateProtection,
        voucherCode: appliedVoucher,
      });

      if (!result.success || !result.orderId) {
        operationIdRef.current = null;
        setCheckoutError(
          result.error ||
            "Could not complete checkout. Please check item stock."
        );
        toast({
          title: "Checkout Error",
          description: result.error || "Unable to place order.",
          variant: "destructive",
        });
        return;
      }

      if (saveAddressToBook && requiresDeliveryAddress) {
        addAddress({
          label: "Home",
          fullName: address.fullName,
          phone: address.phone,
          email: address.email,
          region: address.region,
          city: address.city,
          barangay: address.barangay,
          streetAddress: address.streetAddress,
          postalCode: address.postalCode,
          notes: address.notes,
          isDefault: savedAddresses.length === 0,
        }).catch((err) => {
          console.warn("Could not save address to book during checkout:", err);
        });
      }

      const snapshotData: PendingReceiptSnapshot = {
        items: cartSnapshot,
        checkoutSource,
        shippingMethod: effectivePrimaryShipping,
        prebuiltShippingMethod: effectivePrebuiltShipping,
        courierName: selectedShippingObj.courier,
        estimatedDelivery: selectedShippingObj.eta,
        shippingAddress: resolvedOrderAddress,
        includeCrateProtection: (result.protectionFee ?? 0) > 0,
        voucherCode: appliedVoucher || undefined,
        subtotal: result.subtotal ?? pricing.subtotal,
        shippingFee: result.shippingFee ?? pricing.shippingFee,
        protectionFee: result.protectionFee ?? pricing.protectionFee,
        discountAmount: result.discountAmount ?? pricing.discountAmount,
        vatAmount: result.vatIncludedAmount ?? pricing.vatIncludedAmount,
        total: result.totalPrice ?? pricing.totalPrice,
      };

      operationIdRef.current = null;
      setPendingReceiptSnapshot(snapshotData);
      dispatchPaymentModal(paymentMethod, {
        orderId: result.orderId,
        orderNumber: result.orderNumber || result.orderId.slice(0, 8),
        totalPrice: snapshotData.total,
        paymentReference: result.paymentReference,
        itemCount: cartSnapshot.reduce((s, i) => s + i.quantity, 0),
      });
    } catch (err: unknown) {
      operationIdRef.current = null;
      const msg =
        err instanceof Error ? err.message : "An unexpected error occurred.";
      setCheckoutError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resolveModalOrderOutcome = (
    method: "qrph_simulated" | "gcash_simulated" | "maya_simulated",
    outcomeResult: {
      outcome: "success" | "failed" | "cancelled";
      paymentStatus: PaymentStatus;
      paymentReference: string | null;
    }
  ) => {
    const activePending =
      method === "qrph_simulated" ? pendingQrPhOrder : pendingWalletOrder;
    if (!activePending) return;

    const paymentLabel = PAYMENT_METHOD_REGISTRY[method].shortLabel;
    const statusLabel = mapPaymentStatusLabel(
      outcomeResult.paymentStatus,
      method
    );

    if (pendingReceiptSnapshot) {
      placeMockOrder({
        id: activePending.orderId,
        firestoreOrderId: activePending.orderId,
        orderNumber: activePending.orderNumber,
        paymentReference:
          outcomeResult.paymentReference ||
          activePending.paymentReference ||
          undefined,
        ...pendingReceiptSnapshot,
        paymentMethod: method,
        paymentLabel,
        paymentStatus: statusLabel,
        fulfillmentStage: "order_placed",
      });
      setPendingReceiptSnapshot(null);
    } else if (activeReceiptOrder) {
      setActiveReceiptOrder({
        ...activeReceiptOrder,
        paymentMethod: method,
        paymentLabel,
        paymentStatus: statusLabel,
        paymentReference:
          outcomeResult.paymentReference || activeReceiptOrder.paymentReference,
        fulfillmentStage: "order_placed",
      });
    }

    if (method === "qrph_simulated") {
      setPendingQrPhOrder(null);
    } else {
      setPendingWalletOrder(null);
    }
    sessionStorage.removeItem("buildbot_checkout_retry_order");
    setRetryOrder(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleRetryActiveReceiptPayment = () => {
    if (!activeReceiptOrder) return;
    const orderInfo = {
      orderId: activeReceiptOrder.firestoreOrderId || activeReceiptOrder.id,
      orderNumber: activeReceiptOrder.orderNumber,
      totalPrice: activeReceiptOrder.total,
      paymentReference: activeReceiptOrder.paymentReference,
      itemCount: activeReceiptOrder.items.reduce((s, i) => s + i.quantity, 0),
    };
    const method: PaymentMethod =
      activeReceiptOrder.paymentMethod === "gcash_simulated" ||
      activeReceiptOrder.paymentMethod === "maya_simulated" ||
      activeReceiptOrder.paymentMethod === "qrph_simulated"
        ? activeReceiptOrder.paymentMethod
        : "qrph_simulated";
    dispatchPaymentModal(method, orderInfo);
  };

  const handleSwitchActiveReceiptToCod = async () => {
    if (!activeReceiptOrder || !authUser) return;
    setIsSubmitting(true);
    try {
      const idToken = await authUser.getIdToken();
      const res = await switchOrderPaymentToCod(
        activeReceiptOrder.firestoreOrderId || activeReceiptOrder.id,
        idToken
      );
      if (res.success) {
        setActiveReceiptOrder({
          ...activeReceiptOrder,
          paymentMethod: "cod",
          paymentLabel: "Cash on Delivery (COD)",
          paymentStatus: "Unpaid (Pay on Delivery)",
          fulfillmentStage: "order_placed",
        });
        toast({
          title: "Switched to Cash on Delivery",
          description:
            "Your reservation remains active. Pay upon nationwide courier arrival.",
        });
      } else {
        toast({
          title: "Could Not Switch Payment",
          description: res.error || "Unable to update payment method.",
          variant: "destructive",
        });
      }
    } catch (err: unknown) {
      toast({
        title: "Error",
        description:
          err instanceof Error
            ? err.message
            : "Failed to switch payment method.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveCheckoutItem = (id: string) => {
    if (buyNowItem && buyNowItem.id === id) {
      clearBuyNowItem();
      return;
    }
    removeFromCart(id);
  };

  return {
    router,
    authUser,
    shouldCorruptImages,
    cart,
    displayItems,
    nonPrebuiltItems,
    prebuiltItems,
    hasPartsPackage,
    hasPrebuiltPackage,
    isSplitPackages,
    requiresDeliveryAddress,
    isRetryMode: Boolean(retryOrder),
    removeFromCart: handleRemoveCheckoutItem,
    totalItemCount,
    activeReceiptOrder,
    setActiveReceiptOrder,
    shippingMethod,
    setShippingMethod,
    prebuiltShippingMethod,
    handleSelectPrebuiltShippingMethod,
    includeCrateProtection,
    setIncludeCrateProtection,
    hasBuildForCrateProtection,
    crateProtectionAvailable,
    paymentMethod,
    handleSelectPaymentMethod,
    enabledPaymentMethods: CHECKOUT_PAYMENT_METHODS,
    isSubmitting,
    checkoutError,
    pendingQrPhOrder,
    setPendingQrPhOrder,
    pendingWalletOrder,
    setPendingWalletOrder,
    voucherInput,
    setVoucherInput,
    appliedVoucher,
    setAppliedVoucher,
    handleApplyVoucher,
    address,
    setAddress,
    savedAddresses,
    selectedAddressId,
    saveAddressToBook,
    setSaveAddressToBook,
    handleSelectSavedAddress,
    handleSelectCustomAddress,
    handleCancelCustomAddress,
    pricing,
    handleConfirmOrder,
    resolveModalOrderOutcome,
    handleRetryActiveReceiptPayment,
    handleSwitchActiveReceiptToCod,
  };
}
