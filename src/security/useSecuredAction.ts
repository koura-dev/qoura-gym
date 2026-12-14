import { useState, useEffect, useCallback } from "react";
import { hasDashboardPin, isDashboardPinStorageAvailable } from "@/security/dashboardPin";

export function useSecuredAction() {
  const [pinConfigured, setPinConfigured] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    async function checkPin() {
      try {
        const available = await isDashboardPinStorageAvailable();
        if (active && available) {
          setPinConfigured(await hasDashboardPin());
        }
      } catch {}
    }
    void checkPin();
    return () => {
      active = false;
    };
  }, []);

  const runSecured = useCallback((action: () => void) => {
    if (!pinConfigured) {
      action();
      return;
    }
    setPendingAction(() => action);
    setModalVisible(true);
  }, [pinConfigured]);

  const handleSuccess = useCallback(() => {
    setModalVisible(false);
    if (pendingAction) {
      pendingAction();
      setPendingAction(null);
    }
  }, [pendingAction]);

  const handleClose = useCallback(() => {
    setModalVisible(false);
    setPendingAction(null);
  }, []);

  return {
    pinConfigured,
    modalVisible,
    runSecured,
    handleSuccess,
    handleClose,
  };
}
