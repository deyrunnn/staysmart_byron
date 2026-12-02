import { LayoutDashboard, BarChart3, Tag, CalendarClock, Sun, Building2, BookOpen, PenSquare, Upload, Database, Cpu, Gauge, History, Settings } from "lucide-react";

// Single source of truth for navigation: used by the sidebar, page headers and Settings.
export const NAV = [
  { group: "Workspace", items: [{ id: "overview", label: "Overview", icon: LayoutDashboard }] },
  { group: "Market Intelligence", items: [
    { id: "market", label: "Market Analytics", icon: BarChart3 }, { id: "pricing", label: "Smart Pricing", icon: Tag },
    { id: "minstay", label: "Minimum Stay Analysis", icon: CalendarClock }, { id: "seasonal", label: "Seasonal Occupancy", icon: Sun }] },
  { group: "Property Management", items: [
    { id: "listings", label: "Listing Management", icon: Building2 }, { id: "bookings", label: "Booking Records", icon: BookOpen }] },
  { group: "Data Management", items: [
    { id: "entry", label: "Manual Data Entry", icon: PenSquare }, { id: "import", label: "Dataset Import", icon: Upload },
    { id: "master", label: "Master Dataset", icon: Database }] },
  { group: "Machine Learning", items: [
    { id: "training", label: "Model Training", icon: Cpu }, { id: "performance", label: "Model Performance", icon: Gauge },
    { id: "history", label: "Prediction History", icon: History }] },
  { group: "System", items: [{ id: "settings", label: "Settings", icon: Settings }] },
];
export const LABELS = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.id, i.label])));
export const groupOf = (id) => NAV.find((g) => g.items.some((i) => i.id === id))?.group;
