import { useState, useCallback } from "react";
import type { Ionicons } from "@expo/vector-icons";
import type { CustomDialogButton } from "@/components/CustomDialog";

export interface DialogOptions {
  title: string;
  message: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  buttons?: CustomDialogButton[];
}

export function useAppDialog() {
  const [dialogState, setDialogState] = useState<DialogOptions & { visible: boolean }>({
    visible: false,
    title: "",
    message: "",
  });

  const showDialog = useCallback((options: DialogOptions) => {
    setDialogState({
      visible: true,
      ...options,
    });
  }, []);

  const hideDialog = useCallback(() => {
    setDialogState((prev) => ({ ...prev, visible: false }));
  }, []);

  return {
    dialogState,
    showDialog,
    hideDialog,
  };
}
