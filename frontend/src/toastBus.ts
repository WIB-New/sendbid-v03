/**
 * toastBus — canal toast global sans dépendances React.
 * Permet à du code non-composant (ex. intercepteur axios) d'émettre des toasts.
 * Le ToastProvider enregistre son émetteur au montage.
 */
export type ToastType = "success" | "error" | "info";

let _emit: (message: string, type: ToastType) => void = () => {};

export function showToast(message: string, type: ToastType = "info") {
  _emit(message, type);
}

/** Réservé au ToastProvider — enregistre/désenregistre l'émetteur réel. */
export function registerToastEmitter(fn: (message: string, type: ToastType) => void) {
  _emit = fn;
  return () => {
    _emit = () => {};
  };
}
