"use client";

import React from "react";
import { Button, Checkbox, Paper, Text } from "@mantine/core";
import { Trash2 } from "lucide-react";

interface CartToolbarProps {
  totalItemCount: number;
  selectedLineCount: number;
  isAllSelected: boolean;
  isPartiallySelected: boolean;
  onSelectAll: (selected: boolean) => void;
  onDeleteSelected: () => void;
}

export function CartToolbar({
  totalItemCount,
  selectedLineCount,
  isAllSelected,
  isPartiallySelected,
  onSelectAll,
  onDeleteSelected,
}: CartToolbarProps) {
  return (
    <Paper
      withBorder
      radius="lg"
      className="px-3 py-1.5 bg-white/85 dark:bg-[#111722] border-slate-200 dark:border-white/10 shadow-sm"
    >
      <div className="flex items-center justify-between gap-3">
        <label className="inline-flex items-center gap-3 min-h-8 cursor-pointer select-none">
          <Checkbox
            color="cyan"
            checked={isAllSelected}
            indeterminate={isPartiallySelected}
            onChange={(event) => onSelectAll(event.currentTarget.checked)}
            aria-label="Select all cart items"
          />
          <Text
            size="xs"
            fw={700}
            tt="uppercase"
            className="tracking-wider text-slate-700 dark:text-slate-200"
          >
            Select All ({totalItemCount} {totalItemCount === 1 ? "Item" : "Items"})
          </Text>
        </label>

        <Button
          variant="subtle"
          color="gray"
          size="xs"
          disabled={selectedLineCount === 0}
          onClick={onDeleteSelected}
          leftSection={<Trash2 size={14} />}
          className="h-8 px-2.5 font-bold uppercase tracking-wider text-slate-600 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 whitespace-nowrap"
        >
          Delete
        </Button>
      </div>
    </Paper>
  );
}
