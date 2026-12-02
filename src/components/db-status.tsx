"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Loader2, RefreshCw, X } from "lucide-react";
import { exportLocalDrafts, syncPendingLocalLogs, type SyncSummary } from "@/lib/supabase";

type Toast = { id: number; message: string };

const SYNC_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Estado de la conexión con la base de datos, siempre visible:
 *  1) Toasts rojos con la causa real cuando una escritura a Supabase falla (evento "cart:db-error").
 *  2) Sincroniza al iniciar sesión, al volver la conexión y cada 5 min los registros que solo
 *     estaban en este navegador, y muestra el resultado (con reintento y respaldo descargable).
 */
export function DbStatus() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sync, setSync] = useState<SyncSummary | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [dismissedOk, setDismissedOk] = useState(false);
  const toastId = useRef(0);

  // ── Toasts de error ──
  useEffect(() => {
    const onError = (e: Event) => {
      const message = (e as CustomEvent<{ message: string }>).detail?.message ?? "Error al guardar en la base de datos.";
      const id = ++toastId.current;
      setToasts((prev) => [...prev.slice(-3), { id, message }]);
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 12000);
    };
    window.addEventListener("cart:db-error", onError);
    return () => window.removeEventListener("cart:db-error", onError);
  }, []);

  // ── Sincronización de borradores locales ──
  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await syncPendingLocalLogs();
      setSync((prev) => {
        // No pisar un resultado con datos recuperados por uno "vacío" de un reintento silencioso
        if (prev && (prev.synced > 0 || prev.projectsSynced > 0) && result.synced === 0 && result.projectsSynced === 0 && result.failed === 0) {
          return prev;
        }
        return result;
      });
      if (result.synced > 0 || result.projectsSynced > 0) setDismissedOk(false);
    } catch (e) {
      console.error("[sync] error:", e);
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    runSync();
    const interval = setInterval(runSync, SYNC_INTERVAL_MS);
    window.addEventListener("online", runSync);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", runSync);
    };
  }, [runSync]);

  const downloadBackup = () => {
    const blob = new Blob([exportLocalDrafts()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `respaldo-local-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const recovered = sync ? sync.synced + sync.projectsSynced : 0;
  const hasFailures = !!sync && sync.failed > 0;

  return (
    <>
      {/* Panel de sincronización */}
      {(hasFailures || (recovered > 0 && !dismissedOk)) && sync && (
        <div className="fixed bottom-4 left-4 z-[90] w-[min(92vw,380px)] flex flex-col gap-2">
          {hasFailures && (
            <div role="alert" className="rounded-2xl bg-surface border border-rose-500/50 shadow-2xl p-4">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-bold text-text-primary">
                    {sync.failed} {sync.failed === 1 ? "registro" : "registros"} sin subir a la base de datos
                  </div>
                  <p className="text-[11.5px] text-text-secondary mt-0.5 leading-snug break-words">
                    Siguen solo en este navegador. {sync.errors[0] ? `Motivo: ${sync.errors[0]}` : ""}
                  </p>
                  <div className="flex flex-wrap gap-2 mt-2.5">
                    <button
                      type="button"
                      onClick={runSync}
                      disabled={syncing}
                      className="h-8 px-3 rounded-lg bg-[#111113] text-white dark:bg-white dark:text-[#111113] text-[11.5px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      Reintentar
                    </button>
                    <button
                      type="button"
                      onClick={downloadBackup}
                      className="h-8 px-3 rounded-lg bg-surface-2 text-text-primary text-[11.5px] font-bold flex items-center gap-1.5 cursor-pointer hover:bg-border/60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Descargar respaldo
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {recovered > 0 && !dismissedOk && (
            <div role="status" className="rounded-2xl bg-surface border border-emerald-500/50 shadow-2xl p-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-bold text-text-primary">Historial recuperado en la base de datos</div>
                  <p className="text-[11.5px] text-text-secondary mt-0.5 leading-snug">
                    {sync.synced > 0 && (
                      <>
                        {sync.synced} {sync.synced === 1 ? "registro" : "registros"} que solo estaban en este navegador
                        {sync.syncedThisWeek > 0 ? ` (${sync.syncedThisWeek} de esta semana)` : ""} ya están guardados.
                      </>
                    )}{" "}
                    {sync.projectsSynced > 0 && `${sync.projectsSynced} proyecto(s) también.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedOk(true)}
                  aria-label="Cerrar"
                  className="w-6 h-6 rounded-md text-text-tertiary hover:text-text-primary flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Toasts de errores de escritura */}
      <div className="fixed top-4 right-4 z-[95] w-[min(92vw,380px)] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="alert"
            className="pointer-events-auto rounded-2xl bg-surface border border-rose-500/50 shadow-2xl p-3.5 flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4.5 h-4.5 text-rose-500 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-bold text-text-primary">No se guardó en la base de datos</div>
              <p className="text-[11.5px] text-text-secondary mt-0.5 leading-snug break-words">{t.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              aria-label="Cerrar"
              className="w-6 h-6 rounded-md text-text-tertiary hover:text-text-primary flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
