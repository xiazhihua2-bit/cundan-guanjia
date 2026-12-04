import { Badge, Group, Text } from "@mantine/core";
import { Link } from "react-router-dom";
import dayjs from "dayjs";
import { formatMoney } from "../lib/money";
import { isMatured } from "../lib/depositLifecycle";
import type { CSSProperties } from "react";
import type { DepositWithBank } from "../types";

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

interface DepositRowProps {
  deposit: DepositWithBank;
  /** When set, the whole row links there. Omit for a read-only row. */
  href?: string;
  /** Runs after the link is followed, e.g. to close the containing popup. */
  onNavigate?: () => void;
  /** The surrounding list may already show the date in a group header. */
  showDate?: boolean;
}

/** One Deposit as it appears inside a maturity popup. */
export default function DepositRow({
  deposit,
  href,
  onNavigate,
  showDate = true,
}: DepositRowProps) {
  const matured = isMatured(deposit.end_date);
  const interactive = Boolean(href);
  const date = dayjs(deposit.end_date);

  const style: CSSProperties = {
    display: "block",
    width: "100%",
    textAlign: "left",
    color: "inherit",
    textDecoration: "none",
    borderLeft: `4px solid ${
      matured ? "var(--mantine-color-gray-4)" : "var(--mantine-color-teal-5)"
    }`,
    padding: "8px 12px",
    borderRadius: 6,
    opacity: matured ? 0.6 : 1,
    cursor: interactive ? "pointer" : "default",
    transition: "background-color 0.15s",
  };

  const content = (
    <>
      <Group justify="space-between" wrap="nowrap" mb={4}>
        <Group gap={6} wrap="nowrap">
          {showDate && (
            <>
              <Text size="sm" fw={700}>
                {date.format("M月D日")}
              </Text>
              <Text size="xs" c="dimmed">
                ({WEEKDAYS[date.day()]})
              </Text>
            </>
          )}
          <Badge size="sm" variant="light" color="gray" radius="sm" fw={500}>
            {deposit.bank_name}
          </Badge>
        </Group>
        <Text size="xs" c="dimmed">
          {deposit.interest_rate}%
        </Text>
      </Group>
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm" fw={700}>
          {formatMoney(deposit.amount)}
        </Text>
        <Group gap={4} wrap="nowrap">
          <Text size="xs" c="dimmed">
            利息
          </Text>
          <Text size="xs" c="green" fw={700}>
            {formatMoney(deposit.interest)}
          </Text>
        </Group>
      </Group>
    </>
  );

  if (href) {
    return (
      <Link
        to={href}
        onClick={onNavigate}
        style={style}
        onMouseEnter={(e) =>
          (e.currentTarget.style.backgroundColor = "var(--mantine-color-default-hover)")
        }
        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
      >
        {content}
      </Link>
    );
  }

  return <div style={style}>{content}</div>;
}
