import { Card, Group, Text } from "@mantine/core";
import { LineChart } from "@mantine/charts";
import dayjs from "dayjs";
import { formatAxisMoney, formatMoney } from "../lib/money";
import type { GrowthItem } from "../lib/portfolio";

interface InterestGrowthCardProps {
  growthData: GrowthItem[];
}

export default function InterestGrowthCard({ growthData }: InterestGrowthCardProps) {
  if (growthData.length <= 1) return null;

  const todayMonth = dayjs().format("YYYY-MM");
  const todayEntry = growthData.find((d) => d.month === todayMonth);
  const hasToday = !!todayEntry;

  return (
    <Card padding="lg" radius="lg" withBorder>
      <Text fw={600} mb="md">
        利息累積走勢
      </Text>
      <LineChart
        h={200}
        data={growthData}
        dataKey="month"
        series={[{ name: "累計利息", color: "green.6" }]}
        tickLine="y"
        gridAxis="x"
        withDots={false}
        curveType="linear"
        {...(hasToday
          ? {
              referenceLines: [
                {
                  x: todayMonth,
                  label: "今天",
                  color: "blue.4",
                  strokeDasharray: "6 4",
                },
              ],
            }
          : {})}
        yAxisProps={{ tickFormatter: formatAxisMoney }}
        valueFormatter={formatMoney}
      />
      {hasToday && (
        <Group
          justify="space-between"
          mt="sm"
          pt="sm"
          style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}
        >
          <Text size="sm" c="dimmed">
            今日累計利息
          </Text>
          <Text size="sm" fw={600} c="green.7">
            {formatMoney(todayEntry.累計利息)}
          </Text>
        </Group>
      )}
    </Card>
  );
}
