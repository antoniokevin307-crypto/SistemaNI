import { useCallback, useEffect, useState } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { CalendarView } from "./components/CalendarView";
import { GisView } from "./components/GisView";
import { KanbanBoard } from "./components/KanbanBoard";
import { LoginView } from "./components/LoginView";
import { Navbar, type AppTab } from "./components/Navbar";
import { ReportsView } from "./components/ReportsView";
import { SuperadminView } from "./components/SuperadminView";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { fetchCalendarEvents, fetchColonias, fetchSolicitudes } from "./services/api";
import type { CalendarEventItem, ColoniaSector, Solicitud } from "./types/domain";

function AuthenticatedShell() {
  const { profile, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [colonias, setColonias] = useState<ColoniaSector[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      setDataError(null);
      const [sols, cols, evs] = await Promise.all([
        fetchSolicitudes(),
        fetchColonias(),
        fetchCalendarEvents(),
      ]);
      setSolicitudes(sols);
      setColonias(cols);
      setCalendarEvents(evs);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : "Error cargando datos del sistema");
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (profile) {
      void loadWorkspace();
    }
  }, [profile, loadWorkspace]);

  if (!profile) return null;

  const pathTab = location.pathname.replace(/^\//, "") as AppTab;
  const activeTab: AppTab = ["comunidades", "familias", "gis", "calendario", "reportes", "superadmin"].includes(pathTab)
    ? pathTab
    : "comunidades";

  return (
    <div className="min-h-screen pb-12">
      <Navbar
        profile={profile}
        activeTab={activeTab}
        onSelectTab={(tab) => navigate(`/${tab}`)}
        onSignOut={() => void signOut()}
      />

      <main className="mx-auto mt-5 max-w-7xl px-3 sm:px-6">
        {dataError && (
          <div className="mb-4 rounded-2xl border border-rose-300 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-700">
            {dataError}
          </div>
        )}

        {loadingData ? (
          <div className="glass-panel flex h-64 items-center justify-center rounded-[2rem]">
            <p className="text-sm font-bold text-slate-500">Cargando tablero territorial...</p>
          </div>
        ) : (
          <Routes>
            <Route
              path="/comunidades"
              element={
                <KanbanBoard
                  tipo="comunidad"
                  solicitudes={solicitudes}
                  allSolicitudes={solicitudes}
                  colonias={colonias}
                  profile={profile}
                  onRefresh={loadWorkspace}
                />
              }
            />
            <Route
              path="/familias"
              element={
                <KanbanBoard
                  tipo="familia"
                  solicitudes={solicitudes}
                  allSolicitudes={solicitudes}
                  colonias={colonias}
                  profile={profile}
                  onRefresh={loadWorkspace}
                />
              }
            />
            <Route
              path="/gis"
              element={
                <GisView
                  solicitudes={solicitudes}
                  colonias={colonias}
                  profile={profile}
                  onRefresh={loadWorkspace}
                />
              }
            />
            <Route
              path="/calendario"
              element={<CalendarView events={calendarEvents} onRefresh={loadWorkspace} />}
            />
            <Route path="/reportes" element={<ReportsView solicitudes={solicitudes} />} />
            <Route
              path="/superadmin"
              element={
                profile.role === "superadmin" ? (
                  <SuperadminView currentUser={profile} />
                ) : (
                  <Navigate to="/comunidades" replace />
                )
              }
            />
            <Route path="*" element={<Navigate to="/comunidades" replace />} />
          </Routes>
        )}
      </main>
    </div>
  );
}

function AppGate() {
  const { profile, loading, error, signInWithDui } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="glass-panel rounded-3xl px-8 py-6 text-sm font-bold text-slate-600">
          Verificando sesión segura...
        </div>
      </div>
    );
  }

  if (!profile) {
    return <LoginView onSignIn={signInWithDui} externalError={error} />;
  }

  return (
    <HashRouter>
      <AuthenticatedShell />
    </HashRouter>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppGate />
    </AuthProvider>
  );
}
