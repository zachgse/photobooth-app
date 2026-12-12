import { toast as toastify, type ToastOptions } from "react-toastify";

type ToastConfig = {
    toastId?: ToastOptions["toastId"];
    autoClose?: ToastOptions["autoClose"];
};

export const TOAST_IDS = {
    CREATE: "create-notification",
    JOIN: "join-notification",
    WAITING: "waiting-notification",
    RECONNECT: "reconnect-notification",
    CAPTURE: "capture-notification",
    RETAKE: "retake-notification",
    TRANSFER: "transfer-notification",
    TURN: "turn-notification",
}

export const customToast = {
    success: (message: string, config?: ToastConfig) =>
        toastify.success(message, config),

    error: (message: string, config?: ToastConfig) =>
        toastify.error(message, config),

    info: (message: string, config?: ToastConfig) =>
        toastify.info(message, config),

    warning: (message: string, config?: ToastConfig) =>
        toastify.warning(message, config),

    loading: (message: string, config?: ToastConfig) =>
        toastify.loading(message, {
            autoClose: false,
            ...config,
        }),

    update: (
        id: string | number,
        message: string,
        type: "info" | "warning",
        config?: ToastConfig
    ) =>
        toastify.isActive(id)
            ? toastify.update(id, { render: message, type, ...config })
            : toastify(message, { toastId: id, type, ...config }),

    dismiss: (id?: string | number) => toastify.dismiss(id),
};