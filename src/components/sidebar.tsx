"use client";

import { motion } from "motion/react";
import {
  Share2,
  Users,
  FolderKanban,
  ListChecks,
  ChevronsUpDown,
  GitBranch,
  Video,
  Calendar,
  Sparkles,
  LayoutDashboard,
  LogOut,
  Sun,
  Moon,
  Activity,
  Crown,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  History,
  Receipt,
} from "lucide-react";

// Icono SVG oficial de Instagram
function InstagramIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}
import { useEffect, useState } from "react";
import { useTheme } from "@/lib/use-theme";
import { CartLogo } from "@/components/cart-logo";
import { BarChart3, Flame, Palette } from "lucide-react";
import { getDailyCommunityLog, getDailyDesignLog, getDailyVideoLog } from "@/lib/supabase";
import { countPending } from "@/lib/novedades-db";
import { isMiguelProfile, isSamuelProfile } from "@/lib/designer-identity";
import { Plant } from "@/components/plant-decor";
import type { Profile } from "@/lib/types";

const NAV = [
  { id: "organigrama", icon: Share2, label: "Organigrama" },
  { id: "proyectos", icon: FolderKanban, label: "Proyectos" },
  { id: "tareas", icon: ListChecks, label: "Tareas" },
];

const ADMIN_ROLE_VIEWS = [
  { id: "admin_dashboard_lizz", icon: LayoutDashboard, label: "Dashboard Lizz", tag: "Métricas CM", color: "#ec4899" },
  { id: "admin_calendar_lizz", icon: Calendar, label: "Calendario Lizz", tag: "Exclusivo Cris", color: "#ec4899" },
  { id: "admin_view_lizz", icon: Sparkles, label: "Diario Lizz (CM)", tag: "Community", color: "#ec4899" },
  { id: "admin_view_samu", icon: Palette, label: "Vista Samuel", tag: "Diseñador", color: "#8b5cf6" },
  { id: "admin_view_miguel", icon: Palette, label: "Vista Miguel", tag: "Diseñador", color: "#3b82f6" },
  { id: "admin_view_david", icon: Activity, label: "Vista David", tag: "Director", color: "#10b981" },
  { id: "admin_view_andres", icon: Video, label: "Vista Andrés", tag: "Audiovisual", color: "#6366f1" },
];

const ROLE_LABELS: Record<string, string> = {
  admin: "Administrador",
  director_area: "Director de área",
  disenador_ai: "Diseñador AI",
  community_manager: "Community Manager",
  creador_audiovisual: "Creador Audiovisual AI",
};

/** Calendario de equipo y planificación preventiva en modo consulta (audiovisual y dirección). */
function PlanningReadNav({ activeNav, onSelectNav }: { activeNav: string; onSelectNav?: (id: string) => void }) {
  const items = [
    { id: "plan_preventiva", icon: CalendarClock, label: "Planificación preventiva" },
    { id: "calendario_equipo", icon: CalendarDays, label: "Calendario de equipo" },
  ];
  return (
    <div className="flex flex-col gap-1 mt-5">
      <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-2">PLANIFICACIÓN</div>
      {items.map(({ id, icon: Icon, label }) => (
        <button
          key={id}
          onClick={() => onSelectNav?.(id)}
          className={`h-10 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${
            activeNav === id ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold shadow-xs" : "text-text-secondary font-medium hover:bg-surface-2"
          }`}
        >
          <Icon className="w-[18px] h-[18px] text-emerald-500" />
          <span className="text-[13px] flex-1">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** Sección "Mis novedades" para los integrantes que reportan (diseñadores y community manager). */
function NovedadesNav({ activeNav, onSelectNav, green = false }: { activeNav: string; onSelectNav?: (id: string) => void; green?: boolean }) {
  const items = [
    { id: "novedad_nueva", icon: CalendarPlus, label: "Reportar novedad" },
    { id: "novedad_historial", icon: History, label: "Mi historial" },
  ];
  return (
    <div className="flex flex-col gap-1 mt-5">
      <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-2">MIS NOVEDADES</div>
      {items.map(({ id, icon: Icon, label }) => (
        <button
          key={id}
          onClick={() => onSelectNav?.(id)}
          className={`h-10 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${
            activeNav === id ? (green ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold shadow-xs" : "bg-violet-500/15 text-violet-700 dark:text-violet-300 font-bold shadow-xs") : "text-text-secondary font-medium hover:bg-surface-2"
          }`}
        >
          <Icon className={`w-[18px] h-[18px] ${green ? "text-emerald-500" : "text-violet-500"}`} />
          <span className="text-[13px] flex-1">{label}</span>
        </button>
      ))}
    </div>
  );
}

interface SidebarProps {
  activeNav?: string;
  onSelectNav?: (navId: string) => void;
  currentRoleView?: "admin" | "audiovisual" | "community" | "designer" | "director";
  profile?: Profile | null;
  onLogout?: () => void;
  activeProjectName?: string;
  onSelectProjectName?: (projectName: string) => void;
}

export function Sidebar({
  activeNav = "organigrama",
  onSelectNav,
  currentRoleView = "admin",
  profile,
  onLogout,
  activeProjectName = "Casa Luifer",
  onSelectProjectName,
}: SidebarProps) {
  const isAudiovisual = currentRoleView === "audiovisual";
  const isCommunity = currentRoleView === "community";
  const isDesigner = currentRoleView === "designer";
  const isDirector = currentRoleView === "director";
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  // Conteos diarios reales para el badge de "Diario de hoy"
  const [cmTodayCount, setCmTodayCount] = useState<number>(0);
  const [avTodayCount, setAvTodayCount] = useState<number>(0);
  const [designerTodayCount, setDesignerTodayCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    const refreshCounts = () => {
      if (isCommunity) {
        getDailyCommunityLog(todayIso, activeProjectName).then((log) => {
          if (!active) return;
          if (log) {
            const total =
              (log.formatHistoriaOrganica ?? 0) +
              (log.formatHistoriaProducto ?? 0) +
              (log.formatHistoriaInteractiva ?? 0) +
              (log.formatFeedOrganico ?? 0) +
              (log.formatFeedCreativo ?? 0) +
              (log.formatVideoTestimonio ?? 0) +
              (log.formatCarrusel ?? 0) +
              (log.formatPost ?? 0);
            setCmTodayCount(total);
          } else {
            setCmTodayCount(0);
          }
        });
      } else if (isAudiovisual) {
        getDailyVideoLog(todayIso, activeProjectName).then((log) => {
          if (!active) return;
          if (log) {
            const total =
              log.formatDisneySub30 +
              log.formatDisneyGala +
              log.formatMovimiento +
              log.formatAvatarYapping;
            setAvTodayCount(total);
          } else {
            setAvTodayCount(0);
          }
        });
      } else if (isDesigner) {
        const designerId = profile?.id || "designer";
        getDailyDesignLog(todayIso, designerId).then((log) => {
          if (!active) return;
          if (log) {
            const total =
              (log.formatClHistorias ?? 0) +
              (log.formatClMovimiento ?? 0) +
              (log.formatClPost ?? 0) +
              (log.formatClHistoriaProducto ?? 0) +
              (log.formatClHistoriaInteractiva ?? 0) +
              (log.formatMtHistorias ?? 0) +
              (log.formatMtCarruseles ?? 0);
            setDesignerTodayCount(total);
          } else {
            setDesignerTodayCount(0);
          }
        });
      }
    };

    refreshCounts();

    if (typeof window !== "undefined") {
      window.addEventListener("daily_log_updated", refreshCounts);
      return () => {
        active = false;
        window.removeEventListener("daily_log_updated", refreshCounts);
      };
    }

    return () => {
      active = false;
    };
  }, [isCommunity, isAudiovisual, isDesigner, activeProjectName, activeNav, profile?.id]);

  // Novedades pendientes de revisión (solo administrador)
  const isAdminView = !isAudiovisual && !isCommunity && !isDesigner && !isDirector;
  const [pendingNovedades, setPendingNovedades] = useState(0);
  useEffect(() => {
    if (!isAdminView) return;
    let active = true;
    const load = () => countPending().then((n) => active && setPendingNovedades(n));
    load();
    window.addEventListener("novedades_updated", load);
    return () => {
      active = false;
      window.removeEventListener("novedades_updated", load);
    };
  }, [isAdminView, activeNav]);

  // Metas diarias sugeridas para cada marca
  const cmDailyTarget = activeProjectName === "Montana" ? 8 : 11;

  // Nombre e iniciales según la vista
  const displayName = isCommunity
    ? (profile?.name ?? "Lizz")
    : isAudiovisual
      ? "Andrés M."
      : isDesigner
        ? (profile?.name ?? "Diseñador")
        : isDirector
          ? (profile?.name ?? (profile?.email?.toLowerCase().includes("david") ? "David S." : "Director"))
          : profile?.name ?? "Cristian A.";

  const roleLabel = isCommunity
    ? "Community Manager"
    : isAudiovisual
      ? "Creador Audiovisual AI"
      : isDesigner
        ? "Diseñador AI"
        : isDirector
          ? "Director de Área"
          : profile
            ? ROLE_LABELS[profile.role] ?? profile.role
            : "Administrador";

  const initials = displayName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <aside className="w-[260px] shrink-0 h-full bg-surface border-r border-[var(--border)] flex flex-col px-5 py-6 gap-6">
      {/* Brand Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-0.5">
          <CartLogo className="h-9 w-[104px]" alt="Cart" />
          <div className="text-[11px] font-medium text-text-tertiary pl-0.5">
            {isAudiovisual || isCommunity ? "Mi diario" : isDirector ? "Seguimiento" : "Mi equipo"}
          </div>
        </div>

        {/* Interruptor de tema claro/oscuro */}
        <button
          onClick={toggleTheme}
          title={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          className="relative w-11 h-6 rounded-full bg-surface-2 border border-border flex items-center px-0.5 cursor-pointer shrink-0"
        >
          <motion.div
            className="w-5 h-5 rounded-full bg-white shadow-sm flex items-center justify-center"
            animate={{ x: isDark ? 18 : 0 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
          >
            {isDark ? (
              <Moon className="w-3 h-3 text-[#4f46e5]" />
            ) : (
              <Sun className="w-3 h-3 text-amber-500" />
            )}
          </motion.div>
        </button>
      </div>

      {/* Si está en la vista de Community Manager */}
      {isCommunity ? (
        <div className="flex flex-col gap-1 flex-1">
          <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-2">
            VISTAS
          </div>

          {/* Dashboard */}
          <button
            onClick={() => onSelectNav?.("dashboard")}
            className={`h-10 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${
              activeNav === "dashboard"
                ? "bg-accent-soft text-text-primary font-bold shadow-xs"
                : "text-text-secondary font-medium hover:bg-surface-2"
            }`}
          >
            <LayoutDashboard className="w-[18px] h-[18px] text-pink-500" />
            <span className="text-[13px] flex-1">Dashboard</span>
          </button>

          {/* Diario de hoy */}
          <button
            onClick={() => onSelectNav?.("diario_hoy")}
            className={`h-10 rounded-[10px] flex items-center justify-between px-3 text-left transition cursor-pointer ${
              activeNav === "diario_hoy"
                ? "bg-accent-soft text-text-primary font-bold shadow-xs"
                : "text-text-secondary font-medium hover:bg-surface-2"
            }`}
          >
            <div className="flex items-center gap-3">
              <Calendar className="w-[18px] h-[18px] text-pink-500" />
              <span className="text-[13px]">Diario de hoy</span>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pink-100/80 text-pink-600 border border-pink-200/50">
              {cmTodayCount}/{cmDailyTarget}
            </span>
          </button>

          {/* Resumen semanal (informe para dirección) */}
          <button
            onClick={() => onSelectNav?.("resumen_semanal")}
            className={`h-10 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${
              activeNav === "resumen_semanal"
                ? "bg-accent-soft text-text-primary font-bold shadow-xs"
                : "text-text-secondary font-medium hover:bg-surface-2"
            }`}
          >
            <BarChart3 className="w-[18px] h-[18px] text-pink-500" />
            <span className="text-[13px] flex-1">Resumen semanal</span>
          </button>

          <NovedadesNav activeNav={activeNav} onSelectNav={onSelectNav} />
        </div>
      ) : isDesigner ? (
        <div className="flex flex-col gap-1 flex-1">
          <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-2">
            VISTAS
          </div>

          {/* Inicio (dashboard): Samuel y Miguel */}
          {(isSamuelProfile(profile) || isMiguelProfile(profile)) && (
            <button
              onClick={() => onSelectNav?.("dashboard")}
              className={`h-10 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${
                activeNav === "dashboard"
                  ? "bg-accent-soft text-text-primary font-bold shadow-xs"
                  : "text-text-secondary font-medium hover:bg-surface-2"
              }`}
            >
              <LayoutDashboard className={`w-[18px] h-[18px] ${isMiguelProfile(profile) ? "text-orange-500" : "text-emerald-500"}`} />
              <span className="text-[13px] flex-1">Inicio</span>
            </button>
          )}

          {/* Plan continuo */}
          <button
            onClick={() => onSelectNav?.("plan_continuo")}
            className={`h-10 rounded-[10px] flex items-center justify-between px-3 text-left transition cursor-pointer ${
              activeNav === "plan_continuo"
                ? "bg-accent-soft text-text-primary font-bold shadow-xs"
                : "text-text-secondary font-medium hover:bg-surface-2"
            }`}
          >
            <div className="flex items-center gap-3">
              <Flame className={`w-[18px] h-[18px] ${isSamuelProfile(profile) ? "text-emerald-500" : "text-amber-500"}`} />
              <span className="text-[13px]">Plan continuo</span>
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${isSamuelProfile(profile) ? "bg-emerald-100/80 text-emerald-700 border-emerald-200/50" : "bg-amber-100/80 text-amber-700 border-amber-200/50"}`}>
              {designerTodayCount}/6
            </span>
          </button>

          <NovedadesNav activeNav={activeNav} onSelectNav={onSelectNav} green={isSamuelProfile(profile)} />
        </div>
      ) : isAudiovisual ? (
        <div className="flex flex-col gap-1 flex-1">
          <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-2">
            VISTAS
          </div>

          {/* Botón Dashboard */}
          <button
            onClick={() => onSelectNav?.("dashboard")}
            className={`h-10 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${
              activeNav === "dashboard"
                ? "bg-accent-soft text-text-primary font-bold shadow-xs"
                : "text-text-secondary font-medium hover:bg-surface-2"
            }`}
          >
            <LayoutDashboard className="w-[18px] h-[18px] text-indigo-500" />
            <span className="text-[13px] flex-1">Dashboard</span>
          </button>

          {/* Botón Diario de hoy */}
          <button
            onClick={() => onSelectNav?.("diario_hoy")}
            className={`h-10 rounded-[10px] flex items-center justify-between px-3 text-left transition cursor-pointer ${
              activeNav === "diario_hoy"
                ? "bg-accent-soft text-text-primary font-bold shadow-xs"
                : "text-text-secondary font-medium hover:bg-surface-2"
            }`}
          >
            <div className="flex items-center gap-3">
              <Calendar className="w-[18px] h-[18px] text-indigo-500" />
              <span className="text-[13px]">Diario de hoy</span>
            </div>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-surface-2 text-text-secondary border border-border">
              {avTodayCount}/3
            </span>
          </button>

          <PlanningReadNav activeNav={activeNav} onSelectNav={onSelectNav} />
        </div>
      ) : isDirector ? (
        /* Navegación del Director de Área (David) simplificada */
        <div className="flex flex-col gap-1 flex-1">
          <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-2">
            VISTAS
          </div>

          <button
            onClick={() => onSelectNav?.("seguimiento")}
            className={`h-10 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${
              activeNav === "seguimiento"
                ? "bg-accent-soft text-text-primary font-bold shadow-xs"
                : "text-text-secondary font-medium hover:bg-surface-2"
            }`}
          >
            <Activity className="w-[18px] h-[18px] text-indigo-500" />
            <span className="text-[13px] flex-1">Seguimiento</span>
          </button>

          <button
            onClick={() => onSelectNav?.("facturacion")}
            className={`h-10 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${
              activeNav === "facturacion"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold shadow-xs"
                : "text-text-secondary font-medium hover:bg-surface-2"
            }`}
          >
            <Receipt className="w-[18px] h-[18px] text-emerald-500" />
            <span className="text-[13px] flex-1">Facturación</span>
          </button>

          <PlanningReadNav activeNav={activeNav} onSelectNav={onSelectNav} />
        </div>
      ) : (
        /* Navegación estándar de Administrador */
        <div className="flex flex-col gap-5 flex-1 overflow-y-auto">
          {/* Espacio General */}
          <div className="flex flex-col gap-1">
            <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-1">
              ESPACIO GENERAL
            </div>
            {NAV.map(({ id, icon: Icon, label }) => {
              const isActive = activeNav === id;
              return (
                <button
                  key={id}
                  onClick={() => onSelectNav?.(id)}
                  className={`h-9 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${isActive
                    ? "bg-accent-soft text-text-primary font-bold shadow-xs"
                    : "text-text-secondary font-medium hover:bg-surface-2"
                    }`}
                >
                  <Icon className="w-[17px] h-[17px]" />
                  <span className="text-[12.5px] flex-1">{label}</span>
                </button>
              );
            })}
          </div>

          {/* PLANIFICACIÓN: gestor de novedades del equipo */}
          <div className="flex flex-col gap-1">
            <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-1">PLANIFICACIÓN</div>
            {[
              { id: "plan_preventiva", icon: CalendarClock, label: "Planificación preventiva" },
              { id: "calendario_equipo", icon: CalendarDays, label: "Calendario de equipo" },
            ].map(({ id, icon: Icon, label }) => {
              const isActive = activeNav === id;
              return (
                <button
                  key={id}
                  onClick={() => onSelectNav?.(id)}
                  className={`h-9 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${isActive
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold shadow-xs"
                    : "text-text-secondary font-medium hover:bg-surface-2"
                    }`}
                >
                  <Icon className="w-[17px] h-[17px] text-emerald-500" />
                  <span className="text-[12.5px] flex-1">{label}</span>
                  {id === "plan_preventiva" && pendingNovedades > 0 && (
                    <span className="min-w-5 h-5 px-1.5 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center" title="Novedades pendientes de revisión">
                      {pendingNovedades}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* FINANZAS: gestor de facturación (solo administrador) */}
          <div className="flex flex-col gap-1">
            <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-1">FINANZAS</div>
            <button
              onClick={() => onSelectNav?.("facturacion")}
              className={`h-9 rounded-[10px] flex items-center gap-3 px-3 text-left transition cursor-pointer ${activeNav === "facturacion"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold shadow-xs"
                : "text-text-secondary font-medium hover:bg-surface-2"
                }`}
            >
              <Receipt className="w-[17px] h-[17px] text-emerald-500" />
              <span className="text-[12.5px] flex-1">Facturación</span>
            </button>
          </div>

          {/* VISTAS DE EQUIPO (SOLO ADMINISTRADOR / CRIS) */}
          <div className="flex flex-col gap-1">
            <div className="text-[10px] font-bold text-text-tertiary tracking-widest mb-1 flex items-center justify-between">
              <span>AUDITORÍA & EQUIPO</span>
              <span className="text-[9px] font-bold text-pink-500 bg-pink-500/10 px-1.5 py-0.2 rounded">CRIS</span>
            </div>
            {ADMIN_ROLE_VIEWS.map(({ id, icon: Icon, label, color }) => {
              const isActive = activeNav === id;
              return (
                <button
                  key={id}
                  onClick={() => onSelectNav?.(id)}
                  className={`h-9 rounded-[10px] flex items-center justify-between px-3 text-left transition cursor-pointer ${isActive
                    ? "bg-surface-2 text-text-primary font-bold shadow-xs"
                    : "text-text-secondary font-medium hover:bg-surface-2"
                    }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" style={{ color }} />
                    <span className="text-[12px] truncate">{label}</span>
                  </div>
                  {id === "admin_calendar_lizz" && (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-pink-500/10 text-pink-500">
                      Nuevo
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Plantas decorativas (solo Samuel) */}
      {isDesigner && isSamuelProfile(profile) && (
        <div className="relative h-[84px] shrink-0 -mt-3 pointer-events-none" aria-hidden>
          <Plant w={52} rotate={-14} flip className="left-[78px] top-[18px]" />
          <Plant w={62} rotate={6} className="left-[34px] top-[2px]" />
        </div>
      )}

      {/* User Footer limpio original */}
      <div className="h-14 rounded-xl bg-surface-2 flex items-center justify-between px-3 shrink-0 border border-transparent hover:border-border transition">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-white text-[12px] shrink-0 ${
              isCommunity
                ? "bg-pink-500"
                : isAudiovisual
                  ? "bg-[#4f46e5]"
                  : isDesigner
                    ? "bg-violet-600"
                    : isDirector
                      ? "bg-emerald-600"
                      : "bg-accent"
            }`}
          >
            {initials}
          </div>
          <div className="flex-1 leading-tight min-w-0">
            <div className="text-[13px] font-semibold text-text-primary truncate">
              {displayName}
            </div>
            <div className="text-[11px] text-text-tertiary truncate">
              {roleLabel}
            </div>
          </div>
        </div>

        {onLogout ? (
          <button
            type="button"
            onClick={onLogout}
            title="Cerrar sesión"
            className="p-1.5 rounded-lg text-text-tertiary hover:text-text-primary hover:bg-surface transition cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        ) : (
          <ChevronsUpDown className="w-4 h-4 text-text-tertiary shrink-0" />
        )}
      </div>
    </aside>
  );
}

