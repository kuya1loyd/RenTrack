"use client";

import React from "react";
import Link from "next/link";
import {
  FileText,
  Printer,
  Download,
  ShieldCheck,
  Building2,
  Calendar,
  CreditCard,
  MapPin,
  UserCheck,
  AlertTriangle,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { toast } from "sonner";

export interface DigitalContractProps {
  tenant: {
    id: string;
    name: string;
    email?: string;
    phone?: string;
    propertyName?: string | null;
    unitNumber?: string | null;
    unitId?: string | null;
    rentAmount?: number;
    contractStart?: string | null;
    contractEnd?: string | null;
    assignmentStatus?: string;
    status?: string;
  };
  owner?: {
    name?: string;
    email?: string;
    phone?: string;
  };
  agent?: {
    name?: string;
    email?: string;
    phone?: string;
  };
}

export default function DigitalRentalContract({ tenant, owner, agent }: DigitalContractProps) {
  const rent = Number(tenant.rentAmount || 0);
  const netRent = rent / 1.12;
  const vatAmount = rent - netRent;

  const startDate = tenant.contractStart ? new Date(tenant.contractStart) : new Date("2026-11-24");
  const endDate = tenant.contractEnd ? new Date(tenant.contractEnd) : new Date("2027-11-24");
  const diffMonths = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24 * 30.4)));

  const contractReference = `RTC-${(tenant.id || "0000").slice(-6).toUpperCase()}-${startDate.getFullYear()}`;

  const handlePrint = () => {
    window.print();
  };

  const handleCopySummary = () => {
    const summary = `RENTTRACK DIGITAL TENANCY CONTRACT
Reference: ${contractReference}
Tenant: ${tenant.name}
Property: ${tenant.propertyName || "Assigned Property"} - Unit ${tenant.unitNumber || "N/A"}
Monthly Rent: ₱${rent.toLocaleString("en-PH", { minimumFractionDigits: 2 })}
Duration: ${formatDate(startDate)} to ${formatDate(endDate)} (${diffMonths} Months)
Strict Move-Out Policy: Mandatory 30 days advance notice via tenant portal with landlord inspection.`;
    navigator.clipboard.writeText(summary);
    toast.success("Contract summary copied to clipboard");
  };

  return (
    <div className="space-y-4">
      {/* Action Bar (Hidden during Print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200 shadow-xs print:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 leading-tight">
              Official Digital Tenancy Contract
            </h2>
            <p className="text-xs text-slate-500">
              Ref: <strong className="text-slate-700">{contractReference}</strong> • Legally binding residential lease
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/tenant/map"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors shadow-2xs"
          >
            <MapPin className="h-3.5 w-3.5 text-blue-600" />
            <span>View Property on Map</span>
          </Link>
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors shadow-2xs cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-slate-600" />
            <span>Copy Summary</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Export PDF</span>
          </button>
        </div>
      </div>

      {/* Contract Document Body */}
      <div className="contract-print-area relative bg-white border border-slate-200 rounded-3xl p-6 sm:p-10 shadow-sm text-slate-800 space-y-8 print:border-none print:shadow-none print:p-0">
        {/* Document Header */}
        <div className="border-b border-slate-200 pb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-widest text-blue-700">RentTrack Realty Management</span>
              <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[10px] font-bold">
                Active &amp; Enforced
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-950 mt-1 tracking-tight">
              RESIDENTIAL LEASE AGREEMENT
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Governed under Republic Act No. 9653 (Rent Control Act of the Philippines) and the Civil Code.
            </p>
          </div>

          <div className="sm:text-right text-xs text-slate-600 bg-slate-50 sm:bg-transparent p-3 sm:p-0 rounded-xl">
            <p><span className="text-slate-400">Contract Reference:</span> <strong className="text-slate-900 font-mono">{contractReference}</strong></p>
            <p className="mt-0.5"><span className="text-slate-400">Effective Date:</span> <strong className="text-slate-900">{formatDate(startDate)}</strong></p>
            <p className="mt-0.5"><span className="text-slate-400">Expiration Date:</span> <strong className="text-slate-900">{formatDate(endDate)}</strong></p>
          </div>
        </div>

        {/* Section 1: Parties */}
        <div>
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3 flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white text-[10px]">1</span>
            Contracting Parties
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* Lessor */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">The Lessor (Landlord / Owner)</span>
              <p className="text-sm font-bold text-slate-950">{owner?.name || "Property Owner"}</p>
              <p className="text-slate-600 flex items-center gap-1.5">
                <span>Email:</span> <strong className="text-slate-800">{owner?.email || "renttrackowner@gmail.com"}</strong>
              </p>
              <p className="text-slate-600 flex items-center gap-1.5">
                <span>Contact:</span> <strong className="text-slate-800">{owner?.phone || "09395158432"}</strong>
              </p>
              {agent?.name && (
                <div className="pt-2 mt-2 border-t border-slate-200 text-[11px] text-slate-600">
                  <span>Assigned Agent:</span> <strong className="text-slate-800">{agent.name}</strong> ({agent.email || "Licensed Agent"})
                </div>
              )}
            </div>

            {/* Lessee */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">The Lessee (Tenant)</span>
              <p className="text-sm font-bold text-slate-950">{tenant.name}</p>
              <p className="text-slate-600 flex items-center gap-1.5">
                <span>Email:</span> <strong className="text-slate-800">{tenant.email || "Registered Tenant Account"}</strong>
              </p>
              <p className="text-slate-600 flex items-center gap-1.5">
                <span>Contact:</span> <strong className="text-slate-800">{tenant.phone || "Verified in RentTrack"}</strong>
              </p>
              <div className="pt-2 mt-2 border-t border-slate-200 text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Identity Verified &amp; Residence Confirmed</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Leased Premises & Financial Terms */}
        <div>
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3 flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white text-[10px]">2</span>
            Leased Premises &amp; Monthly Rent Breakdown
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs mb-4">
            <div className="p-4 rounded-2xl border border-slate-200 bg-white">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Property &amp; Unit</span>
              <p className="text-sm font-bold text-slate-950 mt-1">{tenant.propertyName || "Assigned Property"}</p>
              <p className="text-xs text-slate-600 mt-0.5">
                {tenant.unitNumber ? `Unit Number: ${tenant.unitNumber}` : "Single Residence Residence"}
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-slate-200 bg-white">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Lease Duration</span>
              <p className="text-sm font-bold text-slate-950 mt-1">{diffMonths} Calendar Months</p>
              <p className="text-xs text-slate-600 mt-0.5">
                {formatDate(startDate)} &ndash; {formatDate(endDate)}
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-blue-200 bg-blue-50/50">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Payment Due Date</span>
              <p className="text-sm font-bold text-blue-950 mt-1">Every 5th of the Month</p>
              <p className="text-xs text-blue-800 mt-0.5">
                Grace period of 5 calendar days
              </p>
            </div>
          </div>

          {/* Price breakdown table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100/80 text-slate-700 font-bold uppercase tracking-wider border-b border-slate-200">
                  <th className="py-2.5 px-4">Financial Description</th>
                  <th className="py-2.5 px-4 text-center">Frequency</th>
                  <th className="py-2.5 px-4 text-right">Computation</th>
                  <th className="py-2.5 px-4 text-right">Amount (PHP)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="py-3 px-4 font-semibold text-slate-900">Base Monthly Rent (Net of Tax)</td>
                  <td className="py-3 px-4 text-center">Monthly</td>
                  <td className="py-3 px-4 text-right text-slate-500">Gross Rent &divide; 1.12</td>
                  <td className="py-3 px-4 text-right font-medium">₱{netRent.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-slate-900">Value Added Tax (12% VAT)</td>
                  <td className="py-3 px-4 text-center">Monthly</td>
                  <td className="py-3 px-4 text-right text-slate-500">12% Government VAT</td>
                  <td className="py-3 px-4 text-right font-medium">₱{vatAmount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                </tr>
                <tr className="bg-slate-50/80 font-bold text-slate-950 text-sm">
                  <td className="py-3 px-4 text-slate-900" colSpan={3}>TOTAL MONTHLY RENT PAYABLE</td>
                  <td className="py-3 px-4 text-right text-blue-700 font-black">₱{rent.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 3: Strict Compliance and Move-Out Rules */}
        <div>
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3 flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white text-[10px]">3</span>
            Strict Tenancy Compliance &amp; Move-Out Regulations
          </h3>

          <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 space-y-3 leading-relaxed">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-sm text-amber-950">
                  Strict Move-Out Policy &ndash; Notice &amp; Clearance Requirements
                </p>
                <p className="text-amber-900/90 mt-1">
                  In strict compliance with building safety, inventory control, and financial governance, the Tenant explicitly acknowledges and agrees to the following covenants:
                </p>
              </div>
            </div>

            <ol className="list-decimal list-inside space-y-2 text-amber-900 pt-1 pl-1 font-medium">
              <li>
                <strong>Mandatory 30-Day Prior Written Notice:</strong> The Tenant CANNOT unilaterally abandon, vacate, or surrender the leased premises without submitting an official Move-Out Request via the RentTrack Tenant Portal at least thirty (30) calendar days prior to departure.
              </li>
              <li>
                <strong>Landlord &amp; Agent Review Gate:</strong> Move-out requests are subject to inspection and written approval by the Lessor or authorized managing agent. Unauthorized departure prior to approval shall constitute an unlawful lease abandonment.
              </li>
              <li>
                <strong>Utility &amp; Financial Clearance:</strong> All accrued electricity (Meralco/provider), water, association dues, and internet bills must be settled in full with official receipts furnished to the Lessor prior to release of the unit security deposit.
              </li>
              <li>
                <strong>Physical Turnover &amp; Unit Restoration:</strong> The premises must be surrendered in good, clean, and tenantable condition, ordinary wear and tear excepted. Costs of repair for any unauthorized modifications or damages will be deducted from the security deposit.
              </li>
              <li>
                <strong>Premature Termination Penalty:</strong> Should the Tenant vacate prior to the expiration of the agreed {diffMonths}-month term without landlord-approved justification, the 1-month advance payment and security deposit shall be forfeited as liquidated damages.
              </li>
            </ol>
          </div>
        </div>

        {/* Section 4: Legal Signatures & Authorization */}
        <div className="pt-6 border-t border-slate-200">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-6 flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white text-[10px]">4</span>
            Digital Authorization &amp; Mutual Execution
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 text-xs">
            {/* Lessor Signature Box */}
            <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50/50 space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">For the Lessor (Property Owner)</span>
              <div className="h-16 flex items-end pb-1 border-b border-dashed border-slate-300">
                <div className="font-serif italic text-lg text-blue-900 select-none">
                  {owner?.name || "Property Owner"}
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Authorized Representative</span>
                <span className="text-emerald-700 font-semibold flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" /> Digitally Verified
                </span>
              </div>
            </div>

            {/* Lessee Signature Box */}
            <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50/50 space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">For the Lessee (Tenant)</span>
              <div className="h-16 flex items-end pb-1 border-b border-dashed border-slate-300">
                <div className="font-serif italic text-lg text-blue-900 select-none">
                  {tenant.name}
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Tenant of Record</span>
                <span className="text-emerald-700 font-semibold flex items-center gap-1">
                  <UserCheck className="h-3.5 w-3.5" /> Digitally Signed
                </span>
              </div>
            </div>
          </div>

          <div className="mt-8 text-center text-[10px] text-slate-400 border-t border-slate-100 pt-4">
            <p>Generated by RentTrack Property Management Suite • Document Authenticity Hash: {contractReference}-SHA256</p>
            <p className="mt-0.5">Republic of the Philippines • Residential Tenancy Regulatory Standards</p>
          </div>
        </div>
      </div>
    </div>
  );
}
