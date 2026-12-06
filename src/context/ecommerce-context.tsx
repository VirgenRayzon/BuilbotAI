"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getNextFulfillmentStage,
  type FulfillmentStage,
} from "@/lib/order-fulfillment";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { useFirestore, useUser } from "@/firebase";
import { inventoryItemPath, inventoryItemsPath } from "@/lib/inventory-paths";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import {
  clampCartQuantity,
  isCartItemInStock,
  mergeGuestAndUserCartState,
  reconcileSelectedIds,
  removeOrderedItemsFromCart,
} from "@/lib/cart-state";

export type EcommerceItemKind = "custom-build" | "prebuilt" | "part";

const CATEGORY_PLACEHOLDER_MAP: Record<string, string> = {
  cpu: "/placeholders/components/cpu.jpg",
  gpu: "/placeholders/components/gpu.jpg",
  motherboard: "/placeholders/components/motherboard.jpg",
  ram: "/placeholders/components/ram.jpg",
  storage: "/placeholders/components/storage.jpg",
  psu: "/placeholders/components/psu.jpg",
  case: "/placeholders/components/case.jpg",
  cooler: "/placeholders/components/cooler.jpg",
};

export function getEcommerceFallbackImage(
  category?: string,
  kind?: EcommerceItemKind
): string {
  if (category) {
    const cleanCat = category.replace(/\s*#\d+$/, "").trim().toLowerCase();
    if (CATEGORY_PLACEHOLDER_MAP[cleanCat]) {
      return CATEGORY_PLACEHOLDER_MAP[cleanCat];
    }
  }
  if (kind === "custom-build" || kind === "prebuilt") {
    return "/hero-pc.png";
  }
  return "/placeholders/components/cpu.jpg";
}

export function isInvalidPlaceholderUrl(url?: string): boolean {
  if (!url) return true;
  return (
    url === "/placeholder-part.png" ||
    url === "/placeholder-system.png" ||
    url.trim() === ""
  );
}

export interface EcommerceSubComponent {
  id?: string;
  productId?: string;
  category: string;
  name: string;
  price: number;
  imageUrl?: string;
}

export interface EcommerceCartItem {
  id: string;
  productId?: string;
  kind: EcommerceItemKind;
  name: string;
  price: number;
  originalPrice?: number;
  stock?: number;
  quantity: number;
  imageUrl?: string;
  category?: string;
  brand?: string;
  sku?: string;
  tier?: string;
  components?: EcommerceSubComponent[];
  includeAssembly?: boolean;
}

export type ShippingMethodId = "standard_courier" | "sameday_express" | "store_pickup";
export type PaymentMethodId =
  | "cod"
  | "qrph_simulated"
  | "gcash_simulated"
  | "maya_simulated"
  | "paymongo_simulated"
  | "card_simulated"
  | "gcash"
  | "maya"
  | "qrph"
  | "card"
  | "bank_transfer";
export type { FulfillmentStage } from "@/lib/order-fulfillment";

export interface ShippingAddress {
  fullName: string;
  phone: string;
  email: string;
  region: string;
  city: string;
  barangay: string;
  streetAddress: string;
  postalCode: string;
  notes?: string;
}

export interface MockEcommerceOrder {
  id: string;
  firestoreOrderId?: string;
  orderNumber: string;
  createdAt: string;
  items: EcommerceCartItem[];
  shippingMethod: ShippingMethodId;
  prebuiltShippingMethod?: ShippingMethodId;
  courierName: string;
  trackingNumber: string;
  estimatedDelivery: string;
  shippingAddress: ShippingAddress;
  paymentMethod: PaymentMethodId;
  paymentLabel: string;
  paymentReference: string;
  paymentStatus:
    | "Paid (Verified)"
    | "Paid (QR Ph)"
    | "Paid (GCash)"
    | "Paid (Maya)"
    | "Paid (PayMongo)"
    | "Payment Pending"
    | "Payment Failed"
    | "Payment Cancelled"
    | "Unpaid (Pay on Delivery)"
    | "Pending COD"
    | "Awaiting Bank Transfer";
  installmentPlan?: string;
  fulfillmentStage: FulfillmentStage;
  includeCrateProtection: boolean;
  voucherCode?: string;
  subtotal: number;
  shippingFee: number;
  protectionFee: number;
  discountAmount: number;
  vatAmount: number;
  total: number;
}

interface EcommerceContextType {
  cart: EcommerceCartItem[];
  cartCount: number;
  subtotal: number;
  selectedCartItemIds: string[];
  selectedCartItems: EcommerceCartItem[];
  selectedCartCount: number;
  selectedSubtotal: number;
  isAllSelected: boolean;
  isPartiallySelected: boolean;
  appliedVoucherCode: string | null;
  setAppliedVoucherCode: (code: string | null) => void;
  buyNowItem: EcommerceCartItem | null;
  clearBuyNowItem: () => void;
  toggleCartItemSelection: (id: string) => void;
  selectAllCartItems: (selected: boolean) => void;
  removeSelectedFromCart: () => void;
  isCheckoutOpen: boolean;
  setIsCheckoutOpen: (open: boolean) => void;
  activeReceiptOrder: MockEcommerceOrder | null;
  setActiveReceiptOrder: (order: MockEcommerceOrder | null) => void;
  orders: MockEcommerceOrder[];
  addToCart: (item: Omit<EcommerceCartItem, "quantity"> & { quantity?: number }) => void;
  buyNow: (item: Omit<EcommerceCartItem, "quantity"> & { quantity?: number }) => void;
  removeFromCart: (id: string) => void;
  updateQuantity: (id: string, quantity: number) => void;
  toggleAssemblyOption: (id: string) => void;
  clearCart: () => void;
  placeMockOrder: (
    payload: Omit<MockEcommerceOrder, "id" | "orderNumber" | "createdAt" | "trackingNumber" | "paymentReference"> & {
      id?: string;
      firestoreOrderId?: string;
      orderNumber?: string;
      createdAt?: string;
      trackingNumber?: string;
      paymentReference?: string;
      checkoutSource?: "cart" | "buy_now";
    }
  ) => MockEcommerceOrder;
  advanceOrderStage: (orderId: string) => void;
  resetDemoOrders: () => void;
}

const CART_STORAGE_KEY = "buildbot_ecommerce_cart_v1";
const CART_SELECTION_STORAGE_KEY = "buildbot_ecommerce_cart_selection_v1";
const VOUCHER_STORAGE_KEY = "buildbot_ecommerce_voucher_v1";
const BUY_NOW_STORAGE_KEY = "buildbot_ecommerce_buy_now_v1";
const ORDERS_STORAGE_KEY = "buildbot_ecommerce_orders_v2";

type EcommerceStorageScope = "guest" | `user:${string}`;

function getCartStorageKey(scope: EcommerceStorageScope): string {
  return `${CART_STORAGE_KEY}:${scope}`;
}

function getCartSelectionStorageKey(scope: EcommerceStorageScope): string {
  return `${CART_SELECTION_STORAGE_KEY}:${scope}`;
}

function getVoucherStorageKey(scope: EcommerceStorageScope): string {
  return `${VOUCHER_STORAGE_KEY}:${scope}`;
}

function getBuyNowStorageKey(scope: EcommerceStorageScope): string {
  return `${BUY_NOW_STORAGE_KEY}:${scope}`;
}

function getOrdersStorageKey(scope: EcommerceStorageScope): string {
  return `${ORDERS_STORAGE_KEY}:${scope}`;
}

function sanitizeStoredOrders(parsedOrders: MockEcommerceOrder[]): MockEcommerceOrder[] {
  return parsedOrders.map((o) => ({
    ...o,
    courierName: o.courierName
      ? o.courierName
          .replace(/[\u7ab6\uff62\u30fb\u9244]+/g, " — ")
          .replace(/Center\s*\?\s*Cubao/g, "Center — Cubao")
      : o.courierName,
    estimatedDelivery: o.estimatedDelivery
      ? o.estimatedDelivery
          .replace(/[\u7ab6\uff62\u30fb\u9244]+/g, "–")
          .replace(/Ready in 2\?4 Hours/g, "Ready in 2–4 Hours")
          .replace(/3\?5 Business Days/g, "3–5 Business Days")
      : o.estimatedDelivery,
    paymentLabel: o.paymentLabel
      ? o.paymentLabel.replace(/\s*\(Simulated[^)]*\)/gi, "")
      : o.paymentLabel,
  }));
}

const DEFAULT_DEMO_ORDERS: MockEcommerceOrder[] = [
  {
    id: "demo-order-1",
    orderNumber: "NCX-EC-904821",
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(),
    items: [
      {
        id: "demo-rig-apex",
        kind: "custom-build",
        name: "Custom Netcodex Rig — RTX 4070 Super / Ryzen 7 7800X3D",
        price: 94500,
        quantity: 1,
        tier: "High-End",
        imageUrl: "/hero-pc.png",
        includeAssembly: true,
        components: [
          { category: "CPU", name: "AMD Ryzen 7 7800X3D", price: 24950, imageUrl: "/placeholders/components/cpu.jpg" },
          { category: "GPU", name: "NVIDIA GeForce RTX 4070 Super 12GB", price: 38500, imageUrl: "/placeholders/components/gpu.jpg" },
          { category: "Motherboard", name: "MSI MAG B650 Tomahawk WiFi", price: 11800, imageUrl: "/placeholders/components/motherboard.jpg" },
          { category: "RAM", name: "G.Skill Trident Z5 Neo 32GB DDR5-6000", price: 7450, imageUrl: "/placeholders/components/ram.jpg" },
          { category: "Storage", name: "Samsung 990 PRO 1TB NVMe Gen4", price: 5400, imageUrl: "/placeholders/components/storage.jpg" },
          { category: "PSU", name: "Corsair RM750e 750W 80+ Gold ATX 3.0", price: 6400, imageUrl: "/placeholders/components/psu.jpg" },
        ],
      },
    ],
    shippingMethod: "store_pickup",
    courierName: "Netcodex Computer Center — Cubao, Quezon City",
    trackingNumber: "PICKUP-NCX-8841209",
    estimatedDelivery: "Mon–Sun, 10:00 AM – 7:00 PM",
    shippingAddress: {
      fullName: "Alex Rivera",
      phone: "+63 917 555 0194",
      email: "alex.rivera@netcodex.ph",
      region: "Metro Manila (NCR)",
      city: "Quezon City",
      barangay: "Socorro, Cubao",
      streetAddress: "35G Liberty Avenue, corner 9th Ave",
      postalCode: "1109",
      notes: "In-Store Pickup at Netcodex Computer Center (Monday – Sunday, 10:00 AM – 7:00 PM)",
    },
    paymentMethod: "gcash_simulated",
    paymentLabel: "GCash",
    paymentReference: "GCASH-20261101-774920",
    paymentStatus: "Paid (GCash)",
    fulfillmentStage: "assembling_testing",
    includeCrateProtection: false,
    voucherCode: "BUILDBOT1000",
    subtotal: 94500,
    shippingFee: 0,
    protectionFee: 0,
    discountAmount: 1000,
    vatAmount: 10017.86,
    total: 93500,
  },
];

const EcommerceContext = createContext<EcommerceContextType | undefined>(undefined);

export function EcommerceProvider({ children }: { children: React.ReactNode }) {
  const { toast } = useToast();
  const router = useRouter();
  const firestore = useFirestore();
  const user = useUser();
  const storageScope = useMemo<EcommerceStorageScope | null>(() => {
    if (user === undefined) return null;
    return user?.uid ? (`user:${user.uid}` as const) : "guest";
  }, [user]);
  const [cart, setCart] = useState<EcommerceCartItem[]>([]);
  const [selectedCartItemIds, setSelectedCartItemIds] = useState<string[]>([]);
  const [appliedVoucherCode, setAppliedVoucherCodeState] = useState<string | null>(null);
  const [buyNowItem, setBuyNowItemState] = useState<EcommerceCartItem | null>(null);
  const [orders, setOrders] = useState<MockEcommerceOrder[]>(DEFAULT_DEMO_ORDERS);
  const [isCheckoutOpen, setIsCheckoutOpenState] = useState(false);
  const [activeReceiptOrder, setActiveReceiptOrder] = useState<MockEcommerceOrder | null>(null);
  const [loadedScope, setLoadedScope] = useState<EcommerceStorageScope | null>(null);
  const hydrated = storageScope !== null && loadedScope === storageScope;
  const backfillingRef = useRef(false);
  const previousScopeRef = useRef<EcommerceStorageScope | null>(null);
  const lastPersistedCartRef = useRef<{ scope: EcommerceStorageScope; raw: string } | null>(null);

  const setIsCheckoutOpen = useCallback(
    (open: boolean) => {
      setIsCheckoutOpenState(open);
      if (open) {
        router.push("/checkout");
      }
    },
    [router]
  );

  useEffect(() => {
    if (!storageScope || typeof window === "undefined") return;

    const didSwitchUsers =
      previousScopeRef.current !== null && previousScopeRef.current !== storageScope;
    previousScopeRef.current = storageScope;
    backfillingRef.current = false;

    if (didSwitchUsers) {
      setIsCheckoutOpenState(false);
      setActiveReceiptOrder(null);
    }

    let nextCart: EcommerceCartItem[] = [];
    let nextSelectedIds: string[] = [];
    let nextVoucherCode: string | null = null;
    let nextBuyNowItem: EcommerceCartItem | null = null;
    let nextOrders: MockEcommerceOrder[] = DEFAULT_DEMO_ORDERS;

    try {
      // Remove legacy unscoped keys so carts/orders never leak across accounts.
      window.localStorage.removeItem(CART_STORAGE_KEY);
      window.localStorage.removeItem(ORDERS_STORAGE_KEY);

      const savedCart = window.localStorage.getItem(getCartStorageKey(storageScope));
      if (savedCart) {
        const parsed = JSON.parse(savedCart);
        if (Array.isArray(parsed)) {
          nextCart = parsed;
        }
      }

      const savedSelection = window.localStorage.getItem(getCartSelectionStorageKey(storageScope));
      if (savedSelection !== null) {
        const parsedSel = JSON.parse(savedSelection);
        if (Array.isArray(parsedSel)) {
          nextSelectedIds = reconcileSelectedIds(nextCart, parsedSel);
        }
      } else {
        nextSelectedIds = reconcileSelectedIds(
          nextCart,
          nextCart.map((item) => item.id)
        );
      }

      const savedVoucher = window.localStorage.getItem(getVoucherStorageKey(storageScope));
      if (savedVoucher) {
        nextVoucherCode = savedVoucher.trim().toUpperCase() || null;
      }

      const savedBuyNow = window.sessionStorage.getItem(getBuyNowStorageKey(storageScope));
      if (savedBuyNow) {
        const parsedBuyNow = JSON.parse(savedBuyNow);
        if (parsedBuyNow && typeof parsedBuyNow === "object" && parsedBuyNow.id) {
          nextBuyNowItem = parsedBuyNow as EcommerceCartItem;
        }
      }

      // Merge guest cart, selections, voucher, and pending Buy Now item when signing in.
      if (storageScope.startsWith("user:")) {
        const guestCartRaw = window.localStorage.getItem(getCartStorageKey("guest"));
        const guestSelRaw = window.localStorage.getItem(getCartSelectionStorageKey("guest"));
        const guestVoucherRaw = window.localStorage.getItem(getVoucherStorageKey("guest"));
        const guestBuyNowRaw = window.sessionStorage.getItem(getBuyNowStorageKey("guest"));

        const guestCart: EcommerceCartItem[] = guestCartRaw ? JSON.parse(guestCartRaw) : [];
        const validGuestCart = Array.isArray(guestCart) ? guestCart : [];
        const guestSelectedIds: string[] = guestSelRaw
          ? JSON.parse(guestSelRaw)
          : validGuestCart.map((item) => item.id);
        const guestVoucher = guestVoucherRaw ? guestVoucherRaw.trim().toUpperCase() || null : null;

        if (validGuestCart.length > 0 || guestVoucher) {
          const merged = mergeGuestAndUserCartState({
            guestCart: validGuestCart,
            guestSelectedIds: Array.isArray(guestSelectedIds) ? guestSelectedIds : [],
            guestVoucherCode: guestVoucher,
            userCart: nextCart,
            userSelectedIds: nextSelectedIds,
            userVoucherCode: nextVoucherCode,
          });
          nextCart = merged.cart;
          nextSelectedIds = merged.selectedIds;
          nextVoucherCode = merged.appliedVoucherCode;
        }

        if (!nextBuyNowItem && guestBuyNowRaw) {
          const parsedGuestBuyNow = JSON.parse(guestBuyNowRaw);
          if (parsedGuestBuyNow && typeof parsedGuestBuyNow === "object" && parsedGuestBuyNow.id) {
            nextBuyNowItem = parsedGuestBuyNow as EcommerceCartItem;
          }
        }

        window.localStorage.removeItem(getCartStorageKey("guest"));
        window.localStorage.removeItem(getCartSelectionStorageKey("guest"));
        window.localStorage.removeItem(getVoucherStorageKey("guest"));
        window.sessionStorage.removeItem(getBuyNowStorageKey("guest"));
      }

      const savedOrders = window.localStorage.getItem(getOrdersStorageKey(storageScope));
      if (savedOrders) {
        const parsedOrders = JSON.parse(savedOrders);
        if (Array.isArray(parsedOrders) && parsedOrders.length > 0) {
          nextOrders = sanitizeStoredOrders(parsedOrders);
        }
      }
    } catch (error) {
      console.warn("Could not load e-commerce state from localStorage:", error);
    }

    lastPersistedCartRef.current = {
      scope: storageScope,
      raw: JSON.stringify(nextCart),
    };
    setCart(nextCart);
    setSelectedCartItemIds(nextSelectedIds);
    setAppliedVoucherCodeState(nextVoucherCode);
    setBuyNowItemState(nextBuyNowItem);
    setOrders(nextOrders);
    setLoadedScope(storageScope);
  }, [storageScope]);

  useEffect(() => {
    if (!hydrated || !firestore || cart.length === 0 || backfillingRef.current) return;

    const needsBackfill = cart.some(
      (item) =>
        isInvalidPlaceholderUrl(item.imageUrl) ||
        (item.kind === "part" && typeof item.stock !== "number") ||
        item.components?.some(
          (sub) =>
            isInvalidPlaceholderUrl(sub.imageUrl) ||
            sub.imageUrl?.startsWith("/placeholders/components/")
        )
    );

    if (!needsBackfill) return;

    let cancelled = false;
    backfillingRef.current = true;

    const resolvePartDetailsFromFirestore = async (
      categoryLabel: string,
      partName: string,
      productId?: string
    ): Promise<{ imageUrl?: string; stock?: number; productId?: string }> => {
      const cleanCat = categoryLabel.replace(/\s*#\d+$/, "").trim();
      const collectionMap: Record<string, string> = {
        cpu: "CPU",
        gpu: "GPU",
        motherboard: "Motherboard",
        ram: "RAM",
        storage: "Storage",
        psu: "PSU",
        case: "Case",
        cooler: "Cooler",
      };
      const collectionName = collectionMap[cleanCat.toLowerCase()] || cleanCat;

      try {
        if (productId) {
          const byProductIdQ = query(
            collection(firestore, inventoryItemsPath(collectionName)),
            where("productId", "==", productId)
          );
          const byProductIdSnap = await getDocs(byProductIdQ);
          if (!byProductIdSnap.empty) {
            const data = byProductIdSnap.docs[0].data();
            return {
              imageUrl: data.imageUrl || data.images?.[0],
              stock: typeof data.stock === "number" ? data.stock : undefined,
              productId: typeof data.productId === "string" ? data.productId : undefined,
            };
          }
        }

        const canonicalQ = query(
          collection(firestore, inventoryItemsPath(collectionName)),
          where("name", "==", partName)
        );
        const canonicalSnap = await getDocs(canonicalQ);
        if (!canonicalSnap.empty) {
          const data = canonicalSnap.docs[0].data();
          return {
            imageUrl: data.imageUrl || data.images?.[0],
            stock: typeof data.stock === "number" ? data.stock : undefined,
            productId: typeof data.productId === "string" ? data.productId : undefined,
          };
        }

        if (!partName.includes("/")) {
          const canonicalDoc = await getDoc(
            doc(firestore, inventoryItemPath(collectionName, partName))
          );
          if (canonicalDoc.exists()) {
            const data = canonicalDoc.data();
            return {
              imageUrl: data.imageUrl || data.images?.[0],
              stock: typeof data.stock === "number" ? data.stock : undefined,
              productId: typeof data.productId === "string" ? data.productId : undefined,
            };
          }
        }
      } catch {
      }
      return {};
    };

    const runBackfill = async () => {
      try {
        let changed = false;
        const updatedCart = await Promise.all(
          cart.map(async (item) => {
            let nextItemImage = item.imageUrl;
            let nextStock = item.stock;
            let nextProductId = item.productId;
            let nextQuantity = item.quantity;

            const needsPartLookup =
              item.kind === "part" &&
              Boolean(item.category) &&
              (isInvalidPlaceholderUrl(nextItemImage) || typeof nextStock !== "number");

            if (needsPartLookup && item.category) {
              const details = await resolvePartDetailsFromFirestore(
                item.category,
                item.name,
                item.productId
              );
              if (isInvalidPlaceholderUrl(nextItemImage)) {
                nextItemImage =
                  details.imageUrl || getEcommerceFallbackImage(item.category, item.kind);
                changed = true;
              }
              if (typeof nextStock !== "number" && typeof details.stock === "number") {
                nextStock = details.stock;
                changed = true;
                if (nextStock > 0 && nextQuantity > nextStock) {
                  nextQuantity = clampCartQuantity(nextQuantity, nextStock);
                }
              }
              if (!nextProductId && details.productId) {
                nextProductId = details.productId;
                changed = true;
              }
            } else if (isInvalidPlaceholderUrl(nextItemImage)) {
              nextItemImage = getEcommerceFallbackImage(item.category, item.kind);
              changed = true;
            }

            if (!item.components || item.components.length === 0) {
              return nextItemImage !== item.imageUrl ||
                nextStock !== item.stock ||
                nextProductId !== item.productId ||
                nextQuantity !== item.quantity
                ? {
                    ...item,
                    imageUrl: nextItemImage,
                    stock: nextStock,
                    productId: nextProductId,
                    quantity: nextQuantity,
                  }
                : item;
            }

            const updatedComponents = await Promise.all(
              item.components.map(async (sub) => {
                if (
                  !isInvalidPlaceholderUrl(sub.imageUrl) &&
                  !sub.imageUrl?.startsWith("/placeholders/components/")
                ) {
                  return sub;
                }
                const details = await resolvePartDetailsFromFirestore(
                  sub.category,
                  sub.name,
                  sub.productId
                );
                const resolvedSubImg =
                  details.imageUrl || getEcommerceFallbackImage(sub.category, "part");
                if (resolvedSubImg !== sub.imageUrl) {
                  changed = true;
                  return { ...sub, imageUrl: resolvedSubImg };
                }
                return sub;
              })
            );

            return {
              ...item,
              imageUrl: nextItemImage,
              stock: nextStock,
              productId: nextProductId,
              quantity: nextQuantity,
              components: updatedComponents,
            };
          })
        );

        if (!cancelled && changed) {
          setCart(updatedCart);
          setSelectedCartItemIds((prev) => reconcileSelectedIds(updatedCart, prev));
        }
      } finally {
        backfillingRef.current = false;
      }
    };

    runBackfill();

    return () => {
      cancelled = true;
    };
  }, [cart, firestore, hydrated]);

  useEffect(() => {
    if (!hydrated || !storageScope || typeof window === "undefined") return;
    const cartKey = getCartStorageKey(storageScope);
    const selectionKey = getCartSelectionStorageKey(storageScope);
    const voucherKey = getVoucherStorageKey(storageScope);

    const handleStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      try {
        if (event.key === cartKey) {
          const nextCart = event.newValue ? JSON.parse(event.newValue) : [];
          if (Array.isArray(nextCart)) {
            lastPersistedCartRef.current = {
              scope: storageScope,
              raw: JSON.stringify(nextCart),
            };
            setCart(nextCart);
            setSelectedCartItemIds((prev) => reconcileSelectedIds(nextCart, prev));
          }
        } else if (event.key === selectionKey) {
          const nextSel = event.newValue ? JSON.parse(event.newValue) : [];
          if (Array.isArray(nextSel)) {
            setSelectedCartItemIds(reconcileSelectedIds(cart, nextSel));
          }
        } else if (event.key === voucherKey) {
          setAppliedVoucherCodeState(event.newValue ? event.newValue.trim().toUpperCase() : null);
        }
      } catch {
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [cart, hydrated, storageScope]);

  useEffect(() => {
    if (!hydrated || !storageScope || typeof window === "undefined") return;
    try {
      const serialized = JSON.stringify(cart);
      if (
        lastPersistedCartRef.current?.scope === storageScope &&
        lastPersistedCartRef.current.raw === serialized
      ) {
        return;
      }
      window.localStorage.setItem(getCartStorageKey(storageScope), serialized);
      lastPersistedCartRef.current = { scope: storageScope, raw: serialized };
    } catch (error) {
      console.warn("Failed to persist cart:", error);
    }
  }, [cart, hydrated, storageScope]);

  useEffect(() => {
    if (!hydrated || !storageScope || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        getCartSelectionStorageKey(storageScope),
        JSON.stringify(selectedCartItemIds)
      );
    } catch (error) {
      console.warn("Failed to persist cart selection:", error);
    }
  }, [selectedCartItemIds, hydrated, storageScope]);

  useEffect(() => {
    if (!hydrated || !storageScope || typeof window === "undefined") return;
    try {
      const key = getVoucherStorageKey(storageScope);
      if (appliedVoucherCode) {
        window.localStorage.setItem(key, appliedVoucherCode);
      } else {
        window.localStorage.removeItem(key);
      }
    } catch (error) {
      console.warn("Failed to persist voucher:", error);
    }
  }, [appliedVoucherCode, hydrated, storageScope]);

  useEffect(() => {
    if (!hydrated || !storageScope || typeof window === "undefined") return;
    try {
      const key = getBuyNowStorageKey(storageScope);
      if (buyNowItem) {
        window.sessionStorage.setItem(key, JSON.stringify(buyNowItem));
      } else {
        window.sessionStorage.removeItem(key);
      }
    } catch (error) {
      console.warn("Failed to persist Buy Now item:", error);
    }
  }, [buyNowItem, hydrated, storageScope]);

  useEffect(() => {
    if (!hydrated || !storageScope || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(getOrdersStorageKey(storageScope), JSON.stringify(orders));
    } catch (error) {
      console.warn("Failed to persist orders:", error);
    }
  }, [orders, hydrated, storageScope]);

  const setAppliedVoucherCode = useCallback((code: string | null) => {
    setAppliedVoucherCodeState(code ? code.trim().toUpperCase() : null);
  }, []);

  const clearBuyNowItem = useCallback(() => {
    setBuyNowItemState(null);
  }, []);

  const addToCart = useCallback(
    (item: Omit<EcommerceCartItem, "quantity"> & { quantity?: number }) => {
      if (!isCartItemInStock(item)) {
        toast({
          title: "Out of Stock",
          description: `${item.name} is currently out of stock.`,
          variant: "destructive",
        });
        return;
      }

      const qtyToAdd = clampCartQuantity(item.quantity || 1, item.stock);
      const normalizedItemImage = isInvalidPlaceholderUrl(item.imageUrl)
        ? getEcommerceFallbackImage(item.category, item.kind)
        : item.imageUrl;
      const normalizedComponents = item.components?.map((sub) => ({
        ...sub,
        imageUrl: isInvalidPlaceholderUrl(sub.imageUrl)
          ? getEcommerceFallbackImage(sub.category, "part")
          : sub.imageUrl,
      }));

      setCart((prev) => {
        const existingIndex = prev.findIndex((i) => i.id === item.id && i.kind === item.kind);
        if (existingIndex > -1 && item.kind !== "custom-build") {
          const updated = [...prev];
          const existing = updated[existingIndex];
          const effectiveStock = typeof item.stock === "number" ? item.stock : existing.stock;
          updated[existingIndex] = {
            ...existing,
            stock: effectiveStock,
            originalPrice: item.originalPrice ?? existing.originalPrice,
            productId: item.productId ?? existing.productId,
            quantity: clampCartQuantity(existing.quantity + qtyToAdd, effectiveStock),
            imageUrl: normalizedItemImage || existing.imageUrl,
            components: normalizedComponents?.length
              ? normalizedComponents
              : existing.components,
          };
          return updated;
        }
        return [
          {
            ...item,
            imageUrl: normalizedItemImage,
            components: normalizedComponents,
            quantity: qtyToAdd,
            includeAssembly: item.kind === "custom-build" ? true : item.includeAssembly,
          },
          ...prev,
        ];
      });

      setSelectedCartItemIds((prev) =>
        prev.includes(item.id) ? prev : [...prev, item.id]
      );

      toast({
        title: "Added to Cart",
        description: `${item.name} (${qtyToAdd}x) has been added to your Netcodex cart.`,
        action: (
          <ToastAction altText="View Cart" onClick={() => router.push("/cart")}>
            View Cart
          </ToastAction>
        ),
      });
    },
    [router, toast]
  );

  const buyNow = useCallback(
    (item: Omit<EcommerceCartItem, "quantity"> & { quantity?: number }) => {
      if (!isCartItemInStock(item)) {
        toast({
          title: "Out of Stock",
          description: `${item.name} is currently out of stock.`,
          variant: "destructive",
        });
        return;
      }

      const normalizedItemImage = isInvalidPlaceholderUrl(item.imageUrl)
        ? getEcommerceFallbackImage(item.category, item.kind)
        : item.imageUrl;
      const normalizedComponents = item.components?.map((sub) => ({
        ...sub,
        imageUrl: isInvalidPlaceholderUrl(sub.imageUrl)
          ? getEcommerceFallbackImage(sub.category, "part")
          : sub.imageUrl,
      }));

      setBuyNowItemState({
        ...item,
        imageUrl: normalizedItemImage,
        components: normalizedComponents,
        quantity: clampCartQuantity(item.quantity || 1, item.stock),
        includeAssembly: item.kind === "custom-build" ? true : item.includeAssembly,
      });
      setActiveReceiptOrder(null);
      router.push("/checkout");
    },
    [router, toast]
  );

  const removeFromCart = useCallback((id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
    setSelectedCartItemIds((prev) => prev.filter((selectedId) => selectedId !== id));
  }, []);

  const updateQuantity = useCallback((id: string, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((item) => item.id !== id));
      setSelectedCartItemIds((prev) => prev.filter((selectedId) => selectedId !== id));
      return;
    }
    setCart((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, quantity: clampCartQuantity(quantity, item.stock) }
          : item
      )
    );
  }, []);

  const toggleCartItemSelection = useCallback(
    (id: string) => {
      const target = cart.find((item) => item.id === id);
      if (!target || !isCartItemInStock(target)) return;
      setSelectedCartItemIds((prev) =>
        prev.includes(id) ? prev.filter((selectedId) => selectedId !== id) : [...prev, id]
      );
    },
    [cart]
  );

  const selectAllCartItems = useCallback(
    (selected: boolean) => {
      if (!selected) {
        setSelectedCartItemIds([]);
        return;
      }
      setSelectedCartItemIds(
        cart.filter((item) => isCartItemInStock(item)).map((item) => item.id)
      );
    },
    [cart]
  );

  const removeSelectedFromCart = useCallback(() => {
    const selectedSet = new Set(selectedCartItemIds);
    setCart((prev) => prev.filter((item) => !selectedSet.has(item.id)));
    setSelectedCartItemIds([]);
  }, [selectedCartItemIds]);

  const toggleAssemblyOption = useCallback((id: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, includeAssembly: !item.includeAssembly } : item
      )
    );
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setSelectedCartItemIds([]);
    setAppliedVoucherCodeState(null);
  }, []);

  const placeMockOrder = useCallback(
    (
      payload: Omit<
        MockEcommerceOrder,
        "id" | "orderNumber" | "createdAt" | "trackingNumber" | "paymentReference"
      > & {
        id?: string;
        firestoreOrderId?: string;
        orderNumber?: string;
        createdAt?: string;
        trackingNumber?: string;
        paymentReference?: string;
        checkoutSource?: "cart" | "buy_now";
      }
    ): MockEcommerceOrder => {
      const randomSix = Math.floor(100000 + Math.random() * 900000);
      const courierPrefix =
        payload.shippingMethod === "sameday_express"
          ? "LLM-PH"
          : payload.shippingMethod === "store_pickup"
            ? "PICKUP-NCX"
            : "LBC-PH";
      const payPrefix = payload.paymentMethod.toUpperCase().replace("_", "");
      const { checkoutSource = "cart", ...orderPayload } = payload;

      const newOrder: MockEcommerceOrder = {
        ...orderPayload,
        id: orderPayload.id || `ec-order-${Date.now()}`,
        firestoreOrderId: orderPayload.firestoreOrderId,
        orderNumber: orderPayload.orderNumber || `BB-${randomSix}`,
        createdAt: orderPayload.createdAt || new Date().toISOString(),
        trackingNumber:
          orderPayload.trackingNumber ||
          `${courierPrefix}-${Math.floor(1000000 + Math.random() * 9000000)}`,
        paymentReference:
          orderPayload.paymentReference ||
          `${payPrefix}-${Math.floor(1000000000 + Math.random() * 9000000000)}`,
      };

      setOrders((prev) => [newOrder, ...prev.filter((o) => o.id !== newOrder.id)]);

      if (checkoutSource === "buy_now") {
        setBuyNowItemState(null);
      } else {
        const orderedIds = orderPayload.items.map((item) => item.id);
        const orderedSet = new Set(orderedIds);
        setCart((prevCart) => prevCart.filter((item) => !orderedSet.has(item.id)));
        setSelectedCartItemIds((prevSelected) =>
          prevSelected.filter((id) => !orderedSet.has(id))
        );
        setAppliedVoucherCodeState(null);
      }

      setActiveReceiptOrder(newOrder);

      return newOrder;
    },
    [selectedCartItemIds]
  );

  const advanceOrderStage = useCallback(
    (orderId: string) => {
      setOrders((prev) =>
        prev.map((order) => {
          if (order.id !== orderId) return order;
          const nextStage = getNextFulfillmentStage(order);
          return {
            ...order,
            fulfillmentStage: nextStage,
            paymentStatus:
              order.paymentMethod === "cod" && nextStage === "payment_verified"
                ? "Paid (Verified)"
                : order.paymentStatus,
          };
        })
      );
    },
    []
  );

  const resetDemoOrders = useCallback(() => {
    setOrders(DEFAULT_DEMO_ORDERS);
    toast({
      title: "Demo Orders Reset",
      description: "Restored sample Netcodex E-Commerce shipment order.",
    });
  }, [toast]);

  const cartCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart]
  );

  const subtotal = useMemo(
    () => cart.reduce((acc, item) => acc + item.price * item.quantity, 0),
    [cart]
  );

  const selectedCartItems = useMemo(() => {
    const selectedSet = new Set(selectedCartItemIds);
    return cart.filter((item) => selectedSet.has(item.id) && isCartItemInStock(item));
  }, [cart, selectedCartItemIds]);

  const selectableCartItems = useMemo(
    () => cart.filter((item) => isCartItemInStock(item)),
    [cart]
  );

  const selectedCartCount = useMemo(
    () => selectedCartItems.reduce((acc, item) => acc + item.quantity, 0),
    [selectedCartItems]
  );

  const selectedSubtotal = useMemo(
    () => selectedCartItems.reduce((acc, item) => acc + item.price * item.quantity, 0),
    [selectedCartItems]
  );

  const isAllSelected =
    selectableCartItems.length > 0 &&
    selectedCartItems.length === selectableCartItems.length;

  const isPartiallySelected =
    selectedCartItems.length > 0 &&
    selectedCartItems.length < selectableCartItems.length;

  const value = useMemo(
    () => ({
      cart,
      cartCount,
      subtotal,
      selectedCartItemIds,
      selectedCartItems,
      selectedCartCount,
      selectedSubtotal,
      isAllSelected,
      isPartiallySelected,
      appliedVoucherCode,
      setAppliedVoucherCode,
      buyNowItem,
      clearBuyNowItem,
      toggleCartItemSelection,
      selectAllCartItems,
      removeSelectedFromCart,
      isCheckoutOpen,
      setIsCheckoutOpen,
      activeReceiptOrder,
      setActiveReceiptOrder,
      orders,
      addToCart,
      buyNow,
      removeFromCart,
      updateQuantity,
      toggleAssemblyOption,
      clearCart,
      placeMockOrder,
      advanceOrderStage,
      resetDemoOrders,
    }),
    [
      cart,
      cartCount,
      subtotal,
      selectedCartItemIds,
      selectedCartItems,
      selectedCartCount,
      selectedSubtotal,
      isAllSelected,
      isPartiallySelected,
      appliedVoucherCode,
      setAppliedVoucherCode,
      buyNowItem,
      clearBuyNowItem,
      toggleCartItemSelection,
      selectAllCartItems,
      removeSelectedFromCart,
      isCheckoutOpen,
      setIsCheckoutOpen,
      activeReceiptOrder,
      orders,
      addToCart,
      buyNow,
      removeFromCart,
      updateQuantity,
      toggleAssemblyOption,
      clearCart,
      placeMockOrder,
      advanceOrderStage,
      resetDemoOrders,
    ]
  );

  return <EcommerceContext.Provider value={value}>{children}</EcommerceContext.Provider>;
}

export function useEcommerce() {
  const ctx = useContext(EcommerceContext);
  if (!ctx) {
    throw new Error("useEcommerce must be used within an EcommerceProvider");
  }
  return ctx;
}
