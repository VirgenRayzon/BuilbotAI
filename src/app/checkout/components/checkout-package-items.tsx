"use client";

import React from "react";
import { ActionIcon, Badge, Text, Tooltip } from "@mantine/core";
import { Package, Trash2 } from "lucide-react";
import {
  getEcommerceFallbackImage,
  isInvalidPlaceholderUrl,
  type EcommerceCartItem,
} from "@/context/ecommerce-context";
import { OptimizedImage } from "@/components/ui/optimized-image";
import { formatCurrency, getOptimizedStorageUrl } from "@/lib/utils";

interface CheckoutPackageItemsProps {
  items: EcommerceCartItem[];
  shouldCorruptImages: boolean;
  isRetryMode?: boolean;
  onRemoveItem?: (id: string) => void;
}

export function CheckoutPackageItems({
  items,
  shouldCorruptImages,
  isRetryMode = false,
  onRemoveItem,
}: CheckoutPackageItemsProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Package size={15} className="text-cyan-500" />
          <Text size="xs" fw={700} tt="uppercase" c="dimmed">
            Items in Package
          </Text>
        </div>
        <Text size="xs" c="dimmed" className="font-mono">
          {items.length} {items.length === 1 ? "line" : "lines"}
        </Text>
      </div>

      <div className="divide-y divide-slate-200/80 dark:divide-white/10 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/40 dark:bg-white/[0.02]">
        {items.map((item) => {
          const fallbackImg = getEcommerceFallbackImage(item.category, item.kind);
          const rawImg = isInvalidPlaceholderUrl(item.imageUrl)
            ? fallbackImg
            : item.imageUrl!;
          const resolvedImg =
            getOptimizedStorageUrl(rawImg, shouldCorruptImages) || fallbackImg;
          const metaLabel =
            item.kind === "custom-build"
              ? `Custom PC Build${item.components?.length ? ` · ${item.components.length} parts` : ""}`
              : item.kind === "prebuilt"
                ? `${item.tier ? `${item.tier} ` : ""}Prebuilt System`
                : item.category || "PC Component";

          return (
            <div
              key={item.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e131d]">
                  <OptimizedImage
                    src={resolvedImg}
                    alt={item.name}
                    fill
                    sizes="56px"
                    className="object-contain p-1.5"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                    {item.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge size="xs" variant="light" color="gray" radius="sm">
                      {metaLabel}
                    </Badge>
                    {item.quantity > 1 && (
                      <Text size="11px" c="dimmed" className="font-mono">
                        {formatCurrency(item.price)} each
                      </Text>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 pl-[68px] sm:pl-0 shrink-0">
                <div className="text-left sm:text-right">
                  <p className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                    {formatCurrency(item.price * item.quantity)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    Qty: <span className="font-mono font-semibold">{item.quantity}</span>
                  </p>
                </div>

                {!isRetryMode && onRemoveItem && (
                  <Tooltip label="Remove item" withArrow>
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      size="lg"
                      radius="md"
                      aria-label={`Remove ${item.name} from checkout`}
                      onClick={() => onRemoveItem(item.id)}
                      className="min-h-11 min-w-11 text-slate-400 hover:text-rose-500 dark:hover:text-rose-400"
                    >
                      <Trash2 size={16} />
                    </ActionIcon>
                  </Tooltip>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
