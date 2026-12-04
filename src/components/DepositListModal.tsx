import { Modal, ScrollArea, Stack } from "@mantine/core";
import DepositRow from "./DepositRow";
import type { DepositWithBank } from "../types";

interface DepositListModalProps {
  opened: boolean;
  onClose: () => void;
  title: string;
  deposits: DepositWithBank[];
}

export default function DepositListModal({
  opened,
  onClose,
  title,
  deposits,
}: DepositListModalProps) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={title}
      radius="lg"
      size="sm"
      scrollAreaComponent={ScrollArea.Autosize}
      centered
    >
      <Stack gap="xs">
        {deposits.map((d) => (
          <DepositRow
            key={d.id}
            deposit={d}
            href={`/deposits/${d.id}/detail`}
            onNavigate={onClose}
          />
        ))}
      </Stack>
    </Modal>
  );
}
