import { Badge, Box, Group, Modal, ScrollArea, Stack, Text } from "@mantine/core";
import { Fragment } from "react";
import dayjs from "dayjs";
import { formatMoney } from "../lib/money";
import {
  NEARBY_WINDOW_DAYS,
  type NearbyMaturity,
  type NearbyMaturityDay,
} from "../lib/nearbyMaturity";
import DepositRow from "./DepositRow";

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

interface NearbyMaturityModalProps {
  opened: boolean;
  onClose: () => void;
  nearby: NearbyMaturity;
}

function rangeLabel(nearby: NearbyMaturity): string {
  const start = dayjs(nearby.windowStart);
  const end = dayjs(nearby.windowEnd);
  const sameYear = start.year() === end.year();
  return `${start.format("YYYY年M月D日")} – ${sameYear ? end.format("M月D日") : end.format("YYYY年M月D日")}`;
}

function dayLabel(date: string): string {
  const day = dayjs(date);
  return `${day.format("M月D日")}（${WEEKDAYS[day.day()]}）`;
}

function relativeLabel(daysFromTarget: number): string {
  if (daysFromTarget === 0) return "同日";
  return daysFromTarget > 0 ? `${daysFromTarget}日後` : `${-daysFromTarget}日前`;
}

function DayGroup({ day }: { day: NearbyMaturityDay }) {
  return (
    <Box
      p={day.isTargetDay ? "xs" : 0}
      style={
        day.isTargetDay
          ? {
              border: "1px solid var(--mantine-color-teal-5)",
              borderRadius: "var(--mantine-radius-md)",
              backgroundColor:
                "light-dark(var(--mantine-color-teal-0), var(--mantine-color-dark-6))",
            }
          : undefined
      }
    >
      <Group justify="space-between" wrap="nowrap" mb={6} gap="xs">
        <Group gap={6} wrap="nowrap">
          <Text size="sm" fw={700}>
            {dayLabel(day.date)}
          </Text>
          <Badge size="xs" variant="light" color={day.isTargetDay ? "teal" : "gray"} radius="sm">
            {day.isTargetDay ? "本次到期日" : relativeLabel(day.daysFromTarget)}
          </Badge>
        </Group>
        <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>
          {day.count} 筆 · {formatMoney(day.amount)}
        </Text>
      </Group>

      <Stack gap={4}>
        {day.deposits.map((deposit) => (
          <DepositRow key={deposit.id} deposit={deposit} showDate={false} />
        ))}
      </Stack>
    </Box>
  );
}

function TargetDayAnchor({ targetDate }: { targetDate: string }) {
  return (
    <Box
      p="xs"
      style={{
        border: "1px dashed var(--mantine-color-teal-5)",
        borderRadius: "var(--mantine-radius-md)",
      }}
    >
      <Group gap={6} mb={2} wrap="nowrap">
        <Text size="sm" fw={700}>
          {dayLabel(targetDate)}
        </Text>
        <Badge size="xs" variant="light" color="teal" radius="sm">
          本次到期日
        </Badge>
      </Group>
      <Text size="xs" c="dimmed">
        當日未有其他存款
      </Text>
    </Box>
  );
}

/**
 * The 附近到期 popup: every Deposit maturing within one week of the form's
 * 到期日期, grouped by day. Read-only on purpose — the form behind it may hold
 * unsaved input, so a row must not navigate away.
 */
export default function NearbyMaturityModal({ opened, onClose, nearby }: NearbyMaturityModalProps) {
  const hasTargetDay = nearby.days.some((day) => day.isTargetDay);
  // Insert the target-day anchor where it belongs chronologically. When it
  // falls after every nearby day, `findIndex` returns -1 and the end is used.
  const anchorAt = hasTargetDay
    ? -1
    : (() => {
        const index = nearby.days.findIndex((day) => day.date > nearby.targetDate);
        return index === -1 ? nearby.days.length : index;
      })();

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={
        <Stack gap={2}>
          <Text fw={600}>到期日附近存款</Text>
          <Text size="xs" c="dimmed">
            {rangeLabel(nearby)} · ±{NEARBY_WINDOW_DAYS} 天
          </Text>
        </Stack>
      }
      radius="lg"
      size="sm"
      scrollAreaComponent={ScrollArea.Autosize}
      centered
    >
      <Stack gap="md">
        {nearby.days.map((day, index) => (
          <Fragment key={day.date}>
            {anchorAt === index && <TargetDayAnchor targetDate={nearby.targetDate} />}
            <DayGroup day={day} />
          </Fragment>
        ))}
        {anchorAt === nearby.days.length && <TargetDayAnchor targetDate={nearby.targetDate} />}
      </Stack>
    </Modal>
  );
}
