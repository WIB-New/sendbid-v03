/**
 * ConfirmHost — hôte global des boîtes de confirmation.
 * Monté une seule fois à la racine : tous les appels confirmAction()
 * de l'app affichent la modale designée (ConfirmModal) au lieu de la
 * boîte système moche (window.confirm / Alert natif).
 */
import React, { useEffect, useState } from "react";
import ConfirmModal from "./ConfirmModal";
import { registerConfirmHandler, ConfirmRequest } from "../confirm";

export default function ConfirmHost() {
  const [req, setReq] = useState<ConfirmRequest | null>(null);

  useEffect(() => registerConfirmHandler(setReq), []);

  if (!req) return null;
  return (
    <ConfirmModal
      visible
      title={req.title}
      message={req.message}
      confirmLabel={req.confirmLabel}
      cancelLabel={req.cancelLabel}
      danger={req.danger}
      onConfirm={() => { const fn = req.onConfirm; setReq(null); fn(); }}
      onCancel={() => { const fn = req.onCancel; setReq(null); fn?.(); }}
    />
  );
}
