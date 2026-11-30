"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import PropertyLocationMap from "@/components/property-location-map-loader";
import {
  LayoutDashboard, Home, ClipboardCheck, Clock,
  CreditCard, FileText, BarChart3, FileSpreadsheet,
  CheckCircle2, UserPlus, User,
  Eye, Download, X, Plus, Camera, Users, Trash2, ChevronDown, Archive,
  Shield, ShieldOff, LogOut, MoreVertical, Search, Building2, RotateCcw,
  Copy, MoreHorizontal, Mail, MessageSquare, Phone, MapPinned, MapPin, DoorOpen, Bed,
  LayoutGrid, List, Wallet, History as HistoryIcon,
  CalendarDays, Check, AlertCircle, XCircle, Wrench, Loader2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import {
  getProperties, getUnits, getTenants, getPayments,
  updateTenantAssignment, verifyPayment, addProperty, addUnit,
  deleteProperty, deleteUnit, updateProperty, updateUnit,
  updateTenantStatus, safeParseJson,
  Property, Unit, TenantRecord, Payment, UserRecord, getOwnerAgents,
  UNIT_MAINTENANCE_REASONS, PROPERTY_MAINTENANCE_REASONS,
} from "@/lib/data";
import { AnimatedFilterDropdown } from "@/components/ui/animated-filter-dropdown";
import OwnerAgentsPage from "./agents/agents-client";
import { cn, formatCurrency, formatDate, getInitials } from "@/lib/utils";
import { downloadExcelReport, downloadPdfReport } from "@/lib/report-downloads";
import { toast } from "sonner";
import { Modal } from "@/components/ui/modal";
import { TenancyHistoryModal } from "@/components/tenancy-history-modal";
import MessagingModal from "@/components/messaging-modal";
import ProfilePanel from "@/components/profile-panel";
import CreateTenantModal from "@/components/create-tenant-modal";
import TenantsPanel from "@/components/tenants-panel";
import ReceiptModal from "@/components/receipt-modal";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import UnitImageCarousel from "@/components/unit-image-carousel";
import { UnitAmenitiesPicker } from "@/components/unit-amenities-picker";
import ContractsPanel from "@/components/contracts-panel";
import { ManagementBanner, UnitMetrics, UnitStatus, FinancialMetrics, PaymentStatus, ManagementPagination } from "@/components/management-panel";
import management from "@/components/management-panel.module.css";

function PropertyMetrics({ total, active, inactive, maintenance, revenue }: { total: number; active: number; inactive: number; maintenance?: number; revenue: string }) {
  return (
    <section className={management.metrics} aria-label="Portfolio metrics">
      <article className={management.metric}>
        <span className={`${management.metricIcon} ${management.blue}`}><Building2 aria-hidden="true" /></span>
        <div className={management.metricCopy}><p>Total Properties</p><strong>{total}</strong><small>Registered in portfolio</small></div>
      </article>
      <article className={management.metric}>
        <span className={`${management.metricIcon} ${management.green}`}><CheckCircle2 aria-hidden="true" /></span>
        <div className={management.metricCopy}><p>Active Properties</p><strong>{active}</strong><small>{total ? Math.round((active / total) * 100) : 0}% active</small></div>
      </article>
      <article className={management.metric}>
        <span className={`${management.metricIcon} ${management.amber}`}><Home aria-hidden="true" /></span>
        <div className={management.metricCopy}><p>Inactive Properties</p><strong>{inactive}</strong><small>{total ? Math.round((inactive / total) * 100) : 0}% inactive</small></div>
      </article>
      {maintenance !== undefined && (
        <article className={management.metric}>
          <span className={`${management.metricIcon} ${management.amber}`}><Wrench aria-hidden="true" /></span>
          <div className={management.metricCopy}><p>Under Maintenance</p><strong>{maintenance}</strong><small>{total ? Math.round((maintenance / total) * 100) : 0}% in repair</small></div>
        </article>
      )}
      <article className={management.metric}>
        <span className={`${management.metricIcon} ${management.cyan}`}><Wallet aria-hidden="true" /></span>
        <div className={management.metricCopy}><p>Monthly Revenue</p><strong>{revenue}</strong><small>Combined monthly revenue</small></div>
      </article>
    </section>
  );
}

function OccupancyMetrics({ totalUnits, occupied, vacant, propertiesCount }: { totalUnits: number; occupied: number; vacant: number; propertiesCount: number }) {
  return (
    <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5" aria-label="Occupancy metrics">
      <article className={management.metric}>
        <span className={`${management.metricIcon} ${management.blue}`}><Building2 aria-hidden="true" /></span>
        <div className={management.metricCopy}><p>Monitored Properties</p><strong>{propertiesCount}</strong><small>{totalUnits} total units in care</small></div>
      </article>
      <article className={management.metric}>
        <span className={`${management.metricIcon} ${management.green}`}><CheckCircle2 aria-hidden="true" /></span>
        <div className={management.metricCopy}><p>Occupied Units</p><strong>{occupied}</strong><small>{totalUnits ? `${occupied} of ${totalUnits} leased` : "0 units leased"}</small></div>
      </article>
      <article className={management.metric}>
        <span className={`${management.metricIcon} ${management.amber}`}><DoorOpen aria-hidden="true" /></span>
        <div className={management.metricCopy}><p>Available Vacancies</p><strong>{vacant}</strong><small>Ready for tenant assignment</small></div>
      </article>
    </section>
  );
}


type Step = "overview" | "properties" | "units" | "assignments" | "agents" | "map" | "create-tenant" | "contracts" | "occupancy" | "payments" | "receivables" | "reports" | "financial" | "profile" | "move-out-requests";

const flowSteps: { key: Step; label: string; icon: LucideIcon }[] = [
  { key: "overview", label: "Dashboard", icon: LayoutDashboard },
  { key: "properties", label: "Properties", icon: Home },
  { key: "units", label: "Condo Units", icon: DoorOpen },
  { key: "assignments", label: "Pending Approvals", icon: FileText },
  { key: "agents", label: "Agents", icon: Users },
  { key: "map", label: "Property Map", icon: MapPinned },
  { key: "create-tenant", label: "Create Tenant", icon: UserPlus },
  { key: "contracts", label: "Rental Contracts", icon: FileText },
  { key: "occupancy", label: "Occupancy", icon: Home },
  { key: "payments", label: "Payments", icon: CreditCard },
  { key: "receivables", label: "Receivables", icon: CreditCard },
  { key: "financial", label: "Financial Transactions", icon: CreditCard },
  { key: "move-out-requests", label: "Move-Out Requests", icon: LogOut },
  { key: "profile", label: "My Profile", icon: User },
];

const PROPERTY_FEATURES = [
  "1 Bedroom", "2 Bedrooms", "3 Bedrooms", "4+ Bedrooms",
  "1 Bathroom", "2 Bathrooms", "3+ Bathrooms", "Parking Space",
  "Furnished", "Air Conditioning", "Wi-Fi", "Laundry Area",
  "Kitchen", "Outdoor Area", "Gated Property",
];
const PROPERTY_CONDITIONS = [
  "Excellent - Ready to Move In",
  "Very Good - Well Maintained",
  "Good - Minor Wear and Tear",
  "Fair - Some Repairs Needed",
  "Needs Improvement - Repairs Required",
];
const AVAILABILITY_STATUSES = ["Available", "Occupied", "Reserved", "Under Maintenance"] as const;

const PROPERTY_TYPES = [
  { value: "condominium", label: "Condominium Complex" },
  { value: "house", label: "House / Villa" },
];

const OWNER_ADD_PROPERTY_TYPES = [
  { value: "house", label: "House / Villa" },
];

const UNIT_TYPES = [
  { value: "condo", label: "Condominium Unit" },
  { value: "house", label: "House / Villa" },
  { value: "dorm", label: "Dormitory Room" },
  { value: "hotel", label: "Hotel Room" },
  { value: "studio", label: "Studio Unit" },
  { value: "apartment", label: "Apartment Unit" },
];

function FeaturePicker({ value, onChange }: { value: string[]; onChange: (features: string[]) => void }) {
  const toggleFeature = (feature: string) => {
    onChange(value.includes(feature) ? value.filter((item) => item !== feature) : [...value, feature]);
  };
  return (
    <div className="space-y-3">
      <select value="" onChange={(e) => e.target.value && toggleFeature(e.target.value)} className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm">
        <option value="">Select features...</option>
        {PROPERTY_FEATURES.filter((feature) => !value.includes(feature)).map((feature) => <option key={feature} value={feature}>{feature}</option>)}
      </select>
      {value.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {value.map((feature) => (
            <button type="button" key={feature} onClick={() => toggleFeature(feature)} className="rounded-full bg-blue-100 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-200">
              {feature} <span aria-hidden="true">x</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OwnerDashboard() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<Step>("overview");
  const [properties, setProperties] = useState<Property[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [agents, setAgents] = useState<UserRecord[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<any>(null);
  const [isMessagingOpen, setIsMessagingOpen] = useState(false);
  const [moveOutRequests, setMoveOutRequests] = useState<any[]>([]);
  const [moveOutSearch, setMoveOutSearch] = useState("");
  const [moveOutStatusFilter, setMoveOutStatusFilter] = useState<"all" | "pending" | "approved" | "rejected" | "archived">("all");
  const [moveOutPropertyFilter, setMoveOutPropertyFilter] = useState("all");
  const [selectedMoveOut, setSelectedMoveOut] = useState<any | null>(null);
  const [, setIsRefreshing] = useState(false);
  const [showCreateProperty, setShowCreateProperty] = useState(false);
  const [showAddUnit, setShowAddUnit] = useState(false);
  const [newUnitForm, setNewUnitForm] = useState({ name: "", tower: "", address: "", city: "", province: "", unitNumber: "", floor: "", type: "condo", condition: "", amenities: [] as string[], status: "vacant" as Unit["status"], rentAmount: "", imageUrl: "", imageUrls: [] as string[] });
  const [propertyForm, setPropertyForm] = useState({ name: "", phase: "", block: "", lot: "", houseNumber: "", address: "", city: "", province: "", latitude: "", longitude: "", monthlyRevenue: "", type: "house" as "house" | "residential" | "building" | "condominium" | string, features: [] as string[], condition: "", availabilityStatus: "Available" as typeof AVAILABILITY_STATUSES[number], imageUrl: "", imageUrls: [] as string[], agentId: "" });
  const [isUploadingPropertyImage, setIsUploadingPropertyImage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reviewAssignment, setReviewAssignment] = useState<TenantRecord | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [assignmentSearch, setAssignmentSearch] = useState("");
  const [assignmentPropertyFilter, setAssignmentPropertyFilter] = useState("all");
  const [viewingReceipt, setViewingReceipt] = useState<Payment | null>(null);
  const [confirmingAssignmentId, setConfirmingAssignmentId] = useState<string | null>(null);
  const [confirmingPaymentId, setConfirmingPaymentId] = useState<string | null>(null);
  const [viewingReport, setViewingReport] = useState<"rental" | "property" | null>(null);
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [editPropertyForm, setEditPropertyForm] = useState({ name: "", location: "", latitude: "", longitude: "", monthlyRevenue: "", type: "house" as "house" | "residential" | "building" | "condominium" | string, status: "active" as "active" | "inactive", features: [] as string[], condition: "", availabilityStatus: "Available" as typeof AVAILABILITY_STATUSES[number], imageUrl: "", imageUrls: [] as string[], agentId: "" });
  const [editUnitPropertyId, setEditUnitPropertyId] = useState<string | null>(null);
  const [editUnitForm, setEditUnitForm] = useState({ name: "", unitNumber: "", address: "", city: "", province: "", floor: "", type: "condo", condition: "", amenities: [] as string[], status: "vacant" as "vacant" | "occupied" | "maintenance", rentAmount: "", imageUrl: "", imageUrls: [] as string[] });
  const [isUploadingEditPropertyImage, setIsUploadingEditPropertyImage] = useState(false);
  const [isUploadingEditUnitImage, setIsUploadingEditUnitImage] = useState(false);
  const [createTenantSubmitting, setCreateTenantSubmitting] = useState(false);
  const [showCreateTenantModal, setShowCreateTenantModal] = useState(false);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  // Data is fetched once into state; these UI filters operate on that cached data instantly.
  const [unitsView, setUnitsView] = useState<"properties" | "units" | "occupancy">("units");
  const [propertySearch, setPropertySearch] = useState("");
  const [propertyTypeFilter, setPropertyTypeFilter] = useState("all");
  const [propertyStatusFilter, setPropertyStatusFilter] = useState("all");
  const [propertyMaintenanceReasonFilter, setPropertyMaintenanceReasonFilter] = useState("all");
  const [propertyMaintenanceReason, setPropertyMaintenanceReason] = useState<string>(PROPERTY_MAINTENANCE_REASONS[0]);
  const [editPropertyMaintenanceReason, setEditPropertyMaintenanceReason] = useState<string>(PROPERTY_MAINTENANCE_REASONS[0]);
  const [propertySort, setPropertySort] = useState("name-asc");
  const [propertyPage, setPropertyPage] = useState(1);
  const [propertiesDisplayMode, setPropertiesDisplayMode] = useState<"table" | "grid">("table");

  const [unitSearch, setUnitSearch] = useState("");
  const [unitStatusFilter, setUnitStatusFilter] = useState("all");
  const [unitMaintenanceReasonFilter, setUnitMaintenanceReasonFilter] = useState("all");
  const [newUnitMaintenanceReason, setNewUnitMaintenanceReason] = useState<string>(UNIT_MAINTENANCE_REASONS[0]);
  const [editUnitMaintenanceReason, setEditUnitMaintenanceReason] = useState<string>(UNIT_MAINTENANCE_REASONS[0]);
  const [unitSort, setUnitSort] = useState("unit-asc");
  const [unitPage, setUnitPage] = useState(1);

  const [occupancySearch, setOccupancySearch] = useState("");
  const [occupancyFilter, setOccupancyFilter] = useState<"all" | "full" | "partial" | "vacant">("all");
  const [occupancyTypeFilter, setOccupancyTypeFilter] = useState("all");
  const [occupancySort, setOccupancySort] = useState("name-asc");
  const [occupancyPage, setOccupancyPage] = useState(1);
  const [occupancyDisplayMode, setOccupancyDisplayMode] = useState<"grid" | "table">("table");
  const [historyTarget, setHistoryTarget] = useState<{ unitId?: string; propertyId?: string; title: string } | null>(null);
  const [initialLoad, setInitialLoad] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [tenantFilter, setTenantFilter] = useState("all");
  const [tenantSearch, setTenantSearch] = useState("");
  const [viewingTenant, setViewingTenant] = useState<TenantRecord | null>(null);
  const [updatingMoveOutId, setUpdatingMoveOutId] = useState<string | null>(null);
  const [updatingMoveOutAction, setUpdatingMoveOutAction] = useState<"approved" | "rejected" | null>(null);
  const [financialView, setFinancialView] = useState<"payments" | "approvals" | "reports">("payments");
  const [financialStatusFilter, setFinancialStatusFilter] = useState("all");
  const [financialSearch, setFinancialSearch] = useState("");
  const [financialDateRange, setFinancialDateRange] = useState("all");
  const [financialPaymentTypeFilter, setFinancialPaymentTypeFilter] = useState<"all" | "regular" | "advance">("all");
  const [paymentsTimeFilter, setPaymentsTimeFilter] = useState<"all" | "monthly" | "quarterly" | "yearly">("all");
  const [financialMethodFilter, setFinancialMethodFilter] = useState("all");
  const [financialUnitFilter, setFinancialUnitFilter] = useState("all");
  const [financialSort, setFinancialSort] = useState("date-desc");
  const [financialPage, setFinancialPage] = useState(1);
  const [condoFinancialPage, setCondoFinancialPage] = useState(1);
  const [housingFinancialPage, setHousingFinancialPage] = useState(1);

  useEffect(() => {
    const handleTabSwitch = (e?: Event) => {
      const customDetail = (e as CustomEvent)?.detail;
      const hash = typeof window !== "undefined" ? window.location.hash.replace("#", "") : "";
      const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const rawParam = params?.get("tab") || hash || customDetail?.tab;
      const tabParam = rawParam === "move-out" ? "move-out-requests" : rawParam === "payments" ? "financial" : rawParam;

      if (tabParam === "properties" || tabParam === "units" || tabParam === "occupancy") {
        setActiveTab(tabParam as Step);
      } else if (tabParam && ["overview", "units", "properties", "occupancy", "tenants", "create-tenant", "agents", "assignments", "financial", "contracts", "messages", "profile", "map", "move-out-requests"].includes(tabParam)) {
        setActiveTab(tabParam as Step);
      }
    };

    handleTabSwitch();
    window.addEventListener("hashchange", handleTabSwitch);
    window.addEventListener("renttrack-switch-tab", handleTabSwitch);
    return () => {
      window.removeEventListener("hashchange", handleTabSwitch);
      window.removeEventListener("renttrack-switch-tab", handleTabSwitch);
    };
  }, []);

  const loadData = useCallback(async () => {
    setIsRefreshing(true);
    setLoadError(false);
    try {
      const [propsRes, unitsRes, tenantsRes, paymentsRes, agentsRes] = await Promise.allSettled([
        getProperties(user),
        getUnits(user),
        getTenants(user),
        getPayments(user),
        getOwnerAgents(),
      ]);

      if (propsRes.status === "fulfilled" && Array.isArray(propsRes.value)) {
        setProperties(propsRes.value);
      }
      if (unitsRes.status === "fulfilled" && Array.isArray(unitsRes.value)) {
        setUnits(unitsRes.value);
      }
      if (tenantsRes.status === "fulfilled" && Array.isArray(tenantsRes.value)) {
        setTenants(tenantsRes.value);
      }
      if (paymentsRes.status === "fulfilled" && Array.isArray(paymentsRes.value)) {
        setPayments(paymentsRes.value);
      }
      if (agentsRes.status === "fulfilled" && Array.isArray(agentsRes.value)) {
        setAgents(agentsRes.value);
      }

      try {
        const moveOutRes = await fetch("/api/move-out");
        const moveOutData = await safeParseJson(moveOutRes);
        if (moveOutData.success) {
          setMoveOutRequests(moveOutData.requests || []);
        }
      } catch (e) {
        console.warn("Move out load error:", e);
      }
    } catch (err) {
      console.error("Owner dashboard load error:", err);
      setLoadError(true);
    } finally {
      setIsRefreshing(false);
      setInitialLoad(false);
    }
  }, [user]);

  const handleCreateProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!propertyForm.name || !propertyForm.address || !propertyForm.city || !propertyForm.province) {
      toast.error("Please fill in property name, address, city, and province");
      return;
    }

    if ((propertyForm.type as string) === "building" || (propertyForm.type as string) === "condominium") {
      toast.error("Owners can only add units to condominiums/buildings, not register the building itself.");
      return;
    }
    setIsSubmitting(true);
    try {
      const isMaint = propertyForm.availabilityStatus === "Under Maintenance";
      const finalCondition = isMaint
        ? (propertyMaintenanceReason ? `Maintenance: ${propertyMaintenanceReason}` : propertyForm.condition || undefined)
        : (propertyForm.condition || undefined);

      const subdivisionParts = [
        propertyForm.phase.trim() ? (propertyForm.phase.trim().toLowerCase().startsWith("phase") ? propertyForm.phase.trim() : `Phase ${propertyForm.phase.trim()}`) : "",
        propertyForm.block.trim() ? (propertyForm.block.trim().toLowerCase().startsWith("block") ? propertyForm.block.trim() : `Block ${propertyForm.block.trim()}`) : "",
        propertyForm.lot.trim() ? (propertyForm.lot.trim().toLowerCase().startsWith("lot") ? propertyForm.lot.trim() : `Lot ${propertyForm.lot.trim()}`) : "",
        propertyForm.houseNumber.trim() ? (propertyForm.houseNumber.trim().toLowerCase().startsWith("house") ? propertyForm.houseNumber.trim() : `House ${propertyForm.houseNumber.trim()}`) : "",
      ].filter(Boolean);

      const streetAddress = propertyForm.address.trim();
      const fullStreetAddress = [
        subdivisionParts.join(", "),
        streetAddress,
      ].filter(Boolean).join(", ");

      const fullLocation = `${fullStreetAddress ? `${fullStreetAddress}, ` : ""}${propertyForm.city.trim()}, ${propertyForm.province.trim()}`;

      const createdProperty = await addProperty({
        name: propertyForm.name.trim(),
        location: fullLocation,
        type: propertyForm.type,
        units: 0,
        occupiedUnits: 0,
        monthlyRevenue: Number(propertyForm.monthlyRevenue) || 0,
        status: isMaint ? "inactive" : "active",
        imageUrl: propertyForm.imageUrl || undefined,
        imageUrls: propertyForm.imageUrls,
        features: propertyForm.features,
        condition: finalCondition,
        maintenanceReason: isMaint ? propertyMaintenanceReason : undefined,
        availabilityStatus: propertyForm.availabilityStatus,
        agentId: propertyForm.agentId || undefined,
      }, user?.id || "");
      if (createdProperty) {
        setProperties((prev) => [createdProperty, ...prev.filter((p) => p.id !== createdProperty.id)]);
      }
      toast.success("Subdivision / house property registered successfully!");
      setShowCreateProperty(false);
      setPropertyForm({
        name: "",
        phase: "",
        block: "",
        lot: "",
        houseNumber: "",
        address: "",
        city: "",
        province: "",
        latitude: "",
        longitude: "",
        monthlyRevenue: "",
        type: "house",
        features: [],
        condition: "",
        availabilityStatus: "Available",
        imageUrl: "",
        imageUrls: [],
        agentId: "",
      });
      setPropertyMaintenanceReason(PROPERTY_MAINTENANCE_REASONS[0]);
      void loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create property");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateTenant = async (formData: {
    name: string;
    email: string;
    phone: string;
    address: string;
    password: string;
    propertyId?: string;
    propertyName?: string;
    unitId?: string;
    unitNumber?: string;
    rentAmount?: number;
  }) => {
    if (!formData.name || !formData.email || !formData.password) {
      toast.error("Name, email, and password are required");
      return;
    }
    setCreateTenantSubmitting(true);
    try {
      const res = await fetch("/api/auth/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: formData.name, email: formData.email, phone: formData.phone, address: formData.address, password: formData.password, role: "tenant" }),
      });
      const data = await safeParseJson(res);
      if (data.success) {
        const tenantPayload: Record<string, any> = {
          id: data.user?.id,
          name: formData.name,
          email: formData.email,
          phone: formData.phone,
          address: formData.address,
        };
        if (formData.unitId) {
          tenantPayload.unitId = formData.unitId;
          tenantPayload.unitNumber = formData.unitNumber;
          tenantPayload.propertyName = formData.propertyName;
          tenantPayload.rentAmount = formData.rentAmount;
        }
        const tenantResponse = await fetch("/api/data/tenants", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(tenantPayload),
        });
        const tenantResult = await safeParseJson(tenantResponse);
        if (!tenantResult.success) throw new Error(tenantResult.error || "Unable to create tenant record");
        
        const newTenant: TenantRecord = tenantResult.tenant || {
          id: data.user?.id || `t_${Date.now()}`,
          name: formData.name,
          email: formData.email,
          phone: formData.phone || null,
          address: formData.address || null,
          status: "active",
          assignmentStatus: formData.unitId ? "confirmed" : "pending",
          unitId: formData.unitId || null,
          unitNumber: formData.unitNumber || null,
          propertyName: formData.propertyName || null,
          rentAmount: formData.rentAmount || 0,
          createdAt: new Date().toISOString(),
        };
        setTenants((prev) => [newTenant, ...prev.filter((t) => t.id !== newTenant.id)]);
        if (formData.unitId) {
          setUnits((prev) =>
            prev.map((u) =>
              u.id === formData.unitId
                ? { ...u, status: "occupied", tenantId: newTenant.id, tenantName: newTenant.name }
                : u
            )
          );
        }

        if (data.emailSent) {
          toast.success(`Tenant account created and assigned. Login details were emailed to ${formData.email}.`);
        } else {
          toast.success("Tenant account created and assigned successfully.");
        }
        setShowCreateTenantModal(false);
        void loadData();
      } else {
        toast.error(data.error || "Failed to create tenant account");
      }
    } catch {
      toast.error("Failed to create tenant account");
    } finally {
      setCreateTenantSubmitting(false);
    }
  };

  const handleConfirmAssignment = async (tenantId: string) => {
    if (confirmingAssignmentId) return;
    setConfirmingAssignmentId(tenantId);
    try {
      const targetTenant = tenants.find((t) => t.id === tenantId) || reviewAssignment;
      const updated = await updateTenantAssignment(tenantId, {
        assignmentStatus: "confirmed",
        unitId: targetTenant?.unitId || undefined,
        propertyName: targetTenant?.propertyName || undefined,
        unitNumber: targetTenant?.unitNumber || undefined,
        rentAmount: targetTenant?.rentAmount || undefined,
      });
      if (updated) {
        setTenants((prev) =>
          prev.map((t) => (t.id === tenantId ? { ...t, assignmentStatus: "confirmed", status: "active" } : t))
        );
        if (targetTenant?.unitId) {
          setUnits((prev) =>
            prev.map((u) =>
              u.id === targetTenant.unitId
                ? { ...u, status: "occupied", tenantId, tenantName: targetTenant.name }
                : u
            )
          );
        }
        toast.success("Assignment confirmed! Tenant can now access the system.");
        setReviewAssignment(null);
        setReturnReason("");
        window.dispatchEvent(new Event("owner-data-changed"));
        void loadData();
      } else {
        toast.error("Failed to confirm assignment");
      }
    } catch {
      toast.error("Failed to confirm assignment");
    } finally {
      setConfirmingAssignmentId(null);
    }
  };

  const handlePropertyImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setIsUploadingPropertyImage(true);
    try {
      const urls = await Promise.all(files.map(async (file) => {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("type", "property");
        try {
          const res = await fetch("/api/auth/upload", { method: "POST", credentials: "include", body: formData });
          const result = await safeParseJson(res);
          if (result.success && result.url) return result.url as string;
          throw new Error(result.error || "Failed to upload image");
        } catch {
          return new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => resolve("");
            reader.readAsDataURL(file);
          });
        }
      }));
      const validUrls = urls.filter(Boolean);
      if (validUrls.length > 0) {
        setPropertyForm((current) => ({ ...current, imageUrl: current.imageUrl || validUrls[0], imageUrls: [...current.imageUrls, ...validUrls] }));
        toast.success(`${validUrls.length} property image${validUrls.length === 1 ? "" : "s"} added`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to upload images");
    } finally {
      setIsUploadingPropertyImage(false);
      e.target.value = "";
    }
  };


  const handleRemoveEditUnitImage = async (imageUrl: string) => {
    setEditUnitForm((current) => {
      const imageUrls = current.imageUrls.filter((url) => url !== imageUrl);
      return { ...current, imageUrls, imageUrl: imageUrls[0] || "" };
    });
    const uploadId = imageUrl.match(/\/api\/auth\/upload\/([^/?#]+)/)?.[1];
    if (uploadId) {
      try {
        const response = await fetch(`/api/auth/upload/${uploadId}`, { method: "DELETE", credentials: "include" });
        const result = await safeParseJson(response);
        if (!result.success) throw new Error(result.error || "Failed to delete image");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to delete image");
      }
    }
  };

  const handleRemoveEditPropertyImage = async (imageUrl: string) => {
    setEditPropertyForm((current) => {
      const imageUrls = current.imageUrls.filter((url) => url !== imageUrl);
      return { ...current, imageUrls, imageUrl: imageUrls[0] || "" };
    });
    const uploadId = imageUrl.match(/\/api\/auth\/upload\/([^/?#]+)/)?.[1];
    if (uploadId) {
      try {
        const response = await fetch(`/api/auth/upload/${uploadId}`, { method: "DELETE", credentials: "include" });
        const result = await safeParseJson(response);
        if (!result.success) throw new Error(result.error || "Failed to delete image");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to delete image");
      }
    }
  };

  const handleReturnAssignment = async () => {
    if (!reviewAssignment || !returnReason.trim()) {
      toast.error("Please provide a reason for returning the assignment");
      return;
    }
    try {
      const updated = await updateTenantAssignment(reviewAssignment.id, { assignmentStatus: "rejected", unitId: "", propertyName: "", unitNumber: "" });
      if (updated) {
        setTenants(tenants.map(t => t.id === reviewAssignment.id ? { ...t, assignmentStatus: "rejected", unitId: "", propertyName: "", unitNumber: "" } : t));
        toast.success("Assignment returned to agent with reason");
        setReviewAssignment(null);
        setReturnReason("");
        window.dispatchEvent(new Event("owner-data-changed"));
      }
    } catch {
      toast.error("Failed to return assignment");
    }
  };

  const handleDeleteProperty = async (property: Property) => {
    const propertyUnits = units.filter((u) => u.propertyId === property.id);
    const occupied = propertyUnits.filter((u) => u.status === "occupied").length;
    if (occupied > 0) {
      toast.error("Cannot delete property with occupied units");
      return;
    }
    if (!confirm(`Delete "${property.name}"? This cannot be undone.`)) return;
    try {
      await deleteProperty(property.id);
      setProperties(properties.filter((p) => p.id !== property.id));
      setUnits(units.filter((u) => u.propertyId !== property.id));
      toast.success("Property deleted");
    } catch {
      toast.error("Failed to delete property");
    }
  };

  const handleDeleteUnit = async (unit: Unit) => {
    if (!confirm(`Delete Unit ${unit.unitNumber}? This cannot be undone.`)) return;
    try {
      await deleteUnit(unit.id);
      setUnits(units.filter((u) => u.id !== unit.id));
      toast.success("Unit deleted");
    } catch {
      toast.error("Failed to delete unit");
    }
  };

  const handleEditProperty = (property: Property) => {
    setEditingProperty(property);
    const parsedReason = property.maintenanceReason || (property.condition?.startsWith("Maintenance: ") ? property.condition.replace("Maintenance: ", "") : PROPERTY_MAINTENANCE_REASONS[0]);
    setEditPropertyMaintenanceReason(parsedReason);
    setEditPropertyForm({
      name: property.name,
      location: property.location,
      latitude: property.latitude?.toString() || "",
      longitude: property.longitude?.toString() || "",
      monthlyRevenue: (property.monthlyRevenue || (property as any).rentAmount || "").toString(),
      type: (property.type as "house" | "residential" | "building" | "condominium") || "house",
      status: property.status,
      features: property.features || [],
      condition: property.condition || "",
      availabilityStatus: property.availabilityStatus || "Available",
      imageUrl: property.imageUrl || "",
      imageUrls: property.imageUrls || (property.imageUrl ? [property.imageUrl] : []),
      agentId: property.agentId || "",
    });
  };

  const handleEditUnit = (unit: Unit) => {
    const property = properties.find((item) => item.id === unit.propertyId);
    setEditingUnit(unit);
    setEditUnitPropertyId(property?.id || null);
    const parsedUnitReason = unit.maintenanceReason || (unit.condition?.startsWith("Maintenance: ") ? unit.condition.replace("Maintenance: ", "") : UNIT_MAINTENANCE_REASONS[0]);
    setEditUnitMaintenanceReason(parsedUnitReason);
    if (property) {
      setEditPropertyForm({
        name: property.name,
        location: property.location,
        latitude: property.latitude?.toString() || "",
        longitude: property.longitude?.toString() || "",
        monthlyRevenue: (property.monthlyRevenue || (property as any).rentAmount || "").toString(),
        type: (property.type as "house" | "residential" | "building" | "condominium") || "house",
        status: property.status,
        features: property.features || [],
        condition: property.condition || "",
        availabilityStatus: property.availabilityStatus || "Available",
        imageUrl: property.imageUrl || "",
        imageUrls: property.imageUrls || (property.imageUrl ? [property.imageUrl] : []),
        agentId: property.agentId || "",
      });
    }
    setEditUnitForm({
      name: unit.name || property?.name || "",
      unitNumber: unit.unitNumber,
      address: unit.address || property?.location || "",
      city: unit.city || property?.city || "",
      province: unit.province || property?.province || "",
      floor: unit.floor?.toString() || "",
      type: "condo",
      condition: unit.condition || "",
      amenities: Array.isArray(unit.amenities) && unit.amenities.length > 0 ? unit.amenities : Array.isArray(unit.features) ? unit.features : [],
      status: unit.status,
      rentAmount: unit.rentAmount.toString(),
      imageUrl: unit.imageUrl || "",
      imageUrls: unit.imageUrls || (unit.imageUrl ? [unit.imageUrl] : []),
    });
  };

  const handleAssignAgent = async (propertyId: string, agentId: string) => {
    if (agentId) {
      const targetAgent = agents.find((a) => a.id === agentId);
      const isApproved = targetAgent?.idVerificationStatus === "approved" || (targetAgent as any)?.idVerified === true;
      if (targetAgent && !isApproved) {
        toast.error(`Cannot assign ${targetAgent.name}: Agent ID verification is ${targetAgent.idVerificationStatus || "pending"}. You must approve their ID before assigning properties.`);
        return;
      }
    }
    try {
      const updated = await updateProperty(propertyId, { agentId: agentId || "" });
      if (updated) {
        setProperties((current) =>
          current.map((p) => (p.id === propertyId ? { ...p, agentId: agentId || undefined } : p))
        );
        toast.success(agentId ? "Assigned agent updated" : "Agent unassigned");
      }
    } catch {
      toast.error("Failed to update assigned agent");
    }
  };

  const handleSaveProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProperty || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const isMaint = editPropertyForm.availabilityStatus === "Under Maintenance";
      const finalCondition = isMaint
        ? (editPropertyMaintenanceReason ? `Maintenance: ${editPropertyMaintenanceReason}` : editPropertyForm.condition || undefined)
        : (editPropertyForm.condition || undefined);

      const updatedProperty = await updateProperty(editingProperty.id, {
        name: editPropertyForm.name,
        location: editPropertyForm.location,
        latitude: editPropertyForm.latitude ? Number(editPropertyForm.latitude) : undefined,
        longitude: editPropertyForm.longitude ? Number(editPropertyForm.longitude) : undefined,
        monthlyRevenue: editPropertyForm.monthlyRevenue ? Number(editPropertyForm.monthlyRevenue) : 0,
        type: editPropertyForm.type,
        status: isMaint ? "inactive" : editPropertyForm.status,
        features: editPropertyForm.features,
        condition: finalCondition,
        maintenanceReason: isMaint ? editPropertyMaintenanceReason : undefined,
        availabilityStatus: editPropertyForm.availabilityStatus,
        imageUrl: editPropertyForm.imageUrl || undefined,
        imageUrls: editPropertyForm.imageUrls,
        agentId: editPropertyForm.agentId || "",
        units: units.filter((u) => u.propertyId === editingProperty.id).length,
      });
      if (!updatedProperty) throw new Error("Failed to update property");
      const currentUnitsCount = units.filter((u) => u.propertyId === editingProperty.id).length;
      setProperties(properties.map(p => p.id === editingProperty.id ? {
        ...p,
        ...editPropertyForm,
        units: currentUnitsCount,
        condition: finalCondition,
        maintenanceReason: isMaint ? editPropertyMaintenanceReason : undefined,
        monthlyRevenue: editPropertyForm.monthlyRevenue ? Number(editPropertyForm.monthlyRevenue) : 0,
        latitude: editPropertyForm.latitude ? Number(editPropertyForm.latitude) : undefined,
        longitude: editPropertyForm.longitude ? Number(editPropertyForm.longitude) : undefined,
        agentId: editPropertyForm.agentId || undefined,
      } : p));
      toast.success("Property updated");
      setEditingProperty(null);
    } catch {
      toast.error("Failed to update property");
    } finally {
      setIsSubmitting(false);
    }
  };

  const changePropertyUnitCount = async (delta: 1 | -1) => {
    if (!editingProperty) return;
    const propertyUnits = units.filter((unit) => unit.propertyId === editingProperty.id);
    try {
      if (delta > 0) {
        const nextNumber = `Unit ${propertyUnits.length + 1}`;
        const unit = await addUnit({ propertyId: editingProperty.id, unitNumber: nextNumber, address: editingProperty.location || "", status: "vacant", rentAmount: 0 });
        setUnits((current) => [...current, unit]);
      } else {
        const removable = [...propertyUnits].reverse().find((unit) => unit.status === "vacant" && !unit.tenantId);
        if (!removable) {
          toast.error("No vacant unit can be removed. Occupied units are protected.");
          return;
        }
        const removed = await deleteUnit(removable.id);
        if (!removed) throw new Error("Unit deletion failed");
        setUnits((current) => current.filter((unit) => unit.id !== removable.id));
      }
      const nextCount = propertyUnits.length + delta;
      await updateProperty(editingProperty.id, { units: nextCount });
      setProperties((current) => current.map((property) => property.id === editingProperty.id ? { ...property, units: nextCount } : property));
      setEditingProperty((current) => current ? { ...current, units: nextCount } : current);
      toast.success(delta > 0 ? "New vacant unit added" : "Vacant unit removed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update unit count");
    }
  };

  const handleDirectChangePropertyUnitCount = async (property: Property, delta: 1 | -1) => {
    const propertyUnits = units.filter((unit) => unit.propertyId === property.id);
    try {
      if (delta > 0) {
        const nextNumber = `Unit ${propertyUnits.length + 1}`;
        const unit = await addUnit({
          propertyId: property.id,
          unitNumber: nextNumber,
          address: property.location || "",
          status: "vacant",
          rentAmount: 0,
        });
        setUnits((current) => [...current, unit]);
      } else {
        const removable = [...propertyUnits].reverse().find((unit) => unit.status === "vacant" && !unit.tenantId);
        if (!removable) {
          toast.error("No vacant unit can be removed. Occupied units are protected.");
          return;
        }
        const removed = await deleteUnit(removable.id);
        if (!removed) throw new Error("Unit deletion failed");
        setUnits((current) => current.filter((unit) => unit.id !== removable.id));
      }
      const nextCount = propertyUnits.length + delta;
      await updateProperty(property.id, { units: nextCount });
      setProperties((current) => current.map((p) => p.id === property.id ? { ...p, units: nextCount } : p));
      toast.success(delta > 0 ? `New vacant unit added to ${property.name}` : `Vacant unit removed from ${property.name}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update unit count");
    }
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUnit || isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (!editUnitForm.unitNumber.trim() || editUnitForm.rentAmount === "") {
        toast.error("Unit number and monthly rent are required");
        return;
      }
      const isMaint = editUnitForm.status === "maintenance";
      const finalCondition = isMaint
        ? (editUnitMaintenanceReason ? `Maintenance: ${editUnitMaintenanceReason}` : editUnitForm.condition || undefined)
        : (editUnitForm.condition || undefined);

      const updatedUnitResult = await updateUnit(editingUnit.id, {
        name: editUnitForm.name.trim() || undefined,
        unitNumber: editUnitForm.unitNumber.trim(),
        address: editUnitForm.address.trim() || undefined,
        city: editUnitForm.city.trim() || undefined,
        province: editUnitForm.province.trim() || undefined,
        floor: editUnitForm.floor ? parseInt(editUnitForm.floor) : undefined,
        type: "condo",
        condition: finalCondition,
        maintenanceReason: isMaint ? editUnitMaintenanceReason : undefined,
        status: editUnitForm.status,
        rentAmount: Number(editUnitForm.rentAmount),
        imageUrl: editUnitForm.imageUrl || undefined,
        imageUrls: editUnitForm.imageUrls,
        amenities: editUnitForm.amenities,
        features: editUnitForm.amenities,
      });
      if (!updatedUnitResult) throw new Error("Failed to update unit");
      const updatedUnit: Unit = {
        ...editingUnit,
        name: editUnitForm.name.trim() || editingUnit.name,
        unitNumber: editUnitForm.unitNumber.trim(),
        address: editUnitForm.address.trim() || undefined,
        city: editUnitForm.city.trim() || undefined,
        province: editUnitForm.province.trim() || undefined,
        floor: editUnitForm.floor ? parseInt(editUnitForm.floor) : undefined,
        type: "condo",
        condition: finalCondition,
        maintenanceReason: isMaint ? editUnitMaintenanceReason : undefined,
        status: editUnitForm.status,
        rentAmount: Number(editUnitForm.rentAmount),
        imageUrl: editUnitForm.imageUrl || undefined,
        imageUrls: editUnitForm.imageUrls,
        amenities: editUnitForm.amenities,
        features: editUnitForm.amenities,
      };
      setUnits((current) => current.map((unit) => unit.id === updatedUnit.id ? updatedUnit : unit));
      toast.success("Unit updated successfully");
      setEditingUnit(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update unit");
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (activeTab === "assignments" || activeTab === "overview" || activeTab === "units" || activeTab === "properties") {
      void loadData();
    }
  }, [activeTab, loadData]);

  useEffect(() => {
    const handleSync = () => {
      void loadData();
    };
    window.addEventListener("renttrack-tenants-updated", handleSync);
    window.addEventListener("renttrack-units-updated", handleSync);
    window.addEventListener("renttrack-payment-updated", handleSync);
    window.addEventListener("renttrack-refresh-data", handleSync);
    window.addEventListener("owner-data-changed", handleSync);
    window.addEventListener("focus", handleSync);
    return () => {
      window.removeEventListener("renttrack-tenants-updated", handleSync);
      window.removeEventListener("renttrack-units-updated", handleSync);
      window.removeEventListener("renttrack-payment-updated", handleSync);
      window.removeEventListener("renttrack-refresh-data", handleSync);
      window.removeEventListener("owner-data-changed", handleSync);
      window.removeEventListener("focus", handleSync);
    };
  }, [loadData]);

  useEffect(() => {
    const readHash = () => {
      const rawHash = window.location.hash.replace("#", "").split("?")[0];
      const normalized = rawHash === "payments" ? "financial" : rawHash === "move-out" ? "move-out-requests" : rawHash;
      if (normalized && flowSteps.some((s) => s.key === normalized)) {
        setActiveTab(normalized as Step);
      }
    };
    const handleOwnerTabChange = (event: Event) => {
      const tabKey = (event as CustomEvent<string>).detail;
      const normalizedKey = tabKey === "move-out" ? "move-out-requests" : tabKey === "payments" ? "financial" : tabKey;
      const tab = flowSteps.find((step) => step.key === normalizedKey);
      if (tab) {
        setActiveTab(tab.key);
        if (tab.key === "units") {
          setUnitSearch("");
          setUnitStatusFilter("all");
        }
      }
    };

    readHash();
    window.addEventListener("hashchange", readHash);
    window.addEventListener("owner-dashboard-tab-change", handleOwnerTabChange);
    return () => {
      window.removeEventListener("hashchange", readHash);
      window.removeEventListener("owner-dashboard-tab-change", handleOwnerTabChange);
    };
  }, []);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      window.location.href = "/";
    }
  }, [isLoading, isAuthenticated]);

  const condoUnits = units.filter((u) => {
    const prop = properties.find((p) => p.id === u.propertyId);
    const isHouse =
      ["house", "villa", "residential"].includes((u.type || "").toLowerCase()) ||
      ["house", "villa", "residential"].includes((prop?.type || "").toLowerCase());
    return !isHouse;
  });
  const availableUnits = condoUnits.filter((u) => u.status === "vacant");
  const occupiedUnits = condoUnits.filter((u) => u.status === "occupied");
  const pendingAssignments = tenants
    .filter((t) => t.assignmentStatus === "pending" && Boolean(t.unitId || t.propertyName || t.unitNumber))
    .map((t) => {
      if (t.propertyName) return t;
      const matchedUnit = t.unitId ? units.find((u) => u.id === t.unitId) : undefined;
      const matchedProp = matchedUnit?.propertyId ? properties.find((p) => p.id === matchedUnit.propertyId) : undefined;
      return {
        ...t,
        propertyName: matchedUnit?.name || matchedProp?.name || (t.unitNumber ? `Condo Unit ${t.unitNumber}` : "Managed Property"),
        unitNumber: t.unitNumber || matchedUnit?.unitNumber || "",
      };
    });
  const filteredPendingAssignments = pendingAssignments.filter((tenant) => {
    if (assignmentPropertyFilter !== "all" && tenant.propertyName !== assignmentPropertyFilter) {
      return false;
    }
    const q = assignmentSearch.toLowerCase().trim();
    if (!q) return true;
    return (
      tenant.name.toLowerCase().includes(q) ||
      tenant.email.toLowerCase().includes(q) ||
      (tenant.propertyName && tenant.propertyName.toLowerCase().includes(q)) ||
      (tenant.unitNumber && tenant.unitNumber.toLowerCase().includes(q))
    );
  });
  const pendingPayments = payments.filter((p) => p.status === "pending");
  const overduePayments = payments.filter((p) => p.status === "overdue");
  const normalizedUnitSearch = unitSearch.trim().toLowerCase();
  const filteredUnits = condoUnits.filter((unit) => {
    const prop = properties.find((p) => p.id === unit.propertyId);
    const searchable = `${unit.name || ""} ${unit.unitNumber} ${unit.tenantName || ""} ${unit.address || ""} ${unit.city || ""} ${unit.province || ""} ${prop?.name || ""} ${prop?.location || ""} ${(unit as any).propertyName || prop?.name || ""}`.toLowerCase();
    const searchMatches = !normalizedUnitSearch || searchable.includes(normalizedUnitSearch);
    const statusMatches = unitStatusFilter === "all" || unit.status === unitStatusFilter;
    const unitReason = unit.maintenanceReason || (unit.condition?.startsWith("Maintenance: ") ? unit.condition.replace("Maintenance: ", "") : "");
    const reasonMatches = unitStatusFilter !== "maintenance" || unitMaintenanceReasonFilter === "all" || unitReason === unitMaintenanceReasonFilter;
    return searchMatches && statusMatches && reasonMatches;
  });
  const housingProperties = properties.filter((property) => {
    const type = (property.type || "").toLowerCase();
    if (propertyTypeFilter !== "all") {
      return type === propertyTypeFilter.toLowerCase();
    }
    return !["condominium", "tower", "building"].includes(type);
  });
  const normalizedPropertySearch = propertySearch.trim().toLowerCase();
  const filteredProperties = housingProperties.filter((property) => {
    const searchMatches = !normalizedPropertySearch || `${property.name} ${property.location}`.toLowerCase().includes(normalizedPropertySearch);
    const typeMatches = propertyTypeFilter === "all" || property.type === propertyTypeFilter;
    const statusMatches =
      propertyStatusFilter === "all"
        ? true
        : propertyStatusFilter === "maintenance"
          ? property.availabilityStatus === "Under Maintenance" || property.status === "inactive"
          : property.status === propertyStatusFilter;
    const propReason = property.maintenanceReason || (property.condition?.startsWith("Maintenance: ") ? property.condition.replace("Maintenance: ", "") : "");
    const reasonMatches = propertyStatusFilter !== "maintenance" || propertyMaintenanceReasonFilter === "all" || propReason === propertyMaintenanceReasonFilter;
    return searchMatches && typeMatches && statusMatches && reasonMatches;
  });
  const filteredTenants = tenants.filter((tenant) =>
    (tenantFilter === "all" || tenant.status === tenantFilter) &&
    `${tenant.name} ${tenant.email} ${tenant.phone || ""}`.toLowerCase().includes(tenantSearch.trim().toLowerCase())
  );
  const sortedUnits = [...filteredUnits].sort((a, b) => {
    if (unitSort === "rent-desc") return b.rentAmount - a.rentAmount;
    if (unitSort === "rent-asc") return a.rentAmount - b.rentAmount;
    if (unitSort === "status") {
      const order: Record<string, number> = { vacant: 1, maintenance: 2, occupied: 3 };
      return (order[a.status] || 99) - (order[b.status] || 99);
    }
    const comparison = a.unitNumber.localeCompare(b.unitNumber, undefined, { numeric: true });
    return unitSort === "unit-desc" ? -comparison : comparison;
  });
  const currentUnitPage = Math.min(unitPage, Math.max(1, Math.ceil(sortedUnits.length / 10)));
  const visibleUnits = sortedUnits.slice((currentUnitPage - 1) * 10, currentUnitPage * 10);

  const sortedProperties = [...filteredProperties].sort((a, b) => {
    if (propertySort === "location-asc") return (a.location || "").localeCompare(b.location || "");
    if (propertySort === "location-desc") return (b.location || "").localeCompare(a.location || "");
    if (propertySort === "revenue-desc") return (b.monthlyRevenue || 0) - (a.monthlyRevenue || 0);
    if (propertySort === "revenue-asc") return (a.monthlyRevenue || 0) - (b.monthlyRevenue || 0);
    const comp = a.name.localeCompare(b.name);
    return propertySort === "name-desc" ? -comp : comp;
  });
  const currentPropertyPage = Math.min(propertyPage, Math.max(1, Math.ceil(sortedProperties.length / 10)));
  const visibleProperties = sortedProperties.slice((currentPropertyPage - 1) * 10, currentPropertyPage * 10);

  const normalizedOccupancySearch = occupancySearch.trim().toLowerCase();
  const filteredOccupancyProperties = properties.filter((property) => {
    const propertyUnits = units.filter((u) => u.propertyId === property.id);
    const occupied = propertyUnits.filter((u) => u.status === "occupied").length;
    const rate = propertyUnits.length ? Math.round((occupied / propertyUnits.length) * 100) : 0;
    const searchMatches = !normalizedOccupancySearch || `${property.name} ${property.location || ""}`.toLowerCase().includes(normalizedOccupancySearch);
    const typeMatches = occupancyTypeFilter === "all" || property.type === occupancyTypeFilter;
    const statusMatches =
      occupancyFilter === "all"
        ? true
        : occupancyFilter === "full"
          ? rate === 100
          : occupancyFilter === "partial"
            ? rate > 0 && rate < 100
            : rate === 0;
    return searchMatches && typeMatches && statusMatches;
  });

  const sortedOccupancyProperties = [...filteredOccupancyProperties].sort((a, b) => {
    const aUnits = units.filter((u) => u.propertyId === a.id);
    const bUnits = units.filter((u) => u.propertyId === b.id);

    if (occupancySort === "units-desc") return bUnits.length - aUnits.length;
    return a.name.localeCompare(b.name);
  });

  const currentOccupancyPage = Math.min(occupancyPage, Math.max(1, Math.ceil(sortedOccupancyProperties.length / 8)));
  const visibleOccupancyProperties = sortedOccupancyProperties.slice((currentOccupancyPage - 1) * 8, currentOccupancyPage * 8);

  const filteredPayments = payments.filter((payment) => {
    const date = new Date(payment.paymentDate);
    const today = new Date();
    const start = new Date(today);
    if (financialDateRange === "30" || financialDateRange === "90") {
      start.setDate(start.getDate() - Number(financialDateRange));
    } else if (financialDateRange === "monthly") {
      start.setDate(1);
    } else if (financialDateRange === "quarterly") {
      const qMonth = Math.floor(today.getMonth() / 3) * 3;
      start.setMonth(qMonth, 1);
    } else if (financialDateRange === "yearly" || financialDateRange === "year") {
      start.setMonth(0, 1);
    }
    start.setHours(0, 0, 0, 0);

    const isAdvance =
      (payment.notes || "").toLowerCase().includes("advance") ||
      (payment.paymentMethodNote || "").toLowerCase().includes("advance");
    if (financialPaymentTypeFilter === "advance" && !isAdvance) return false;
    if (financialPaymentTypeFilter === "regular" && isAdvance) return false;

    const tenant = tenants.find(
      (t) => (payment.tenantId && t.id === payment.tenantId) ||
             (payment.tenantName && t.name.trim().toLowerCase() === payment.tenantName.trim().toLowerCase())
    );
    const tUnitNum = tenant?.unitNumber?.trim().toLowerCase();
    const unit = units.find((item) => item.id === payment.unitId) ||
                 (tenant?.unitId ? units.find((u) => u.id === tenant.unitId) : undefined) ||
                 (tUnitNum ? units.find((u) => u.unitNumber && u.unitNumber.trim().toLowerCase() === tUnitNum) : undefined) ||
                 (payment.propertyName ? units.find((u) => u.name && u.name.trim().toLowerCase() === payment.propertyName.trim().toLowerCase()) : undefined);

    const effectiveUnitId = payment.unitId || unit?.id || tenant?.unitId || "";
    const selectedFilterUnit = units.find((u) => u.id === financialUnitFilter);
    const selectedFilterProp = selectedFilterUnit ? properties.find((p) => p.id === selectedFilterUnit.propertyId) : undefined;
    const propMatchesFilter = Boolean(
      selectedFilterProp && payment.propertyName &&
      (payment.propertyName.trim().toLowerCase() === selectedFilterProp.name.trim().toLowerCase() ||
       payment.propertyName.trim().toLowerCase() === selectedFilterUnit?.name?.trim().toLowerCase())
    );

    const cleanFilterUnitNum = (selectedFilterUnit?.unitNumber || "").replace(/^(unit|house)\s+/i, "").trim().toLowerCase();
    const cleanPayUnitNum = (unit?.unitNumber || tenant?.unitNumber || "").replace(/^(unit|house)\s+/i, "").trim().toLowerCase();
    const unitNumMatches = Boolean(
      selectedFilterUnit && cleanFilterUnitNum && cleanPayUnitNum && cleanFilterUnitNum === cleanPayUnitNum &&
      (!selectedFilterProp || !payment.propertyName || payment.propertyName.toLowerCase().includes(selectedFilterProp.name.toLowerCase()) || selectedFilterProp.name.toLowerCase().includes(payment.propertyName.toLowerCase()))
    );

    const tenantUnitMatches = Boolean(
      selectedFilterUnit && tenant && (
        tenant.unitId === financialUnitFilter ||
        (selectedFilterUnit.tenantId && selectedFilterUnit.tenantId === tenant.id) ||
        (selectedFilterUnit.tenantName && tenant.name && selectedFilterUnit.tenantName.trim().toLowerCase() === tenant.name.trim().toLowerCase())
      )
    );

    const unitMatches = financialUnitFilter === "all" ||
      effectiveUnitId === financialUnitFilter ||
      payment.unitId === financialUnitFilter ||
      (unit && (unit.id === financialUnitFilter || unit.propertyId === financialUnitFilter)) ||
      tenantUnitMatches ||
      unitNumMatches ||
      propMatchesFilter;

    return (financialStatusFilter === "all" || payment.status === financialStatusFilter) &&
      (financialMethodFilter === "all" || payment.paymentMethod === financialMethodFilter) &&
      unitMatches &&
      (financialDateRange === "all" || (!Number.isNaN(date.getTime()) && date >= start && date <= today)) &&
      `${payment.id} ${payment.tenantName} ${payment.propertyName || ""} ${payment.unitId || ""} ${unit?.unitNumber || ""} ${payment.status} ${payment.paymentMethod} ${payment.paymentDate} ${formatDate(payment.paymentDate)} ${payment.amountPaid} ${payment.amountDue} ${payment.balance}`.toLowerCase().includes(financialSearch.trim().toLowerCase());
  });
  const sortedFinancialPayments = [...filteredPayments].sort((a, b) => {
    if (financialSort === "amount-desc") return b.amountPaid - a.amountPaid;
    if (financialSort === "amount-asc") return a.amountPaid - b.amountPaid;
    if (financialSort === "tenant") return a.tenantName.localeCompare(b.tenantName);
    const comparison = a.paymentDate.localeCompare(b.paymentDate);
    return financialSort === "date-asc" ? comparison : -comparison;
  });

  const collectedByTimeFilter = useMemo(() => {
    const today = new Date();
    const start = new Date(today);
    if (paymentsTimeFilter === "monthly") {
      start.setDate(1);
    } else if (paymentsTimeFilter === "quarterly") {
      const qMonth = Math.floor(today.getMonth() / 3) * 3;
      start.setMonth(qMonth, 1);
    } else if (paymentsTimeFilter === "yearly") {
      start.setMonth(0, 1);
    }
    start.setHours(0, 0, 0, 0);

    return payments
      .filter((p) => {
        if (p.status !== "paid") return false;
        if (paymentsTimeFilter === "all") return true;
        const d = new Date(p.paymentDate);
        return !Number.isNaN(d.getTime()) && d >= start && d <= today;
      })
      .reduce((sum, p) => sum + p.amountPaid, 0);
  }, [payments, paymentsTimeFilter]);
  const currentFinancialPage = Math.min(financialPage, Math.max(1, Math.ceil(filteredPayments.length / 10)));
  const visibleFinancialPayments = sortedFinancialPayments.slice((currentFinancialPage - 1) * 10, currentFinancialPage * 10);

  const getPaymentInfo = (payment: Payment) => {
    const tenant = tenants.find(
      (t) => (payment.tenantId && t.id === payment.tenantId) ||
        (payment.tenantName && t.name.trim().toLowerCase() === payment.tenantName.trim().toLowerCase())
    );
    const tUnitNum = tenant?.unitNumber?.trim().toLowerCase();
    const unit = units.find((u) => u.id === payment.unitId) ||
      (tenant?.unitId ? units.find((u) => u.id === tenant.unitId) : undefined) ||
      (tUnitNum ? units.find((u) => u.unitNumber && u.unitNumber.trim().toLowerCase() === tUnitNum) : undefined);

    const propName = (payment.propertyName || tenant?.propertyName || (unit?.propertyId ? properties.find((p) => p.id === unit.propertyId)?.name : "") || unit?.name || "").trim();

    const property = properties.find(
      (p) => (unit?.propertyId && p.id === unit.propertyId) ||
        (propName && p.name.trim().toLowerCase() === propName.toLowerCase())
    );

    const isHouse = Boolean(
      (property && (property.type === "house" || property.type === "residential")) ||
      (unit && unit.type === "house") ||
      (propName && /house|villa|camella|home|subdivision/i.test(propName)) ||
      /house/i.test(unit?.unitNumber || tenant?.unitNumber || "")
    );

    const isCondo = !isHouse && Boolean(
      (property && (property.type === "condominium" || property.type === "building" || property.type === "tower")) ||
      (unit && (unit.type === "condo" || unit.type === "dorm")) ||
      (propName && /condo|tower|bleu|aeon|building/i.test(propName)) ||
      Boolean(unit?.unitNumber || tenant?.unitNumber)
    );

    const unitNumber = unit?.unitNumber || tenant?.unitNumber || "";
    const propertyName = property?.name || propName || (isCondo ? "AEON BLEU Tower 1" : "Camella Homes Villa Kananga");

    return {
      tenant,
      unit,
      property,
      isCondo,
      isHouse,
      unitNumber,
      propertyName,
    };
  };

  const condoFinancialPayments = sortedFinancialPayments.filter((p) => getPaymentInfo(p).isCondo);
  const housingFinancialPayments = sortedFinancialPayments.filter((p) => !getPaymentInfo(p).isCondo);

  const currentCondoFinancialPage = Math.min(condoFinancialPage, Math.max(1, Math.ceil(condoFinancialPayments.length / 10)));
  const visibleCondoFinancialPayments = condoFinancialPayments.slice((currentCondoFinancialPage - 1) * 10, currentCondoFinancialPage * 10);

  const currentHousingFinancialPage = Math.min(housingFinancialPage, Math.max(1, Math.ceil(housingFinancialPayments.length / 10)));
  const visibleHousingFinancialPayments = housingFinancialPayments.slice((currentHousingFinancialPage - 1) * 10, currentHousingFinancialPage * 10);

  useEffect(() => { setUnitPage(1); }, [unitSearch, unitStatusFilter, unitMaintenanceReasonFilter, unitSort]);
  useEffect(() => { setPropertyPage(1); }, [propertySearch, propertyStatusFilter, propertyMaintenanceReasonFilter, propertyTypeFilter, propertySort]);
  useEffect(() => { setOccupancyPage(1); }, [occupancySearch, occupancyFilter, occupancyTypeFilter, occupancySort]);
  useEffect(() => {
    setFinancialPage(1);
    setCondoFinancialPage(1);
    setHousingFinancialPage(1);
  }, [financialSearch, financialStatusFilter, financialMethodFilter, financialUnitFilter, financialDateRange, financialSort]);

  const filteredMoveOutRequests = useMemo(() => {
    const q = moveOutSearch.trim().toLowerCase();
    return moveOutRequests.filter((r) => {
      const isArchived = r.status === "archived" || r.is_archived;
      if (moveOutStatusFilter === "archived") {
        if (!isArchived) return false;
      } else if (moveOutStatusFilter === "all") {
        if (isArchived) return false;
      } else if (r.status !== moveOutStatusFilter || isArchived) {
        return false;
      }
      if (moveOutPropertyFilter !== "all" && r.property_name !== moveOutPropertyFilter) return false;
      if (!q) return true;
      const haystack = [
        r.id,
        r.tenant_name,
        r.property_name,
        r.unit_id,
        r.reason,
        r.status,
      ].join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }, [moveOutRequests, moveOutSearch, moveOutStatusFilter, moveOutPropertyFilter]);

  const moveOutCounts = useMemo(() => {
    return {
      all: moveOutRequests.filter((r) => !r.is_archived && r.status !== "archived").length,
      pending: moveOutRequests.filter((r) => r.status === "pending" && !r.is_archived).length,
      approved: moveOutRequests.filter((r) => r.status === "approved" && !r.is_archived).length,
      rejected: moveOutRequests.filter((r) => r.status === "rejected" && !r.is_archived).length,
      archived: moveOutRequests.filter((r) => r.status === "archived" || r.is_archived).length,
    };
  }, [moveOutRequests]);

  const handleUpdateMoveOutStatus = async (id: string, status: "approved" | "rejected") => {
    setUpdatingMoveOutId(id);
    setUpdatingMoveOutAction(status);
    try {
      const res = await fetch(`/api/move-out/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await safeParseJson(res);
      if (data.success) {
        toast.success(`Move-out request ${status}`);
        setMoveOutRequests((prev) =>
          prev.map((r) => (r.id === id ? { ...r, status } : r))
        );
        setSelectedMoveOut((prev: any) => prev && prev.id === id ? { ...prev, status } : prev);
        loadData();
      } else {
        toast.error(data.error || `Failed to ${status} request`);
      }
    } catch {
      toast.error(`Failed to ${status} request`);
    } finally {
      setUpdatingMoveOutId(null);
      setUpdatingMoveOutAction(null);
    }
  };

  const handleArchiveMoveOut = async (id: string, archive: boolean) => {
    try {
      const res = await fetch(`/api/move-out/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: archive ? "archive" : "unarchive" }),
      });
      const data = await safeParseJson(res);
      if (data.success) {
        setMoveOutRequests((prev) =>
          prev.map((r) =>
            r.id === id ? { ...r, is_archived: archive, status: archive ? "archived" : "pending" } : r
          )
        );
        if (selectedMoveOut?.id === id) {
          setSelectedMoveOut((prev: any) => prev ? { ...prev, is_archived: archive, status: archive ? "archived" : "pending" } : null);
        }
        toast.success(archive ? "Move-out request archived" : "Move-out request unarchived");
      } else {
        toast.error(data.error || "Failed to update archive status");
      }
    } catch {
      toast.error("Failed to update archive status");
    }
  };

  const handleDeleteMoveOut = async (id: string) => {
    if (!confirm("Are you sure you want to permanently delete this move-out request?")) return;
    try {
      const res = await fetch(`/api/move-out/${id}`, {
        method: "DELETE",
      });
      const data = await safeParseJson(res);
      if (data.success) {
        setMoveOutRequests((prev) => prev.filter((r) => r.id !== id));
        if (selectedMoveOut?.id === id) setSelectedMoveOut(null);
        toast.success("Move-out request deleted successfully");
      } else {
        toast.error(data.error || "Failed to delete move-out request");
      }
    } catch {
      toast.error("Failed to delete move-out request");
    }
  };

  const agentById = new Map(agents.map((agent) => [agent.id, agent]));
  const agentIds = Array.from(new Set(properties.map((property) => property.agentId).filter((agentId): agentId is string => Boolean(agentId))));
  const agentCommissions = agentIds.reduce<Record<string, { name: string; collected: number; commission: number; rate: number }>>((summary, agentId) => {
    const propertyIds = new Set(properties.filter((property) => property.agentId === agentId).map((property) => property.id));
    const unitIds = new Set(units.filter((unit) => Boolean(unit.propertyId && propertyIds.has(unit.propertyId))).map((unit) => unit.id));
    const tenantIds = new Set(tenants.filter((tenant) => unitIds.has(tenant.unitId || "")).map((tenant) => tenant.id));
    const collected = payments
      .filter((payment) => (payment.status === "paid" || payment.status === "partial") && tenantIds.has(payment.tenantId))
      .reduce((total, payment) => total + payment.amountPaid, 0);
    const rate = Number(agentById.get(agentId)?.commissionRate) || 0;
    summary[agentId] = {
      name: agentById.get(agentId)?.name || "Assigned agent",
      collected,
      commission: collected * rate / 100,
      rate,
    };
    return summary;
  }, {});

  const downloadPropertiesExport = () => {
    const rows: Array<Array<string | number>> = [
      ["Property Name", "Address / Location", "Occupied Units", "Vacant Units", "Assigned Agent", "Status"],
      ...sortedProperties.map((property) => {
        const propUnits = units.filter((u) => u.propertyId === property.id);
        const occ = propUnits.filter((u) => u.status === "occupied").length;
        const vac = propUnits.filter((u) => u.status === "vacant").length;
        const assignedAgent = agents.find((a) => a.id === property.agentId);
        const agentDisplay = assignedAgent
          ? `${assignedAgent.name}${assignedAgent.address ? ` (${assignedAgent.address})` : ""}`
          : "Unassigned";
        return [
          property.name,
          property.location,
          occ,
          vac,
          agentDisplay,
          property.status,
        ];
      }),
    ];
    downloadExcelReport(`owner-properties-${new Date().toISOString().slice(0, 10)}.xls`, [{ name: "Properties", rows }]);
  };

  const downloadUnitsExport = () => {
    const rows: Array<Array<string | number>> = [
      ["Unit No.", "Condo Name / Tower", "Floor Level", "Address", "City", "Province", "Monthly Rent (₱)", "Condition", "Status", "Tenant"],
      ...sortedUnits.map((unit) => {
        const property = properties.find((item) => item.id === unit.propertyId);
        return [
          unit.unitNumber,
          unit.name || property?.name || "Independent Condo Unit",
          unit.floor !== undefined && unit.floor !== null && String(unit.floor) !== "" ? `Floor ${unit.floor}` : "—",
          unit.address || property?.location || property?.name || "",
          unit.city || property?.city || "",
          unit.province || property?.province || "",
          unit.rentAmount,
          unit.condition || "Standard",
          unit.status === "vacant" ? "Available" : unit.status === "occupied" ? "Occupied" : "Under Maintenance",
          unit.tenantName || tenants.find((tenant) => tenant.unitId === unit.id)?.name || "",
        ];
      }),
    ];
    downloadExcelReport(`owner-condo-units-${new Date().toISOString().slice(0, 10)}.xls`, [{ name: "Condo Units", rows }]);
  };

  const downloadOccupancyExport = () => {
    const rows: Array<Array<string | number>> = [
      ["Property Name", "Address / Location", "Property Type", "Total Units", "Occupied Units", "Vacant Units", "Status"],
      ...sortedOccupancyProperties.map((property) => {
        const propUnits = units.filter((u) => u.propertyId === property.id);
        const occ = propUnits.filter((u) => u.status === "occupied").length;
        const vac = propUnits.filter((u) => u.status === "vacant").length;
        const status = propUnits.length > 0 && occ === propUnits.length ? "Fully Leased" : occ > 0 ? "Partially Leased" : "Vacant";
        return [
          property.name,
          property.location || "—",
          property.type === "condominium" ? "Condominium" : "Residential House",
          propUnits.length,
          occ,
          vac,
          status,
        ];
      }),
    ];
    downloadExcelReport(`owner-occupancy-${new Date().toISOString().slice(0, 10)}.xls`, [{ name: "Occupancy", rows }]);
  };

  const downloadFinancialExport = () => {
    const rows: Array<Array<string | number>> = [
      ["Transaction ID", "Tenant", "Property", "Unit", "Amount due", "Amount paid", "Balance", "Status", "Date", "Method"],
      ...filteredPayments.map((payment) => [payment.id, payment.tenantName, payment.propertyName, payment.unitId, payment.amountDue, payment.amountPaid, payment.balance, payment.status, payment.paymentDate, payment.paymentMethod]),
    ];
    downloadExcelReport(`financial-transactions-${new Date().toISOString().slice(0, 10)}.xls`, [{ name: "Payments", rows }]);
  };

  const downloadFinancialPdf = () => {
    const collected = filteredPayments.filter((payment) => payment.status === "paid" || payment.status === "partial").reduce((total, payment) => total + payment.amountPaid, 0);
    const outstanding = filteredPayments.filter((payment) => payment.status !== "paid").reduce((total, payment) => total + payment.balance, 0);
    const lines = [
      `Transactions: ${filteredPayments.length}`,
      `Collected: PHP ${collected.toFixed(2)}`,
      `Outstanding: PHP ${outstanding.toFixed(2)}`,
      "",
      ...filteredPayments.map((payment) => `${payment.paymentDate} | ${payment.tenantName} | ${payment.propertyName} / ${payment.unitId} | ${payment.status} | Paid PHP ${payment.amountPaid.toFixed(2)} | Balance PHP ${payment.balance.toFixed(2)}`),
    ];
    downloadPdfReport(`financial-transactions-${new Date().toISOString().slice(0, 10)}.pdf`, "RentTrack Financial Transactions", lines);
  };

  const openAddProperty = () => {
    setPropertyMaintenanceReason(PROPERTY_MAINTENANCE_REASONS[0]);
    setPropertyForm({
      name: "",
      phase: "",
      block: "",
      lot: "",
      houseNumber: "",
      address: "",
      city: "",
      province: "",
      latitude: "",
      longitude: "",
      monthlyRevenue: "",
      type: "house",
      features: [],
      condition: "",
      availabilityStatus: "Available",
      imageUrl: "",
      imageUrls: [],
      agentId: "",
    });
    setShowCreateProperty(true);
  };

  const openAddUnit = () => {
    setNewUnitMaintenanceReason(UNIT_MAINTENANCE_REASONS[0]);
    setNewUnitForm({
      name: "",
      tower: "",
      address: "",
      city: "",
      province: "",
      unitNumber: "",
      floor: "",
      type: "condo",
      condition: "",
      amenities: [],
      status: "vacant",
      rentAmount: "",
      imageUrl: "",
      imageUrls: [],
    });
    setShowAddUnit(true);
  };

  const handleAddUnit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newUnitForm.name.trim() || !newUnitForm.unitNumber.trim() || !newUnitForm.address.trim() || Number(newUnitForm.rentAmount) < 0) {
      toast.error("Please provide unit name, unit number, complete address, and rent amount");
      return;
    }

    setIsSubmitting(true);
    try {
      const isMaint = newUnitForm.status === "maintenance";
      const finalCondition = isMaint
        ? (newUnitMaintenanceReason ? `Maintenance: ${newUnitMaintenanceReason}` : newUnitForm.condition || undefined)
        : (newUnitForm.condition || undefined);

      const fullAddress = newUnitForm.tower.trim()
        ? `${newUnitForm.tower.trim()}, ${newUnitForm.address.trim()}`
        : newUnitForm.address.trim();

      const newUnit = await addUnit({
        name: newUnitForm.name.trim(),
        unitNumber: newUnitForm.unitNumber.trim(),
        address: fullAddress,
        city: newUnitForm.city.trim() || undefined,
        province: newUnitForm.province.trim() || undefined,
        floor: newUnitForm.floor ? Number(newUnitForm.floor) : undefined,
        type: "condo",
        condition: finalCondition,
        maintenanceReason: isMaint ? newUnitMaintenanceReason : undefined,
        status: newUnitForm.status,
        rentAmount: Number(newUnitForm.rentAmount),
        imageUrl: newUnitForm.imageUrl || undefined,
        imageUrls: newUnitForm.imageUrls,
        amenities: newUnitForm.amenities,
        features: newUnitForm.amenities,
      });
      setUnits((current) => [...current, newUnit]);
      setShowAddUnit(false);
      setNewUnitForm({ name: "", tower: "", address: "", city: "", province: "", unitNumber: "", floor: "", type: "condo", condition: "", amenities: [], status: "vacant", rentAmount: "", imageUrl: "", imageUrls: [] });
      setNewUnitMaintenanceReason(UNIT_MAINTENANCE_REASONS[0]);
      toast.success("Condominium unit registered successfully");
      await loadData();
    } catch {
      toast.error("Failed to register condominium unit");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full">
      {/* OVERVIEW */}
      {activeTab === "overview" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          <ManagementBanner
            category="PORTFOLIO OVERVIEW"
            title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, ${user?.name?.split(" ")[0] || "Owner"}`}
            description="Real-time summary of properties, occupancy, revenue, and active portfolio operations."
            icon={LayoutDashboard}
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5 sm:gap-3">
            {[
              { label: "Properties", value: properties.length, icon: Building2, tone: "blue", tab: "properties" as const },
              { label: "Available units", value: availableUnits.length, icon: ClipboardCheck, tone: "emerald", tab: "units" as const },
              { label: "Occupied units", value: occupiedUnits.length, icon: BarChart3, tone: "cyan", tab: "occupancy" as const },
              { label: "Pending approvals", value: pendingAssignments.length, icon: Clock, tone: "amber", tab: "assignments" as const },
              { label: "Pending payments", value: pendingPayments.length, icon: CreditCard, tone: "rose", tab: "financial" as const },
            ].map((stat) => (
              <button
                key={stat.label}
                type="button"
                onClick={() => {
                  setActiveTab(stat.tab);
                  window.location.hash = stat.tab;
                }}
                className="rounded-lg border border-[#dce8f5] bg-white p-3 text-left shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-colors hover:border-blue-200 hover:bg-blue-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:p-4 cursor-pointer"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{stat.label}</span>
                  <span className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                    stat.tone === "blue" && "bg-blue-50 text-blue-700",
                    stat.tone === "emerald" && "bg-emerald-50 text-emerald-700",
                    stat.tone === "cyan" && "bg-cyan-50 text-cyan-700",
                    stat.tone === "amber" && "bg-amber-50 text-amber-700",
                    stat.tone === "rose" && "bg-rose-50 text-rose-700",
                  )}><stat.icon className="h-4 w-4" /></span>
                </span>
                <span className="mt-2 block text-2xl font-bold tabular-nums text-slate-950">{stat.value}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card className="overflow-hidden border-[#dce8f5] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
              <CardHeader className="border-b border-slate-100 bg-[#f6f9fd] px-4 py-3">
                <CardTitle className="text-sm font-semibold text-slate-900">Recent properties</CardTitle>
                <CardDescription className="mt-1 text-xs text-slate-500">Latest registered properties</CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-slate-100 p-0">
                {properties.slice(0, 5).map((property) => {
                  return (
                    <button key={property.id} type="button" onClick={() => { setActiveTab("properties"); window.location.hash = "properties"; }} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-blue-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 cursor-pointer">
                      <UnitImageCarousel
                        images={property.imageUrls || (property.imageUrl ? [property.imageUrl] : [])}
                        alt={property.name}
                        title={property.name}
                        subtitle={property.location || ""}
                        className="h-12 w-16 shrink-0 rounded-md border border-slate-200 cursor-pointer"
                        imageClassName="group-hover:scale-100"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-slate-900">{property.name}</span>
                        <span className="mt-0.5 block truncate text-[10px] text-slate-500">{property.location}</span>
                        <span className="mt-1 block text-[10px] text-slate-500">{property.type === "condominium" ? "Condominium" : "Residential House"} • Added {formatDate(property.createdAt)}</span>
                      </span>
                      <Badge variant={property.status === "active" ? "success" : "outline"} className="shrink-0 text-[10px] capitalize">{property.status}</Badge>
                    </button>
                  );
                })}
                {properties.length === 0 && <p className="px-4 py-10 text-center text-xs text-slate-500">No properties have been registered yet.</p>}
              </CardContent>
            </Card>
            <Card className="overflow-hidden border-[#dce8f5] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
              <CardHeader className="border-b border-slate-100 bg-[#f6f9fd] px-4 py-3">
                <CardTitle className="text-sm font-semibold text-slate-900">Pending approvals</CardTitle>
                <CardDescription className="mt-1 text-xs text-slate-500">Latest tenant assignments awaiting review</CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-slate-100 p-0">
                {pendingAssignments.slice(0, 5).map((tenant) => (
                  <button key={tenant.id} type="button" onClick={() => setReviewAssignment(tenant)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-amber-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500">
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-slate-900">{tenant.name}</span>
                      <span className="mt-0.5 block truncate text-[10px] text-slate-500">{tenant.propertyName} • Unit {tenant.unitNumber}</span>
                      <span className="mt-1 block text-[10px] tabular-nums text-slate-600">{formatCurrency(tenant.rentAmount || 0)}/mo</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <Badge variant="warning" className="text-[10px] capitalize">{tenant.assignmentStatus}</Badge>
                      <span className="mt-1 block text-[10px] text-slate-500">{formatDate(tenant.createdAt)}</span>
                    </span>
                  </button>
                ))}
                {pendingAssignments.length === 0 && <p className="px-4 py-10 text-center text-xs text-slate-500">No assignments are waiting for approval.</p>}
              </CardContent>
            </Card>
          </div>
        </motion.div>
      )}

      {/* CONDO UNITS PAGE */}
      {activeTab === "units" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cn(management.page, "space-y-6")}>
          <ManagementBanner
            category="Condominium Units Management"
            title="Condo Units"
            description="Browse, filter, and manage individual condominium units, towers, and floors across your portfolio."
            icon={DoorOpen}
          />

          <section id="units-section" className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <span>Condo Units</span>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {filteredUnits.length} {filteredUnits.length === 1 ? "unit" : "units"}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Manage individual condominium units and tower building floors across developments.</p>
            </div>

            <div className={management.toolbar}>
              <label className={management.search}>
                <Search aria-hidden="true" />
                <input
                  type="search"
                  value={unitSearch}
                  onChange={(event) => setUnitSearch(event.target.value)}
                  placeholder="Search condo units by unit number, address, or tenant..."
                  aria-label="Search condo units"
                />
              </label>
              <AnimatedFilterDropdown
                label="Status"
                value={unitStatusFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setUnitStatusFilter(val);
                  if (val !== "maintenance") setUnitMaintenanceReasonFilter("all");
                }}
                options={[
                  { value: "all", label: "All Status" },
                  { value: "vacant", label: "Available" },
                  { value: "occupied", label: "Occupied" },
                  { value: "maintenance", label: "Under Maintenance" },
                ]}
              />
              <AnimatedFilterDropdown
                label="Repair Reason"
                value={unitMaintenanceReasonFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setUnitMaintenanceReasonFilter(val);
                  if (val !== "all") setUnitStatusFilter("maintenance");
                }}
                options={[
                  { value: "all", label: "All Repair Reasons" },
                  ...UNIT_MAINTENANCE_REASONS.map((r) => ({ value: r, label: r })),
                ]}
              />
              <div className={management.toolbarActions}>
                <Button onClick={downloadUnitsExport} className={management.export}>
                  <Download className="h-4 w-4" />Export
                </Button>
                <Button
                  onClick={openAddUnit}
                  className="h-11 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-xs font-semibold cursor-pointer shadow-xs transition-colors flex items-center gap-1.5 px-3.5"
                >
                  <Plus className="h-4 w-4" />
                  Add Condo Unit
                </Button>
              </div>
            </div>

            <UnitMetrics
              total={condoUnits.length}
              available={availableUnits.length}
              occupied={occupiedUnits.length}
              maintenance={condoUnits.filter((unit) => unit.status === "maintenance").length}
              revenue={formatCurrency(condoUnits.reduce((sum, u) => sum + (Number(u.rentAmount) || 0), 0))}
            />

            <div className={management.tablePanel} aria-label="Condo units">
              <div className={management.tableHeader}>
                <h3 className={management.tableTitle}>Condo Units List</h3>
                <div className={management.tableControls}>
                  <select value={unitSort} onChange={(event) => setUnitSort(event.target.value)} aria-label="Sort units">
                    <option value="unit-asc">Sort by: Unit No. (A-Z)</option>
                    <option value="unit-desc">Unit No. (Z-A)</option>
                    <option value="rent-asc">Rent (Lowest first)</option>
                    <option value="rent-desc">Rent (Highest first)</option>
                    <option value="status">Status (Available first)</option>
                  </select>
                </div>
              </div>
              {initialLoad ? (
                <div className={management.empty} role="status">Loading units...</div>
              ) : loadError ? (
                <div className={management.empty} role="alert">
                  <strong>Unable to load your portfolio</strong>
                  <Button variant="outline" onClick={() => void loadData()}>Try again</Button>
                </div>
              ) : filteredUnits.length === 0 ? (
                <div className={management.empty}>
                  <Home aria-hidden="true" />
                  <strong>{units.length ? "No units match these filters" : "No units yet"}</strong>
                  <p>{units.length ? "Adjust your search or reset the filters to see your units." : "Add a property and its units to start managing your portfolio."}</p>
                  {units.length > 0 && (
                    <div className="flex items-center justify-center gap-2 mt-2">
                      <Button variant="outline" onClick={() => { setUnitSearch(""); setUnitStatusFilter("all"); }}>
                        <RotateCcw className="mr-1 h-4 w-4" />Reset filters
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className={management.tableScroll}>
                    <table className={management.table}>
                      <thead>
                        <tr>
                          <th>Unit Photo</th>
                          <th>Unit No.</th>
                          <th>Building / Complex</th>
                          <th>Floor Level</th>
                          <th>Address</th>
                          <th>Monthly Rent</th>
                          <th>Status</th>
                          <th>Tenant</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleUnits.map((unit) => {
                          const property = properties.find((item) => item.id === unit.propertyId);
                          const isOccupied = unit.status === "occupied";
                          const assignedTenant = isOccupied ? tenants.find((tenant) => tenant.unitId === unit.id && tenant.status !== "archived" && tenant.status !== "inactive") : null;
                          const tenantName = isOccupied ? (unit.tenantName || assignedTenant?.name) : null;
                          const unitImgs = unit.imageUrls?.length ? unit.imageUrls : unit.imageUrl ? [unit.imageUrl] : property?.imageUrls?.length ? property.imageUrls : property?.imageUrl ? [property.imageUrl] : [];
                          return (
                            <tr key={unit.id}>
                              <td>
                                <UnitImageCarousel
                                  images={unitImgs}
                                  alt={`Unit ${unit.unitNumber}`}
                                  title={`Unit ${unit.unitNumber}`}
                                  subtitle={`${property?.name ? `${property.name} • ` : ""}Floor ${unit.floor ?? "—"} • ${formatCurrency(unit.rentAmount)}/mo`}
                                  className="h-10 w-14 shrink-0 rounded-md border border-slate-200 cursor-pointer shadow-2xs hover:shadow-md transition-all"
                                  imageClassName="group-hover:scale-100"
                                />
                              </td>
                              <td className="font-semibold text-slate-900">{unit.unitNumber}</td>
                              <td className="font-medium text-slate-900">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-blue-700">
                                  <Building2 className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                                  {property?.name || "Standalone"}
                                </span>
                              </td>
                              <td className="font-semibold text-slate-700">
                                {unit.floor !== undefined && unit.floor !== null && String(unit.floor) !== "" ? `Floor ${unit.floor}` : "—"}
                              </td>
                              <td>
                                <div className="flex items-center gap-2">
                                  <MapPin className="h-4 w-4 text-blue-600 shrink-0" />
                                  <span className="text-sm font-medium text-slate-800 truncate max-w-[180px]" title={unit.address || property?.location || "—"}>
                                    {unit.address || property?.location || "—"}
                                  </span>
                                </div>
                              </td>
                              <td className="whitespace-nowrap tabular-nums font-semibold text-slate-900">{formatCurrency(unit.rentAmount)}</td>
                              <td>
                                <UnitStatus
                                  status={unit.status}
                                  reason={unit.maintenanceReason || (unit.condition?.startsWith("Maintenance: ") ? unit.condition.replace("Maintenance: ", "") : undefined)}
                                />
                              </td>
                              <td>{tenantName ? <span className={management.tenantCell}><User aria-hidden="true" />{tenantName}</span> : "—"}</td>
                              <td>
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button size="icon" variant="ghost" aria-label={`Actions for unit ${unit.unitNumber}`} className="h-8 w-8 text-blue-700">
                                      <MoreVertical className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    <DropdownMenuItem onSelect={() => handleEditUnit(unit)} icon={<Eye className="h-4 w-4" />}>
                                      Edit unit
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => setHistoryTarget({ unitId: unit.id, title: `Tenancy history · ${unit.unitNumber}` })} icon={<HistoryIcon className="h-4 w-4" />}>
                                      Tenancy history
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => handleDeleteUnit(unit)} icon={<Trash2 className="h-4 w-4" />} className="text-red-600">
                                      Delete unit
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <ManagementPagination page={currentUnitPage} total={filteredUnits.length} noun="units" onPageChange={setUnitPage} />
                </>
              )}
            </div>
          </section>
        </motion.div>
      )}

      {/* PROPERTIES PAGE */}
      {activeTab === "properties" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cn(management.page, "space-y-6")}>
          <ManagementBanner
            category="Property Portfolio"
            title="Housing Properties"
            description="Browse, filter, and manage standalone houses and residential properties across your portfolio."
            icon={Building2}
          />

          <section id="properties-section" className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <span>Housing Properties</span>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {filteredProperties.length} {filteredProperties.length === 1 ? "property" : "properties"}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Manage your standalone houses and residential housing properties.</p>
            </div>

            {/* Filter Toolbar */}
            <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
              {/* Top Row: Search Input & Action Buttons */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <Input
                    value={propertySearch}
                    onChange={(e) => setPropertySearch(e.target.value)}
                    placeholder="Search properties by name or address..."
                    className="h-10 w-full rounded-xl border-gray-200 bg-white pl-10 text-sm focus:border-blue-500 dark:border-gray-700 dark:bg-gray-800"
                  />
                  {propertySearch && (
                    <button
                      onClick={() => setPropertySearch("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-gray-400 hover:text-gray-600 cursor-pointer"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={downloadPropertiesExport}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-all hover:bg-blue-700 active:scale-95 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    Export
                  </button>

                  <button
                    type="button"
                    onClick={openAddProperty}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-all hover:bg-blue-700 active:scale-95 cursor-pointer"
                    title="Add residential house (For Condos, add units under Units tab)"
                  >
                    <Home className="h-4 w-4" />
                    Add House
                  </button>
                </div>
              </div>

              {/* Bottom Row: Filter Dropdowns & Reset Button */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-gray-100 dark:border-gray-800">
                <div className="flex flex-wrap items-center gap-2.5">
                  <AnimatedFilterDropdown
                    label="Property type"
                    value={propertyTypeFilter}
                    onChange={(e) => setPropertyTypeFilter(e.target.value)}
                    options={[
                      { value: "all", label: "All Properties" },
                      { value: "house", label: "House / Residential" },
                      { value: "condominium", label: "Condominium" },
                      { value: "building", label: "Building / Apartment" },
                    ]}
                  />

                  <AnimatedFilterDropdown
                    label="Status"
                    value={propertyStatusFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPropertyStatusFilter(val);
                      if (val !== "maintenance") setPropertyMaintenanceReasonFilter("all");
                    }}
                    options={[
                      { value: "all", label: "All Status" },
                      { value: "active", label: "Active" },
                      { value: "inactive", label: "Inactive" },
                      { value: "maintenance", label: "Under Maintenance" },
                    ]}
                  />

                  <AnimatedFilterDropdown
                    label="House Repair Reason"
                    value={propertyMaintenanceReasonFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPropertyMaintenanceReasonFilter(val);
                      if (val !== "all") setPropertyStatusFilter("maintenance");
                    }}
                    options={[
                      { value: "all", label: "All House Repair Reasons" },
                      ...PROPERTY_MAINTENANCE_REASONS.map((r) => ({ value: r, label: r })),
                    ]}
                  />
                </div>
              </div>
            </div>

            <PropertyMetrics
              total={housingProperties.length}
              active={housingProperties.filter(p => p.status === "active" && p.availabilityStatus !== "Under Maintenance").length}
              inactive={housingProperties.filter(p => p.status === "inactive" && p.availabilityStatus !== "Under Maintenance").length}
              maintenance={housingProperties.filter(p => p.availabilityStatus === "Under Maintenance" || (p.status === "inactive" && (p.maintenanceReason || (p.condition && p.condition.startsWith("Maintenance: "))))).length}
              revenue={formatCurrency(housingProperties.reduce((sum, p) => sum + (p.monthlyRevenue || 0), 0))}
            />

            <div className={management.tablePanel} aria-label="Properties">
              <div className={management.tableHeader}>
                <h3 className={management.tableTitle}>Properties List</h3>
                <div className={management.tableControls}>
                  <select value={propertySort} onChange={(event) => setPropertySort(event.target.value)} aria-label="Sort properties">
                    <option value="name-asc">Sort by: Name (A-Z)</option>
                    <option value="name-desc">Name (Z-A)</option>
                    <option value="location-asc">Location (A-Z)</option>
                    <option value="location-desc">Location (Z-A)</option>
                    <option value="revenue-desc">Highest Revenue</option>
                    <option value="revenue-asc">Lowest Revenue</option>
                  </select>
                </div>
              </div>
              {initialLoad ? (
                <div className={management.empty} role="status">Loading properties...</div>
              ) : loadError ? (
                <div className={management.empty} role="alert">
                  <strong>Unable to load your properties</strong>
                  <Button variant="outline" onClick={() => void loadData()}>Try again</Button>
                </div>
              ) : filteredProperties.length === 0 ? (
                <div className={management.empty}>
                  <Building2 aria-hidden="true" />
                  <strong>{properties.length ? "No properties match these filters" : "No properties yet"}</strong>
                  <p>{properties.length ? "Adjust your search or reset the filters to see your properties." : "Register your properties to start managing your portfolio."}</p>
                  {properties.length > 0 && (
                    <div className="flex items-center justify-center gap-2 mt-2">
                      <Button variant="outline" onClick={() => { setPropertySearch(""); setPropertyTypeFilter("all"); setPropertyStatusFilter("all"); }}>
                        <RotateCcw className="mr-1 h-4 w-4" />Reset filters
                      </Button>
                    </div>
                  )}
                </div>
              ) : propertiesDisplayMode === "table" ? (
                <>
                  <div className={management.tableScroll}>
                    <table className={management.table}>
                      <thead>
                        <tr>
                          <th>Property Photo</th>
                          <th>Property Name</th>
                          <th>Address</th>
                          <th>Property Type</th>
                          <th>Monthly Revenue</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleProperties.map((property) => {
                          const propRevenue = property.monthlyRevenue || 0;
                          const propImgs = property.imageUrls?.length ? property.imageUrls : property.imageUrl ? [property.imageUrl] : [];
                          return (
                            <tr key={property.id}>
                              <td>
                                <UnitImageCarousel
                                  images={propImgs}
                                  alt={property.name}
                                  title={property.name}
                                  subtitle={property.location || ""}
                                  className="h-10 w-14 shrink-0 rounded-md border border-slate-200 cursor-pointer shadow-2xs hover:shadow-md transition-all"
                                  imageClassName="group-hover:scale-100"
                                />
                              </td>
                              <td className="font-semibold">{property.name}</td>
                              <td>
                                <div className="flex items-center gap-2">
                                  <MapPin className="h-4 w-4 text-blue-600 shrink-0" />
                                  <span className="text-sm font-medium text-slate-800 truncate max-w-[200px]" title={property.location}>
                                    {property.location || "—"}
                                  </span>
                                </div>
                              </td>
                              <td className="capitalize text-slate-700 font-medium">
                                {property.type === "condominium" ? "Condominium" : "Residential House"}
                              </td>
                              <td className="font-semibold text-slate-900 tabular-nums">
                                {formatCurrency(propRevenue)}
                              </td>
                              <td>
                                {property.availabilityStatus === "Under Maintenance" || property.status === "inactive" ? (
                                  <div className="inline-flex flex-col gap-0.5 items-start">
                                    <Badge variant="outline" className="capitalize bg-amber-50 text-amber-700 border-amber-300 shadow-2xs">
                                      {property.availabilityStatus === "Under Maintenance" ? "Under Maintenance" : property.status}
                                    </Badge>
                                    {(property.maintenanceReason || (property.condition?.startsWith("Maintenance: ") ? property.condition.replace("Maintenance: ", "") : "")) && (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                                        {property.maintenanceReason || property.condition?.replace("Maintenance: ", "")}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <Badge variant={property.status === "active" ? "success" : "outline"} className="capitalize">
                                    {property.status}
                                  </Badge>
                                )}
                              </td>
                              <td>
                                <div className="flex items-center justify-end pr-2">
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button size="icon" variant="ghost" aria-label={`Actions for ${property.name}`} className="h-8 w-8 text-blue-700">
                                        <MoreVertical className="h-4 w-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                      <DropdownMenuItem onSelect={() => handleEditProperty(property)} icon={<Eye className="h-4 w-4" />}>
                                        Edit property
                                      </DropdownMenuItem>
                                      <DropdownMenuItem onSelect={() => setHistoryTarget({ propertyId: property.id, title: `Tenancy history · ${property.name}` })} icon={<HistoryIcon className="h-4 w-4" />}>
                                        Tenancy history
                                      </DropdownMenuItem>
                                      <DropdownMenuItem onSelect={() => handleDeleteProperty(property)} icon={<Trash2 className="h-4 w-4" />} className="text-red-600">
                                        Delete property
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <ManagementPagination page={currentPropertyPage} total={filteredProperties.length} noun="properties" onPageChange={setPropertyPage} />
                </>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 p-4">
                  {filteredProperties.map((property) => {
                    const propImgs = property.imageUrls?.length ? property.imageUrls : property.imageUrl ? [property.imageUrl] : [];
                    return (
                      <Card key={property.id} className="overflow-hidden group hover:shadow-md transition-shadow">
                        <div className="relative h-48 w-full bg-slate-100 overflow-hidden border-b border-border">
                          <UnitImageCarousel
                            images={propImgs}
                            alt={property.name}
                            title={property.name}
                            subtitle={property.location || ""}
                            className="h-full w-full rounded-none border-0"
                            imageClassName="object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute top-3 right-3 z-10 pointer-events-none">
                            <Badge variant={property.status === "active" ? "success" : "outline"} className="capitalize backdrop-blur-md bg-white/90 shadow-2xs">
                              {property.status}
                            </Badge>
                          </div>
                          <div className="absolute top-3 left-3 z-10 pointer-events-none">
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-900/75 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                              <Camera className="h-3 w-3" />
                              {propImgs.length} photo{propImgs.length === 1 ? "" : "s"}
                            </span>
                          </div>
                        </div>
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="truncate text-lg font-semibold">{property.name}</h3>
                                <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-700 border-slate-200 capitalize">
                                  {property.type === "condominium" ? "Condominium" : "House / Residential"}
                                </Badge>
                              </div>
                              <p className="mt-1 line-clamp-2 text-sm text-text-secondary">{property.location}</p>
                            </div>
                            <Badge variant={property.status === "active" ? "success" : "outline"} className="capitalize">{property.status}</Badge>
                          </div>
                          <div className="mt-4 rounded-xl bg-surface-secondary p-3 text-sm flex items-center justify-between">
                            <div>
                              <p className="text-xs text-text-tertiary font-medium">Monthly Revenue</p>
                              <p className="font-bold text-slate-900">{formatCurrency(property.monthlyRevenue || 0)}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xs text-text-tertiary font-medium">Type</p>
                              <p className="font-semibold text-slate-700 capitalize">{property.type === "condominium" ? "Condominium" : "Residential"}</p>
                            </div>
                          </div>
                          <div className="mt-4 flex flex-wrap gap-2">
                            <Button size="sm" variant="outline" onClick={() => handleEditProperty(property)}><Eye className="mr-1 h-3.5 w-3.5" />Edit</Button>
                            <Button size="sm" variant="destructive" onClick={() => handleDeleteProperty(property)}><Trash2 className="mr-1 h-3.5 w-3.5" />Delete</Button>
                          </div>
                          {/* Unit / Dwelling Info Bar */}
                          {property.type === "condominium" || property.type === "building" ? (
                            <div className="mt-3.5 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 p-2.5">
                              <div className="flex items-center gap-1.5">
                                <DoorOpen className="h-4 w-4 text-blue-600" />
                                <span className="text-xs font-semibold text-slate-700">Units:</span>
                                <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-xs font-bold text-slate-900 shadow-2xs">
                                  {units.filter((u) => u.propertyId === property.id).length}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  title="Decrease vacant unit"
                                  onClick={() => handleDirectChangePropertyUnitCount(property, -1)}
                                  className="h-7 px-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                >
                                  - Unit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  title="Increase unit"
                                  onClick={() => handleDirectChangePropertyUnitCount(property, 1)}
                                  className="h-7 px-2 text-xs font-bold text-blue-700 border-blue-200 bg-blue-50/60 hover:bg-blue-100 cursor-pointer"
                                >
                                  + Unit
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-3.5 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs">
                              <div className="flex items-center gap-1.5 text-slate-700">
                                <Home className="h-4 w-4 text-blue-600" />
                                <span className="font-semibold">Property Type:</span>
                              </div>
                              <span className="font-bold text-slate-900 bg-white border border-slate-200 px-2.5 py-0.5 rounded-md shadow-2xs">
                                Single House
                              </span>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                  {filteredProperties.length === 0 && (
                    <Card className="col-span-full">
                      <CardContent className="p-12 text-center">
                        <Home className="mx-auto mb-3 h-10 w-10 text-text-tertiary" />
                        <p className="font-medium text-text-secondary">{housingProperties.length ? "No matching properties" : "No properties yet"}</p>
                        <p className="mt-1 text-sm text-text-tertiary">{housingProperties.length ? "Try another search or filter." : "Click below to register your first house property."}</p>
                        {housingProperties.length === 0 && (
                          <Button className="mt-4" onClick={openAddProperty}>
                            <Plus className="mr-1 h-4 w-4" /> Add House Property
                          </Button>
                        )}
                      </CardContent>
                    </Card>
                  )}
                </div>
              )}
            </div>
          </section>
        </motion.div>
      )}

      {/* OCCUPANCY OVERVIEW PAGE */}
      {activeTab === "occupancy" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cn(management.page, "space-y-6")}>
          <ManagementBanner
            category="Portfolio Health"
            title="Occupancy Overview"
            description="Real-time availability, tenant occupancy, and unit progress tracks across your property portfolio."
            icon={BarChart3}
          />

          <section id="occupancy-section" className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <span>Property Occupancy Breakdown</span>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {filteredOccupancyProperties.length} {filteredOccupancyProperties.length === 1 ? "property" : "properties"}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Real-time availability, capacity trackers, and tenant occupancy per property.</p>
            </div>

            <div className={management.toolbar}>
              <label className={management.search}>
                <Search aria-hidden="true" />
                <input
                  type="search"
                  value={occupancySearch}
                  onChange={(event) => setOccupancySearch(event.target.value)}
                  placeholder="Search occupancy by property name or location..."
                  aria-label="Search occupancy"
                />
              </label>
              <AnimatedFilterDropdown
                label="Occupancy"
                value={occupancyFilter}
                onChange={(e) => setOccupancyFilter(e.target.value as any)}
                options={[
                  { value: "all", label: "All occupancies" },
                  { value: "full", label: "100% Fully Occupied" },
                  { value: "partial", label: "Partially Occupied" },
                  { value: "vacant", label: "0% Vacant" },
                ]}
              />
              <AnimatedFilterDropdown
                label="Property type"
                value={occupancyTypeFilter}
                onChange={(e) => setOccupancyTypeFilter(e.target.value)}
                options={[
                  { value: "all", label: "All types" },
                  { value: "house", label: "House / Residential" },
                  { value: "condominium", label: "Condominium" },
                ]}
              />
            </div>

            <OccupancyMetrics
              totalUnits={units.length}
              occupied={occupiedUnits.length}
              vacant={availableUnits.length}
              propertiesCount={properties.length}
            />

            {initialLoad ? (
              <div className={management.tablePanel}>
                <div className={management.empty} role="status">Loading occupancy data...</div>
              </div>
            ) : loadError ? (
              <div className={management.tablePanel}>
                <div className={management.empty} role="alert">
                  <strong>Unable to load occupancy data</strong>
                  <Button variant="outline" onClick={() => void loadData()}>Try again</Button>
                </div>
              </div>
            ) : filteredOccupancyProperties.length === 0 ? (
              <div className={management.tablePanel}>
                <div className={management.empty}>
                  <Building2 aria-hidden="true" />
                  <strong>{properties.length ? "No properties match these occupancy filters" : "No properties yet"}</strong>
                  <p>{properties.length ? "Adjust your search or change filters to see occupancy." : "Register properties and units to monitor portfolio occupancy."}</p>
                </div>
              </div>
            ) : occupancyDisplayMode === "table" ? (
              <div className="space-y-6">
                {/* Condominium Properties Section */}
                {(occupancyTypeFilter === "all" || occupancyTypeFilter === "condominium") && (
                  <div className={management.tablePanel} aria-label="Condominium Occupancy">
                    <div className={management.tableHeader}>
                      <div className="flex items-center gap-2.5">
                        <Building2 className="h-5 w-5 text-blue-600" />
                        <h3 className={management.tableTitle}>Condominium Properties</h3>
                        <span className={management.count}>
                          {sortedOccupancyProperties.filter((p) => p.type === "condominium" || p.type === "building").length}
                        </span>
                      </div>
                      <div className={management.tableControls}>
                        <select value={occupancySort} onChange={(event) => setOccupancySort(event.target.value)} aria-label="Sort condominium occupancy">
                          <option value="name-asc">Property Name (A-Z)</option>
                          <option value="units-desc">Most Units</option>
                        </select>
                      </div>
                    </div>

                    {sortedOccupancyProperties.filter((p) => p.type === "condominium" || p.type === "building").length === 0 ? (
                      <div className={management.empty}>
                        <Building2 className="h-8 w-8 text-slate-300" />
                        <p className="text-sm font-medium text-slate-700">No condominium properties</p>
                        <p className="text-xs text-slate-500">Condo buildings with multiple units will appear here.</p>
                      </div>
                    ) : (
                      <div className={management.tableScroll}>
                        <table className={management.table}>
                          <thead>
                            <tr>
                              <th>Property Photo</th>
                              <th>Property Name</th>
                              <th>Location</th>
                              <th>Total Units</th>
                              <th>Occupied</th>
                              <th>Vacant</th>
                              <th>Status</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sortedOccupancyProperties
                              .filter((p) => p.type === "condominium" || p.type === "building")
                              .map((property) => {
                                const propertyUnits = units.filter((u) => u.propertyId === property.id);
                                const occupied = propertyUnits.filter((u) => u.status === "occupied").length;
                                const vacant = propertyUnits.filter((u) => u.status === "vacant").length;
                                const propImgs = property.imageUrls?.length ? property.imageUrls : property.imageUrl ? [property.imageUrl] : [];

                                return (
                                  <tr key={property.id}>
                                    <td>
                                      <UnitImageCarousel
                                        images={propImgs}
                                        alt={property.name}
                                        title={property.name}
                                        subtitle={property.location || ""}
                                        className="h-10 w-14 shrink-0 rounded-md border border-slate-200 cursor-pointer shadow-2xs hover:shadow-md transition-all"
                                        imageClassName="group-hover:scale-100"
                                      />
                                    </td>
                                    <td className="font-semibold text-slate-900">{property.name}</td>
                                    <td>
                                      <div className="flex items-center gap-2">
                                        <MapPin className="h-4 w-4 text-blue-600 shrink-0" />
                                        <span className="text-sm font-medium text-slate-800 truncate max-w-[200px]" title={property.location}>
                                          {property.location || "—"}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="font-semibold tabular-nums">{propertyUnits.length}</td>
                                    <td className="text-blue-700 font-semibold tabular-nums">{occupied}</td>
                                    <td className="text-emerald-700 font-semibold tabular-nums">{vacant}</td>
                                    <td>
                                      <Badge
                                        className={`shrink-0 font-bold text-xs px-2.5 py-0.5 rounded-full border ${propertyUnits.length > 0 && occupied === propertyUnits.length
                                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                          : occupied > 0
                                            ? "bg-blue-50 text-blue-700 border-blue-200"
                                            : "bg-slate-50 text-slate-600 border-slate-200"
                                          }`}
                                      >
                                        {propertyUnits.length > 0 && occupied === propertyUnits.length
                                          ? "Fully Leased"
                                          : occupied > 0
                                            ? `${occupied} Occupied`
                                            : "Vacant"}
                                      </Badge>
                                    </td>
                                    <td>
                                      <div className="flex items-center justify-end gap-2">
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => setHistoryTarget({ propertyId: property.id, title: `Tenancy history · ${property.name}` })}
                                          className="h-8 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                        >
                                          <HistoryIcon className="mr-1 h-3.5 w-3.5" />History
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => {
                                            setUnitSearch(property.name);
                                            setActiveTab("units");
                                            window.location.hash = "units";
                                          }}
                                          className="h-8 text-xs font-semibold text-blue-700 hover:bg-blue-50 border-blue-200"
                                        >
                                          View Units
                                        </Button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Single House Properties Section */}
                {(occupancyTypeFilter === "all" || occupancyTypeFilter === "house") && (
                  <div className={management.tablePanel} aria-label="Single House Properties">
                    <div className={management.tableHeader}>
                      <div className="flex items-center gap-2.5">
                        <Home className="h-5 w-5 text-amber-600" />
                        <h3 className={management.tableTitle}>Single House Properties</h3>
                        <span className={management.count}>
                          {sortedOccupancyProperties.filter((p) => p.type !== "condominium" && p.type !== "building").length}
                        </span>
                      </div>
                      {occupancyTypeFilter === "house" && (
                        <div className={management.tableControls}>
                          <select value={occupancySort} onChange={(event) => setOccupancySort(event.target.value)} aria-label="Sort single house occupancy">
                            <option value="name-asc">Property Name (A-Z)</option>
                          </select>
                        </div>
                      )}
                    </div>

                    {sortedOccupancyProperties.filter((p) => p.type !== "condominium" && p.type !== "building").length === 0 ? (
                      <div className={management.empty}>
                        <Home className="h-8 w-8 text-slate-300" />
                        <p className="text-sm font-medium text-slate-700">No single house properties</p>
                        <p className="text-xs text-slate-500">Standalone houses will appear here.</p>
                      </div>
                    ) : (
                      <div className={management.tableScroll}>
                        <table className={management.table}>
                          <thead>
                            <tr>
                              <th>Property Photo</th>
                              <th>House Name</th>
                              <th>Location</th>
                              <th>Current Tenant</th>
                              <th>Monthly Rent</th>
                              <th>Status</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sortedOccupancyProperties
                              .filter((p) => p.type !== "condominium" && p.type !== "building")
                              .map((property) => {
                                const propertyUnit = units.find((u) => u.propertyId === property.id);
                                const houseTenant = tenants.find((t) =>
                                  (propertyUnit?.tenantId && t.id === propertyUnit.tenantId) ||
                                  (propertyUnit && t.unitId === propertyUnit.id) ||
                                  (t.propertyName && property.name && t.propertyName.trim().toLowerCase() === property.name.trim().toLowerCase())
                                );
                                const rent = property.rentAmount || propertyUnit?.rentAmount || 15000;
                                const isOccupied = Boolean(propertyUnit?.status === "occupied" || houseTenant);
                                const propImgs = property.imageUrls?.length ? property.imageUrls : property.imageUrl ? [property.imageUrl] : [];

                                return (
                                  <tr key={property.id}>
                                    <td>
                                      <UnitImageCarousel
                                        images={propImgs}
                                        alt={property.name}
                                        title={property.name}
                                        subtitle={property.location || ""}
                                        className="h-10 w-14 shrink-0 rounded-md border border-slate-200 cursor-pointer shadow-2xs hover:shadow-md transition-all"
                                        imageClassName="group-hover:scale-100"
                                      />
                                    </td>
                                    <td className="font-semibold text-slate-900">{property.name}</td>
                                    <td>
                                      <div className="flex items-center gap-2">
                                        <MapPin className="h-4 w-4 text-blue-600 shrink-0" />
                                        <span className="text-sm font-medium text-slate-800 truncate max-w-[200px]" title={property.location}>
                                          {property.location || "—"}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="px-3 py-2.5">
                                      {houseTenant ? (
                                        <div className="flex items-center gap-2">
                                          <div className="h-7 w-7 rounded-full bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center font-bold text-xs shrink-0">
                                            {houseTenant.name.charAt(0).toUpperCase()}
                                          </div>
                                          <div className="min-w-0">
                                            <p className="font-semibold text-slate-900 truncate">{houseTenant.name}</p>
                                            {houseTenant.email && <p className="text-[10px] text-slate-500 truncate">{houseTenant.email}</p>}
                                          </div>
                                        </div>
                                      ) : (
                                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 italic">
                                          <User className="h-3.5 w-3.5 text-slate-300" />
                                          No tenant assigned
                                        </span>
                                      )}
                                    </td>
                                    <td className="font-bold text-slate-900 tabular-nums">
                                      {formatCurrency(Number(rent))}
                                    </td>
                                    <td>
                                      <Badge
                                        className={`shrink-0 font-bold text-xs px-2.5 py-0.5 rounded-full border ${isOccupied
                                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                          : "bg-slate-50 text-slate-600 border-slate-200"
                                          }`}
                                      >
                                        {isOccupied ? "Occupied" : "Vacant"}
                                      </Badge>
                                    </td>
                                    <td>
                                      <div className="flex items-center justify-end gap-2">
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => setHistoryTarget({ propertyId: property.id, title: `Tenancy history · ${property.name}` })}
                                          className="h-8 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                        >
                                          <HistoryIcon className="mr-1 h-3.5 w-3.5" />History
                                        </Button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className={management.tablePanel} aria-label="Portfolio Breakdown">
                <div className={management.tableHeader}>
                  <h3 className={management.tableTitle}>Portfolio Breakdown</h3>
                  <div className={management.tableControls}>
                    <select value={occupancySort} onChange={(event) => setOccupancySort(event.target.value)} aria-label="Sort occupancy">
                      <option value="name-asc">Property Name (A-Z)</option>
                      <option value="units-desc">Most Units</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 p-4">
                  {visibleOccupancyProperties.map((property) => {
                    const propertyUnits = units.filter((unit) => unit.propertyId === property.id);
                    const occupied = propertyUnits.filter((unit) => unit.status === "occupied").length;
                    const vacant = propertyUnits.filter((unit) => unit.status === "vacant").length;
                    const maintenance = propertyUnits.filter((unit) => unit.status === "maintenance").length;
                    const rate = propertyUnits.length ? Math.round((occupied / propertyUnits.length) * 100) : 0;
                    const propImgs = property.imageUrls?.length ? property.imageUrls : property.imageUrl ? [property.imageUrl] : [];

                    return (
                      <div
                        key={property.id}
                        className="group relative rounded-2xl border border-slate-200/90 bg-white p-5 hover:border-blue-300 hover:shadow-md transition-all duration-200"
                      >
                        <div className="flex items-start gap-4">
                          <UnitImageCarousel
                            images={propImgs}
                            alt={property.name}
                            title={property.name}
                            subtitle={property.location || ""}
                            className="h-16 w-20 shrink-0 rounded-xl border border-slate-200 shadow-2xs"
                            imageClassName="group-hover:scale-105"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="truncate font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                                {property.name}
                              </h3>
                              <Badge
                                className={`shrink-0 font-bold text-xs px-2.5 py-0.5 rounded-full border ${propertyUnits.length > 0 && occupied === propertyUnits.length
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : occupied > 0
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-slate-50 text-slate-600 border-slate-200"
                                  }`}
                              >
                                {propertyUnits.length > 0 && occupied === propertyUnits.length
                                  ? "Fully Leased"
                                  : occupied > 0
                                    ? `${occupied} Leased`
                                    : "Vacant"}
                              </Badge>
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 truncate">
                              <MapPin className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                              <span className="truncate">{property.location || "Location not specified"}</span>
                            </div>
                            <div className="mt-1.5 flex items-center gap-2">
                              <Badge variant="outline" className="text-[10px] font-semibold text-slate-600 bg-slate-50 border-slate-200 capitalize">
                                {property.type === "condominium" ? "Condominium" : "Residential House"}
                              </Badge>
                              <span className="text-[11px] text-slate-400 font-medium">
                                {propertyUnits.length} total {propertyUnits.length === 1 ? "unit" : "units"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Progress Track */}
                        <div className="mt-4">
                          <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                            <span className="text-slate-600">Unit Capacity</span>
                            <span className="text-slate-900 font-bold">{occupied} of {propertyUnits.length} units leased</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full transition-all duration-500 bg-blue-600"
                              style={{ width: `${propertyUnits.length ? Math.min(100, Math.round((occupied / propertyUnits.length) * 100)) : 0}%` }}
                            />
                          </div>
                        </div>

                        {/* Stat chips */}
                        <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 font-semibold text-blue-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                            {occupied} Occupied
                          </span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 font-semibold text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                            {vacant} Vacant
                          </span>
                          {maintenance > 0 && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 font-semibold text-amber-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                              {maintenance} Maintenance
                            </span>
                          )}
                        </div>

                        {/* Individual Units Pills */}
                        {propertyUnits.length > 0 && (
                          <div className="mt-4 pt-3 border-t border-slate-100">
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Unit Breakdown</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setUnitSearch(property.name);
                                  setActiveTab("units");
                                  window.location.hash = "units";
                                }}
                                className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                              >
                                View all in Units &rarr;
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {propertyUnits.slice(0, 8).map((unit) => (
                                <span
                                  key={unit.id}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${unit.status === "occupied"
                                    ? "bg-blue-50/60 text-blue-700 border-blue-200/80"
                                    : unit.status === "vacant"
                                      ? "bg-emerald-50/60 text-emerald-700 border-emerald-200/80"
                                      : "bg-amber-50/60 text-amber-700 border-amber-200/80"
                                    }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${unit.status === "occupied"
                                      ? "bg-blue-600"
                                      : unit.status === "vacant"
                                        ? "bg-emerald-600"
                                        : "bg-amber-500"
                                      }`}
                                  />
                                  Unit {unit.unitNumber}
                                </span>
                              ))}
                              {propertyUnits.length > 8 && (
                                <span className="text-[11px] font-semibold text-slate-400 self-center">
                                  +{propertyUnits.length - 8} more
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <ManagementPagination page={currentOccupancyPage} total={filteredOccupancyProperties.length} noun="properties" onPageChange={setOccupancyPage} />
              </div>
            )}
          </section>
        </motion.div>
      )}

      {/* TENANT ASSIGNMENTS */}
      {activeTab === "assignments" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <ManagementBanner
            category="ASSIGNMENT MANAGEMENT"
            title="Pending Approvals"
            description="Review and manage tenant unit assignments submitted by your agents."
            icon={ClipboardCheck}
          />

          {/* Metric Cards */}
          <section aria-label="Assignment metrics" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              {
                label: "Pending Review",
                value: pendingAssignments.length,
                icon: Clock,
                tone: "bg-amber-50 text-amber-700 border-amber-200",
                subtext: "Awaiting confirmation",
              },
              {
                label: "Confirmed Tenants",
                value: tenants.filter((t) => t.assignmentStatus === "confirmed").length,
                icon: CheckCircle2,
                tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
                subtext: "Active in units",
              },
              {
                label: "Target Properties",
                value: new Set(pendingAssignments.map((t) => t.propertyName).filter(Boolean)).size,
                icon: Building2,
                tone: "bg-blue-50 text-blue-700 border-blue-200",
                subtext: "Properties in review",
              },
              {
                label: "Returned to Agent",
                value: tenants.filter((t) => t.assignmentStatus === "rejected").length,
                icon: RotateCcw,
                tone: "bg-slate-50 text-slate-700 border-slate-200",
                subtext: "Feedback provided",
              },
            ].map((metric) => (
              <div
                key={metric.label}
                className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-sm flex flex-col justify-between"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {metric.label}
                  </span>
                  <div className={cn("h-7 w-7 rounded-lg flex items-center justify-center border", metric.tone)}>
                    <metric.icon className="h-3.5 w-3.5" />
                  </div>
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                    {metric.value}
                  </span>
                  <span className="text-[11px] text-slate-400 font-medium">
                    {metric.subtext}
                  </span>
                </div>
              </div>
            ))}
          </section>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-center gap-3 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-sm">
            <div className="relative flex-1 w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                value={assignmentSearch}
                onChange={(e) => setAssignmentSearch(e.target.value)}
                placeholder="Search pending assignments by tenant name, property, or unit..."
                className="h-10 pl-9 rounded-xl border-slate-200 bg-slate-50/50 text-xs focus:bg-white"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <AnimatedFilterDropdown
                label="Property"
                value={assignmentPropertyFilter}
                onChange={(e) => setAssignmentPropertyFilter(e.target.value)}
                options={[
                  { value: "all", label: `All Properties (${pendingAssignments.length})` },
                  ...Array.from(new Set(pendingAssignments.map((t) => t.propertyName).filter(Boolean))).map((propName) => ({
                    value: propName as string,
                    label: propName as string,
                  })),
                ]}
              />

              {(assignmentSearch || assignmentPropertyFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setAssignmentSearch("");
                    setAssignmentPropertyFilter("all");
                  }}
                  className="h-10 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 shrink-0 flex items-center gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Assignment List */}
          <Card className="border-slate-200/90 shadow-sm rounded-2xl overflow-hidden bg-white">
            <CardContent className="p-4 sm:p-6">
              {filteredPendingAssignments.length === 0 ? (
                <div className="text-center py-14 px-4">
                  <div className="relative mx-auto mb-4 h-16 w-16">
                    <div className="absolute inset-0 rounded-2xl bg-emerald-100 animate-pulse opacity-60" />
                    <div className="relative flex h-full w-full items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/20">
                      <CheckCircle2 className="h-8 w-8" />
                    </div>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">
                    {pendingAssignments.length === 0 ? "All caught up on assignment reviews!" : "No matching assignments found"}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mt-1">
                    {pendingAssignments.length === 0
                      ? "No pending tenant unit assignments waiting for your review. When your assigned agents submit new tenant placements, they will appear here for confirmation."
                      : "No assignments match your current search or property filter. Try clearing filters to view all."}
                  </p>
                  {pendingAssignments.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setAssignmentSearch("");
                        setAssignmentPropertyFilter("all");
                      }}
                      className="mt-4 text-xs font-semibold rounded-xl"
                    >
                      Clear Filters
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {filteredPendingAssignments.map((tenant) => {
                    const isEntireProp = !tenant.unitNumber || tenant.unitNumber.trim() === "" || tenant.unitNumber.toLowerCase() === "entire property";

                    return (
                      <div
                        key={tenant.id}
                        className="group flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl border border-slate-200/90 bg-white hover:bg-slate-50/70 hover:border-blue-300 transition-all duration-150 shadow-xs"
                      >
                        {/* Tenant profile */}
                        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                          <Avatar
                            src={tenant.avatarUrl}
                            fallback={getInitials(tenant.name)}
                            size="lg"
                            className="ring-2 ring-blue-500/20 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm sm:text-base font-bold text-slate-900 leading-snug truncate">
                                {tenant.name}
                              </p>
                              <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                <Clock className="h-3 w-3" /> Pending Review
                              </span>
                            </div>

                            <p className="text-xs text-slate-500 truncate flex items-center gap-2 mt-0.5">
                              <span>{tenant.email}</span>
                              {tenant.phone && (
                                <>
                                  <span>•</span>
                                  <span>{tenant.phone}</span>
                                </>
                              )}
                            </p>

                            {/* Property & scope badges */}
                            <div className="flex flex-wrap items-center gap-1.5 mt-2">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700">
                                <Building2 className="h-3.5 w-3.5 text-blue-600" />
                                {tenant.propertyName || "Managed Property"}
                              </span>

                              <span className={cn(
                                "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-bold",
                                isEntireProp
                                  ? "bg-purple-100 text-purple-700"
                                  : "bg-emerald-100 text-emerald-800"
                              )}>
                                <Home className="h-3.5 w-3.5" />
                                {isEntireProp ? "Entire Property" : `Unit ${tenant.unitNumber}`}
                              </span>

                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-extrabold text-emerald-800 bg-emerald-50">
                                {formatCurrency(tenant.rentAmount || 0)} / mo
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Action buttons */}
                        <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center border-t sm:border-t-0 pt-3 sm:pt-0 w-full sm:w-auto justify-end">
                          <Button
                            size="sm"
                            onClick={() => setReviewAssignment(tenant)}
                            className="h-9 gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 shadow-sm shadow-blue-500/20"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Review Assignment
                          </Button>

                          <Button
                            size="sm"
                            disabled={confirmingAssignmentId === tenant.id}
                            onClick={() => handleConfirmAssignment(tenant.id)}
                            className="h-9 gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 shadow-sm shadow-emerald-500/20 disabled:opacity-75"
                          >
                            {confirmingAssignmentId === tenant.id ? (
                              <><Loader2 className="h-3.5 w-3.5 animate-spin" />Approving...</>
                            ) : (
                              <><Check className="h-3.5 w-3.5 stroke-[2.5]" />Approve</>
                            )}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* MOVE-OUT REQUESTS */}
      {(activeTab === "move-out-requests" || (activeTab as string) === "move-out") && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <ManagementBanner
            category="OCCUPANCY MANAGEMENT"
            title="Move-Out Requests"
            description="Review tenant requests to end their tenancy, schedule inspections, and manage unit turnover."
            icon={LogOut}
          />

          {/* Move-Out KPI Metric Boxes */}
          <section className={management.metrics} aria-label="Move-out summary metrics">
            <button
              type="button"
              onClick={() => setMoveOutStatusFilter("all")}
              className={cn(
                management.metric,
                "text-left transition-all cursor-pointer hover:border-blue-300",
                moveOutStatusFilter === "all" && "ring-2 ring-blue-500 border-blue-400 bg-blue-50/40 shadow-xs"
              )}
            >
              <span className={`${management.metricIcon} ${management.blue}`}><LogOut aria-hidden="true" /></span>
              <div className={management.metricCopy}>
                <p>Total Requests</p>
                <strong>{moveOutCounts.all}</strong>
                <small>All move-out notices</small>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMoveOutStatusFilter(moveOutStatusFilter === "pending" ? "all" : "pending")}
              className={cn(
                management.metric,
                "text-left transition-all cursor-pointer hover:border-amber-300",
                moveOutStatusFilter === "pending" && "ring-2 ring-amber-500 border-amber-400 bg-amber-50/50 shadow-xs"
              )}
            >
              <span className={`${management.metricIcon} ${management.amber}`}><Clock aria-hidden="true" /></span>
              <div className={management.metricCopy}>
                <p>Pending Review</p>
                <strong>{moveOutCounts.pending}</strong>
                <small>Awaiting your review</small>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMoveOutStatusFilter(moveOutStatusFilter === "approved" ? "all" : "approved")}
              className={cn(
                management.metric,
                "text-left transition-all cursor-pointer hover:border-green-300",
                moveOutStatusFilter === "approved" && "ring-2 ring-green-500 border-green-400 bg-green-50/50 shadow-xs"
              )}
            >
              <span className={`${management.metricIcon} ${management.green}`}><CheckCircle2 aria-hidden="true" /></span>
              <div className={management.metricCopy}>
                <p>Approved</p>
                <strong>{moveOutCounts.approved}</strong>
                <small>Move-out approved</small>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMoveOutStatusFilter(moveOutStatusFilter === "rejected" ? "all" : "rejected")}
              className={cn(
                management.metric,
                "text-left transition-all cursor-pointer hover:border-red-300",
                moveOutStatusFilter === "rejected" && "ring-2 ring-red-500 border-red-400 bg-red-50/50 shadow-xs"
              )}
            >
              <span className={`${management.metricIcon} ${management.red}`}><XCircle aria-hidden="true" /></span>
              <div className={management.metricCopy}>
                <p>Rejected</p>
                <strong>{moveOutCounts.rejected}</strong>
                <small>Declined notices</small>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMoveOutStatusFilter(moveOutStatusFilter === "archived" ? "all" : "archived")}
              className={cn(
                management.metric,
                "text-left transition-all cursor-pointer hover:border-purple-300",
                moveOutStatusFilter === "archived" && "ring-2 ring-purple-500 border-purple-400 bg-purple-50/50 shadow-xs"
              )}
            >
              <span className={`${management.metricIcon} ${management.purple}`}><Archive aria-hidden="true" /></span>
              <div className={management.metricCopy}>
                <p>Archived</p>
                <strong>{moveOutCounts.archived}</strong>
                <small>Completed & past</small>
              </div>
            </button>
          </section>

          {/* Toolbar & Filter Bar */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            {/* Search Input */}
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={moveOutSearch}
                onChange={(e) => setMoveOutSearch(e.target.value)}
                placeholder="Search by tenant, property, unit, or reason..."
                aria-label="Search move-out requests"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-3 text-xs text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {/* Status Dropdown Filter */}
            <div className="flex items-center gap-1.5">
              <AnimatedFilterDropdown
                label="Status"
                value={moveOutStatusFilter}
                onChange={(e) => setMoveOutStatusFilter(e.target.value as any)}
                options={[
                  { value: "all", label: `All Status (${moveOutCounts.all})` },
                  { value: "pending", label: `Pending (${moveOutCounts.pending})` },
                  { value: "approved", label: `Approved (${moveOutCounts.approved})` },
                  { value: "rejected", label: `Rejected (${moveOutCounts.rejected})` },
                  { value: "archived", label: `Archived (${moveOutCounts.archived})` },
                ]}
              />
            </div>

            {/* Property Dropdown Filter */}
            <div className="flex items-center gap-1.5">
              <AnimatedFilterDropdown
                label="Property"
                value={moveOutPropertyFilter}
                onChange={(e) => setMoveOutPropertyFilter(e.target.value)}
                options={[
                  { value: "all", label: "All Properties" },
                  ...Array.from(new Set(moveOutRequests.map((r) => r.property_name).filter(Boolean))).map((propName) => ({
                    value: propName as string,
                    label: propName as string,
                  })),
                ]}
              />
            </div>

            {/* Reset Button */}
            {(moveOutSearch || moveOutStatusFilter !== "all" || moveOutPropertyFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setMoveOutSearch("");
                  setMoveOutStatusFilter("all");
                  setMoveOutPropertyFilter("all");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>

          {/* Requests List */}
          <Card className="overflow-hidden border-slate-200 bg-white shadow-sm">
            <CardHeader className="border-b border-slate-100 bg-slate-50/75 px-5 py-3">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900">
                  Move-Out Requests
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Showing {filteredMoveOutRequests.length} of {moveOutRequests.length} total request{moveOutRequests.length === 1 ? "" : "s"}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {filteredMoveOutRequests.length === 0 ? (
                <div className="py-14 text-center">
                  <LogOut className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                  <p className="text-sm font-medium text-slate-700">No move-out requests found</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {moveOutRequests.length
                      ? "Try clearing your search or status filter to see other requests."
                      : "When tenants submit move-out notices, they will appear here."}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredMoveOutRequests.map((request) => (
                    <div
                      key={request.id}
                      className="flex flex-col gap-4 p-4 transition-colors hover:bg-slate-50/60 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <Avatar
                          fallback={getInitials(request.tenant_name || "Tenant")}
                          className="h-10 w-10 border border-slate-200 bg-blue-50 text-xs font-semibold text-blue-700 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 text-sm">{request.tenant_name || "Tenant"}</span>
                            <Badge
                              variant={
                                request.status === "approved"
                                  ? "success"
                                  : request.status === "rejected"
                                    ? "destructive"
                                    : request.status === "archived" || request.is_archived
                                      ? "secondary"
                                      : "warning"
                              }
                              className="text-[10px] capitalize"
                            >
                              {request.is_archived || request.status === "archived" ? "Archived" : request.status}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {(() => {
                              const mUnit = units.find((u) => u.id === request.unit_id || u.unitNumber === request.unit_id);
                              const rawNum = mUnit?.unitNumber || request.unit_id || "";
                              const cleanNum = rawNum.replace(/^(unit|house)\s+/i, "").trim();
                              const isHouseReq = mUnit?.type === "house" || /house|camella/i.test(request.property_name || "") || /house/i.test(rawNum);
                              const label = isHouseReq ? (cleanNum ? `House ${cleanNum}` : "Single House") : (cleanNum ? `Unit ${cleanNum}` : "N/A");
                              return `${request.property_name || "Property"} • ${label}`;
                            })()}
                          </p>
                          {request.reason && (
                            <p className="mt-1.5 text-xs text-slate-500 line-clamp-2 bg-slate-50 rounded-md p-2 border border-slate-100">
                              <span className="font-medium text-slate-700">Reason: </span>
                              {request.reason}
                            </p>
                          )}
                          <p className="mt-1 text-[10px] text-slate-400">
                            Submitted on {formatDate(request.created_at)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        {request.status === "pending" && (
                          <>
                            <Button
                              size="sm"
                              disabled={updatingMoveOutId === request.id}
                              onClick={() => handleUpdateMoveOutStatus(request.id, "approved")}
                              className="h-8 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-medium px-3 flex items-center gap-1.5"
                            >
                              {updatingMoveOutId === request.id && updatingMoveOutAction === "approved" ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>Approving...</span>
                                </>
                              ) : (
                                "Approve"
                              )}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={updatingMoveOutId === request.id}
                              onClick={() => handleUpdateMoveOutStatus(request.id, "rejected")}
                              className="h-8 rounded-lg border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium px-3 flex items-center gap-1.5"
                            >
                              {updatingMoveOutId === request.id && updatingMoveOutAction === "rejected" ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>Rejecting...</span>
                                </>
                              ) : (
                                "Reject"
                              )}
                            </Button>
                          </>
                        )}

                        {/* 3-Dots Dropdown Menu */}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-slate-500 hover:text-slate-800"
                              aria-label="More actions"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setSelectedMoveOut(request)}>
                              <Eye className="mr-2 h-4 w-4" />
                              View details
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => {
                                navigator.clipboard.writeText(request.id);
                                toast.success("Request ID copied to clipboard");
                              }}
                            >
                              <Copy className="mr-2 h-4 w-4" />
                              Copy Request ID
                            </DropdownMenuItem>
                            <div className="my-1 border-t border-slate-100" />
                            <DropdownMenuItem
                              onSelect={() => handleArchiveMoveOut(request.id, !request.is_archived && request.status !== "archived")}
                            >
                              <Archive className="mr-2 h-4 w-4 text-purple-600" />
                              {request.is_archived || request.status === "archived" ? "Unarchive request" : "Archive request"}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => handleDeleteMoveOut(request.id)}
                              className="text-red-600 focus:text-red-700 focus:bg-red-50"
                            >
                              <Trash2 className="mr-2 h-4 w-4 text-red-500" />
                              Delete request
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Move-Out Request Details Modal */}
          {selectedMoveOut && (
            <Modal
              isOpen={!!selectedMoveOut}
              onClose={() => setSelectedMoveOut(null)}
              title="Move-Out Request Details"
            >
              <div className="space-y-4 p-2 text-sm text-slate-700">
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                  <Avatar fallback={getInitials(selectedMoveOut.tenant_name || "Tenant")} className="h-12 w-12 bg-blue-100 text-blue-700 font-bold" />
                  <div>
                    <h3 className="font-semibold text-slate-900 text-base">{selectedMoveOut.tenant_name}</h3>
                    <p className="text-xs text-slate-500">
                      {(() => {
                        const mUnit = units.find((u) => u.id === selectedMoveOut.unit_id || u.unitNumber === selectedMoveOut.unit_id);
                        const rawNum = mUnit?.unitNumber || selectedMoveOut.unit_id || "";
                        const cleanNum = rawNum.replace(/^(unit|house)\s+/i, "").trim();
                        const isHouseReq = mUnit?.type === "house" || /house|camella/i.test(selectedMoveOut.property_name || "") || /house/i.test(rawNum);
                        const label = isHouseReq ? (cleanNum ? `House ${cleanNum}` : "Single House") : (cleanNum ? `Unit ${cleanNum}` : "N/A");
                        return `${selectedMoveOut.property_name} • ${label}`;
                      })()}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Request ID: {selectedMoveOut.id}</p>
                  </div>
                  <div className="ml-auto">
                    <Badge
                      variant={
                        selectedMoveOut.status === "approved"
                          ? "success"
                          : selectedMoveOut.status === "rejected"
                            ? "destructive"
                            : "warning"
                      }
                      className="capitalize"
                    >
                      {selectedMoveOut.status}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Reason for Moving Out</label>
                  <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-800">
                    {selectedMoveOut.reason || "No specific reason provided."}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                    <span className="text-slate-400 block mb-0.5">Date Submitted</span>
                    <span className="font-medium text-slate-800">{formatDate(selectedMoveOut.created_at)}</span>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                    <span className="text-slate-400 block mb-0.5">Current Status</span>
                    <span className="font-medium text-slate-800 capitalize">{selectedMoveOut.status}</span>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleArchiveMoveOut(selectedMoveOut.id, !selectedMoveOut.is_archived && selectedMoveOut.status !== "archived")}
                      className="text-purple-600 border-purple-200 hover:bg-purple-50 text-xs flex items-center gap-1.5"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {selectedMoveOut.is_archived || selectedMoveOut.status === "archived" ? "Unarchive" : "Archive"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDeleteMoveOut(selectedMoveOut.id)}
                      className="text-red-600 border-red-200 hover:bg-red-50 text-xs flex items-center gap-1.5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    {selectedMoveOut.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          disabled={updatingMoveOutId === selectedMoveOut.id}
                          onClick={() => handleUpdateMoveOutStatus(selectedMoveOut.id, "approved")}
                          className="bg-green-600 hover:bg-green-700 text-white flex items-center gap-1.5"
                        >
                          {updatingMoveOutId === selectedMoveOut.id && updatingMoveOutAction === "approved" ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Approving...</span>
                            </>
                          ) : (
                            "Approve Move-Out"
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={updatingMoveOutId === selectedMoveOut.id}
                          onClick={() => handleUpdateMoveOutStatus(selectedMoveOut.id, "rejected")}
                          className="text-red-600 border-red-200 hover:bg-red-50 flex items-center gap-1.5"
                        >
                          {updatingMoveOutId === selectedMoveOut.id && updatingMoveOutAction === "rejected" ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Rejecting...</span>
                            </>
                          ) : (
                            "Reject Request"
                          )}
                        </Button>
                      </>
                    )}
                    <Button variant="outline" size="sm" onClick={() => setSelectedMoveOut(null)}>
                      Close
                    </Button>
                  </div>
                </div>
              </div>
            </Modal>
          )}
        </motion.div>
      )}

      {/* AGENTS */}
      {activeTab === "agents" && (
        <OwnerAgentsPage />
      )}

      {/* PROPERTY MAP */}
      {activeTab === "map" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <ManagementBanner
            category="GEOGRAPHIC OVERVIEW"
            title="Property Map"
            description="View geographic locations and status of your properties on an interactive map."
            icon={MapPinned}
          />
          <PropertyLocationMap hideHeader />
        </motion.div>
      )}

      {/* CREATE TENANT / TENANTS DIRECTORY */}
      {activeTab === "create-tenant" && (
        <TenantsPanel
          tenants={tenants}
          properties={properties}
          units={units}
          onReload={loadData}
          onCreateTenant={() => setShowCreateTenantModal(true)}
        />
      )}

      {/* RENTAL CONTRACTS */}
      {activeTab === "contracts" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <ContractsPanel mode="owner" />
        </motion.div>
      )}

      {/* PAYMENTS */}
      {activeTab === "payments" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <ManagementBanner
            category="FINANCIAL MANAGEMENT"
            title="Payments"
            description="Track payment status, verify transactions, and view receipts across all tenants."
            icon={CreditCard}
          />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Card>
              <CardContent className="min-h-[140px] p-6">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-medium text-text-secondary">Total Collected</p>
                  <select
                    value={paymentsTimeFilter}
                    onChange={(e) => setPaymentsTimeFilter(e.target.value as any)}
                    className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-700 outline-none cursor-pointer"
                  >
                    <option value="all">All Time</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
                <p className="text-3xl font-bold text-green-600">{formatCurrency(collectedByTimeFilter)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="min-h-[140px] p-6">
                <p className="text-sm font-medium text-text-secondary mb-2">Pending</p>
                <p className="text-3xl font-bold text-amber-600">{pendingPayments.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="min-h-[140px] p-6">
                <p className="text-sm font-medium text-text-secondary mb-2">Overdue</p>
                <p className="text-3xl font-bold text-red-600">{overduePayments.length}</p>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Payment Records</CardTitle>
              <CardDescription>All payment transactions</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {payments.length === 0 ? (
                  <p className="text-center py-8 text-text-secondary">No payment records yet</p>
                ) : (
                  payments.slice().reverse().map((payment) => (
                    <div key={payment.id} className="flex items-center justify-between p-4 rounded-xl border border-border hover:bg-surface-secondary transition-colors">
                      <div className="flex items-center gap-3">
                        <Avatar src={payment.tenantName ? (tenants.find(t => t.name === payment.tenantName)?.avatarUrl || "") : ""} fallback={getInitials(payment.tenantName)} size="sm" />
                        <div>
                          <p className="text-base font-medium text-foreground">{payment.tenantName}</p>
                          <p className="text-sm text-text-secondary">{payment.propertyName} • {formatDate(payment.paymentDate)}</p>
                          {payment.stayStart && payment.stayEnd && (
                            <p className="text-xs text-blue-600">Stay: {formatDate(payment.stayStart)} - {formatDate(payment.stayEnd)}</p>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-semibold text-foreground">{formatCurrency(payment.amountPaid || 0)}</p>
                        <Badge variant={payment.status === "paid" ? "success" : payment.status === "pending" ? "warning" : payment.status === "overdue" ? "destructive" : "outline"} className="text-sm font-semibold capitalize">{payment.status}</Badge>
                        <div className="mt-2 flex justify-end gap-2">
                          {payment.receiptUrl && <Button size="sm" variant="outline" onClick={() => setViewingReceipt(payment)}>View Receipt</Button>}
                          {payment.status === "pending" && (
                            <Button
                              size="sm"
                              disabled={confirmingPaymentId === payment.id}
                              onClick={async () => {
                                setConfirmingPaymentId(payment.id);
                                try {
                                  const updated = await verifyPayment(payment, user?.id || "", "paid");
                                  if (updated) {
                                    setPayments((current) => current.map((item) => item.id === payment.id ? updated : item));
                                    toast.success("Payment confirmed");
                                    window.dispatchEvent(new Event("payment-confirmed"));
                                  } else {
                                    toast.error("Unable to confirm this payment");
                                  }
                                } catch {
                                  toast.error("Unable to confirm this payment");
                                } finally {
                                  setConfirmingPaymentId(null);
                                }
                              }}
                            >
                              {confirmingPaymentId === payment.id ? (
                                <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Confirming...</>
                              ) : (
                                "Confirm"
                              )}
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* RECEIVABLES */}
      {activeTab === "receivables" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <ManagementBanner
            category="FINANCIAL MANAGEMENT"
            title="Receivables"
            description="Monitor outstanding balances, track overdue accounts, and manage collection notices."
            icon={CreditCard}
          />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Card>
              <CardContent className="min-h-[140px] p-6">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-medium text-text-secondary">Total Receivables</p>
                  <span className="text-[11px] font-semibold text-blue-600 bg-blue-50 border border-blue-200 rounded-md px-2 py-0.5">
                    {units.filter((u) => u.status === "occupied" || u.tenantId).length} Rented Units
                  </span>
                </div>
                <p className="text-3xl font-bold text-foreground">
                  {formatCurrency(
                    payments
                      .filter((p) => p.status === "pending" || p.status === "overdue" || (p.balance && p.balance > 0))
                      .reduce((sum, p) => sum + (p.balance || p.amountDue || 0), 0)
                  )}
                </p>
                <p className="text-xs text-slate-500 mt-1">Connected to rented apartments and their monthly rent cost</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="min-h-[140px] p-6">
                <p className="text-sm font-medium text-text-secondary mb-2">Outstanding</p>
                <p className="text-3xl font-bold text-amber-600">{payments.filter((p) => p.status === "pending").length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="min-h-[140px] p-6">
                <p className="text-sm font-medium text-text-secondary mb-2">Overdue</p>
                <p className="text-3xl font-bold text-red-600">{overduePayments.length}</p>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Receivable Details</CardTitle>
              <CardDescription>Outstanding balances by tenant</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {payments.filter((p) => p.status === "pending" || p.status === "overdue").length === 0 ? (
                  <p className="text-center py-8 text-text-secondary">No outstanding receivables</p>
                ) : (
                  payments.filter((p) => p.status === "pending" || p.status === "overdue").map((payment) => (
                    <div key={payment.id} className="flex items-center justify-between p-4 rounded-xl border border-border hover:bg-surface-secondary transition-colors">
                      <div className="flex items-center gap-3">
                        <Avatar src={payment.tenantName ? (tenants.find(t => t.name === payment.tenantName)?.avatarUrl || "") : ""} fallback={getInitials(payment.tenantName)} size="sm" />
                        <div>
                          <p className="text-base font-medium text-foreground">{payment.tenantName}</p>
                          <p className="text-sm text-text-secondary">{payment.propertyName} • Unit {payment.unitId}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-semibold text-foreground">{formatCurrency(payment.balance || 0)}</p>
                        <p className="text-xs text-text-secondary">Due {formatDate(payment.dueDate)}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* FINANCIAL TRANSACTIONS */}
      {activeTab === "financial" && (() => {
        const filteredCollected = filteredPayments
          .filter((payment) => payment.status === "paid" || payment.status === "partial")
          .reduce((total, payment) => total + payment.amountPaid, 0);
        const filteredOutstanding = filteredPayments
          .filter((payment) => payment.status !== "paid")
          .reduce((total, payment) => total + payment.balance, 0);
        const filteredReceiptCount = filteredPayments.filter((payment) => payment.receiptUrl).length;

        const activeTenants = tenants.filter((t) => t.status !== "inactive" && t.status !== "archived");
        const monthlyRentedRevenue = activeTenants.reduce((sum, t) => sum + (Number(t.rentAmount) || 0), 0) ||
          units.filter((u) => u.status === "occupied" || u.tenantId).reduce((sum, u) => sum + (Number(u.rentAmount) || 0), 0);
        const filteredPendingAmount = filteredPayments
          .filter((payment) => payment.status === "pending")
          .reduce((total, payment) => total + payment.amountPaid, 0);
        const filteredReceivables = filteredOutstanding + filteredPendingAmount;

        return (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={management.page}>
            <ManagementBanner financial />
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
              {/* Top Row: Search Input & Action Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1 min-w-0 max-w-xl">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                  <input
                    type="search"
                    value={financialSearch}
                    onChange={(event) => setFinancialSearch(event.target.value)}
                    placeholder="Search by tenant, unit, reference, or transaction ID..."
                    aria-label="Search payments"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-4 text-xs font-medium text-slate-800 placeholder:text-slate-400 outline-none transition-all duration-200 focus:border-blue-500 focus:bg-white focus:ring-3 focus:ring-blue-500/15"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setFinancialSearch("");
                      setFinancialDateRange("all");
                      setFinancialPaymentTypeFilter("all");
                      setFinancialMethodFilter("all");
                      setFinancialStatusFilter("all");
                      setFinancialUnitFilter("all");
                    }}
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-600 transition-all duration-200 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 cursor-pointer shadow-2xs active:scale-[0.98]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                  <Button
                    onClick={downloadFinancialExport}
                    className="h-11 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-xs transition-all duration-200 hover:bg-blue-700 cursor-pointer active:scale-[0.98] flex items-center gap-1.5"
                  >
                    <Download className="h-4 w-4" />
                    Excel
                  </Button>
                  <Button
                    variant="outline"
                    onClick={downloadFinancialPdf}
                    className="h-11 rounded-xl border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all duration-200 hover:bg-slate-50 hover:text-slate-900 cursor-pointer active:scale-[0.98] flex items-center gap-1.5"
                  >
                    <Download className="h-4 w-4" />
                    PDF
                  </Button>
                </div>
              </div>

              {/* Bottom Row: 5 Filter Dropdowns in a unified, responsive grid without clipping */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100 min-w-0">
                <AnimatedFilterDropdown
                  label="Date Range"
                  value={financialDateRange}
                  onChange={(e) => setFinancialDateRange(e.target.value)}
                  options={[
                    { value: "all", label: "All dates" },
                    { value: "monthly", label: "This Month (Monthly)" },
                    { value: "quarterly", label: "This Quarter (Quarterly)" },
                    { value: "yearly", label: "This Year (Yearly)" },
                    { value: "30", label: "Last 30 days" },
                    { value: "90", label: "Last 90 days" },
                  ]}
                />

                <AnimatedFilterDropdown
                  label="Payment Type"
                  value={financialPaymentTypeFilter}
                  onChange={(e) => setFinancialPaymentTypeFilter(e.target.value as any)}
                  options={[
                    { value: "all", label: "All payment types" },
                    { value: "regular", label: "Regular rent payment" },
                    { value: "advance", label: "Advance rent payment" },
                  ]}
                />

                <AnimatedFilterDropdown
                  label="Payment Method"
                  value={financialMethodFilter}
                  onChange={(e) => setFinancialMethodFilter(e.target.value)}
                  options={[
                    { value: "all", label: "All Methods" },
                    { value: "cash", label: "Cash" },
                    { value: "upload_receipt", label: "Receipt upload" },
                  ]}
                />

                <AnimatedFilterDropdown
                  label="Status"
                  value={financialStatusFilter}
                  onChange={(e) => setFinancialStatusFilter(e.target.value)}
                  options={[
                    { value: "all", label: "All Status" },
                    { value: "paid", label: "Verified / Paid" },
                    { value: "pending", label: "Pending" },
                    { value: "overdue", label: "Overdue" },
                    { value: "partial", label: "Partial" },
                  ]}
                />

                <AnimatedFilterDropdown
                  label="Unit"
                  value={financialUnitFilter}
                  onChange={(e) => setFinancialUnitFilter(e.target.value)}
                  options={[
                    { value: "all", label: "All properties & units" },
                    ...units.map((unit) => {
                      const prop = properties.find((property) => property.id === unit.propertyId);
                      const propName = prop?.name || unit.name || "Property";
                      const cleanUnitNum = String(unit.unitNumber || "").replace(/^(unit|house)\s+/i, "").trim();
                      const isHouse = prop?.type === "house" || prop?.type === "residential" || unit.type === "house" || /house|villa|camella|home|subdivision/i.test(propName) || /house/i.test(unit.unitNumber || "");
                      const unitLabel = isHouse
                        ? (cleanUnitNum ? `House ${cleanUnitNum}` : "Single House")
                        : cleanUnitNum ? `Unit ${cleanUnitNum}` : "Condo Unit";
                      return {
                        value: unit.id,
                        label: `${propName} • ${unitLabel}`,
                      };
                    }),
                  ]}
                />
              </div>
            </div>
            <FinancialMetrics
              collected={formatCurrency(filteredCollected)}
              monthlyRevenue={formatCurrency(monthlyRentedRevenue)}
              receivables={formatCurrency(filteredReceivables)}
              pending={formatCurrency(filteredPendingAmount)}
              outstanding={formatCurrency(filteredOutstanding)}
              transactions={filteredPayments.length}
              pendingCount={filteredPayments.filter((payment) => payment.status === "pending").length}
              openCount={filteredPayments.filter((payment) => payment.status !== "paid").length}
            />
            <div className={management.tabs} aria-label="Financial views">{([
              ["payments", "Payments"], ["approvals", "Pending approvals"],
            ] as const).map(([view, label]) => <button key={view} type="button" aria-pressed={financialView === view} onClick={() => setFinancialView(view)}>{label}{view === "approvals" && pendingAssignments.length > 0 && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">{pendingAssignments.length}</span>}</button>)}</div>
            {financialView === "payments" && (
              <div className="space-y-6">
                {/* CONDOMINIUM TRANSACTIONS */}
                <section className={management.tablePanel} aria-label="Condominium unit transactions">
                  <div className={management.tableHeader}>
                    <div className="flex items-center gap-2">
                      <Building2 className="h-5 w-5 text-blue-600" />
                      <h2 className={management.tableTitle}>
                        Condominium Transactions <span className={management.count}>{condoFinancialPayments.length}</span>
                      </h2>
                    </div>
                    <div className={management.tableControls}>
                      <select value={financialSort} onChange={(event) => setFinancialSort(event.target.value)} aria-label="Sort condominium transactions">
                        <option value="date-desc">Sort by: Date (Newest)</option>
                        <option value="date-asc">Date (Oldest)</option>
                        <option value="tenant">Tenant (A-Z)</option>
                        <option value="amount-desc">Amount (Highest first)</option>
                        <option value="amount-asc">Amount (Lowest first)</option>
                      </select>
                    </div>
                  </div>
                  {initialLoad ? (
                    <div className={management.empty} role="status">Loading transactions...</div>
                  ) : loadError ? (
                    <div className={management.empty} role="alert">
                      <strong>Unable to load your transactions</strong>
                      <Button variant="outline" onClick={() => void loadData()}>Try again</Button>
                    </div>
                  ) : condoFinancialPayments.length === 0 ? (
                    <div className={management.empty}>
                      <Building2 className="h-8 w-8 text-slate-300" />
                      <strong>No condominium transactions found</strong>
                      <p>Payment activity for condominium units will appear here.</p>
                    </div>
                  ) : (
                    <>
                      <div className={management.tableScroll}>
                        <table className={management.table}>
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Tenant</th>
                              <th>Condo / Unit</th>
                              <th>Method</th>
                              <th>Amount</th>
                              <th>Status</th>
                              <th>Reference No.</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleCondoFinancialPayments.map((payment) => {
                              const info = getPaymentInfo(payment);
                              const cleanUnit = (info.unitNumber || "").replace(/^(unit|house)\s+/i, "").trim();
                              return (
                                <tr key={payment.id}>
                                  <td className="whitespace-nowrap">{formatDate(payment.paymentDate)}</td>
                                  <td>
                                    <span className={management.tenantCell}>
                                      <span className={management.initials}>{getInitials(payment.tenantName)}</span>
                                      {payment.tenantName}
                                    </span>
                                  </td>
                                  <td className="whitespace-nowrap">
                                    <div className="flex flex-col">
                                      <span className="font-semibold text-slate-900">
                                        {cleanUnit ? `Unit ${cleanUnit}` : info.propertyName || "Condo Unit"}
                                      </span>
                                      {info.propertyName && (
                                        <span className="text-[10px] text-slate-500">{info.propertyName}</span>
                                      )}
                                    </div>
                                  </td>
                                  <td>
                                    <span
                                      className={cn(
                                        "inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider",
                                        payment.paymentMethod === "cash"
                                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                          : "bg-blue-50 text-blue-700 border border-blue-200"
                                      )}
                                    >
                                      {payment.paymentMethod === "cash" ? "Cash" : "GCash"}
                                    </span>
                                  </td>
                                  <td className="whitespace-nowrap tabular-nums">{formatCurrency(payment.amountPaid)}</td>
                                  <td><PaymentStatus status={payment.status} /></td>
                                  <td className="max-w-44 truncate" title={payment.id}>{payment.id}</td>
                                  <td>
                                    <span className={management.actions}>
                                      {payment.receiptUrl && <Button size="sm" variant="outline" onClick={() => setViewingReceipt(payment)}>Receipt</Button>}
                                      {payment.status === "pending" && (
                                        <Button
                                          size="sm"
                                          disabled={confirmingPaymentId === payment.id}
                                          onClick={async () => {
                                            setConfirmingPaymentId(payment.id);
                                            try {
                                              const updated = await verifyPayment(payment, user?.id || "", "paid");
                                              if (updated) {
                                                setPayments((current) => current.map((item) => item.id === payment.id ? updated : item));
                                                toast.success("Payment confirmed");
                                                window.dispatchEvent(new Event("payment-confirmed"));
                                              } else {
                                                toast.error("Unable to confirm this payment");
                                              }
                                            } catch {
                                              toast.error("Unable to confirm this payment");
                                            } finally {
                                              setConfirmingPaymentId(null);
                                            }
                                          }}
                                        >
                                          {confirmingPaymentId === payment.id ? (
                                            <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Confirming...</>
                                          ) : (
                                            "Confirm"
                                          )}
                                        </Button>
                                      )}
                                      {!payment.receiptUrl && payment.status !== "pending" && <span>–</span>}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {condoFinancialPayments.length > 10 && (
                        <ManagementPagination
                          page={currentCondoFinancialPage}
                          total={condoFinancialPayments.length}
                          noun="transactions"
                          onPageChange={setCondoFinancialPage}
                        />
                      )}
                    </>
                  )}
                </section>

                {/* HOUSING TRANSACTIONS */}
                <section className={management.tablePanel} aria-label="Housing transactions">
                  <div className={management.tableHeader}>
                    <div className="flex items-center gap-2">
                      <Home className="h-5 w-5 text-amber-600" />
                      <h2 className={management.tableTitle}>
                        Housing Transactions <span className={management.count}>{housingFinancialPayments.length}</span>
                      </h2>
                    </div>
                    <div className={management.tableControls}>
                      <select value={financialSort} onChange={(event) => setFinancialSort(event.target.value)} aria-label="Sort housing transactions">
                        <option value="date-desc">Sort by: Date (Newest)</option>
                        <option value="date-asc">Date (Oldest)</option>
                        <option value="tenant">Tenant (A-Z)</option>
                        <option value="amount-desc">Amount (Highest first)</option>
                        <option value="amount-asc">Amount (Lowest first)</option>
                      </select>
                    </div>
                  </div>
                  {initialLoad ? (
                    <div className={management.empty} role="status">Loading transactions...</div>
                  ) : loadError ? (
                    <div className={management.empty} role="alert">
                      <strong>Unable to load your transactions</strong>
                      <Button variant="outline" onClick={() => void loadData()}>Try again</Button>
                    </div>
                  ) : housingFinancialPayments.length === 0 ? (
                    <div className={management.empty}>
                      <Home className="h-8 w-8 text-slate-300" />
                      <strong>No housing transactions found</strong>
                      <p>Payment activity for residential houses will appear here.</p>
                    </div>
                  ) : (
                    <>
                      <div className={management.tableScroll}>
                        <table className={management.table}>
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Tenant</th>
                              <th>Property / House</th>
                              <th>Method</th>
                              <th>Amount</th>
                              <th>Status</th>
                              <th>Reference No.</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleHousingFinancialPayments.map((payment) => {
                              const info = getPaymentInfo(payment);
                              const cleanHouse = (info.unitNumber || "").replace(/^(unit|house)\s+/i, "").trim();
                              return (
                                <tr key={payment.id}>
                                  <td className="whitespace-nowrap">{formatDate(payment.paymentDate)}</td>
                                  <td>
                                    <span className={management.tenantCell}>
                                      <span className={management.initials}>{getInitials(payment.tenantName)}</span>
                                      {payment.tenantName}
                                    </span>
                                  </td>
                                  <td className="whitespace-nowrap">
                                    <div className="flex items-center gap-2">
                                      <Home className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                      <div className="flex flex-col">
                                        <span className="font-semibold text-slate-900">
                                          {info.propertyName || "Single House"}
                                        </span>
                                        {cleanHouse && (
                                          <span className="text-[10px] text-slate-500">
                                            House {cleanHouse}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td>
                                    <span
                                      className={cn(
                                        "inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider",
                                        payment.paymentMethod === "cash"
                                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                          : "bg-blue-50 text-blue-700 border border-blue-200"
                                      )}
                                    >
                                      {payment.paymentMethod === "cash" ? "Cash" : "GCash"}
                                    </span>
                                  </td>
                                  <td className="whitespace-nowrap tabular-nums">{formatCurrency(payment.amountPaid)}</td>
                                  <td><PaymentStatus status={payment.status} /></td>
                                  <td className="max-w-44 truncate" title={payment.id}>{payment.id}</td>
                                  <td>
                                    <span className={management.actions}>
                                      {payment.receiptUrl && <Button size="sm" variant="outline" onClick={() => setViewingReceipt(payment)}>Receipt</Button>}
                                      {payment.status === "pending" && (
                                        <Button
                                          size="sm"
                                          disabled={confirmingPaymentId === payment.id}
                                          onClick={async () => {
                                            setConfirmingPaymentId(payment.id);
                                            try {
                                              const updated = await verifyPayment(payment, user?.id || "", "paid");
                                              if (updated) {
                                                setPayments((current) => current.map((item) => item.id === payment.id ? updated : item));
                                                toast.success("Payment confirmed");
                                                window.dispatchEvent(new Event("payment-confirmed"));
                                              } else {
                                                toast.error("Unable to confirm this payment");
                                              }
                                            } catch {
                                              toast.error("Unable to confirm this payment");
                                            } finally {
                                              setConfirmingPaymentId(null);
                                            }
                                          }}
                                        >
                                          {confirmingPaymentId === payment.id ? (
                                            <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Confirming...</>
                                          ) : (
                                            "Confirm"
                                          )}
                                        </Button>
                                      )}
                                      {!payment.receiptUrl && payment.status !== "pending" && <span>–</span>}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {housingFinancialPayments.length > 10 && (
                        <ManagementPagination
                          page={currentHousingFinancialPage}
                          total={housingFinancialPayments.length}
                          noun="transactions"
                          onPageChange={setHousingFinancialPage}
                        />
                      )}
                    </>
                  )}
                </section>
              </div>
            )}

            {financialView === "approvals" && (
              <Card className="overflow-hidden border-border/80 bg-surface">
                <CardHeader className="border-b border-border bg-surface-secondary/60 px-4 py-3 sm:px-5">
                  <CardTitle className="text-lg font-semibold">Pending approvals</CardTitle>
                  <CardDescription className="mt-1">Tenant assignments waiting for owner review</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  {pendingAssignments.length > 0 ? (
                    <div className="divide-y divide-border">
                      {pendingAssignments.map((tenant) => (
                        <div key={tenant.id} className="flex flex-col gap-3 px-4 py-4 sm:px-5 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-semibold text-foreground">{tenant.name}</p>
                            <p className="mt-1 text-xs text-text-secondary">
                              {tenant.propertyName} • Unit {tenant.unitNumber}
                            </p>
                          </div>
                          <Button size="sm" onClick={() => setReviewAssignment(tenant)}>
                            Review
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex min-h-[180px] items-center justify-center px-6 py-10">
                      <div className="text-center">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-secondary text-text-secondary">
                          <ClipboardCheck className="h-5 w-5" />
                        </div>
                        <h3 className="mt-4 text-base font-semibold text-foreground">No pending approvals</h3>
                        <p className="mt-2 text-sm text-text-secondary">Assigned tenants are clear and ready to move forward.</p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {financialView === "reports" && (
              <div className="space-y-5">
                <Card className="border-border/80 bg-surface">
                  <CardHeader className="border-b border-border bg-surface-secondary/60 px-4 py-3 sm:px-5">
                    <CardTitle className="text-lg font-semibold">Receipt and payment summary</CardTitle>
                    <CardDescription className="mt-1">Totals are based on the payments matching your search and status filter.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4 p-4 sm:grid-cols-3 sm:p-5">
                    <div className="rounded-2xl border border-border bg-surface-secondary p-4">
                      <p className="text-xs font-medium uppercase tracking-[0.18em] text-text-secondary">Collected</p>
                      <p className="mt-3 text-2xl font-bold text-green-600">{formatCurrency(filteredCollected)}</p>
                    </div>
                    <div className="rounded-2xl border border-border bg-surface-secondary p-4">
                      <p className="text-xs font-medium uppercase tracking-[0.18em] text-text-secondary">Outstanding</p>
                      <p className="mt-3 text-2xl font-bold text-amber-600">{formatCurrency(filteredOutstanding)}</p>
                    </div>
                    <div className="rounded-2xl border border-border bg-surface-secondary p-4">
                      <p className="text-xs font-medium uppercase tracking-[0.18em] text-text-secondary">Receipts attached</p>
                      <p className="mt-3 text-2xl font-bold text-blue-600">{filteredReceiptCount}</p>
                    </div>
                  </CardContent>
                </Card>

                <div className="grid gap-5 md:grid-cols-2">
                  <Card className="border-border/80 bg-surface">
                    <CardContent className="p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h2 className="text-lg font-semibold text-foreground">Rental income</h2>
                          <p className="mt-1 text-sm text-text-secondary">Monthly and annual rental income reports</p>
                        </div>
                        <BarChart3 className="h-5 w-5 text-text-secondary" />
                      </div>
                      <Button variant="outline" className="mt-5 w-full" onClick={() => setViewingReport("rental")}>
                        View report
                      </Button>
                    </CardContent>
                  </Card>

                  <Card className="border-border/80 bg-surface">
                    <CardContent className="p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h2 className="text-lg font-semibold text-foreground">Property reports</h2>
                          <p className="mt-1 text-sm text-text-secondary">Property performance and occupancy reports</p>
                        </div>
                        <FileText className="h-5 w-5 text-text-secondary" />
                      </div>
                      <Button variant="outline" className="mt-5 w-full" onClick={() => setViewingReport("property")}>
                        View report
                      </Button>
                    </CardContent>
                  </Card>
                </div>

                <Card className="border-border/80 bg-surface">
                  <CardHeader className="border-b border-border bg-surface-secondary/60 px-4 py-3 sm:px-5">
                    <CardTitle className="text-lg font-semibold">Agent commission</CardTitle>
                    <CardDescription className="mt-1">Calculated from paid rent for tenants assigned to each agent&apos;s linked units, using that agent&apos;s saved commission rate.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 p-4 sm:p-5">
                    {Object.entries(agentCommissions).length > 0 ? (
                      Object.entries(agentCommissions).map(([id, commission]) => (
                        <div key={id} className="flex items-center justify-between rounded-xl border border-border bg-surface-secondary p-4">
                          <div>
                            <p className="text-sm font-semibold text-foreground">{commission.name}</p>
                            <p className="mt-1 text-xs text-text-secondary">Collected rent: {formatCurrency(commission.collected)} • {commission.rate}% rate</p>
                          </div>
                          <p className="text-lg font-bold text-primary-600">{formatCurrency(commission.commission)}</p>
                        </div>
                      ))
                    ) : (
                      <div className="flex min-h-[120px] items-center justify-center rounded-2xl border border-dashed border-border bg-surface-secondary/60 px-6 text-center">
                        <p className="text-sm text-text-secondary">No agent-linked paid rent yet.</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </motion.div>
        );
      })()}

      {/* Messaging Modal */}
      {selectedConversation && (
        <MessagingModal
          isOpen={isMessagingOpen}
          onClose={() => { setIsMessagingOpen(false); setSelectedConversation(null); }}
          otherUser={{
            id: selectedConversation.otherUser?.id || "",
            name: selectedConversation.otherUser?.name || "Unknown",
            email: selectedConversation.otherUser?.email || "",
            role: selectedConversation.otherUser?.role || "tenant",
            avatarUrl: selectedConversation.otherUser?.avatarUrl,
            allowMessages: true,
          }}
          properties={[]}
        />
      )}

      {/* Condominium-Only Unit Registration Modal */}
      {showAddUnit && (() => {
        return (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setShowAddUnit(false)} />
            <form onSubmit={handleAddUnit} className="relative w-full max-w-xl rounded-2xl border border-blue-100 bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
              {/* Header */}
              <div className="mb-5 flex items-start justify-between border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl border border-blue-200 bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <DoorOpen className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-semibold text-foreground">Register Condominium Unit</h3>
                      <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">
                        Condominium Unit
                      </Badge>
                    </div>
                    <p className="text-xs text-text-secondary">
                      Register an individual condominium rental unit with tower/building details, floor level, and pricing.
                    </p>
                  </div>
                </div>
                <button type="button" onClick={() => setShowAddUnit(false)} className="rounded-lg p-2 text-text-secondary hover:text-foreground hover:bg-surface-secondary cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4">
                {/* Automatic Condominium Unit Indicator */}
                <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <DoorOpen className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">Unit Type: Condominium Unit</p>
                      <p className="text-[11px] text-slate-500">Configured exclusively for condominium rental management</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="bg-blue-100 text-blue-800 border-blue-300 font-bold text-[10px]">
                    Condo Only
                  </Badge>
                </div>

                {/* Unit Name / Title */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium">Unit Name / Title *</label>
                  <Input
                    required
                    value={newUnitForm.name}
                    onChange={(event) => setNewUnitForm({ ...newUnitForm, name: event.target.value })}
                    placeholder="e.g. Azure Urban Residences Unit 1402, Avida Towers Prime Suite"
                  />
                </div>

                {/* Tower / Building Information */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium">Tower / Building Information *</label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-tertiary" />
                    <Input
                      required
                      value={newUnitForm.tower}
                      onChange={(event) => setNewUnitForm({ ...newUnitForm, tower: event.target.value })}
                      placeholder="e.g. Tower 2, West Wing, Skyrise Tower B"
                      className="pl-9"
                    />
                  </div>
                </div>

                {/* Complete Address */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium">Complete Address (Street Address) *</label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-tertiary" />
                    <Input
                      required
                      value={newUnitForm.address}
                      onChange={(event) => setNewUnitForm({ ...newUnitForm, address: event.target.value })}
                      placeholder="e.g. A.S. Fortuna St., Brgy. Banilad"
                      className="pl-9"
                    />
                  </div>
                </div>

                {/* City and Province */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">City *</label>
                    <Input
                      required
                      value={newUnitForm.city}
                      onChange={(event) => setNewUnitForm({ ...newUnitForm, city: event.target.value })}
                      placeholder="e.g. Mandaue City, Cebu City, Makati"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Province *</label>
                    <Input
                      required
                      value={newUnitForm.province}
                      onChange={(event) => setNewUnitForm({ ...newUnitForm, province: event.target.value })}
                      placeholder="e.g. Cebu, Metro Manila, Davao del Sur"
                    />
                  </div>
                </div>

                {/* Unit Number & Floor Level */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Unit Number *</label>
                    <Input
                      required
                      value={newUnitForm.unitNumber}
                      onChange={(event) => setNewUnitForm({ ...newUnitForm, unitNumber: event.target.value })}
                      placeholder="e.g. Unit 1402"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Floor Level *</label>
                    <Input
                      required
                      type="number"
                      min="0"
                      value={newUnitForm.floor}
                      onChange={(event) => setNewUnitForm({ ...newUnitForm, floor: event.target.value })}
                      placeholder="e.g. 14"
                    />
                  </div>
                </div>

                {/* Monthly Rent */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium">Monthly Rent (₱) *</label>
                  <Input
                    required
                    type="number"
                    min="0"
                    value={newUnitForm.rentAmount}
                    onChange={(event) => setNewUnitForm({ ...newUnitForm, rentAmount: event.target.value })}
                    placeholder="e.g. 25000"
                  />
                </div>

                {/* Classification & Unit Condition */}
                <div className="rounded-xl border border-border bg-surface-secondary/40 p-4">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-secondary">Condition &amp; Status</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium mb-1.5 text-slate-700">Unit Condition</label>
                      <select
                        value={newUnitForm.condition}
                        onChange={(event) => setNewUnitForm({ ...newUnitForm, condition: event.target.value })}
                        className="h-10 w-full rounded-xl border border-border bg-white px-2.5 text-xs text-foreground focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select condition...</option>
                        {PROPERTY_CONDITIONS.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1.5 text-slate-700">Unit Status</label>
                      <select
                        value={newUnitForm.status}
                        onChange={(event) => setNewUnitForm({ ...newUnitForm, status: event.target.value as Unit["status"] })}
                        className="h-10 w-full rounded-xl border border-border bg-white px-2.5 text-xs text-foreground focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="vacant">Vacant (Available)</option>
                        <option value="occupied">Occupied</option>
                        <option value="maintenance">Under Maintenance</option>
                      </select>
                    </div>
                  </div>
                  {newUnitForm.status === "maintenance" && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="mt-3 pt-3 border-t border-amber-200">
                      <label className="block text-xs font-semibold text-amber-800 mb-1.5 flex items-center gap-1.5">
                        <Wrench className="h-3.5 w-3.5 text-amber-600" />
                        Chosen Maintenance Reason
                      </label>
                      <select
                        value={newUnitMaintenanceReason}
                        onChange={(event) => setNewUnitMaintenanceReason(event.target.value)}
                        className="h-10 w-full rounded-xl border border-amber-300 bg-amber-50/70 px-3 text-xs font-semibold text-amber-900 outline-none focus:ring-2 focus:ring-amber-500"
                      >
                        {UNIT_MAINTENANCE_REASONS.map((reason) => (
                          <option key={reason} value={reason}>{reason}</option>
                        ))}
                      </select>
                    </motion.div>
                  )}
                </div>

                {/* Unit Amenities & Facilities */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium">Unit Amenities &amp; Facilities</label>
                  <UnitAmenitiesPicker
                    value={newUnitForm.amenities}
                    onChange={(amenities) => setNewUnitForm({ ...newUnitForm, amenities })}
                  />
                </div>

                {/* Unit Photos */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium">
                    Condominium Unit Interior &amp; Amenities Photos
                  </label>
                  <div className="flex flex-col gap-3">
                    <label className="inline-flex w-fit items-center gap-2 px-4 py-2 rounded-xl border border-blue-200 bg-blue-50/50 text-blue-700 cursor-pointer hover:bg-blue-50 transition-colors">
                      <Camera className="h-4 w-4" />
                      <span className="text-sm font-medium">{newUnitForm.imageUrls.length ? "Add More Unit Photos" : "Upload Unit Photos"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={async (event) => {
                          const files = Array.from(event.target.files || []);
                          if (!files.length) return;
                          try {
                            const urls = await Promise.all(
                              files.map(async (file) => {
                                const upload = new FormData();
                                upload.append("file", file);
                                upload.append("type", "unit");
                                try {
                                  const response = await fetch("/api/auth/upload", { method: "POST", credentials: "include", body: upload });
                                  const result = await safeParseJson(response);
                                  if (result.success && result.url) return result.url as string;
                                  throw new Error(result.error || "Upload failed");
                                } catch {
                                  return new Promise<string>((resolve) => {
                                    const reader = new FileReader();
                                    reader.onload = () => resolve(reader.result as string);
                                    reader.onerror = () => resolve("");
                                    reader.readAsDataURL(file);
                                  });
                                }
                              })
                            );
                            const validUrls = urls.filter(Boolean);
                            setNewUnitForm((current) => ({
                              ...current,
                              imageUrl: current.imageUrl || validUrls[0],
                              imageUrls: [...current.imageUrls, ...validUrls],
                            }));
                            event.target.value = "";
                            toast.success(`${validUrls.length} unit photo${validUrls.length === 1 ? "" : "s"} added`);
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "Upload failed");
                          }
                        }}
                      />
                    </label>
                    {newUnitForm.imageUrls.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {newUnitForm.imageUrls.map((url, index) => (
                          <div key={`${url}-${index}`} className="relative group">
                            <Image
                              src={url}
                              alt={`Unit preview ${index + 1}`}
                              width={64}
                              height={64}
                              unoptimized
                              className="h-16 w-16 rounded-lg object-cover border border-border"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const updated = newUnitForm.imageUrls.filter((_, i) => i !== index);
                                setNewUnitForm({ ...newUnitForm, imageUrls: updated, imageUrl: updated[0] || "" });
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-0.5 shadow-md hover:bg-red-600 transition-colors"
                              title="Remove photo"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-3 pt-4 border-t border-border">
                <Button type="button" variant="outline" onClick={() => setShowAddUnit(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting} className="bg-blue-600 text-white hover:bg-blue-700 font-medium">
                  {isSubmitting ? "Registering..." : "Register Condominium Unit"}
                </Button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Create Property / House Modal */}
      {showCreateProperty && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowCreateProperty(false)} />
          <div className="relative w-full max-w-2xl rounded-2xl border border-blue-100 bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="sticky top-0 z-10 border-b border-border bg-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                  <Home className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold text-foreground">Add Property</h3>
                    <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-[10px]">
                      Subdivision / House
                    </Badge>
                  </div>
                  <p className="text-xs text-text-secondary">Register a residential subdivision development or individual house property.</p>
                </div>
              </div>
              <button onClick={() => setShowCreateProperty(false)} className="h-8 w-8 rounded-lg flex items-center justify-center text-text-secondary hover:text-foreground hover:bg-surface-secondary transition-colors cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateProperty} className="p-6 space-y-5">
              {/* Subdivision Name & Location */}
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Subdivision / Property Name *</label>
                  <Input
                    value={propertyForm.name}
                    onChange={(e) => setPropertyForm({ ...propertyForm, name: e.target.value })}
                    placeholder="e.g. Camella Homes, Lumina Homes, Deca Homes, Sunnyvale Subdivision"
                    required
                  />
                  <p className="mt-1 text-xs text-slate-500">Name of the residential subdivision community or standalone house property.</p>
                </div>

                {/* Subdivision Phase, Block, Lot & House Number */}
                <div className="rounded-xl border border-border bg-slate-50/70 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">Subdivision Specifications</span>
                    <span className="text-[11px] text-slate-400 font-normal">Optional for standalone houses</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Phase</label>
                      <Input
                        value={propertyForm.phase}
                        onChange={(e) => setPropertyForm({ ...propertyForm, phase: e.target.value })}
                        placeholder="e.g. Phase 2"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Block No.</label>
                      <Input
                        value={propertyForm.block}
                        onChange={(e) => setPropertyForm({ ...propertyForm, block: e.target.value })}
                        placeholder="e.g. Block 14"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Lot No.</label>
                      <Input
                        value={propertyForm.lot}
                        onChange={(e) => setPropertyForm({ ...propertyForm, lot: e.target.value })}
                        placeholder="e.g. Lot 25"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">House No.</label>
                      <Input
                        value={propertyForm.houseNumber}
                        onChange={(e) => setPropertyForm({ ...propertyForm, houseNumber: e.target.value })}
                        placeholder="e.g. House 12"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1.5">Street Address / Specific House Address *</label>
                  <Input
                    value={propertyForm.address}
                    onChange={(e) => setPropertyForm({ ...propertyForm, address: e.target.value })}
                    placeholder="e.g. Magnolia Street, Camella Homes Phase 2"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium mb-1.5">City *</label>
                    <Input
                      value={propertyForm.city}
                      onChange={(e) => setPropertyForm({ ...propertyForm, city: e.target.value })}
                      placeholder="e.g. Dasmariñas, Tagaytay, Cebu City"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1.5">Province *</label>
                    <Input
                      value={propertyForm.province}
                      onChange={(e) => setPropertyForm({ ...propertyForm, province: e.target.value })}
                      placeholder="e.g. Cavite, Laguna, Cebu, Rizal"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Classification & Availability */}
              <div className="rounded-xl border border-border bg-surface-secondary/40 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-secondary">Classification &amp; Property Condition</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-sm font-medium mb-1.5">Property Type</label>
                    <select value={propertyForm.type} onChange={(e) => setPropertyForm({ ...propertyForm, type: e.target.value as any })} className="h-10 w-full rounded-xl border border-border bg-white px-3 text-sm">
                      {OWNER_ADD_PROPERTY_TYPES.map((pt) => (
                        <option key={pt.value} value={pt.value}>{pt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1.5">Property Condition</label>
                    <select value={propertyForm.condition} onChange={(e) => setPropertyForm({ ...propertyForm, condition: e.target.value })} className="h-10 w-full rounded-xl border border-border bg-white px-3 text-sm">
                      <option value="">Select condition...</option>
                      {PROPERTY_CONDITIONS.map((condition) => <option key={condition} value={condition}>{condition}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1.5">Property Status</label>
                    <select value={propertyForm.availabilityStatus} onChange={(e) => setPropertyForm({ ...propertyForm, availabilityStatus: e.target.value as typeof AVAILABILITY_STATUSES[number] })} className="h-10 w-full rounded-xl border border-border bg-white px-3 text-sm">
                      {AVAILABILITY_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                    </select>
                  </div>
                </div>
                {propertyForm.availabilityStatus === "Under Maintenance" && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="mt-3 pt-3 border-t border-amber-200">
                    <label className="block text-xs font-semibold text-amber-800 mb-1.5 flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-amber-600" />
                      Chosen Maintenance Reason
                    </label>
                    <select
                      value={propertyMaintenanceReason}
                      onChange={(e) => setPropertyMaintenanceReason(e.target.value)}
                      className="h-10 w-full rounded-xl border border-amber-300 bg-amber-50/70 px-3 text-xs font-semibold text-amber-900 outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      {PROPERTY_MAINTENANCE_REASONS.map((reason) => (
                        <option key={reason} value={reason}>{reason}</option>
                      ))}
                    </select>
                  </motion.div>
                )}
              </div>

              {/* Monthly Rent / Amount */}
              <div>
                <label className="block text-sm font-medium mb-1.5">Monthly Rent (₱)</label>
                <Input
                  type="number"
                  min="0"
                  value={propertyForm.monthlyRevenue}
                  onChange={(e) => setPropertyForm({ ...propertyForm, monthlyRevenue: e.target.value })}
                  placeholder="e.g. 15000"
                />
              </div>


              {/* House Amenities */}
              <div>
                <label className="block text-sm font-medium mb-1.5">House Amenities &amp; Facilities</label>
                <FeaturePicker value={propertyForm.features} onChange={(features) => setPropertyForm({ ...propertyForm, features })} />
              </div>

              {/* House Exterior Photos */}
              <div>
                <label className="block text-sm font-medium mb-1.5">House Photos</label>
                <div className="flex flex-col gap-3">
                  <label className="inline-flex w-fit items-center gap-2 px-4 py-2 rounded-xl border border-blue-200 bg-blue-50/50 text-blue-700 cursor-pointer hover:bg-blue-50 transition-colors">
                    <Camera className="h-4 w-4" />
                    <span className="text-sm font-medium">{propertyForm.imageUrls.length ? "Add More Photos" : "Upload Photos"}</span>
                    <input type="file" accept="image/*" multiple className="hidden" onChange={handlePropertyImageUpload} disabled={isUploadingPropertyImage} />
                  </label>
                  {isUploadingPropertyImage && <span className="text-xs text-text-secondary">Uploading...</span>}
                  {propertyForm.imageUrls.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {propertyForm.imageUrls.map((url, index) => (
                        <div key={`${url}-${index}`} className="relative group">
                          <Image src={url} alt={`Property preview ${index + 1}`} width={80} height={80} unoptimized className="h-20 w-20 rounded-lg object-cover border border-border" />
                          <button
                            type="button"
                            onClick={() => {
                              const updated = propertyForm.imageUrls.filter((_, i) => i !== index);
                              setPropertyForm({ ...propertyForm, imageUrls: updated, imageUrl: updated[0] || "" });
                            }}
                            className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-0.5 shadow-md hover:bg-red-600 transition-colors"
                            title="Remove photo"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-border">
                <Button type="button" variant="outline" onClick={() => setShowCreateProperty(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting} className="bg-blue-600 text-white hover:bg-blue-700 font-medium">
                  {isSubmitting ? "Registering..." : "Add Subdivision / House Property"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review Assignment Modal */}
      {reviewAssignment && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5">
          <div
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
            onClick={() => { setReviewAssignment(null); setReturnReason(""); }}
          />
          <div className="relative w-full max-w-xl rounded-3xl border border-slate-200/90 bg-white shadow-2xl overflow-hidden flex flex-col">
            {/* Header */}
            <div className="relative border-b border-slate-800 bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 px-6 py-5 text-white shadow-md">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-500/20 ring-1 ring-white/20">
                    <ClipboardCheck className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                      Review Tenant Assignment
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                      Verify placement details submitted by the agent before confirming
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { setReviewAssignment(null); setReturnReason(""); }}
                  aria-label="Close review dialog"
                  className="rounded-xl p-2 text-white/70 transition-all hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 space-y-5 overflow-y-auto max-h-[75vh]">
              {/* Tenant Profile Banner */}
              <div className="flex items-center gap-3.5 p-4 rounded-2xl border border-slate-200/90 bg-gradient-to-r from-blue-50/60 to-indigo-50/40">
                <Avatar
                  src={reviewAssignment.avatarUrl}
                  fallback={getInitials(reviewAssignment.name)}
                  size="lg"
                  className="ring-2 ring-blue-500/30 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-base font-bold text-slate-900 truncate leading-snug">
                      {reviewAssignment.name}
                    </p>
                    <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                      Pending Approval
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate flex items-center gap-1.5 mt-0.5">
                    <Mail className="h-3 w-3 text-slate-400" />
                    <span>{reviewAssignment.email}</span>
                  </p>
                  {reviewAssignment.phone && (
                    <p className="text-xs text-slate-500 truncate flex items-center gap-1.5 mt-0.5">
                      <Phone className="h-3 w-3 text-slate-400" />
                      <span>{reviewAssignment.phone}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Assignment Details Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {/* Property */}
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Property
                  </span>
                  <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                    <Building2 className="h-4 w-4 text-blue-600 shrink-0" />
                    <span>{reviewAssignment.propertyName || "Managed Property"}</span>
                  </p>
                </div>

                {/* Scope / Unit */}
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Assigned Unit / Scope
                  </span>
                  <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                    <Home className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                      {reviewAssignment.unitNumber && reviewAssignment.unitNumber.trim() && reviewAssignment.unitNumber.toLowerCase() !== "entire property"
                        ? `Unit #${reviewAssignment.unitNumber}`
                        : "Entire Property"}
                    </span>
                  </p>
                </div>

                {/* Rental Rate */}
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Monthly Rental Rate
                  </span>
                  <p className="text-base font-extrabold text-emerald-700">
                    {formatCurrency(reviewAssignment.rentAmount || 0)} <span className="text-xs font-normal text-slate-500">/ month</span>
                  </p>
                </div>

                {/* Contract Start */}
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Contract Start Date
                  </span>
                  <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <CalendarDays className="h-4 w-4 text-indigo-600 shrink-0" />
                    <span>{reviewAssignment.contractStart ? formatDate(reviewAssignment.contractStart) : "Upon confirmation"}</span>
                  </p>
                </div>
              </div>

              {/* Address detail if present */}
              {reviewAssignment.address && (
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs flex items-start gap-2 text-slate-600">
                  <MapPin className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                  <span className="truncate">{reviewAssignment.address}</span>
                </div>
              )}

              {/* Reason for returning section */}
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Need revisions? Return to agent:
                  </label>
                  <span className="text-[10px] text-slate-500">Optional feedback</span>
                </div>
                <textarea
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  className="w-full h-20 px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 resize-none transition-all"
                  placeholder="Explain what needs adjustment (e.g. incorrect rent rate, choose a different unit)..."
                />
              </div>
            </div>

            {/* Actions Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-end gap-2.5">
              <Button
                variant="outline"
                onClick={() => { setReviewAssignment(null); setReturnReason(""); }}
                className="h-10 text-xs px-4 rounded-xl border-slate-200"
              >
                Cancel
              </Button>

              <Button
                variant="outline"
                onClick={handleReturnAssignment}
                className="h-10 text-xs px-4 rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50 gap-1.5 font-semibold"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Return to Agent
              </Button>

              <Button
                disabled={confirmingAssignmentId === reviewAssignment.id}
                onClick={() => handleConfirmAssignment(reviewAssignment.id)}
                className="h-10 gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold px-5 rounded-xl shadow-md shadow-emerald-500/20 disabled:opacity-75"
              >
                {confirmingAssignmentId === reviewAssignment.id ? (
                  <><Loader2 className="h-4 w-4 animate-spin" />Approving...</>
                ) : (
                  <><CheckCircle2 className="h-4 w-4" />Confirm &amp; Approve Assignment</>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
      <ReceiptModal
        isOpen={!!viewingReceipt}
        onClose={() => setViewingReceipt(null)}
        receiptUrl={viewingReceipt?.receiptUrl || null}
        payment={viewingReceipt || undefined}
      />

      {/* Rental Income Report Modal */}
      {viewingReport === "rental" && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setViewingReport(null)} />
          <div className="relative w-full max-w-3xl rounded-2xl border border-border bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-foreground">Rental Income Report</h3>
                <p className="text-sm text-text-secondary">Monthly and annual rental income overview</p>
              </div>
              <button onClick={() => setViewingReport(null)} className="h-8 w-8 rounded-lg flex items-center justify-center text-text-secondary hover:text-foreground hover:bg-surface-secondary transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-6">
                    <p className="text-sm text-text-secondary mb-1">Total Collected</p>
                    <p className="text-2xl font-bold text-green-600">{formatCurrency(payments.filter(p => p.status === "paid").reduce((sum, p) => sum + p.amountPaid, 0))}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-6">
                    <p className="text-sm text-text-secondary mb-1">Total Receivables</p>
                    <p className="text-2xl font-bold text-amber-600">{formatCurrency(payments.filter(p => p.status !== "paid").reduce((sum, p) => sum + (p.balance || 0), 0))}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-6">
                    <p className="text-sm text-text-secondary mb-1">Monthly Revenue</p>
                    <p className="text-2xl font-bold text-foreground">{formatCurrency(properties.reduce((sum, p) => sum + (p.monthlyRevenue || 0), 0))}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-6">
                    <p className="text-sm text-text-secondary mb-1">Overdue Payments</p>
                    <p className="text-2xl font-bold text-red-600">{payments.filter(p => p.status === "overdue").length}</p>
                  </CardContent>
                </Card>
              </div>
              <div>
                <h4 className="text-base font-semibold text-foreground mb-3">Payment History</h4>
                <div className="space-y-2">
                  {payments.slice(0, 20).map((payment) => (
                    <div key={payment.id} className="flex items-center justify-between p-3 rounded-lg bg-surface-secondary">
                      <div>
                        <p className="text-sm font-medium text-foreground">{payment.tenantName}</p>
                        <p className="text-xs text-text-secondary">{formatDate(payment.paymentDate)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold text-foreground">{formatCurrency(payment.amountPaid)}</p>
                        <Badge variant={payment.status === "paid" ? "success" : payment.status === "pending" ? "warning" : "outline"} className="text-xs capitalize">{payment.status}</Badge>
                      </div>
                    </div>
                  ))}
                  {payments.length === 0 && <p className="text-center py-6 text-text-secondary">No payment records yet</p>}
                </div>
              </div>
            </div>
            <div className="p-6 border-t border-border">
              <Button variant="outline" onClick={() => setViewingReport(null)} className="w-full">Close</Button>
            </div>
          </div>
        </div>
      )}

      {/* Property Reports Modal */}
      {viewingReport === "property" && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setViewingReport(null)} />
          <div className="relative w-full max-w-3xl rounded-2xl border border-border bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-foreground">Property Reports</h3>
                <p className="text-sm text-text-secondary">Property performance and occupancy overview</p>
              </div>
              <button onClick={() => setViewingReport(null)} className="h-8 w-8 rounded-lg flex items-center justify-center text-text-secondary hover:text-foreground hover:bg-surface-secondary transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-6">
                    <p className="text-sm text-text-secondary mb-1">Total Properties</p>
                    <p className="text-2xl font-bold text-foreground">{properties.length}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-6">
                    <p className="text-sm text-text-secondary mb-1">Total Units</p>
                    <p className="text-2xl font-bold text-foreground">{units.length}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-6">
                    <p className="text-sm text-text-secondary mb-1">Occupancy Rate</p>
                    <p className="text-2xl font-bold text-foreground">{units.length > 0 ? Math.round((units.filter(u => u.status === "occupied").length / units.length) * 100) : 0}%</p>
                  </CardContent>
                </Card>
              </div>
              <div>
                <h4 className="text-base font-semibold text-foreground mb-3">Property Breakdown</h4>
                <div className="space-y-3">
                  {properties.map((property) => {
                    const propertyUnits = units.filter(u => u.propertyId === property.id);
                    const occupied = propertyUnits.filter(u => u.status === "occupied").length;
                    return (
                      <div key={property.id} className="p-4 rounded-xl border border-border">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm font-semibold text-foreground">{property.name}</p>
                          <Badge variant={property.status === "active" ? "success" : "outline"} className="capitalize">{property.status}</Badge>
                        </div>
                        <p className="text-xs text-text-secondary mb-2">{property.location}</p>
                        <div className="flex items-center gap-4 text-xs text-text-secondary">
                          <span>{propertyUnits.length} units</span>
                          <span>{occupied} occupied</span>
                          <span>{propertyUnits.length - occupied} vacant</span>
                        </div>
                      </div>
                    );
                  })}
                  {properties.length === 0 && <p className="text-center py-6 text-text-secondary">No properties registered yet</p>}
                </div>
              </div>
            </div>
            <div className="p-6 border-t border-border">
              <Button variant="outline" onClick={() => setViewingReport(null)} className="w-full">Close</Button>
            </div>
          </div>
        </div>
      )}
      {editingProperty && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setEditingProperty(null)} />
          <div className="relative w-full max-w-2xl rounded-2xl border border-border bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-foreground">Edit Property</h3>
                <p className="text-sm text-text-secondary">Update property details</p>
              </div>
              <button onClick={() => setEditingProperty(null)} className="h-8 w-8 rounded-lg flex items-center justify-center text-text-secondary hover:text-foreground hover:bg-surface-secondary transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProperty} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">Property Name *</label>
                <Input value={editPropertyForm.name} onChange={(e) => setEditPropertyForm({ ...editPropertyForm, name: e.target.value })} required />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Location *</label>
                <Input value={editPropertyForm.location} onChange={(e) => setEditPropertyForm({ ...editPropertyForm, location: e.target.value })} required />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium">Latitude</label>
                  <Input type="number" step="any" min="-90" max="90" value={editPropertyForm.latitude} onChange={(e) => setEditPropertyForm({ ...editPropertyForm, latitude: e.target.value })} placeholder="e.g. 8.9475" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium">Longitude</label>
                  <Input type="number" step="any" min="-180" max="180" value={editPropertyForm.longitude} onChange={(e) => setEditPropertyForm({ ...editPropertyForm, longitude: e.target.value })} placeholder="e.g. 125.5406" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Property Type</label>
                  <select value={editPropertyForm.type} onChange={(e) => setEditPropertyForm({ ...editPropertyForm, type: e.target.value as any })} className="h-10 px-3 rounded-xl border border-border bg-surface-secondary text-sm w-full">
                    {PROPERTY_TYPES.map((pt) => (
                      <option key={pt.value} value={pt.value}>{pt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Listing Status</label>
                  <select value={editPropertyForm.status} onChange={(e) => setEditPropertyForm({ ...editPropertyForm, status: e.target.value as "active" | "inactive" })} className="h-10 px-3 rounded-xl border border-border bg-surface-secondary text-sm w-full">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Monthly Rent (₱)</label>
                <Input
                  type="number"
                  min="0"
                  value={editPropertyForm.monthlyRevenue}
                  onChange={(e) => setEditPropertyForm({ ...editPropertyForm, monthlyRevenue: e.target.value })}
                  placeholder="e.g. 15000"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Property Features</label>
                <FeaturePicker value={editPropertyForm.features} onChange={(features) => setEditPropertyForm({ ...editPropertyForm, features })} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Property Condition</label>
                  <select value={editPropertyForm.condition} onChange={(e) => setEditPropertyForm({ ...editPropertyForm, condition: e.target.value })} className="h-10 w-full rounded-xl border border-border bg-surface-secondary px-3 text-sm">
                    <option value="">Select condition...</option>
                    {PROPERTY_CONDITIONS.map((condition) => <option key={condition} value={condition}>{condition}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Property Status</label>
                  <select value={editPropertyForm.availabilityStatus} onChange={(e) => setEditPropertyForm({ ...editPropertyForm, availabilityStatus: e.target.value as typeof AVAILABILITY_STATUSES[number] })} className="h-10 w-full rounded-xl border border-border bg-surface-secondary px-3 text-sm">
                    {AVAILABILITY_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                </div>
              </div>
              {editPropertyForm.availabilityStatus === "Under Maintenance" && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="rounded-xl border border-amber-300 bg-amber-50/70 p-3">
                  <label className="block text-xs font-semibold text-amber-800 mb-1.5 flex items-center gap-1.5">
                    <Wrench className="h-3.5 w-3.5 text-amber-600" />
                    Chosen Maintenance Reason
                  </label>
                  <select
                    value={editPropertyMaintenanceReason}
                    onChange={(e) => setEditPropertyMaintenanceReason(e.target.value)}
                    className="h-10 w-full rounded-xl border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {PROPERTY_MAINTENANCE_REASONS.map((reason) => (
                      <option key={reason} value={reason}>{reason}</option>
                    ))}
                  </select>
                </motion.div>
              )}
              <div>
                <label className="block text-sm font-medium mb-1.5">Number of Units</label>
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" variant="outline" onClick={() => changePropertyUnitCount(-1)} aria-label="Decrease units">- Decrease Unit</Button>
                  <span className="min-w-12 text-center rounded-lg bg-surface-secondary px-3 py-2 text-sm font-semibold">{units.filter((unit) => unit.propertyId === editingProperty.id).length}</span>
                  <Button type="button" variant="outline" onClick={() => changePropertyUnitCount(1)} aria-label="Increase units">+ Increase Unit</Button>
                </div>
                <p className="mt-1 text-xs text-text-secondary">Removing a unit is allowed only when it is vacant.</p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Property Image</label>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-surface-secondary cursor-pointer hover:bg-surface-tertiary transition-colors">
                    <Camera className="h-4 w-4" />
                    <span className="text-sm">Add Property Images</span>
                    <input type="file" accept="image/*" multiple className="hidden" onChange={async (e) => {
                      const files = Array.from(e.target.files || []);
                      if (!files.length) return;
                      setIsUploadingEditPropertyImage(true);
                      try {
                        const urls = await Promise.all(files.map(async (file) => {
                          const formData = new FormData();
                          formData.append("file", file);
                          formData.append("type", "property");
                          try {
                            const res = await fetch("/api/auth/upload", { method: "POST", credentials: "include", body: formData });
                            const result = await safeParseJson(res);
                            if (result.success && result.url) return result.url as string;
                            throw new Error(result.error || "Failed to upload image");
                          } catch {
                            return new Promise<string>((resolve) => {
                              const reader = new FileReader();
                              reader.onload = () => resolve(reader.result as string);
                              reader.onerror = () => resolve("");
                              reader.readAsDataURL(file);
                            });
                          }
                        }));
                        const validUrls = urls.filter(Boolean);
                        setEditPropertyForm((current) => ({ ...current, imageUrl: current.imageUrl || validUrls[0], imageUrls: Array.from(new Set([...current.imageUrls, ...validUrls])) }));
                        toast.success(`${validUrls.length} property image${validUrls.length === 1 ? "" : "s"} attached`);
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Failed to upload images");
                      } finally {
                        setIsUploadingEditPropertyImage(false);
                        e.target.value = "";
                      }
                    }} disabled={isUploadingEditPropertyImage} />
                  </label>
                  {isUploadingEditPropertyImage && <span className="text-xs text-text-secondary">Uploading...</span>}
                  {editPropertyForm.imageUrls.map((url, index) => <div key={`${url}-${index}`} className="relative"><Image src={url} alt={`Property preview ${index + 1}`} width={80} height={80} unoptimized className="h-20 w-20 rounded-lg object-cover border border-border" /><button type="button" onClick={() => void handleRemoveEditPropertyImage(url)} aria-label={`Remove property image ${index + 1}`} className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white"><X className="h-3 w-3" /></button></div>)}
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingProperty(null)}>Cancel</Button>
                <Button type="submit" disabled={isSubmitting} className="flex-1">{isSubmitting ? "Saving..." : "Save Changes"}</Button>
              </div>
            </form>
          </div>
        </div>
      )}
      {editingUnit && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setEditingUnit(null)} />
          <div className="relative w-full max-w-2xl rounded-2xl border border-border bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-foreground">Edit Unit</h3>
                <p className="text-sm text-text-secondary">Update unit details</p>
              </div>
              <button onClick={() => setEditingUnit(null)} className="h-8 w-8 rounded-lg flex items-center justify-center text-text-secondary hover:text-foreground hover:bg-surface-secondary transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUnit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Condominium / Building Name</label>
                  <Input
                    value={editUnitForm.name}
                    onChange={(e) => setEditUnitForm({ ...editUnitForm, name: e.target.value })}
                    placeholder="e.g. AEON BLEU, Avida Towers Riala"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Unit Number *</label>
                  <Input value={editUnitForm.unitNumber} onChange={(e) => setEditUnitForm({ ...editUnitForm, unitNumber: e.target.value })} required />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Complete Address / Tower Information *</label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-tertiary" />
                  <Input
                    required
                    value={editUnitForm.address}
                    onChange={(e) => setEditUnitForm({ ...editUnitForm, address: e.target.value })}
                    placeholder="e.g. Tower 2, J.P. Laurel Ave"
                    className="pl-9"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium mb-1.5">City</label>
                  <Input
                    value={editUnitForm.city}
                    onChange={(e) => setEditUnitForm({ ...editUnitForm, city: e.target.value })}
                    placeholder="e.g. Cebu City, Davao City"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Province</label>
                  <Input
                    value={editUnitForm.province}
                    onChange={(e) => setEditUnitForm({ ...editUnitForm, province: e.target.value })}
                    placeholder="e.g. Cebu, Davao del Sur"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Floor Level</label>
                  <Input type="number" value={editUnitForm.floor} onChange={(e) => setEditUnitForm({ ...editUnitForm, floor: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Monthly Rent (₱) *</label>
                  <Input type="number" min="0" value={editUnitForm.rentAmount} onChange={(e) => setEditUnitForm({ ...editUnitForm, rentAmount: e.target.value })} required />
                </div>
              </div>

              {/* Classification & Unit Condition */}
              <div className="rounded-xl border border-border bg-surface-secondary/40 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-secondary">Classification &amp; Unit Condition</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium mb-1.5 text-slate-700">Unit Type</label>
                    <div className="h-10 px-2.5 rounded-xl border border-blue-200 bg-blue-50/70 text-xs font-semibold text-blue-800 flex items-center">
                      Condominium Unit
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5 text-slate-700">Unit Condition</label>
                    <select
                      value={editUnitForm.condition}
                      onChange={(e) => setEditUnitForm({ ...editUnitForm, condition: e.target.value })}
                      className="h-10 px-2.5 rounded-xl border border-border bg-white text-xs w-full focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Select condition...</option>
                      {PROPERTY_CONDITIONS.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5 text-slate-700">Unit Status</label>
                    <select
                      value={editUnitForm.status}
                      onChange={(e) => setEditUnitForm({ ...editUnitForm, status: e.target.value as "vacant" | "occupied" | "maintenance" })}
                      className="h-10 px-2.5 rounded-xl border border-border bg-white text-xs w-full focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="vacant">Vacant</option>
                      <option value="occupied">Occupied</option>
                      <option value="maintenance">Maintenance</option>
                    </select>
                  </div>
                </div>
                {editUnitForm.status === "maintenance" && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="mt-3 pt-3 border-t border-amber-200">
                    <label className="block text-xs font-semibold text-amber-800 mb-1.5 flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-amber-600" />
                      Chosen Maintenance Reason
                    </label>
                    <select
                      value={editUnitMaintenanceReason}
                      onChange={(e) => setEditUnitMaintenanceReason(e.target.value)}
                      className="h-10 w-full rounded-xl border border-amber-300 bg-amber-50/70 px-3 text-xs font-semibold text-amber-900 outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      {UNIT_MAINTENANCE_REASONS.map((reason) => (
                        <option key={reason} value={reason}>{reason}</option>
                      ))}
                    </select>
                  </motion.div>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Unit Amenities &amp; Facilities</label>
                <UnitAmenitiesPicker
                  value={editUnitForm.amenities}
                  onChange={(amenities) => setEditUnitForm({ ...editUnitForm, amenities })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Unit Image</label>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-surface-secondary cursor-pointer hover:bg-surface-tertiary transition-colors">
                    <Camera className="h-4 w-4" />
                    <span className="text-sm">{editUnitForm.imageUrl ? "Change Image" : "Upload Image"}</span>
                    <input type="file" accept="image/*" multiple className="hidden" onChange={async (e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length === 0) return;
                      setIsUploadingEditUnitImage(true);
                      try {
                        const urls = await Promise.all(files.map(async (file) => {
                          const formData = new FormData();
                          formData.append("file", file);
                          formData.append("type", "unit");
                          try {
                            const res = await fetch("/api/auth/upload", { method: "POST", credentials: "include", body: formData });
                            const result = await safeParseJson(res);
                            if (result.success && result.url) return result.url as string;
                            throw new Error(result.error || "Failed to upload image");
                          } catch {
                            return new Promise<string>((resolve) => {
                              const reader = new FileReader();
                              reader.onload = () => resolve(reader.result as string);
                              reader.onerror = () => resolve("");
                              reader.readAsDataURL(file);
                            });
                          }
                        }));
                        const validUrls = urls.filter(Boolean);
                        setEditUnitForm((current) => ({ ...current, imageUrl: current.imageUrl || validUrls[0], imageUrls: [...current.imageUrls, ...validUrls] }));
                        toast.success(`${validUrls.length} unit image${validUrls.length === 1 ? "" : "s"} attached`);
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Failed to upload images");
                      } finally {
                        setIsUploadingEditUnitImage(false);
                        e.target.value = "";
                      }
                    }} disabled={isUploadingEditUnitImage} />
                  </label>
                  {isUploadingEditUnitImage && <span className="text-xs text-text-secondary">Uploading...</span>}
                  {editUnitForm.imageUrls.length > 0 && <div className="flex flex-wrap gap-2">{editUnitForm.imageUrls.map((url, index) => <div key={`${url}-${index}`} className="group relative"><Image src={url} alt={`Unit preview ${index + 1}`} width={80} height={80} unoptimized className="h-20 w-20 rounded-lg object-cover border border-border" /><button type="button" onClick={() => void handleRemoveEditUnitImage(url)} aria-label={`Remove unit image ${index + 1}`} className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white shadow hover:bg-red-700"><X className="h-3 w-3" /></button></div>)}</div>}
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingUnit(null)}>Cancel</Button>
                <Button type="submit" disabled={isSubmitting} className="flex-1">{isSubmitting ? "Saving..." : "Save Changes"}</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PROFILE */}
      {activeTab === "profile" && (
        <ProfilePanel />
      )}

      {/* Create Tenant Modal */}
      {showCreateTenantModal && (
        <CreateTenantModal
          isOpen={showCreateTenantModal}
          onClose={() => setShowCreateTenantModal(false)}
          properties={properties}
          units={units}
          onSubmit={async (formData) => {
            await handleCreateTenant(formData);
          }}
          submitting={createTenantSubmitting}
        />
      )}

      <TenancyHistoryModal
        isOpen={!!historyTarget}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget?.title || "Tenancy history"}
        unitId={historyTarget?.unitId}
        propertyId={historyTarget?.propertyId}
      />
    </div>
  );
}
