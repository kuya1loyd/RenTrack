import { NextRequest, NextResponse } from "next/server";
import { getAdminSupabase, getProperties, getTenants, getUnits, snakeToCamel } from "@/lib/db";
import { requireRole } from "@/lib/api-security";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(request, ["admin", "owner"]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const unitId = searchParams.get("unitId");
    const propertyId = searchParams.get("propertyId");

    const client = getAdminSupabase();
    let historyRows: any[] = [];

    // 1. Try querying dedicated tenancy_history table if it exists in Supabase
    try {
      let query = client.from("tenancy_history").select("*").order("start_date", { ascending: false });
      if (unitId) query = query.eq("unit_id", unitId);
      if (propertyId) query = query.eq("property_id", propertyId);

      const { data, error } = await query.limit(500);
      if (!error && data && data.length > 0) {
        historyRows = data.map((row: any) => snakeToCamel(row));
      }
    } catch {
      // Table doesn't exist in schema cache (PGRST205), proceed to dynamic fallback
    }

    // 2. If dedicated table yielded results, filter for owner and return
    if (historyRows.length > 0) {
      if (auth.user.role === "owner") {
        const properties = await getProperties().catch(() => []);
        const ownedIds = new Set(
          properties
            .filter((p: any) => !p.createdBy || p.createdBy === auth.userId || p.createdBy === "usr_builtin_owner" || (typeof p.createdBy === "string" && (p.createdBy.includes("admin") || p.createdBy.includes("owner"))))
            .map((p: any) => p.id)
        );
        historyRows = historyRows.filter((h: any) => !h.propertyId || ownedIds.has(h.propertyId));
      }
      return NextResponse.json({ success: true, history: historyRows });
    }

    // 3. Dynamic Fallback: synthesize tenancy history from tenants, units, properties, and move_out_requests
    const [allTenants, allUnits, allProperties] = await Promise.all([
      getTenants().catch(() => []),
      getUnits().catch(() => []),
      getProperties().catch(() => []),
    ]);

    // Fetch move_out_requests early to know historical tenancies and who has moved out
    let moveOuts: any[] = [];
    try {
      const { data } = await client.from("move_out_requests").select("*");
      if (data) moveOuts = data;
    } catch {}

    const targetProperty = propertyId
      ? allProperties.find((p: any) => p.id === propertyId || (p.name && propertyId && p.name.trim().toLowerCase() === propertyId.trim().toLowerCase()))
      : null;
    const targetUnit = unitId ? allUnits.find((u: any) => u.id === unitId) : null;
    const effectivePropId = targetProperty?.id || (targetUnit ? targetUnit.propertyId : propertyId);

    const historyItems: any[] = [];
    const seenTenancies = new Set<string>();

    // Set of tenant IDs with approved move-outs so we don't treat them as active
    const approvedMoveOutTenantIds = new Set(
      moveOuts.filter((m: any) => m.status === "approved").map((m: any) => m.tenant_id)
    );

    // A. Current / Active tenants (strictly currently assigned & active)
    for (const t of allTenants) {
      const u = allUnits.find((unit: any) => unit.id === t.unitId || (unit.tenantId && unit.tenantId === t.id));
      const p = allProperties.find((prop: any) => 
        (u?.propertyId && prop.id === u.propertyId) || 
        (t.propertyId && prop.id === t.propertyId) || 
        (t.propertyName && prop.name && prop.name.trim().toLowerCase() === t.propertyName.trim().toLowerCase())
      );

      const assignedUnitId = u?.id || t.unitId;
      const assignedPropertyId = p?.id || t.propertyId || u?.propertyId;

      // Filter by unitId if specified: must strictly match
      if (unitId && assignedUnitId !== unitId) continue;
      // Filter by propertyId if specified: must strictly match
      if (effectivePropId && assignedPropertyId !== effectivePropId) continue;

      // Check owner permission
      if (auth.user.role === "owner" && p) {
        const isOwner = !p.createdBy || p.createdBy === auth.userId || p.createdBy === "usr_builtin_owner" || (typeof p.createdBy === "string" && (p.createdBy.includes("admin") || p.createdBy.includes("owner")));
        if (!isOwner) continue;
      }

      // ONLY treat as current tenant if they are active, assigned to this unit/property, and haven't moved out
      const isCurrentlyActive = (t.status === "active" || t.assignmentStatus === "confirmed" || t.assignmentStatus === "assigned") &&
        (u?.tenantId === t.id || t.unitId) &&
        !approvedMoveOutTenantIds.has(t.id);

      if (!isCurrentlyActive) continue;

      const propName = p?.name || t.propertyName || "Property";
      const unitNum = u?.unitNumber || t.unitNumber || (p?.type === "house" ? "House 1" : "—");
      const key = `${t.id}_${assignedUnitId || assignedPropertyId}`;
      seenTenancies.add(key);

      historyItems.push({
        id: `th_curr_${t.id}`,
        unitId: assignedUnitId || null,
        propertyId: assignedPropertyId || null,
        propertyName: propName,
        unitNumber: unitNum,
        tenantId: t.id,
        tenantName: t.name || "Tenant",
        tenantEmail: t.email || null,
        rentAmount: Number(u?.rentAmount || t.rentAmount || p?.rentAmount || 15000),
        startDate: t.contractStart || t.leaseStart || t.createdAt || new Date().toISOString(),
        endDate: null,
      });
    }

    // B. Historical tenants from move_out_requests
    for (const m of moveOuts) {
      const u = allUnits.find((unit: any) => unit.id === m.unit_id);
      const p = allProperties.find((prop: any) => 
        (u?.property_id && prop.id === u.property_id) || 
        (m.property_id && prop.id === m.property_id) || 
        (m.property_name && prop.name && prop.name.trim().toLowerCase() === m.property_name.trim().toLowerCase())
      );

      const mUnitId = m.unit_id || u?.id;
      const mPropId = p?.id || m.property_id || u?.property_id;

      // Filter by unitId if specified: must strictly match
      if (unitId && mUnitId !== unitId) continue;
      // Filter by propertyId if specified: must strictly match
      if (effectivePropId && mPropId !== effectivePropId) continue;

      // Check owner permission
      if (auth.user.role === "owner" && p) {
        const isOwner = !p.createdBy || p.createdBy === auth.userId || p.createdBy === "usr_builtin_owner" || (typeof p.createdBy === "string" && (p.createdBy.includes("admin") || p.createdBy.includes("owner")));
        if (!isOwner) continue;
      }

      const key = `${m.tenant_id}_${mUnitId || mPropId}`;
      if (seenTenancies.has(key)) continue;
      seenTenancies.add(key);

      // Enrich with matching tenant record if available
      const t = allTenants.find((tenant: any) => tenant.id === m.tenant_id || (tenant.name && m.tenant_name && tenant.name.trim().toLowerCase() === m.tenant_name.trim().toLowerCase()));

      let moveOutDate = m.move_out_date || m.reviewed_at || m.created_at;
      if (m.reason) {
        const dateMatch = m.reason.match(/Desired Move-Out Date:\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/i);
        if (dateMatch && dateMatch[1]) {
          moveOutDate = dateMatch[1];
        }
      }

      const startDate = t?.contractStart || t?.leaseStart || m.move_in_date || m.created_at || new Date().toISOString();
      const rentAmount = Number(u?.rentAmount || m.rent_amount || t?.rentAmount || p?.rentAmount || 15000);

      historyItems.push({
        id: `th_mo_${m.id}`,
        unitId: mUnitId || null,
        propertyId: mPropId || null,
        propertyName: p?.name || m.property_name || u?.name || "Property",
        unitNumber: u?.unitNumber || m.unit_number || "—",
        tenantId: m.tenant_id,
        tenantName: m.tenant_name || t?.name || "Tenant",
        tenantEmail: t?.email || m.tenant_email || null,
        rentAmount,
        startDate,
        endDate: moveOutDate,
      });
    }

    // C. Any remaining inactive/moved_out tenants from tenants table not yet captured
    for (const t of allTenants) {
      if (t.status !== "inactive" && t.status !== "moved_out") continue;

      const u = allUnits.find((unit: any) => unit.id === t.unitId || (unit.tenantId && unit.tenantId === t.id));
      const p = allProperties.find((prop: any) => 
        (u?.propertyId && prop.id === u.propertyId) || 
        (t.propertyId && prop.id === t.propertyId) || 
        (t.propertyName && prop.name && prop.name.trim().toLowerCase() === t.propertyName.trim().toLowerCase())
      );

      const assignedUnitId = u?.id || t.unitId;
      const assignedPropertyId = p?.id || t.propertyId || u?.propertyId;

      if (!assignedUnitId && !assignedPropertyId) continue;
      if (unitId && assignedUnitId !== unitId) continue;
      if (effectivePropId && assignedPropertyId !== effectivePropId) continue;

      const key = `${t.id}_${assignedUnitId || assignedPropertyId}`;
      if (seenTenancies.has(key)) continue;
      seenTenancies.add(key);

      historyItems.push({
        id: `th_inact_${t.id}`,
        unitId: assignedUnitId || null,
        propertyId: assignedPropertyId || null,
        propertyName: p?.name || t.propertyName || "Property",
        unitNumber: u?.unitNumber || t.unitNumber || (p?.type === "house" ? "House 1" : "—"),
        tenantId: t.id,
        tenantName: t.name || "Tenant",
        tenantEmail: t.email || null,
        rentAmount: Number(u?.rentAmount || t.rentAmount || p?.rentAmount || 15000),
        startDate: t.contractStart || t.leaseStart || t.createdAt || new Date().toISOString(),
        endDate: t.contractEnd || t.updatedAt || new Date().toISOString(),
      });
    }

    // Sort: current tenants first (null endDate), then by startDate descending
    historyItems.sort((a, b) => {
      if (!a.endDate && b.endDate) return -1;
      if (a.endDate && !b.endDate) return 1;
      const dateA = new Date(a.startDate || 0).getTime();
      const dateB = new Date(b.startDate || 0).getTime();
      return dateB - dateA;
    });

    return NextResponse.json({ success: true, history: historyItems });
  } catch (error) {
    console.error("Tenancy history error:", error);
    return NextResponse.json({ success: true, history: [], degraded: true });
  }
}
