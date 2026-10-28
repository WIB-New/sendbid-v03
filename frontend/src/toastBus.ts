/**
 * toastBus — canal toast global sans dépendances React.
 * Permet à du code non-composant (ex. intercepteur axios) d'émettre des toasts.
 * Le ToastProvider enregistre son émetteur au montage.
 */
export type ToastType = "success" | "error" | "info" | "warning";

let _emit: (message: string, type: ToastType, title?: string) => void = () => {};

export function showToast(message: string, type: ToastType = "info", title?: string) {
  _emit(message, type, title);
}

/** Réservé au ToastProvider — enregistre/désenregistre l'émetteur réel. */
export function registerToastEmitter(fn: (message: string, type: ToastType, title?: string) => void) {
  _emit = fn;
  return () => {
    _emit = () => {};
  };
}
