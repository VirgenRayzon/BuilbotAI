"use client";

import React from "react";
import Link from "next/link";
import { Button, Group, Paper, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { ShoppingBag } from "lucide-react";

interface CheckoutEmptyStateProps {
  cartCount: number;
}

export function CheckoutEmptyState({ cartCount }: CheckoutEmptyStateProps) {
  const hasUnselectedCartItems = cartCount > 0;

  return (
    <Paper
      withBorder
      radius="lg"
      p={{ base: "md", sm: "lg" }}
      className="max-w-md mx-auto my-12 text-center bg-white/85 dark:bg-[#111722] border-slate-200 dark:border-white/10 shadow-sm"
    >
      <Stack gap="md" align="center">
        <ThemeIcon size={52} radius="md" color="cyan" variant="light">
          <ShoppingBag size={26} />
        </ThemeIcon>
        <Title order={3} className="font-headline text-lg font-bold">
          {hasUnselectedCartItems
            ? "No Items Selected for Checkout"
            : "Your Cart is Empty"}
        </Title>
        <Text size="xs" c="dimmed">
          {hasUnselectedCartItems
            ? "Select one or more items in your shopping cart to proceed with checkout."
            : "Add custom PC parts or prebuilt systems before checking out."}
        </Text>
        <Group justify="center" gap="sm" pt="xs">
          {hasUnselectedCartItems ? (
            <Button component={Link} href="/cart" color="cyan" size="xs" radius="md">
              Return to Cart ({cartCount})
            </Button>
          ) : (
            <>
              <Button component={Link} href="/builder" color="cyan" size="xs" radius="md">
                Open PC Builder
              </Button>
              <Button component={Link} href="/pre-builts" variant="default" size="xs" radius="md">
                Browse Prebuilts
              </Button>
              <Button component={Link} href="/parts" variant="default" size="xs" radius="md">
                Browse Parts
              </Button>
            </>
          )}
        </Group>
      </Stack>
    </Paper>
  );
}
