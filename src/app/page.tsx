"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { pageTransition } from "@/lib/motion-variants";
import { Navbar } from "@/components/navbar";
import { OrgCanvas } from "@/components/org-canvas";
import { Sidebar } from "@/components/sidebar";
import { PersonPanelProvider } from "@/components/profile/person-panel-context";
import { PersonSidePanel } from "@/components/profile/person-side-panel";
import { GridView } from "@/components/views/grid-view";
import { AddPersonView } from "@/components/views/add-person-view";
import { FullProfileView } from "@/components/views/full-profile-view";
import { AllTasksView } from "@/components/views/all-tasks-view";
import { ProjectsView } from "@/components/views/projects-view";
import { ProjectDetailView } from "@/components/views/project-detail-view";
import { AudiovisualDailyView } from "@/components/views/audiovisual-daily-view";
import { AudiovisualDashboardView } from "@/components/views/audiovisual-dashboard-view";
import { CommunityDailyView } from "@/components/views/community-daily-view";
import { CommunityDashboardView } from "@/components/views/community-dashboard-view";
import { LizzHomeView } from "@/components/views/lizz-home-view";
import { LizzWeeklyReport } from "@/components/views/lizz-weekly-report";
import { DesignerDailyView } from "@/components/views/designer-daily-view";
import { MiguelDashboardView, SamuelDashboardView } from "@/components/views/samuel-dashboard-view";
import { isMiguelProfile, isSamuelProfile } from "@/lib/designer-identity";
import { DirectorView } from "@/components/views/director-view";
import { AdminCommunityCalendarView } from "@/components/views/admin-community-calendar-view";
import { AdminPlanningView } from "@/components/views/admin-planning-view";
import { AdminTeamCalendarView } from "@/components/views/admin-team-calendar-view";
import { AdminBillingView } from "@/components/views/admin-billing-view";
import { NovedadReportView } from "@/components/views/novedad-report-view";
import { NovedadHistoryView } from "@/components/views/novedad-history-view";
import { getPeople, getProjects } from "@/lib/supabase";
import { DbStatus } from "@/components/db-status";
import { supabase } from "@/lib/supabase";
import { getCurrentProfile, signOut } from "@/lib/auth";
import type { Person, Profile, Project } from "@/lib/types";

export default function Home() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [activeNav, setActiveNav] = useState<string>("dashboard");
  const [planDate, setPlanDate] = useState<string | null>(null); // día con el que se abre el plan continuo
  const [navOpen, setNavOpen] = useState(false); // cajón del menú en pantallas pequeñas
  const [currentTab, setCurrentTab] = useState<"grafo" | "cuadricula">("grafo");
  const [isAddingPerson, setIsAddingPerson] = useState(false);
  const [selectedProfilePerson, setSelectedProfilePerson] = useState<Person | null>(null);

  // Vista derivada estrictamente del rol del usuario autenticado
  const isDirectorUser =
    profile?.role === "director_area" ||
    profile?.email?.toLowerCase().includes("david.sanchez") ||
    profile?.email?.toLowerCase().includes("david");

  const currentRoleView: "admin" | "audiovisual" | "community" | "designer" | "director" =
    isDirectorUser
      ? "director"
      : profile?.role === "creador_audiovisual"
      ? "audiovisual"
      : profile?.role === "community_manager"
      ? "community"
      : profile?.role === "disenador_ai"
      ? "designer"
      : "admin";

  const [activeProjectName, setActiveProjectName] = useState<string>("Casa Luifer");
  // Borrador de novedad que se está retomando desde "Mi historial"
  const [novedadDraftId, setNovedadDraftId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    getCurrentProfile().then((p) => {
      if (!active) return;
      if (!p) {
        router.replace("/login");
        return;
      }
      setProfile(p);
      const isDirector =
        p.role === "director_area" ||
        p.email?.toLowerCase().includes("david.sanchez") ||
        p.email?.toLowerCase().includes("david");

      if (isDirector) {
        setActiveNav("seguimiento");
      } else if (
        p.role === "creador_audiovisual" ||
        p.role === "community_manager"
      ) {
        setActiveNav("dashboard");
        if (p.projectName) setActiveProjectName(p.projectName);
      } else if (p.role === "disenador_ai") {
        setActiveNav("plan_continuo");
      } else {
        setActiveNav("organigrama");
      }
      setAuthLoading(false);
    }).catch((err) => {
      // Sin esto, un fallo de red dejaba la app en la pantalla de carga para siempre
      console.error("No se pudo cargar el perfil:", err);
      if (active) router.replace("/login");
    });

    const { data: listener } = supabase?.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") router.replace("/login");
    }) ?? { data: { subscription: null } };

    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, [router]);

  const handleLogout = async () => {
    await signOut();
    router.replace("/login");
  };

  // Proyecto seleccionado para ver en detalle
  const [selectedProjectDetail, setSelectedProjectDetail] = useState<Project | null>(null);
  const [allPeople, setAllPeople] = useState<Person[]>([]);
  const [availableProjects, setAvailableProjects] = useState<string[]>(["Orbit", "Mobile App", "Branding", "Web Platform"]);

  // Status Emoji toggle (true = on, false = off)
  const [showStatusEmoji, setShowStatusEmoji] = useState(true);

  // Filtro de proyectos en el Navbar
  const [selectedProject, setSelectedProject] = useState<string | null>(null);

  // Key para forzar recarga del canvas cuando se agrega o actualiza alguien
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    getPeople().then((res) => setAllPeople(res));
    getProjects().then((projs) => {
      if (projs.length > 0) {
        setAvailableProjects(projs.map((p) => p.name));
      }
    });
  }, [refreshKey]);

  const handleToggleStatusEmoji = () => {
    setShowStatusEmoji((prev) => !prev);
  };

  const handleSelectNav = (navId: string) => {
    setNavOpen(false);
    setPlanDate(null);
    setActiveNav(navId);
    setIsAddingPerson(false);
    setSelectedProfilePerson(null);
    setSelectedProjectDetail(null);
  };

  const handleTabChange = (tab: "grafo" | "cuadricula") => {
    setCurrentTab(tab);
    setIsAddingPerson(false);
    setSelectedProfilePerson(null);
  };

  const handleOpenAddPerson = () => {
    setIsAddingPerson(true);
    setSelectedProfilePerson(null);
  };

  const handleSelectGridPerson = (person: Person) => {
    setSelectedProfilePerson(person);
    setIsAddingPerson(false);
  };

  const handlePersonCreated = (_newPerson: Person) => {
    setRefreshKey((k) => k + 1);
    setIsAddingPerson(false);
    setActiveNav("organigrama");
  };

  const handlePersonUpdated = (updatedPerson: Person) => {
    setSelectedProfilePerson(updatedPerson);
    setRefreshKey((k) => k + 1);
  };

  if (authLoading || !profile) {
    return <div className="h-screen w-screen flex items-center justify-center bg-bg text-text-secondary text-sm">Cargando...</div>;
  }

  return (
    <PersonPanelProvider>
      <div className="h-screen w-screen flex overflow-hidden relative">
        {/* Pantallas pequeñas: el menú es un cajón que se abre con el botón de la barra superior */}
        {navOpen && <div className="md:hidden fixed inset-0 z-40 bg-black/50" onClick={() => setNavOpen(false)} aria-hidden />}
        <div className={`fixed inset-y-0 left-0 z-50 transition-transform duration-200 md:static md:z-auto md:translate-x-0 ${navOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <Sidebar
          activeNav={activeNav}
          onSelectNav={handleSelectNav}
          currentRoleView={currentRoleView}
          profile={profile}
          onLogout={handleLogout}
          activeProjectName={activeProjectName}
          onSelectProjectName={(proj) => setActiveProjectName(proj)}
        />
        </div>

        <main className={`flex-1 flex flex-col min-w-0 bg-bg overflow-y-auto ${currentRoleView === "designer" && isSamuelProfile(profile) ? "samuel-theme" : ""} ${currentRoleView === "designer" && isMiguelProfile(profile) ? "miguel-theme" : ""}`}>
          <div className="md:hidden shrink-0 h-12 px-3 flex items-center gap-3 bg-surface border-b border-[var(--border)]">
            <button type="button" onClick={() => setNavOpen(true)} aria-label="Abrir menú" className="w-9 h-9 rounded-lg flex items-center justify-center text-text-primary hover:bg-surface-2 cursor-pointer">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <span className="text-[13px] font-bold text-text-primary">Cart</span>
          </div>
          <AnimatePresence mode="wait">
          <motion.div
            key={`${currentRoleView}-${activeNav}-${selectedProfilePerson?.id ?? ""}-${isAddingPerson}-${selectedProjectDetail?.id ?? ""}`}
            {...pageTransition}
            className="flex-1 flex flex-col min-h-0 min-w-0 overflow-y-auto"
          >
          {/* Si estamos en la vista de Community Manager */}
          {currentRoleView === "community" ? (
            activeNav === "novedad_nueva" ? (
              <NovedadReportView
                profile={profile}
                draftId={novedadDraftId}
                onDraftConsumed={() => setNovedadDraftId(null)}
                onGoHistory={() => setActiveNav("novedad_historial")}
              />
            ) : activeNav === "novedad_historial" ? (
              <NovedadHistoryView
                profile={profile}
                onNew={() => setActiveNav("novedad_nueva")}
                onEditDraft={(id) => {
                  setNovedadDraftId(id);
                  setActiveNav("novedad_nueva");
                }}
              />
            ) : activeNav === "resumen_semanal" ? (
              <div className="flex-1 min-w-0 overflow-y-auto pb-12">
                <div className="px-5 lg:px-7 pt-6 w-full max-w-[1500px] mx-auto">
                  <LizzWeeklyReport initialDate={new Date()} checkerName={profile.name || "Lizz"} />
                </div>
              </div>
            ) : activeNav === "dashboard" ? (
              <LizzHomeView
                name={profile.name || "Lizz"}
                streakId={`cm:${profile.id ?? "lizz"}`}
                onGoToInbox={() => setActiveNav("diario_hoy")}
              />
            ) : (
              <CommunityDailyView
                initialProjectName={activeProjectName}
                onProjectChange={(proj) => setActiveProjectName(proj)}
              />
            )
          ) : (currentRoleView === "audiovisual" || currentRoleView === "director") && activeNav === "plan_preventiva" ? (
            <AdminPlanningView profile={profile} />
          ) : (currentRoleView === "audiovisual" || currentRoleView === "director") && activeNav === "calendario_equipo" ? (
            <AdminTeamCalendarView profile={profile} />
          ) : currentRoleView === "audiovisual" ? (
            activeNav === "dashboard" ? (
              <AudiovisualDashboardView
                currentProjectName={activeProjectName}
                creatorName={profile.name}
                onGoToDailyView={() => setActiveNav("diario_hoy")}
              />
            ) : (
              <AudiovisualDailyView currentProjectName={activeProjectName} />
            )
          ) : currentRoleView === "designer" && activeNav === "novedad_nueva" ? (
            <NovedadReportView
              profile={profile}
              draftId={novedadDraftId}
              onDraftConsumed={() => setNovedadDraftId(null)}
              onGoHistory={() => setActiveNav("novedad_historial")}
            />
          ) : currentRoleView === "designer" && activeNav === "novedad_historial" ? (
            <NovedadHistoryView
              profile={profile}
              onNew={() => setActiveNav("novedad_nueva")}
              onEditDraft={(id) => {
                setNovedadDraftId(id);
                setActiveNav("novedad_nueva");
              }}
            />
          ) : currentRoleView === "designer" && activeNav === "dashboard" && isSamuelProfile(profile) ? (
            /* Inicio (dashboard) solo para Samuel */
            <SamuelDashboardView name={profile.name || "Samuel"} onGoToPlan={(date) => { setPlanDate(date ?? null); setActiveNav("plan_continuo"); }} />
          ) : currentRoleView === "designer" && activeNav === "dashboard" && isMiguelProfile(profile) ? (
            /* Inicio (dashboard) solo para Miguel */
            <MiguelDashboardView name={profile.name || "Miguel"} onGoToPlan={(date) => { setPlanDate(date ?? null); setActiveNav("plan_continuo"); }} />
          ) : currentRoleView === "designer" ? (
            <DesignerDailyView
              initialDate={planDate ?? undefined}
              designerName={profile.name || "Diseñador"}
              designerEmail={profile.email}
              designerId={profile.id || profile.name?.toLowerCase().replace(/\s+/g, "-") || "designer"}
            />
          ) : currentRoleView === "director" && activeNav === "facturacion" ? (
            /* Director: gestor de facturación en solo lectura */
            <AdminBillingView profile={profile} readOnly />
          ) : currentRoleView === "director" ? (
            <DirectorView
              directorName={profile.name || "David S."}
              directorEmail={profile.email}
            />
          ) : selectedProfilePerson ? (
            <FullProfileView
              person={selectedProfilePerson}
              onBack={() => setSelectedProfilePerson(null)}
              onPersonUpdated={handlePersonUpdated}
            />
          ) : isAddingPerson ? (
            /* Si está en el formulario de agregar persona */
            <div className="flex-1 flex flex-col min-h-0">
              <Navbar
                currentTab={currentTab}
                onTabChange={handleTabChange}
                onAddPerson={handleOpenAddPerson}
                showStatusEmoji={showStatusEmoji}
                onToggleStatusEmoji={handleToggleStatusEmoji}
                selectedProject={selectedProject}
                onSelectProject={setSelectedProject}
                availableProjects={availableProjects}
              />
              <AddPersonView
                onBack={() => setIsAddingPerson(false)}
                onPersonCreated={handlePersonCreated}
              />
            </div>
          ) : activeNav === "plan_preventiva" ? (
            /* Admin: planificación preventiva de eventualidades del equipo */
            <AdminPlanningView profile={profile} />
          ) : activeNav === "calendario_equipo" ? (
            /* Admin: calendario del equipo (vacaciones, permisos, incapacidades) */
            <AdminTeamCalendarView profile={profile} />
          ) : activeNav === "facturacion" && currentRoleView === "admin" ? (
            /* Admin: gestor de facturación (reemplaza el Excel CUMPLIMIENTO) */
            <AdminBillingView profile={profile} />
          ) : activeNav === "admin_dashboard_lizz" ? (
            /* Dashboard de la Community Manager para Administrador */
            <CommunityDashboardView
              cmName="Lizz"
              onGoToDailyView={() => setActiveNav("admin_view_lizz")}
            />
          ) : activeNav === "admin_calendar_lizz" ? (
            /* Vista Exclusiva Administrador: Calendario Semanal de Lizz con KPIs y evidencias */
            <AdminCommunityCalendarView />
          ) : activeNav === "admin_view_lizz" ? (
            /* Vista de Lizz (Community Manager) para Administrador */
            <CommunityDailyView
              initialProjectName={activeProjectName}
              onProjectChange={(proj) => setActiveProjectName(proj)}
            />
          ) : activeNav === "admin_view_samu" ? (
            /* Vista de Samuel (Diseñador AI) para Administrador */
            <DesignerDailyView
              designerName="Samuel Marín"
              designerEmail="samuel.gaviria@cartuniverse.online"
              designerId="25e540fa-8e36-4dad-a547-4184c305578d"
            />
          ) : activeNav === "admin_view_miguel" ? (
            /* Vista de Miguel (Diseñador AI) para Administrador */
            <DesignerDailyView
              designerName="Miguel Bolívar"
              designerEmail="miguel.bolivar@cartuniverse.online"
              designerId="7ac48bdf-277f-4324-b9e0-934756830dff"
            />
          ) : activeNav === "admin_view_david" ? (
            /* Vista de David (Director Operativo) para Administrador */
            <DirectorView
              directorName="David Sánchez"
              directorEmail="david.sanchez@cartuniverse.online"
            />
          ) : activeNav === "admin_view_andres" ? (
            /* Vista de Andrés (Creador Audiovisual) para Administrador */
            <AudiovisualDailyView currentProjectName={activeProjectName} />
          ) : activeNav === "tareas" ? (
            /* Vista de todas las tareas asignadas agrupadas por persona */
            <AllTasksView onSelectPerson={handleSelectGridPerson} />
          ) : activeNav === "proyectos" ? (
            /* Vista de proyectos o detalle de un proyecto */
            selectedProjectDetail ? (
              <ProjectDetailView
                project={selectedProjectDetail}
                allPeople={allPeople}
                onBack={() => setSelectedProjectDetail(null)}
                onSelectPerson={handleSelectGridPerson}
                onProjectDeleted={() => {
                  setSelectedProjectDetail(null);
                  setRefreshKey((k) => k + 1);
                }}
              />
            ) : (
              <ProjectsView
                onSelectProject={(proj) => setSelectedProjectDetail(proj)}
              />
            )
          ) : (
            /* Vista estándar de Organigrama: Grafo o Cuadrícula */
            <div className="flex-1 flex flex-col min-h-0">
              <Navbar
                currentTab={currentTab}
                onTabChange={handleTabChange}
                onAddPerson={handleOpenAddPerson}
                showStatusEmoji={showStatusEmoji}
                onToggleStatusEmoji={handleToggleStatusEmoji}
                selectedProject={selectedProject}
                onSelectProject={setSelectedProject}
                availableProjects={availableProjects}
              />
              <div className="flex-1 min-h-0 relative">
                {currentTab === "grafo" ? (
                  <OrgCanvas
                    key={`${refreshKey}-${selectedProject}-${showStatusEmoji}`}
                    selectedProject={selectedProject}
                    showStatusEmoji={showStatusEmoji}
                  />
                ) : (
                  <GridView
                    key={`${refreshKey}-${selectedProject}`}
                    onSelectPerson={handleSelectGridPerson}
                    onAddPerson={handleOpenAddPerson}
                  />
                )}
              </div>
            </div>
          )}
          </motion.div>
          </AnimatePresence>
        </main>

        {/* Panel lateral deslizable para el grafo */}
        <PersonSidePanel />

        {/* Errores de la base de datos + sincronización de borradores locales */}
        <DbStatus />
      </div>
    </PersonPanelProvider>
  );
}
