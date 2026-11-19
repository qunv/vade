import { useRef } from "react";
import { Button, type ButtonVariant } from "../components/Button";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { CaptureDialog, type CaptureDialogHandle } from "./CaptureDialog";

/** Opens the manual capture dialog. */
export function SaveWordButton({ variant = "secondary" }: { variant?: ButtonVariant }) {
  const { t } = useI18n();
  const dialog = useRef<CaptureDialogHandle>(null);
  return (
    <>
      <Button variant={variant} onClick={() => dialog.current?.open()}>
        <Icon name="plus" size="sm" />
        {t("capture.saveWord")}
      </Button>
      <CaptureDialog ref={dialog} />
    </>
  );
}
