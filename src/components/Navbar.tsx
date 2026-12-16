import {
  Building2,
  CalendarClock,
  FileBarChart2,
  Home,
  LogOut,
  MapPin,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import { useState } from "react";
import type { UserProfile } from "../types/domain";

export type AppTab = "comunidades" | "familias" | "gis" | "calendario" | "reportes" | "superadmin";

interface NavbarProps {
  profile: UserProfile;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onSignOut: () => void;
}

export function Navbar({ profile, activeTab, onSelectTab, onSignOut }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: AppTab; label: string; icon: typeof Building2; superadminOnly?: boolean }[] = [
    { id: "comunidades", label: "Comunidades", icon: Building2 },
    { id: "familias", label: "Familias", icon: Home },
    { id: "gis", label: "Mapa GIS", icon: MapPin },
    { id: "calendario", label: "Calendario", icon: CalendarClock },
    { id: "reportes", label: "Reportes", icon: FileBarChart2 },
    { id: "superadmin", label: "Superadmin", icon: ShieldCheck, superadminOnly: true },
  ];

  const visibleItems = navItems.filter((item) => !item.superadminOnly || profile.role === "superadmin");

  return (
    <header className="no-print sticky top-3 z-40 mx-auto max-w-7xl px-3 sm:px-6">
      <nav className="glass-panel-strong rounded-3xl px-4 py-3 transition-all">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-emerald-500 text-white shadow-md shadow-sky-500/25">
              <MapPin className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">
                  Sistema NI
                </span>
                <span className="hidden rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-700 sm:inline-block">
                  Santiago de María
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500">Usulután Norte · Gestión Social GIS</p>
            </div>
          </div>

          <div className="hidden items-center gap-1 lg:flex">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold transition-all ${
                    isActive
                      ? "bg-slate-900 text-white shadow-md shadow-slate-900/15"
                      : "text-slate-600 hover:bg-white/75 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-2xl bg-white/70 px-3 py-1.5 text-right sm:flex">
              <div>
                <p className="text-xs font-bold text-slate-800 leading-tight">{profile.full_name}</p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-sky-700">
                  {profile.role === "superadmin" ? "Superadmin" : "Administrador"} · {profile.dui_masked}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              title="Cerrar sesión"
              className="flex items-center gap-1.5 rounded-2xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Salir</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Menú"
              className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white/80 text-slate-700 lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200/60 pt-3 sm:grid-cols-3 lg:hidden">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    setMobileOpen(false);
                  }}
                  className={`flex items-center gap-2 rounded-2xl px-3 py-2.5 text-xs font-semibold transition-all ${
                    isActive
                      ? "bg-slate-900 text-white shadow-sm"
                      : "bg-white/60 text-slate-700 hover:bg-white"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </nav>
    </header>
  );
}
