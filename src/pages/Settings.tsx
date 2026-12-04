import { useRef, useState } from "react";
import {
  Container,
  Title,
  Text,
  Stack,
  Card,
  Button,
  Group,
  Divider,
  Slider,
  SegmentedControl,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconDownload,
  IconUpload,
  IconAlertTriangle,
  IconTextSize,
  IconDeviceDesktop,
} from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { useNavigate } from "react-router-dom";
import { version } from "../../package.json";
import UserMenu from "../components/UserMenu";
import { useDepositsStore } from "../store/deposits";
import { useBanksStore } from "../store/banks";
import { useAuthStore } from "../store/auth";
import { useAppStore, type ColorScheme } from "../store/app";
import { supabase } from "../lib/supabase";
import { getErrorMessage } from "../lib/errors";
import {
  buildExportFilename,
  buildExportPayload,
  parseImportPayload,
  permissionError,
} from "../lib/settings";

export default function Settings() {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const user = useAuthStore((s) => s.user);
  const fontSizeLevel = useAppStore((s) => s.fontSizeLevel);
  const setFontSizeLevel = useAppStore((s) => s.setFontSizeLevel);
  const colorScheme = useAppStore((s) => s.colorScheme);
  const setColorScheme = useAppStore((s) => s.setColorScheme);

  const handleExport = () => {
    const deposits = useDepositsStore.getState().deposits;
    const banks = useBanksStore.getState().banks;
    const data = buildExportPayload(banks, deposits);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = buildExportFilename();
    a.click();
    URL.revokeObjectURL(url);
    notifications.show({
      title: "已匯出",
      message: "資料已成功匯出為 JSON 檔案",
      color: "green",
    });
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    modals.openConfirmModal({
      title: "確認匯入",
      children: (
        <Text size="sm">
          警告：匯入將先清除所有現有資料，並以檔案內容取代。此操作無法復原，是否繼續？
        </Text>
      ),
      labels: { confirm: "匯入", cancel: "取消" },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        setImporting(true);
        try {
          const text = await file.text();
          const parsed = parseImportPayload(text, user!.id);

          if (!parsed.ok) {
            notifications.show({
              title: "匯入失敗",
              message: parsed.error,
              color: "red",
            });
            return;
          }

          const { banks: banksToWrite, deposits: depositsToWrite } = parsed;
          const userId = user!.id;

          await supabase.from("fixed_deposits").delete().eq("user_id", userId);
          await supabase.from("banks").delete().eq("user_id", userId);

          if (banksToWrite.length) {
            const { error } = await supabase
              .from("banks")
              .upsert(banksToWrite, { onConflict: "id" });
            if (error) throw error;
          }

          if (depositsToWrite.length) {
            const { error } = await supabase
              .from("fixed_deposits")
              .upsert(depositsToWrite, { onConflict: "id" });
            if (error) throw error;
          }

          await useBanksStore.getState().fetchBanks(true);
          await useDepositsStore.getState().fetchDeposits(true);

          notifications.show({
            title: "匯入完成",
            message: "資料已成功匯入",
            color: "green",
          });
          void navigate("/deposits");
        } catch {
          notifications.show({
            title: "匯入失敗",
            message: "請檢查檔案格式是否正確",
            color: "red",
          });
        } finally {
          setImporting(false);
          if (fileRef.current) fileRef.current.value = "";
        }
      },
    });
  };

  return (
    <Container size="sm" pt="md" pb={{ base: 80, sm: 16 }}>
      <Stack gap="md">
        <Group justify="space-between">
          <div>
            <Title order={2}>設定</Title>
            <Text size="sm" c="dimmed">
              版本 {version}
            </Text>
          </div>
          <UserMenu />
        </Group>

        <Card padding="lg" radius="lg" withBorder>
          <Stack gap="sm">
            <Text fw={700} size="lg">
              YieldLog
            </Text>
            <Text size="sm" c="dimmed">
              版本 {version}
            </Text>
            <Text size="xs" c="dimmed">
              個人定存記錄工具（Hong Kong Fixed Deposit Tracker）
            </Text>
          </Stack>
        </Card>

        <Card padding="lg" radius="lg" withBorder>
          <Stack gap="md">
            <Group gap="xs">
              <IconTextSize size={20} />
              <Text fw={600}>字體大小</Text>
            </Group>
            <Text size="sm" c="dimmed">
              調整內容區域的文字大小（不影響底部導航）
            </Text>
            <Slider
              min={1}
              max={5}
              step={1}
              value={fontSizeLevel}
              onChange={(v) => setFontSizeLevel(v as 1 | 2 | 3 | 4 | 5)}
              marks={[
                { value: 1, label: "最小" },
                { value: 2, label: "小" },
                { value: 3, label: "中" },
                { value: 4, label: "大" },
                { value: 5, label: "最大" },
              ]}
              styles={{ markLabel: { fontSize: "var(--mantine-font-size-xs)" } }}
            />
          </Stack>
        </Card>

        <Card padding="lg" radius="lg" withBorder>
          <Stack gap="md">
            <Group gap="xs">
              <IconDeviceDesktop size={20} />
              <Text fw={600}>主題</Text>
            </Group>
            <Text size="sm" c="dimmed">
              選擇深色或淺色主題，或跟隨系統設定
            </Text>
            <SegmentedControl
              value={colorScheme}
              onChange={(v) => setColorScheme(v as ColorScheme)}
              data={[
                { value: "light", label: "淺色" },
                { value: "dark", label: "深色" },
                { value: "system", label: "系統" },
              ]}
              fullWidth
            />
          </Stack>
        </Card>

        <Card padding="lg" radius="lg" withBorder>
          <Stack gap="md">
            <Text fw={600}>資料匯出/匯入</Text>
            <Text size="sm" c="dimmed">
              將所有存款和銀行資料匯出為 JSON 檔案，或從 JSON 檔案匯入。
            </Text>
            <Group grow>
              <Button
                variant="outline"
                onClick={handleExport}
                leftSection={<IconDownload size={18} />}
              >
                匯出
              </Button>
              <Button
                variant="outline"
                onClick={() => fileRef.current?.click()}
                loading={importing}
                leftSection={<IconUpload size={18} />}
              >
                匯入
              </Button>
            </Group>
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              style={{ display: "none" }}
              onChange={handleImport}
            />
          </Stack>
        </Card>

        <Divider />

        <Card padding="lg" radius="lg" withBorder bd="1px solid var(--mantine-color-error)">
          <Stack gap="md">
            <Group gap="xs">
              <IconAlertTriangle size={20} color="var(--mantine-color-red-6)" />
              <Text fw={600} c="red">
                危險區域
              </Text>
            </Group>
            <Text size="sm" c="dimmed">
              清除所有存款與銀行資料。此操作無法復原。
            </Text>
            <Button
              color="red"
              variant="outline"
              fullWidth
              onClick={() => {
                modals.openConfirmModal({
                  title: "確認清除所有資料",
                  children: (
                    <Text size="sm">
                      此操作將永久刪除所有存款記錄與銀行資料，無法復原。是否確定繼續？
                    </Text>
                  ),
                  labels: { confirm: "清除所有資料", cancel: "取消" },
                  confirmProps: { color: "red" },
                  onConfirm: async () => {
                    try {
                      const userId = user!.id;
                      const { error: fdErr } = await supabase
                        .from("fixed_deposits")
                        .delete()
                        .eq("user_id", userId);
                      if (fdErr) throw fdErr;

                      const { error: bErr } = await supabase
                        .from("banks")
                        .delete()
                        .eq("user_id", userId);
                      if (bErr) throw bErr;

                      await useBanksStore.getState().fetchBanks(true);
                      await useDepositsStore.getState().fetchDeposits(true);

                      if (
                        useDepositsStore.getState().deposits.length > 0 ||
                        useBanksStore.getState().banks.length > 0
                      ) {
                        throw permissionError();
                      }

                      notifications.show({
                        title: "已清除",
                        message: "所有資料已成功清除",
                        color: "green",
                      });
                    } catch (e) {
                      notifications.show({
                        title: "錯誤",
                        message: getErrorMessage(e),
                        color: "red",
                      });
                    }
                  },
                });
              }}
            >
              清除所有資料
            </Button>
          </Stack>
        </Card>
      </Stack>
    </Container>
  );
}
