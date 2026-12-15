"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  FilePlus,
  ImageUp,
  Music2,
  Smartphone,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  MessageSquare,
  Mic,
  Minus,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  Video,
  X,
} from "lucide-react";
import {
  getDailyCommunityLog,
  getWeeklyCommunityLogs,
  saveDailyCommunityLog,
  addEvidence,
  deleteEvidence,
  getEvidence,
  getExtraContent,
  type EvidenceItem,
  type ExtraContentItem,
} from "@/lib/supabase";
import type { DailyCommunityLog } from "@/lib/types";
import { EvidenceSlot } from "@/components/evidence-slot";
import { EvidenceRequiredModal } from "@/components/evidence-required-modal";
import { ExtraContentButton } from "@/components/extra-content-button";
import { LizzWeeklyReport } from "@/components/views/lizz-weekly-report";
import { LizzInbox, extraCategory, type BrandCounts } from "@/components/social-publish-inbox";
import { ExtraCapturesButton, ExtraCapturesPanel } from "@/components/extra-captures";
import { CLOSED_DAY_MESSAGE, isEditableDay } from "@/lib/evidence";

// Identificador con el que se guardan los logs y la evidencia de la CM
const CM_ID = "valentina-c";

interface CommunityDailyViewProps {
  initialProjectName?: string;
  onProjectChange?: (project: string) => void;
}

export type CommunityDailyCounts = {
  historiaOrganica: number;
  historiaProducto: number;
  historiaInteractiva: number;
  feedOrganico: number;
  feedCreativo: number;
  videoTestimonio: number;
  carrusel: number;
  post: number;
  tiktok: number;
};

interface FormatItemConfig {
  key: keyof CommunityDailyCounts;
  label: string;
  category: "historias" | "feed" | "tiktok";
  icon: any;
  color: string;
  bgSoft: string;
  weeklyTargets: Record<string, number>;
}

const ALL_FORMATS: FormatItemConfig[] = [
  // Historias
  {
    key: "historiaOrganica",
    label: "Historia video orgánico",
    category: "historias",
    icon: Film,
    color: "#ec4899",
    bgSoft: "bg-pink-500/10 text-pink-500",
    weeklyTargets: { "Casa Luifer": 7, Montana: 5 },
  },
  {
    key: "historiaProducto",
    label: "Producto (Foto)",
    category: "historias",
    icon: ImageIcon,
    color: "#f59e0b",
    bgSoft: "bg-amber-500/10 text-amber-500",
    weeklyTargets: { "Casa Luifer": 7, Montana: 5 },
  },
  {
    key: "historiaInteractiva",
    label: "Interactivas",
    category: "historias",
    icon: MessageSquare,
    color: "#f97316",
    bgSoft: "bg-orange-500/10 text-orange-500",
    weeklyTargets: { "Casa Luifer": 7, Montana: 5 },
  },
  // Feed
  {
    key: "feedOrganico",
    label: "Video Orgánico",
    category: "feed",
    icon: Tv,
    color: "#6366f1",
    bgSoft: "bg-indigo-500/10 text-indigo-500",
    weeklyTargets: { "Casa Luifer": 12, Montana: 8 },
  },
  {
    key: "feedCreativo",
    label: "Video Creativo",
    category: "feed",
    icon: Sparkles,
    color: "#8b5cf6",
    bgSoft: "bg-purple-500/10 text-purple-500",
    weeklyTargets: { "Casa Luifer": 9, Montana: 6 },
  },
  {
    key: "videoTestimonio",
    label: "Testimonios",
    category: "feed",
    icon: Mic,
    color: "#14b8a6",
    bgSoft: "bg-teal-500/10 text-teal-500",
    weeklyTargets: { "Casa Luifer": 7, Montana: 5 },
  },
  {
    key: "carrusel",
    label: "Carruseles",
    category: "feed",
    icon: LayoutGrid,
    color: "#10b981",
    bgSoft: "bg-emerald-500/10 text-emerald-500",
    weeklyTargets: { "Casa Luifer": 4, Montana: 3 },
  },
  {
    key: "post",
    label: "Post imagen",
    category: "feed",
    icon: Share2,
    color: "#3b82f6",
    bgSoft: "bg-blue-500/10 text-blue-500",
    weeklyTargets: { "Casa Luifer": 3, Montana: 2 },
  },
  // TikToks específicos por proyecto
  {
    key: "tiktok",
    label: "Videos TikTok",
    category: "tiktok",
    icon: Video,
    color: "#06b6d4",
    bgSoft: "bg-cyan-500/10 text-cyan-500",
    weeklyTargets: { "Casa Luifer": 5, Montana: 5 },
  },
];

const PROJECT_TARGETS: Record<string, number> = {
  "Casa Luifer": 61, // 56 instagram + 5 tiktok
  Montana: 44, // 39 instagram + 5 tiktok
};

function getMondayToFriday(date: Date): Date[] {
  const d = new Date(date);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);

  const days: Date[] = [];
  for (let i = 0; i < 5; i++) {
    const nextDay = new Date(monday);
    nextDay.setDate(monday.getDate() + i);
    days.push(nextDay);
  }
  return days;
}

function toISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const MONTH_NAMES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
];

const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DAY_LETTERS = ["L", "M", "M", "J", "V"];

export function CommunityDailyView({
  initialProjectName = "Casa Luifer",
  onProjectChange,
}: CommunityDailyViewProps) {
  const [currentProjectName, setCurrentProjectName] = useState(initialProjectName);

  useEffect(() => {
    if (initialProjectName && initialProjectName !== currentProjectName) {
      setCurrentProjectName(initialProjectName);
    }
  }, [initialProjectName]);

  const handleSelectProject = (proj: string) => {
    setCurrentProjectName(proj);
    onProjectChange?.(proj);
  };

  // Fecha seleccionada y Calendario
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [showCalendarPopover, setShowCalendarPopover] = useState(false);

  // Tab activo: "diario" o "resumen_semanal"
  const [activeTab, setActiveTab] = useState<"diario" | "resumen">("diario");

  // Contadores diarios
  const [counts, setCounts] = useState<CommunityDailyCounts>({
    historiaOrganica: 0,
    historiaProducto: 0,
    historiaInteractiva: 0,
    feedOrganico: 0,
    feedCreativo: 0,
    videoTestimonio: 0,
    carrusel: 0,
    post: 0,
    tiktok: 0,
  });

  // Logs semanales
  const [weeklyLogs, setWeeklyLogs] = useState<Record<string, DailyCommunityLog>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dayLoaded, setDayLoaded] = useState(false);
  const [hadLog, setHadLog] = useState(false); // el día ya tenía un registro guardado
  // El aviso y el rojo SOLO aparecen después de pulsar "Guardar día" (no al pulsar "+")
  const [attemptedSave, setAttemptedSave] = useState(false);
  const [showEvidenceModal, setShowEvidenceModal] = useState(false);
  const [brandCounts, setBrandCounts] = useState<BrandCounts>({ CL: { done: 0, total: 0 }, MT: { done: 0, total: 0 } });

  // Estado adicional para TikTok del otro proyecto
  const [otherProjectTiktok, setOtherProjectTiktok] = useState<number>(0);
  const [otherWeeklyTiktok, setOtherWeeklyTiktok] = useState<number>(0);
  const otherProjectName = currentProjectName === "Casa Luifer" ? "Montana" : "Casa Luifer";

  // Evidencia (capturas) del día, en Supabase: ambas marcas del mismo día
  const [evidenceItems, setEvidenceItems] = useState<EvidenceItem[]>([]);
  const [evidenceLoaded, setEvidenceLoaded] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{ url: string; title: string; urls?: string[]; index?: number } | null>(null);
  const stepPreview = (d: number) =>
    setPreviewModal((v) => {
      if (!v?.urls || v.urls.length < 2) return v;
      const index = ((v.index ?? 0) + d + v.urls.length) % v.urls.length;
      return { ...v, index, url: v.urls[index] };
    });

  // Contenido adicional de la semana (registrado) y capturas adicionales que Lizz adjuntó en la semana
  const [weekExtras, setWeekExtras] = useState<ExtraContentItem[]>([]);
  const [weekExtraEv, setWeekExtraEv] = useState<EvidenceItem[]>([]);
  const [extraOpen, setExtraOpen] = useState<Record<string, boolean>>({});
  const toggleExtra = (project: string, section: string) => setExtraOpen((p) => ({ ...p, [`${project}|${section}`]: !p[`${project}|${section}`] }));
  const extraBtn = (project: string, section: "historias" | "feed" | "tiktok") => (
    <ExtraCapturesButton
      allowed={extraAllowed(project, section)}
      count={extraItemsFor(project, section).length}
      open={!!extraOpen[`${project}|${section}`]}
      onToggle={() => toggleExtra(project, section)}
    />
  );

  // Log completo del OTRO proyecto (para no pisar sus demás formatos al cambiar su TikTok)
  const [otherLog, setOtherLog] = useState<DailyCommunityLog | null>(null);
  const [otherLoaded, setOtherLoaded] = useState(false);
  const [otherDirty, setOtherDirty] = useState(false);

  const weekDays = useMemo(() => getMondayToFriday(selectedDate), [selectedDate]);
  const weekISOStrings = useMemo(() => weekDays.map((d) => toISODate(d)), [weekDays]);
  const currentIso = useMemo(() => toISODate(selectedDate), [selectedDate]);
  // Requisito 4.4: solo el día de hoy es editable; los días pasados son de solo lectura.
  const isEditable = isEditableDay(currentIso);
  // Solo se puede editar/guardar cuando TODO lo del día cargó bien (evita pisar datos con ceros)
  const canSave = dayLoaded && evidenceLoaded && otherLoaded;

  // Cargar registro de hoy y semana
  useEffect(() => {
    let active = true;
    setDayLoaded(false);
    setEvidenceLoaded(false);
    setAttemptedSave(false);
    setShowEvidenceModal(false);
    setOtherLoaded(false);
    setOtherDirty(false);
    setSaveError(null);

    getDailyCommunityLog(currentIso, currentProjectName, "lizz", true).then((log) => {
      if (!active) return;
      setHadLog(!!log);
      if (log) {
        setCounts({
          historiaOrganica: log.formatHistoriaOrganica ?? 0,
          historiaProducto: log.formatHistoriaProducto ?? 0,
          historiaInteractiva: log.formatHistoriaInteractiva ?? 0,
          feedOrganico: log.formatFeedOrganico ?? 0,
          feedCreativo: log.formatFeedCreativo ?? 0,
          videoTestimonio: log.formatVideoTestimonio ?? 0,
          carrusel: log.formatCarrusel ?? 0,
          post: log.formatPost ?? 0,
          tiktok: log.formatTiktok ?? 0,
        });
      } else {
        setCounts({
          historiaOrganica: 0,
          historiaProducto: 0,
          historiaInteractiva: 0,
          feedOrganico: 0,
          feedCreativo: 0,
          videoTestimonio: 0,
          carrusel: 0,
          post: 0,
          tiktok: 0,
        });
      }
      setDayLoaded(true);
    }).catch((e) => {
      if (!active) return;
      console.error(e);
      setSaveError(e instanceof Error ? e.message : "No se pudo cargar el día. Recarga la página.");
    });

    getWeeklyCommunityLogs(weekISOStrings, currentProjectName).then((res) => {
      if (!active) return;
      setWeeklyLogs(res);
    });

    // Cargar también TikTok del otro proyecto
    getDailyCommunityLog(currentIso, otherProjectName, "lizz", true).then((log) => {
      if (!active) return;
      setOtherLog(log);
      setOtherProjectTiktok(log?.formatTiktok ?? 0);
      setOtherLoaded(true);
    }).catch((e) => {
      if (!active) return;
      console.error(e);
      setSaveError(e instanceof Error ? e.message : "No se pudo cargar el otro proyecto. Recarga la página.");
    });
    getWeeklyCommunityLogs(weekISOStrings, otherProjectName).then((res) => {
      if (!active) return;
      let sum = 0;
      Object.values(res).forEach((l) => {
        sum += l.formatTiktok ?? 0;
      });
      setOtherWeeklyTiktok(sum);
    });

    // Evidencia del día desde Supabase (ambos proyectos)
    getEvidence([currentIso], CM_ID).then((items) => {
      if (!active) return;
      setEvidenceItems(items);
      setEvidenceLoaded(true);
    }).catch((e) => {
      if (!active) return;
      console.error(e);
      setSaveError(e instanceof Error ? e.message : "No se pudo cargar la evidencia. Recarga la página.");
    });

    return () => {
      active = false;
    };
  }, [currentIso, currentProjectName, otherProjectName, weekISOStrings]);

  useEffect(() => {
    let active = true;
    getExtraContent({ dates: weekISOStrings })
      .then((x) => active && setWeekExtras(x.filter((i) => i.status !== "anulado")))
      .catch((e) => console.error(e));
    getEvidence(weekISOStrings, CM_ID)
      .then((items) => active && setWeekExtraEv(items.filter((i) => i.formatKey.startsWith("extra_"))))
      .catch((e) => console.error(e));
    return () => {
      active = false;
    };
  }, [weekISOStrings]);

  // Piezas adicionales documentadas en la semana para una sección y marca (Lizz + Samuel + Miguel)
  const extraAllowed = (project: string, section: "historias" | "feed" | "tiktok") =>
    weekExtras
      .filter((x) => x.projectName === project && extraCategory(x.formatKey, x.formatLabel) === section)
      .reduce((n, x) => n + x.quantity, 0);
  const extraItemsFor = (project: string, section: string) =>
    weekExtraEv.filter((e) => e.projectName === project && e.formatKey === `extra_${section}`);

  const handleExtraFiles = async (project: string, section: string, files: File[]) => {
    if (!isEditable) {
      setSaveError(CLOSED_DAY_MESSAGE);
      return;
    }
    setSaveError(null);
    setUploadingKey(`${project}|extra_${section}`);
    for (const file of files) {
      try {
        const item = await addEvidence(file, { date: currentIso, ownerId: CM_ID, projectName: project, formatKey: `extra_${section}` });
        setWeekExtraEv((prev) => [...prev, item]);
      } catch (e) {
        console.error(e);
        setSaveError(e instanceof Error ? e.message : "No se pudo adjuntar la captura adicional.");
      }
    }
    setUploadingKey(null);
  };

  const handleExtraRemove = async (item: EvidenceItem) => {
    try {
      await deleteEvidence(item);
      setWeekExtraEv((prev) => prev.filter((e) => e.id !== item.id));
    } catch (e) {
      console.error(e);
      setSaveError(e instanceof Error ? e.message : "No se pudo eliminar la captura adicional.");
    }
  };

  // El TikTok del otro proyecto ya NO se autoguarda poniendo en 0 el resto de formatos
  // (eso borraba el registro de ese proyecto). Se guarda con "Guardar día", fusionando.
  // Autoguardado: cada +/− marca el día como pendiente y se guarda solo tras una pausa corta.
  const autoDirty = useRef(false);
  const handleOtherTiktokChange = (delta: number) => {
    if (!isEditable || !canSave) return;
    setOtherProjectTiktok((v) => Math.max(0, v + delta));
    setOtherDirty(true);
    autoDirty.current = true;
  };

  const handleIncrement = (key: keyof CommunityDailyCounts) => {
    if (!isEditable || !canSave) return;
    setCounts((prev) => ({ ...prev, [key]: prev[key] + 1 }));
    autoDirty.current = true;
  };

  const handleDecrement = (key: keyof CommunityDailyCounts) => {
    if (!isEditable || !canSave) return;
    setCounts((prev) => ({ ...prev, [key]: Math.max(0, prev[key] - 1) }));
    autoDirty.current = true;
  };

  // ── Evidencia (requisito 4.4) ──
  const evFor = (project: string, key: string) =>
    evidenceItems.filter((e) => e.projectName === project && e.formatKey === key);

  const formatLabel = (key: string) => ALL_FORMATS.find((f) => f.key === key)?.label ?? key;

  // Con el nuevo flujo, la captura que sube Lizz es SOLO la del video de TikTok (historias y feed
  // llegan con la captura del diseñador y Lizz los marca como subidos).
  const missingCurrent = useMemo<string[]>(
    () =>
      counts.tiktok > 0 && !evidenceItems.some((e) => e.projectName === currentProjectName && e.formatKey === "tiktok")
        ? ["tiktok"]
        : [],
    [counts.tiktok, evidenceItems, currentProjectName]
  );
  const otherTiktokMissing =
    otherProjectTiktok > 0 && !evidenceItems.some((e) => e.projectName === otherProjectName && e.formatKey === "tiktok");
  const missingCount = missingCurrent.length + (otherTiktokMissing ? 1 : 0);

  const handleEvidenceFiles = async (project: string, key: string, files: File[]) => {
    if (!isEditable) {
      setSaveError(CLOSED_DAY_MESSAGE);
      return;
    }
    setSaveError(null);
    setUploadingKey(`${project}|${key}`);
    for (const file of files) {
      try {
        const item = await addEvidence(file, { date: currentIso, ownerId: CM_ID, projectName: project, formatKey: key });
        setEvidenceItems((prev) => [...prev, item]);
        window.dispatchEvent(new Event("daily_log_updated"));
      } catch (e) {
        console.error(e);
        setSaveError(e instanceof Error ? e.message : "No se pudo adjuntar la captura.");
      }
    }
    setUploadingKey(null);
  };

  const handleEvidenceRemove = async (item: EvidenceItem) => {
    try {
      await deleteEvidence(item);
      setEvidenceItems((prev) => prev.filter((e) => e.id !== item.id));
      window.dispatchEvent(new Event("daily_log_updated"));
    } catch (e) {
      console.error(e);
      setSaveError(e instanceof Error ? e.message : "No se pudo eliminar la captura.");
    }
  };

  const handleSaveDay = async () => {
    if (!canSave) return;
    if (!isEditable) {
      setSaveError(CLOSED_DAY_MESSAGE);
      return;
    }
    if (missingCount > 0) {
      // Recién aquí (al guardar) se marcan en rojo los formatos y se muestra el modal
      setAttemptedSave(true);
      setSaveError(null);
      return;
    }
    // Un día nuevo sin ninguna pieza no se puede guardar (no habría evidencia que respalde nada)
    if (!hadLog && Object.values(counts).every((n) => n === 0) && otherProjectTiktok === 0) {
      setSaveError("No hay piezas registradas. Suma al menos una pieza y adjunta su captura de pantalla para guardar el día.");
      return;
    }
    await persistDay();
  };

  /** Guarda los conteos del día (y el TikTok de la otra marca si cambió). Lo usan el botón y el autoguardado. */
  // Día/marca visibles ahora mismo: un guardado que termina tarde (de otro día) no debe tocar el estado actual
  const viewKeyRef = useRef("");
  viewKeyRef.current = `${currentIso}|${currentProjectName}`;
  const persistDay = async () => {
    const myKey = `${currentIso}|${currentProjectName}`;
    const stillHere = () => viewKeyRef.current === myKey;
    setIsSaving(true);
    setSavedSuccess(false);
    setSaveError(null);

    try {
      const saved = await saveDailyCommunityLog({
        date: currentIso,
        cmId: "valentina-c",
        cmName: "Lizz",
        projectName: currentProjectName,
        formatHistoriaOrganica: counts.historiaOrganica,
        formatHistoriaProducto: counts.historiaProducto,
        formatHistoriaInteractiva: counts.historiaInteractiva,
        formatFeedOrganico: counts.feedOrganico,
        formatFeedCreativo: counts.feedCreativo,
        formatVideoTestimonio: counts.videoTestimonio,
        formatCarrusel: counts.carrusel,
        formatPost: counts.post,
        formatTiktok: counts.tiktok,
      });

      if (stillHere()) {
        setHadLog(true);
        setAttemptedSave(false);
      }
      setWeeklyLogs((prev) => ({
        ...prev,
        [currentIso]: saved,
      }));

      // TikTok del otro proyecto: se fusiona con SU log existente para no borrar sus otros formatos
      if (otherDirty) {
        const savedOther = await saveDailyCommunityLog({
          date: currentIso,
          cmId: CM_ID,
          cmName: "Lizz",
          projectName: otherProjectName,
          formatHistoriaOrganica: otherLog?.formatHistoriaOrganica ?? 0,
          formatHistoriaProducto: otherLog?.formatHistoriaProducto ?? 0,
          formatHistoriaInteractiva: otherLog?.formatHistoriaInteractiva ?? 0,
          formatFeedOrganico: otherLog?.formatFeedOrganico ?? 0,
          formatFeedCreativo: otherLog?.formatFeedCreativo ?? 0,
          formatVideoTestimonio: otherLog?.formatVideoTestimonio ?? 0,
          formatCarrusel: otherLog?.formatCarrusel ?? 0,
          formatPost: otherLog?.formatPost ?? 0,
          formatTiktok: otherProjectTiktok,
        });
        if (stillHere()) {
          setOtherLog(savedOther);
          setOtherDirty(false);
        }
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("daily_log_updated"));
      }

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err) {
      console.error("Error al guardar día:", err);
      setSaveError(err instanceof Error ? err.message : "No se pudo guardar. Intenta de nuevo.");
    } finally {
      setIsSaving(false);
    }
  };

  // Autoguardado de los contadores: 600 ms después del último +/−, en cola para no pisar guardados.
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const pendingSave = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!autoDirty.current || !canSave || !isEditable) return;
    const run = () => {
      pendingSave.current = null;
      autoDirty.current = false;
      saveChain.current = saveChain.current.then(() => persistDay());
    };
    pendingSave.current = run;
    const t = setTimeout(run, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counts, otherProjectTiktok]);
  // Si cambia el día con un guardado pendiente, se guarda de inmediato (con los datos del día anterior).
  useEffect(() => () => pendingSave.current?.(), [currentIso, currentProjectName]);

  // Totales acumulados de la semana por formato
  const weeklyTotalsByFormat = useMemo(() => {
    const totals: Record<keyof CommunityDailyCounts, number> = {
      historiaOrganica: 0,
      historiaProducto: 0,
      historiaInteractiva: 0,
      feedOrganico: 0,
      feedCreativo: 0,
      videoTestimonio: 0,
      carrusel: 0,
      post: 0,
      tiktok: 0,
    };

    weekISOStrings.forEach((dateKey) => {
      if (dateKey === currentIso) {
        totals.historiaOrganica += counts.historiaOrganica;
        totals.historiaProducto += counts.historiaProducto;
        totals.historiaInteractiva += counts.historiaInteractiva;
        totals.feedOrganico += counts.feedOrganico;
        totals.feedCreativo += counts.feedCreativo;
        totals.videoTestimonio += counts.videoTestimonio;
        totals.carrusel += counts.carrusel;
        totals.post += counts.post;
        totals.tiktok += counts.tiktok;
      } else {
        const log = weeklyLogs[dateKey];
        if (log) {
          totals.historiaOrganica += log.formatHistoriaOrganica ?? 0;
          totals.historiaProducto += log.formatHistoriaProducto ?? 0;
          totals.historiaInteractiva += log.formatHistoriaInteractiva ?? 0;
          totals.feedOrganico += log.formatFeedOrganico ?? 0;
          totals.feedCreativo += log.formatFeedCreativo ?? 0;
          totals.videoTestimonio += log.formatVideoTestimonio ?? 0;
          totals.carrusel += log.formatCarrusel ?? 0;
          totals.post += log.formatPost ?? 0;
          totals.tiktok += log.formatTiktok ?? 0;
        }
      }
    });

    return totals;
  }, [weekISOStrings, currentIso, counts, weeklyLogs]);

  const totalHoy = useMemo(() => {
    return Object.values(counts).reduce((acc, v) => acc + v, 0);
  }, [counts]);

  const totalSemana = useMemo(() => {
    return Object.values(weeklyTotalsByFormat).reduce((acc, v) => acc + v, 0);
  }, [weeklyTotalsByFormat]);

  const metaSemanalTotal = PROJECT_TARGETS[currentProjectName] ?? 56;
  const avanceSemanalPct = Math.min(100, Math.round((totalSemana / metaSemanalTotal) * 100));

  // Título dinámico para el formato TikTok según la marca
  const tiktokLabel =
    currentProjectName === "Casa Luifer" ? "Videos TikTok Casa Luifer" : "Videos TikTok Montana";

  // ── Vista "Hoy" (bandeja + conteo) ──
  const todayIso = toISODate(new Date());
  const brandCode = currentProjectName === "Montana" ? "MT" : "CL";
  const dateLabel = `${DAY_NAMES[selectedDate.getDay()]} ${selectedDate.getDate()} ${MONTH_NAMES[selectedDate.getMonth()].slice(0, 3)}`;
  // Navegación entre semanas: se mantiene el mismo día de la semana (sin pasar de hoy)
  const isCurrentWeek = weekISOStrings.includes(todayIso) || weekISOStrings[0] > todayIso;
  const shiftWeek = (n: number) => {
    const d = new Date(selectedDate);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + 7 * n);
    setSelectedDate(toISODate(d) > todayIso ? new Date() : d);
  };
  const weekLabel = `${weekDays[0].getDate()}–${weekDays[4].getDate()} ${MONTH_NAMES[weekDays[4].getMonth()].slice(0, 3)}`;
  const tiktokMissingFor = (project: string) => (project === currentProjectName ? missingCurrent.length > 0 : otherTiktokMissing);
  const firstMissingTiktok = missingCurrent.length > 0 ? currentProjectName : otherTiktokMissing ? otherProjectName : null;
  const goToTiktok = (project: string) =>
    document.getElementById(`tiktok-${project === "Montana" ? "MT" : "CL"}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  const extraSections = (["historias", "feed", "tiktok"] as const).filter((s) => extraAllowed(currentProjectName, s) > 0);
  const extraAllowedTotal = extraSections.reduce((n, s) => n + extraAllowed(currentProjectName, s), 0);
  const extraUsedTotal = extraSections.reduce((n, s) => n + extraItemsFor(currentProjectName, s).length, 0);
  const extrasOpen = extraSections.some((s) => extraOpen[`${currentProjectName}|${s}`]);

  const MiniCounter = ({ value, onMinus, onPlus, wide }: { value: number; onMinus: () => void; onPlus: () => void; wide?: boolean }) => (
    <div className={`flex items-center gap-0.5 p-[3px] ${wide ? "w-full justify-between bg-surface rounded-[14px]" : "bg-surface-2 rounded-2xl shrink-0"}`}>
      <button
        type="button"
        onClick={onMinus}
        disabled={!isEditable || !canSave || value <= 0}
        aria-label="Restar"
        className={`${wide ? "w-6 h-6 bg-surface-2" : "w-[26px] h-[26px] bg-surface"} rounded-full flex items-center justify-center text-text-secondary cursor-pointer hover:scale-110 active:scale-90 transition disabled:opacity-40 disabled:hover:scale-100`}
      >
        <Minus className="w-3 h-3" />
      </button>
      <span className={`${wide ? "" : "w-[22px]"} text-center text-[14px] font-extrabold select-none tabular-nums ${value > 0 ? "text-text-primary" : "text-text-tertiary"}`}>{value}</span>
      <button
        type="button"
        onClick={onPlus}
        disabled={!isEditable || !canSave}
        aria-label="Sumar"
        className={`${wide ? "w-6 h-6" : "w-[26px] h-[26px]"} rounded-full bg-[#D9CCF7] text-[#3F2A88] flex items-center justify-center cursor-pointer hover:scale-110 active:scale-90 transition disabled:opacity-40 disabled:hover:scale-100`}
      >
        <Plus className="w-3 h-3" />
      </button>
    </div>
  );

  const fmtRow = (fmt: FormatItemConfig) => {
    const target = fmt.weeklyTargets[currentProjectName] ?? 5;
    const week = weeklyTotalsByFormat[fmt.key];
    const pct = target > 0 ? Math.min(100, (week / target) * 100) : 0;
    return (
      <div key={fmt.key} className="flex items-center gap-2.5 py-1">
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="text-[13px] font-semibold text-text-primary truncate">{fmt.label}</span>
          <div className="flex items-center gap-1.5">
            <div className="flex-1 h-1.5 rounded-[3px] bg-surface-2 overflow-hidden">
              <div className="h-full rounded-[3px] bg-[#B9A3EC] transition-all duration-500" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[10px] font-bold text-text-tertiary tabular-nums">
              {week}/{target}
            </span>
          </div>
        </div>
        <MiniCounter value={counts[fmt.key]} onMinus={() => handleDecrement(fmt.key)} onPlus={() => handleIncrement(fmt.key)} />
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-bg overflow-y-auto pb-12">
      <div className="px-5 lg:px-7 pt-6 pb-7 w-full max-w-[1500px] mx-auto flex flex-col gap-[18px]">
        {/* ── TOP BAR ── */}
        <div className="flex flex-wrap items-center gap-3.5">
          {/* Selector de marca con conteo publicadas/total */}
          <div className="flex gap-1 p-[5px] rounded-[26px] bg-surface shadow-[0_2px_5px_rgba(17,17,19,0.05)]">
            {(["Casa Luifer", "Montana"] as const).map((proj) => {
              const on = proj === currentProjectName;
              const c = brandCounts[proj === "Montana" ? "MT" : "CL"];
              return (
                <button
                  key={proj}
                  type="button"
                  onClick={() => handleSelectProject(proj)}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-[22px] text-[14px] font-bold cursor-pointer transition ${
                    on ? "bg-[#B9A3EC] text-[#3F2A88]" : "text-text-primary hover:bg-surface-2"
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${proj === "Montana" ? "bg-[#3B82F6]" : "bg-[#3F2A88]"}`} />
                  {proj}
                  <span className={`px-2 py-0.5 rounded-xl text-[11px] font-bold tabular-nums ${on ? "bg-white/20 text-white" : "bg-surface-2 text-text-secondary"}`}>
                    {c.done}/{c.total}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Días L–V */}
          <div className="flex items-center gap-1 p-[5px] rounded-[26px] bg-surface shadow-[0_2px_5px_rgba(17,17,19,0.05)]">
            <button
              type="button"
              onClick={() => shiftWeek(-1)}
              aria-label="Semana anterior"
              title="Semana anterior"
              className="w-8 h-8 rounded-full flex items-center justify-center text-text-secondary hover:bg-surface-2 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {weekDays.map((d, idx) => {
              const iso = weekISOStrings[idx];
              const on = iso === currentIso;
              const future = iso > todayIso;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelectedDate(new Date(iso + "T12:00:00"))}
                  className={`w-[52px] py-1.5 rounded-[20px] flex flex-col items-center cursor-pointer transition ${
                    on ? "bg-[#D9CCF7]" : "hover:bg-surface-2"
                  } ${future && !on ? "opacity-45" : ""}`}
                >
                  <span className={`text-[10px] font-bold ${on ? "text-[#3F2A88]" : "text-text-tertiary"}`}>{DAY_LETTERS[idx]}</span>
                  <span className={`text-[14px] font-bold ${on ? "text-[#3F2A88]" : "text-text-primary"}`}>{d.getDate()}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => shiftWeek(1)}
              disabled={isCurrentWeek}
              aria-label="Semana siguiente"
              title="Semana siguiente"
              className="w-8 h-8 rounded-full flex items-center justify-center text-text-secondary hover:bg-surface-2 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {!isCurrentWeek && (
              <button
                type="button"
                onClick={() => setSelectedDate(new Date())}
                className="ml-1 px-3 h-8 rounded-[18px] bg-[#D9CCF7] text-[#3F2A88] text-[11.5px] font-bold cursor-pointer hover:bg-[#CBB9F3]"
              >
                Hoy
              </button>
            )}
          </div>

          <div className="flex-1 min-w-[160px] flex flex-col gap-0.5">
            <span className="text-[18px] font-bold text-text-primary whitespace-nowrap">{dateLabel}</span>
            <span className="text-[12px] text-text-tertiary whitespace-nowrap">
              {isEditable ? "Editable hasta hoy" : "🔒 Solo lectura"} · semana {weekLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab(activeTab === "diario" ? "resumen" : "diario")}
            className="h-10 px-4 rounded-[20px] bg-surface text-[12.5px] font-semibold text-text-secondary hover:text-text-primary shadow-[0_2px_5px_rgba(17,17,19,0.05)] cursor-pointer transition"
          >
            {activeTab === "diario" ? "Resumen semanal" : "Volver a hoy"}
          </button>

          <ExtraContentButton role="community_manager" ownerId={CM_ID} ownerName="Lizz" />

          <button
            type="button"
            onClick={handleSaveDay}
            disabled={isSaving || !canSave || !isEditable}
            className={`flex items-center gap-2 px-5 py-[13px] rounded-3xl text-[14px] font-bold cursor-pointer transition active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed ${
              savedSuccess ? "bg-emerald-500 text-white" : "bg-[#D9CCF7] text-[#3F2A88] hover:bg-[#CBB9F3]"
            }`}
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {isSaving ? "Guardando..." : savedSuccess ? "¡Guardado!" : "Guardar día"}
          </button>
        </div>

        {/* ── ERROR AL GUARDAR ── */}
        {(attemptedSave && firstMissingTiktok) || saveError ? (
          <div role="alert" className="flex items-center gap-3 px-[18px] py-3.5 rounded-[20px] bg-[#FEE2E2] dark:bg-rose-500/15">
            <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0" />
            <div className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span className="text-[14px] font-extrabold text-[#991B1B] dark:text-rose-300">No se guardó el día</span>
              <span className="text-[12px] text-[#B91C1C] dark:text-rose-300">
                {attemptedSave && firstMissingTiktok
                  ? `Registraste ${firstMissingTiktok === currentProjectName ? counts.tiktok : otherProjectTiktok} TikTok de ${firstMissingTiktok} sin captura. Sube al menos una captura del video de ${firstMissingTiktok} y vuelve a guardar.`
                  : saveError}
              </span>
            </div>
            {attemptedSave && firstMissingTiktok && (
              <button
                type="button"
                onClick={() => goToTiktok(firstMissingTiktok)}
                className="px-3.5 py-[9px] rounded-[18px] bg-[#B91C1C] text-white text-[12px] font-bold cursor-pointer hover:bg-[#991B1B] transition shrink-0"
              >
                Ir a TikTok {firstMissingTiktok}
              </button>
            )}
          </div>
        ) : null}

        {/* ── VISTA HOY ── */}
        {activeTab === "diario" && (
          <div className="flex flex-col xl:flex-row gap-5 items-start">
            <LizzInbox date={currentIso} brand={brandCode} checkerName="Lizz" onCounts={setBrandCounts} />

            {/* Riel de conteo */}
            <div className="w-full xl:w-[360px] shrink-0 flex flex-col gap-3.5">
              {/* Mi conteo de hoy */}
              <div className="rounded-[24px] bg-surface p-5 flex flex-col gap-3 shadow-[0_4px_20px_rgba(17,17,19,0.04)]">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[16px] font-extrabold text-text-primary">Mi conteo de hoy</span>
                    <span className="text-[12px] text-text-tertiary">{currentProjectName} · lo que publicaste</span>
                  </div>
                  <div className="px-3 py-1.5 rounded-2xl bg-[#EFEAFB] dark:bg-[#7C5CD6]/20 flex flex-col items-center">
                    <span className="text-[18px] font-extrabold text-[#5E44B8] dark:text-[#C4B5FD] leading-tight tabular-nums">{totalHoy}</span>
                    <span className="text-[10px] font-semibold text-[#5E44B8] dark:text-[#C4B5FD]">hoy</span>
                  </div>
                </div>
                {(["historias", "feed"] as const).map((sec) => (
                  <div key={sec} className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5 pt-1.5 pb-0.5 text-text-tertiary">
                      {sec === "historias" ? <Smartphone className="w-[13px] h-[13px]" /> : <LayoutGrid className="w-[13px] h-[13px]" />}
                      <span className="text-[10px] font-bold tracking-[1px]">{sec === "historias" ? "HISTORIAS" : "FEED"}</span>
                    </div>
                    {ALL_FORMATS.filter((f) => f.category === sec).map(fmtRow)}
                  </div>
                ))}
              </div>

              {/* TikTok · ambas marcas */}
              <div className="rounded-[24px] bg-surface p-5 flex flex-col gap-3 shadow-[0_4px_20px_rgba(17,17,19,0.04)]">
                <div className="flex items-center gap-2">
                  <div className="w-[30px] h-[30px] rounded-[10px] bg-[#111113] dark:bg-white/10 flex items-center justify-center">
                    <Music2 className="w-3.5 h-3.5 text-white" />
                  </div>
                  <span className="flex-1 text-[14px] font-extrabold text-text-primary">TikTok · ambas marcas</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(["Casa Luifer", "Montana"] as const).map((project) => {
                    const isCurrent = project === currentProjectName;
                    const value = isCurrent ? counts.tiktok : otherProjectTiktok;
                    const weekValue = isCurrent ? weeklyTotalsByFormat.tiktok : otherWeeklyTiktok + otherProjectTiktok;
                    const items = evFor(project, "tiktok");
                    const missing = attemptedSave && tiktokMissingFor(project);
                    const change = (delta: number) => {
                      if (isCurrent) delta > 0 ? handleIncrement("tiktok") : handleDecrement("tiktok");
                      else handleOtherTiktokChange(delta);
                    };
                    const uploading = uploadingKey === `${project}|tiktok`;
                    return (
                      <div
                        key={project}
                        id={`tiktok-${project === "Montana" ? "MT" : "CL"}`}
                        className={`rounded-[18px] p-3 flex flex-col gap-2 ${
                          project === "Montana" ? "bg-[#DBEAFE] dark:bg-blue-500/15" : "bg-[#EFEAFB] dark:bg-[#7C5CD6]/15"
                        } ${missing ? "ring-2 ring-[#F87171]" : ""}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[12px] font-bold text-text-primary">{project}</span>
                          <span className="text-[10px] font-bold text-text-tertiary tabular-nums">{weekValue}/5</span>
                        </div>
                        <MiniCounter wide value={value} onMinus={() => change(-1)} onPlus={() => change(1)} />
                        {items.length > 0 ? (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewModal({ url: items[0].url, title: `TikTok · ${project}`, urls: items.map((it) => it.url), index: 0 })}
                              title="Ver captura"
                              className="group relative flex-1 h-[52px] rounded-xl overflow-hidden bg-surface-2 cursor-zoom-in"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={items[0].url} alt={`Captura TikTok ${project}`} className="absolute inset-0 w-full h-full object-cover object-center transition duration-300 group-hover:scale-110" />
                              <span className="absolute inset-0 bg-black/25 group-hover:bg-black/40 transition" />
                              <span className="relative z-10 h-full flex items-center justify-center gap-1 text-[11px] font-bold text-white drop-shadow">
                                <ImageIcon className="w-3.5 h-3.5" />
                                {items.length} {items.length === 1 ? "captura" : "capturas"}
                              </span>
                            </button>
                            {isEditable && (
                              <div className="flex flex-col gap-1">
                                <label className="w-6 h-6 rounded-lg bg-surface text-text-secondary flex items-center justify-center cursor-pointer hover:text-text-primary" title="Agregar otra captura">
                                  {uploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                                  <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) handleEvidenceFiles(project, "tiktok", f); }} />
                                </label>
                                <button type="button" onClick={() => handleEvidenceRemove(items[items.length - 1])} className="w-6 h-6 rounded-lg bg-surface text-text-secondary flex items-center justify-center cursor-pointer hover:text-rose-600" title="Quitar última captura">
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <label
                            className={`h-[52px] rounded-xl border-[1.5px] border-dashed flex items-center justify-center gap-1.5 text-[11px] font-semibold transition ${
                              missing ? "bg-[#FEE2E2] border-[#F87171] text-[#B91C1C]" : "bg-surface border-[#D7D7DC] dark:border-white/20 text-text-secondary hover:border-[#B9A3EC]"
                            } ${isEditable ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}
                          >
                            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageUp className="w-3.5 h-3.5" />}
                            {missing ? "Falta captura" : "Subir captura"}
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              disabled={!isEditable}
                              className="hidden"
                              onChange={(e) => {
                                const f = Array.from(e.target.files ?? []);
                                e.target.value = "";
                                if (f.length) handleEvidenceFiles(project, "tiktok", f);
                              }}
                            />
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Capturas adicionales */}
              <div className="rounded-[20px] bg-surface flex flex-col">
                <button
                  type="button"
                  onClick={() => extraSections.forEach((s) => setExtraOpen((p) => ({ ...p, [`${currentProjectName}|${s}`]: !extrasOpen })))}
                  disabled={extraSections.length === 0}
                  className="flex items-center gap-2.5 px-4 py-3 text-left cursor-pointer disabled:cursor-default"
                >
                  <FilePlus className="w-4 h-4 text-[#7C5CD6] shrink-0" />
                  <div className="flex-1 min-w-0 flex flex-col gap-px">
                    <span className="text-[12px] font-bold text-text-primary">Capturas adicionales</span>
                    <span className="text-[11px] text-text-tertiary truncate">
                      {extraAllowedTotal === 0
                        ? "Sin contenido adicional esta semana"
                        : `${extraAllowedTotal} extra registrado${extraAllowedTotal === 1 ? "" : "s"} en ${extraSections.join(", ")} esta semana`}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-[20px] text-[11px] font-semibold tabular-nums ${
                      extraUsedTotal >= extraAllowedTotal ? "bg-[#EAF0FD] text-[#3B5BCC]" : "bg-[#FFF3DC] text-[#B45309]"
                    }`}
                  >
                    {extraUsedTotal}/{extraAllowedTotal}
                  </span>
                </button>
                {extraSections.map((s) => (
                  <div key={s} className={extraOpen[`${currentProjectName}|${s}`] ? "px-3 pb-3" : ""}>
                    <ExtraCapturesPanel
                      open={!!extraOpen[`${currentProjectName}|${s}`]}
                      title={s === "historias" ? "Historias" : s === "feed" ? "Feed" : "TikTok"}
                      project={currentProjectName}
                      allowed={extraAllowed(currentProjectName, s)}
                      items={extraItemsFor(currentProjectName, s)}
                      canEdit={isEditable}
                      uploading={uploadingKey === `${currentProjectName}|extra_${s}`}
                      onFiles={(files) => handleExtraFiles(currentProjectName, s, files)}
                      onRemove={handleExtraRemove}
                      onPreview={(url, title) => setPreviewModal({ url, title })}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "resumen" && <LizzWeeklyReport initialDate={selectedDate} />}
      </div>

      <EvidenceRequiredModal
        open={showEvidenceModal}
        missing={[
          ...missingCurrent.map((k) => `${formatLabel(k)} · ${currentProjectName}`),
          ...(otherTiktokMissing ? [`Videos TikTok · ${otherProjectName}`] : []),
        ]}
        onClose={() => setShowEvidenceModal(false)}
      />

      {/* Modal para ver captura de Historias en pantalla completa */}
      {previewModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setPreviewModal(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") stepPreview(-1);
            if (e.key === "ArrowRight") stepPreview(1);
            if (e.key === "Escape") setPreviewModal(null);
          }}
          tabIndex={-1}
          ref={(el) => el?.focus()}
        >
          <div
            className="relative max-w-lg w-full bg-surface rounded-3xl p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3 px-1">
              <span className="text-sm font-bold text-text-primary">
                {previewModal.title} · {currentProjectName}
              </span>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="w-8 h-8 rounded-full bg-surface-2 flex items-center justify-center text-text-secondary hover:text-text-primary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="relative">
              <img
                src={previewModal.url}
                alt={previewModal.title}
                className="w-full max-h-[75vh] object-contain rounded-2xl bg-black/5"
              />
              {previewModal.urls && previewModal.urls.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Imagen anterior"
                    onClick={() => stepPreview(-1)}
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 text-white flex items-center justify-center cursor-pointer hover:bg-black/75 hover:scale-110 transition"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Imagen siguiente"
                    onClick={() => stepPreview(1)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 text-white flex items-center justify-center cursor-pointer hover:bg-black/75 hover:scale-110 transition"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <span className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-black/60 text-white text-[11px] font-bold tabular-nums">
                    {(previewModal.index ?? 0) + 1} / {previewModal.urls.length}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
