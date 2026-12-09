import type { ModalProps } from "antd";

/**
 * Shared Ant Design Modal props enforcing edge-to-edge fullscreen layout
 * (`100% × 100dvh`) matching the POS Orders Processing workflow across all dialogs.
 */
export const POS_FULLSCREEN_MODAL_PROPS: Partial<ModalProps> = {
  width: "100%",
  centered: false,
  style: {
    top: 0,
    maxWidth: "100%",
    width: "100%",
    height: "100dvh",
    margin: 0,
    padding: 0,
  },
  styles: {
    wrapper: { padding: 0, overflow: "hidden" },
    container: {
      padding: 0,
      borderRadius: 0,
      width: "100%",
      height: "100dvh",
      maxHeight: "100dvh",
      display: "flex",
      flexDirection: "column",
      boxShadow: "none",
    },
    body: {
      padding: 0,
      flex: 1,
      minHeight: 0,
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
    },
  },
  rootClassName: "pos-fullscreen-modal-root",
  className: "pos-modal pos-fullscreen-modal",
};
