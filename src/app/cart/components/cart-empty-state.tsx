"use client";

import React from "react";
import Link from "next/link";
import { Button, Group, Paper, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { Cpu, Monitor, Package, ShoppingBag } from "lucide-react";

export function CartEmptyState() {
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
          Your Shopping Cart is Empty
        </Title>
        <Text size="xs" c="dimmed" className="leading-relaxed">
          Configure a custom PC build, pick a ready-to-ship Prebuilt system, or browse individual PC components.
        </Text>
        <Group justify="center" gap="sm" pt="xs">
          <Button
            component={Link}
            href="/builder"
            color="cyan"
            size="xs"
            radius="md"
            leftSection={<Cpu size={14} />}
            className="h-11 sm:h-9"
          >
            Open PC Builder
          </Button>
          <Button
            component={Link}
            href="/pre-builts"
            variant="default"
            size="xs"
            radius="md"
            leftSection={<Monitor size={14} />}
            className="h-11 sm:h-9"
          >
            Browse Prebuilts
          </Button>
          <Button
            component={Link}
            href="/parts"
            variant="default"
            size="xs"
            radius="md"
            leftSection={<Package size={14} />}
            className="h-11 sm:h-9"
          >
            Browse Parts
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}
