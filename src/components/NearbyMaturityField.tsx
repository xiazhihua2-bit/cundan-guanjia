import { useEffect, useMemo, useState } from "react";
import { Badge, Group, Text, UnstyledButton } from "@mantine/core";
import { IconAlertCircle, IconCalendarStats, IconChevronRight } from "@tabler/icons-react";
import dayjs from "dayjs";
import { formatMoney } from "../lib/money";
import { buildNearbyMaturity, NEARBY_WINDOW_DAYS } from "../lib/nearbyMaturity";
import NearbyMaturityModal from "./NearbyMaturityModal";
import type { DepositWithBank } from "../types";

/** "loading" means the deposits query has not settled, so zero would be a guess. */
export type NearbyMaturityStatus = "loading" | "ready" | "error";

interface NearbyMaturityFieldProps {
  endDate: Date | null;
  /** Raw deposit list. Omit while it is unavailable; the field then stays hidden. */
  deposits?: DepositWithBank[];
  /** Omit while the deposit query is still settling. */
  status?: NearbyMaturityStatus;
  /** In 編輯, the row being changed is not its own neighbour. */
  excludeDepositId?: string;
}

/**
 * The 附近到期 summary under the 到期日期 field. It answers one question — how
 * much already matures in the week around this date — without turning the form
 * into a calendar. The detail lives in NearbyMaturityModal.
 */
export default function NearbyMaturityField({
  endDate,
  // Optional on purpose: a hot-reloaded parent that has not picked up the new
  // props yet must leave the field hidden, not crash the form.
  deposits = [],
  status = "loading",
  excludeDepositId,
}: NearbyMaturityFieldProps) {
  const [opened, setOpened] = useState(false);

  // The DateInput hands over local midnight, so formatting it keeps the day the
  // user picked instead of shifting it through UTC.
  const targetDate = endDate ? dayjs(endDate).format("YYYY-MM-DD") : null;

  const nearby = useMemo(
    () =>
      targetDate
        ? buildNearbyMaturity(deposits, targetDate, { excludeId: excludeDepositId })
        : null,
    [deposits, targetDate, excludeDepositId],
  );

  // A changed date makes any open popup describe the old one.
  useEffect(() => {
    setOpened(false);
  }, [targetDate]);

  if (!endDate || !nearby || status === "loading") return null;

  if (status === "error") {
    return (
      <Group gap={6} px={4} wrap="nowrap">
        <IconAlertCircle size={14} color="var(--mantine-color-dimmed)" />
        <Text size="xs" c="dimmed">
          附近存款資料暫時無法載入
        </Text>
      </Group>
    );
  }

  if (!nearby.hasAny) {
    return (
      <Group gap={6} px={4} wrap="nowrap">
        <IconCalendarStats size={14} color="var(--mantine-color-dimmed)" />
        <Text size="xs" c="dimmed">
          附近 {NEARBY_WINDOW_DAYS} 天沒有其他到期存款
        </Text>
      </Group>
    );
  }

  return (
    <>
      <UnstyledButton
        onClick={() => setOpened(true)}
        aria-label="查看到期日附近存款"
        style={{
          display: "block",
          width: "100%",
          textAlign: "left",
          padding: "8px 12px",
          border: "1px solid var(--mantine-color-default-border)",
          borderRadius: "var(--mantine-radius-md)",
          backgroundColor: "var(--mantine-color-body)",
        }}
      >
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Group gap={8} wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
            <IconCalendarStats
              size={18}
              color="var(--mantine-color-teal-6)"
              style={{ flexShrink: 0 }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Group gap={6} wrap="nowrap">
                <Text size="xs" c="dimmed" fw={500}>
                  附近 {NEARBY_WINDOW_DAYS} 天到期
                </Text>
                {nearby.sameDayCount > 0 && (
                  <Badge size="xs" variant="light" color="orange" radius="sm">
                    同日 {nearby.sameDayCount} 筆
                  </Badge>
                )}
              </Group>
              <Text size="sm" fw={700}>
                {nearby.count} 筆 · 合共 {formatMoney(nearby.totalAmount)}
              </Text>
            </div>
          </Group>
          <IconChevronRight
            size={16}
            color="var(--mantine-color-dimmed)"
            style={{ flexShrink: 0 }}
          />
        </Group>
      </UnstyledButton>

      <NearbyMaturityModal opened={opened} onClose={() => setOpened(false)} nearby={nearby} />
    </>
  );
}
