"use client";

import React from "react";
import Link from "next/link";
import { Badge, Checkbox, Collapse, Paper, Text } from "@mantine/core";
import { ChevronDown, ChevronUp, Loader2, Minus, Plus, Trash2, Wrench } from "lucide-react";
import {
  getEcommerceFallbackImage,
  isInvalidPlaceholderUrl,
  type EcommerceCartItem,
} from "@/context/ecommerce-context";
import { isCartItemInStock } from "@/lib/cart-state";
import { formatCurrency, getOptimizedStorageUrl } from "@/lib/utils";
import { OptimizedImage } from "@/components/ui/optimized-image";

interface CartItemRowProps {
  item: EcommerceCartItem;
  checked: boolean;
  isExpanded: boolean;
  shouldCorruptImages: boolean;
  onToggleSelect: () => void;
  onToggleExpand: () => void;
  onToggleAssembly: () => void;
  onUpdateQuantity: (quantity: number) => void;
  onRemove: () => void;
}

export function CartItemRow({
  item,
  checked,
  isExpanded,
  shouldCorruptImages,
  onToggleSelect,
  onToggleExpand,
  onToggleAssembly,
  onUpdateQuantity,
  onRemove,
}: CartItemRowProps) {
  const inStock = isCartItemInStock(item);
  const hasStockLimit = typeof item.stock === "number" && Number.isFinite(item.stock);
  const maxQuantity = hasStockLimit ? Math.max(1, Math.min(99, Math.floor(item.stock!))) : 99;
  const isLowStock = hasStockLimit && item.stock! > 0 && item.stock! <= 5;
  const hasDiscount = typeof item.originalPrice === "number" && item.originalPrice > item.price;
  const hasSubComponents = Boolean(item.components && item.components.length > 0);

  const fallbackImage = getEcommerceFallbackImage(item.category, item.kind);
  const rawImg = isInvalidPlaceholderUrl(item.imageUrl) ? fallbackImage : item.imageUrl!;
  const resolvedImage = getOptimizedStorageUrl(rawImg, shouldCorruptImages) || fallbackImage;

  const productHref =
    item.kind === "part"
      ? `/parts/${item.productId || item.id.replace(/^part-/, "")}`
      : item.kind === "prebuilt"
        ? `/pre-builts/${item.productId || item.id.replace(/^prebuilt-/, "")}`
        : null;

  const metadataLabel =
    item.kind === "custom-build"
      ? `${item.components?.length || 0} Components`
      : item.kind === "prebuilt"
        ? `Prebuilt${item.tier ? ` · ${item.tier}` : ""}`
        : [item.brand, item.category, item.sku].filter(Boolean).join(" · ");

  return (
    <div className="p-3 sm:p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="flex items-center justify-center self-center min-h-11 min-w-11 -ml-2 shrink-0">
            <Checkbox
              color="cyan"
              checked={checked}
              disabled={!inStock}
              onChange={onToggleSelect}
              aria-label={`Select ${item.name}`}
            />
          </div>

          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e131d]">
            <OptimizedImage
              src={resolvedImage}
              alt={item.name}
              fill
              sizes="80px"
              fallbackIcon={<Loader2 className="h-4 w-4 animate-spin" />}
              className="object-contain p-1.5"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            {productHref ? (
              <Link
                href={productHref}
                className="block text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100 hover:text-cyan-600 dark:hover:text-cyan-400 transition-colors line-clamp-2"
              >
                {item.name}
              </Link>
            ) : (
              <Text
                size="sm"
                fw={600}
                className="leading-snug text-slate-900 dark:text-slate-100"
              >
                {item.name}
              </Text>
            )}

            {metadataLabel && (
              <Text size="xs" c="dimmed" className="truncate">
                {metadataLabel}
              </Text>
            )}

            {!inStock ? (
              <Badge size="xs" color="red" variant="light">
                Out of stock
              </Badge>
            ) : isLowStock ? (
              <Text size="xs" fw={600} className="text-amber-600 dark:text-amber-400">
                {item.stock} item(s) left
              </Text>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-6 pl-11 sm:pl-0 shrink-0">
          <div className="flex flex-col items-start sm:items-end gap-1">
            {hasDiscount && (
              <Text
                size="xs"
                c="dimmed"
                className="font-mono line-through leading-none"
              >
                {formatCurrency(item.originalPrice!)}
              </Text>
            )}
            <Text
              size="md"
              fw={700}
              className={
                hasDiscount
                  ? "font-mono text-emerald-600 dark:text-emerald-400 leading-tight"
                  : "font-mono text-slate-900 dark:text-slate-100 leading-tight"
              }
            >
              {formatCurrency(item.price)}
            </Text>
            {hasDiscount && (
              <Text size="xs" className="text-[11px] text-emerald-600 dark:text-emerald-400 leading-none">
                Discounted Price
              </Text>
            )}
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove ${item.name}`}
              title={`Remove ${item.name}`}
              className="inline-flex h-11 w-11 -ml-2.5 sm:ml-0 sm:h-8 sm:w-8 items-center justify-center rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 size={15} />
            </button>
          </div>

          <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0e131d]">
            <button
              type="button"
              disabled={item.quantity <= 1}
              onClick={() => onUpdateQuantity(item.quantity - 1)}
              aria-label={`Decrease quantity for ${item.name}`}
              className="inline-flex h-11 w-10 sm:h-9 sm:w-8 items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Minus size={14} />
            </button>
            <span className="min-w-[30px] text-center font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
              {item.quantity}
            </span>
            <button
              type="button"
              disabled={!inStock || item.quantity >= maxQuantity}
              onClick={() => onUpdateQuantity(item.quantity + 1)}
              aria-label={`Increase quantity for ${item.name}`}
              className="inline-flex h-11 w-10 sm:h-9 sm:w-8 items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>
      </div>

      {item.kind === "custom-build" && (
        <Paper
          withBorder
          radius="md"
          className="ml-0 sm:ml-11 p-3 bg-emerald-500/5 dark:bg-emerald-500/10 border-emerald-500/20"
        >
          <Checkbox
            size="xs"
            color="teal"
            checked={Boolean(item.includeAssembly)}
            onChange={onToggleAssembly}
            label={
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Wrench size={12} className="shrink-0" />
                <span>Pro Rig Assembly, BIOS Update &amp; 24h Burn-In Stress Test (FREE)</span>
              </div>
            }
          />
        </Paper>
      )}

      {hasSubComponents && (
        <div className="ml-0 sm:ml-11">
          <button
            type="button"
            onClick={onToggleExpand}
            className="inline-flex items-center gap-1 min-h-11 sm:min-h-0 text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
          >
            <span>
              {isExpanded
                ? "Hide Included Components"
                : `View ${item.components!.length} Included Components`}
            </span>
            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          <Collapse in={isExpanded}>
            <div className="mt-2 space-y-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-black/25 p-3">
              {item.components!.map((sub, idx) => {
                const subFallback = getEcommerceFallbackImage(sub.category, "part");
                const rawSubImg = isInvalidPlaceholderUrl(sub.imageUrl)
                  ? subFallback
                  : sub.imageUrl!;
                const subImg =
                  getOptimizedStorageUrl(rawSubImg, shouldCorruptImages) || subFallback;

                return (
                  <div
                    key={`${sub.category}-${idx}`}
                    className="flex items-center justify-between text-xs gap-2.5 py-1 border-b last:border-b-0 border-slate-200/70 dark:border-white/5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e131d]">
                        <OptimizedImage
                          src={subImg}
                          alt={sub.name}
                          fill
                          sizes="32px"
                          fallbackIcon={<Loader2 className="h-3 w-3 animate-spin" />}
                          className="object-contain p-0.5"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-mono font-bold uppercase text-cyan-600 dark:text-cyan-400 leading-none mb-0.5">
                          {sub.category}
                        </div>
                        <div className="truncate font-medium text-slate-700 dark:text-slate-200 leading-tight">
                          {sub.name}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                      {formatCurrency(sub.price)}
                    </span>
                  </div>
                );
              })}
            </div>
          </Collapse>
        </div>
      )}
    </div>
  );
}
