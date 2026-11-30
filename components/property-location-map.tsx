"use client";

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { divIcon, type LatLngBoundsExpression, type LocationEvent, type ErrorEvent } from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, Polyline, useMap, useMapEvents } from "react-leaflet";
import {
  Building2,
  MapPin,
  Search,
  ChevronDown,
  RotateCcw,
  Navigation,
  Compass,
  Route,
  Car,
  Footprints,
  ExternalLink,
  X,
  LocateFixed,
  ArrowRight,
  Loader2,
  ListOrdered,
  Crosshair,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { safeParseJson } from "@/lib/data";

import "leaflet/dist/leaflet.css";

type MappedProperty = {
  id: string;
  name: string;
  type: string;
  address: string;
  latitude: number;
  longitude: number;
  totalUnits: number;
  occupiedUnits: number;
  availableUnits: number;
  occupancy: number;
  outstandingReceivables?: number;
  status: string;
};

type RouteStep = {
  instruction: string;
  distance: string;
};

type RouteDetails = {
  points: [number, number][];
  distance: string;
  duration: string;
  steps: RouteStep[];
};

const markerIcon = divIcon({
  className: "property-map-marker-shell",
  html: '<span class="property-map-marker"><span></span></span>',
  iconSize: [30, 38],
  iconAnchor: [15, 36],
  popupAnchor: [0, -34],
});

const userLocationIcon = divIcon({
  className: "user-location-marker-shell",
  html: `
    <div class="user-location-marker-container">
      <span class="user-location-marker"><span></span></span>
      <span class="user-location-label">📍 You Are Here</span>
    </div>
  `,
  iconSize: [96, 50],
  iconAnchor: [48, 22],
  popupAnchor: [0, -24],
});

const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  maximumFractionDigits: 0,
});

function rolePropertyHref(role: string, propertyId: string) {
  const encodedId = encodeURIComponent(propertyId);
  if (role === "admin") return `/dashboard/admin?tab=properties&property=${encodedId}#properties`;
  if (role === "owner") return `/dashboard/owner?tab=properties&property=${encodedId}#properties`;
  if (role === "agent") return `/dashboard/agent?tab=properties&property=${encodedId}#properties`;
  if (role === "tenant") return "/dashboard/tenant/properties-page";
  return "#properties";
}

function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function FitMapToProperties({ properties }: { properties: MappedProperty[] }) {
  const map = useMap();

  useEffect(() => {
    if (!map || properties.length === 0) return;
    try {
      if (properties.length === 1) {
        map.setView([properties[0].latitude, properties[0].longitude], 14);
      } else {
        const bounds: LatLngBoundsExpression = properties.map((property) => [property.latitude, property.longitude]);
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
      }
    } catch (err) {
      console.warn("fitBounds properties error", err);
    }
  }, [map, properties]);

  return null;
}

function FitMapToRoute({
  routePoints,
  origin,
  destination,
}: {
  routePoints: [number, number][];
  origin: [number, number] | null;
  destination: [number, number] | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !destination) return;
    try {
      // Close any open popup so it doesn't duplicate over the directions guide
      map.closePopup();

      if (origin && routePoints.length > 0) {
        const allCoords: [number, number][] = [origin, destination, ...routePoints];
        const bounds: LatLngBoundsExpression = allCoords.map(([lat, lng]) => [lat, lng]);
        map.fitBounds(bounds, { padding: [60, 60], maxZoom: 15 });
      } else if (origin) {
        const bounds: LatLngBoundsExpression = [origin, destination];
        map.fitBounds(bounds, { padding: [60, 60], maxZoom: 15 });
      } else {
        map.setView(destination, 15);
      }
    } catch (err) {
      console.warn("fitBounds error", err);
    }
  }, [map, routePoints, origin, destination]);

  return null;
}

// Leaflet Location & Click Handlers
function LocationDetector({
  onLocationFound,
  shouldLocate,
  setShouldLocate,
  onLocationSelect,
  isPickingLocation,
}: {
  onLocationFound: (coords: [number, number], accuracy: number) => void;
  shouldLocate: boolean;
  setShouldLocate: (val: boolean) => void;
  onLocationSelect: (coords: [number, number]) => void;
  isPickingLocation: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const handleFound = (e: LocationEvent) => {
      onLocationFound([e.latlng.lat, e.latlng.lng], e.accuracy);
      map.setView(e.latlng, Math.max(map.getZoom(), 14));
      setShouldLocate(false);
    };

    const handleError = (e: ErrorEvent) => {
      console.warn("Leaflet locate error:", e.message);
      setShouldLocate(false);
    };

    map.on("locationfound", handleFound);
    map.on("locationerror", handleError);

    return () => {
      map.off("locationfound", handleFound);
      map.off("locationerror", handleError);
    };
  }, [map, onLocationFound, setShouldLocate]);

  useEffect(() => {
    if (shouldLocate && map) {
      map.locate({ setView: false, enableHighAccuracy: true });
    }
  }, [map, shouldLocate]);

  useMapEvents({
    click(e) {
      if (isPickingLocation) {
        onLocationSelect([e.latlng.lat, e.latlng.lng]);
      }
    },
  });

  return null;
}

export default function PropertyLocationMap({ hideHeader = false }: { hideHeader?: boolean }) {
  const { user } = useAuth();
  const [properties, setProperties] = useState<MappedProperty[]>([]);
  const [unmappedCount, setUnmappedCount] = useState(0);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [occupancyFilter, setOccupancyFilter] = useState("all");
  const [selectedPropertyId, setSelectedPropertyId] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Live Location Detection state ("Where I am now")
  const [userCoords, setUserCoords] = useState<[number, number] | null>(null);
  const [userAccuracy, setUserAccuracy] = useState<number | null>(null);
  const [userLocationAddress, setUserLocationAddress] = useState<string>("");
  const [isLocating, setIsLocating] = useState(false);
  const [shouldLocate, setShouldLocate] = useState(false);
  const [isPickingLocation, setIsPickingLocation] = useState(false);
  const [gpsBlocked, setGpsBlocked] = useState(false);

  // Route & Navigation state
  const [routeTarget, setRouteTarget] = useState<MappedProperty | null>(null);
  const [travelMode, setTravelMode] = useState<"driving" | "walking">("driving");
  const [routeDetails, setRouteDetails] = useState<RouteDetails | null>(null);
  const [isRoutingLoading, setIsRoutingLoading] = useState(false);
  const [showTurnByTurn, setShowTurnByTurn] = useState(false);

  // Exact location search by street/neighborhood
  const [locationSearchQuery, setLocationSearchQuery] = useState("");
  const [locationSuggestions, setLocationSuggestions] = useState<Array<{ name: string; lat: number; lng: number }>>([]);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  const [showLocationSearch, setShowLocationSearch] = useState(false);

  const searchLocationPlaces = async (query: string) => {
    if (!query.trim() || query.length < 2) return;
    setIsSearchingLocation(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=ph&limit=5`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const data = await res.json();
        const results = data.map((item: any) => ({
          name: item.display_name,
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
        }));
        setLocationSuggestions(results);
      }
    } catch (e) {
      console.warn("Location search error", e);
    } finally {
      setIsSearchingLocation(false);
    }
  };

  const handleSelectSuggestedLocation = (item: { name: string; lat: number; lng: number }) => {
    setUserCoords([item.lat, item.lng]);
    setUserAccuracy(15);
    setUserLocationAddress(item.name.split(",").slice(0, 3).join(","));
    setShowLocationSearch(false);
    setLocationSuggestions([]);
    setLocationSearchQuery("");
  };

  // Reverse geocode to get real street / area name
  const fetchAddressName = useCallback(async (lat: number, lng: number) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (res.ok) {
        const data = await res.json();
        const road = data.address?.road || data.address?.pedestrian || "";
        const city = data.address?.city || data.address?.town || data.address?.municipality || data.address?.suburb || "";
        const name = [road, city].filter(Boolean).join(", ");
        if (name) {
          setUserLocationAddress(name);
          return;
        }
        if (data.display_name) {
          const parts = data.display_name.split(",");
          setUserLocationAddress(parts.slice(0, 3).join(","));
          return;
        }
      }
    } catch {
      // Ignore geocode error
    }
    setUserLocationAddress(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
  }, []);

  // Primary detector function triggered by user click or mount
  const triggerLocationDetection = useCallback(async () => {
    setIsLocating(true);
    setGpsBlocked(false);
    setShouldLocate(true);

    if (typeof window === "undefined" || !navigator.geolocation) {
      setIsLocating(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserCoords(coords);
        setUserAccuracy(pos.coords.accuracy);
        setIsLocating(false);
        setGpsBlocked(false);
        fetchAddressName(coords[0], coords[1]);
      },
      (err) => {
        setIsLocating(false);
        if (err.code === 1) {
          // PERMISSION_DENIED
          setGpsBlocked(true);
        }
        // Fallback to IP Geolocation if browser permission denied
        fetch("https://ipwho.is/", { signal: AbortSignal.timeout(4000) })
          .then((r) => r.json())
          .then((data) => {
            if (data.success && typeof data.latitude === "number" && typeof data.longitude === "number") {
              const ipCoords: [number, number] = [data.latitude, data.longitude];
              setUserCoords((prev) => prev || ipCoords);
              setUserAccuracy(5000);
              setUserLocationAddress(data.city ? `Near ${data.city} (Network Estimated)` : "");
            }
          })
          .catch(() => {});
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }, [fetchAddressName]);

  // Run initial detection when component mounts
  useEffect(() => {
    triggerLocationDetection();
  }, [triggerLocationDetection]);

  // Load properties from DB
  useEffect(() => {
    let mounted = true;
    fetch("/api/data/property-map", { cache: "no-store", credentials: "include" })
      .then(async (response) => {
        const data = await safeParseJson(response);
        if (!response.ok || !data.success) throw new Error(data.error || "Unable to load properties");
        if (!mounted) return;
        setProperties(Array.isArray(data.properties) ? data.properties : []);
        setUnmappedCount(Number(data.unmappedCount || 0));
      })
      .catch((loadError) => {
        if (mounted) setError(loadError instanceof Error ? loadError.message : "Unable to load properties");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const propertyTypes = useMemo(() => {
    return Array.from(new Set(properties.map((p) => p.type).filter(Boolean)));
  }, [properties]);

  const filteredProperties = useMemo(() => {
    const term = search.trim().toLowerCase();
    return properties.filter((property) => {
      if (typeFilter !== "all" && property.type.toLowerCase() !== typeFilter.toLowerCase()) return false;
      if (occupancyFilter === "available" && property.availableUnits <= 0) return false;
      if (occupancyFilter === "occupied" && property.availableUnits > 0) return false;
      if (selectedPropertyId !== "all" && property.id !== selectedPropertyId) return false;
      if (!term) return true;
      return `${property.name} ${property.address} ${property.type}`.toLowerCase().includes(term);
    });
  }, [properties, search, typeFilter, occupancyFilter, selectedPropertyId]);

  // Calculate route from "Where I am now" to target property
  const calculateRoute = useCallback(
    async (start: [number, number], dest: [number, number], mode: "driving" | "walking") => {
      setIsRoutingLoading(true);
      const profile = mode === "walking" ? "foot" : "driving";
      const url = `https://router.project-osrm.org/route/v1/${profile}/${start[1]},${start[0]};${dest[1]},${dest[0]}?overview=full&geometries=geojson&steps=true`;

      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
        if (!response.ok) throw new Error("Routing service returned non-200");
        const json = await response.json();
        if (json.code !== "Ok" || !json.routes?.[0]) throw new Error("No route found");

        const route = json.routes[0];
        const points: [number, number][] = route.geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]);
        const distMeters = route.distance;
        const durSeconds = route.duration;

        const formattedDistance =
          distMeters < 1000 ? `${Math.round(distMeters)} m` : `${(distMeters / 1000).toFixed(1)} km`;

        const mins = Math.round(durSeconds / 60);
        const formattedDuration =
          mins < 60
            ? `${Math.max(1, mins)} min${mins === 1 ? "" : "s"}`
            : `${Math.floor(mins / 60)} hr ${mins % 60} min`;

        const steps: RouteStep[] = [];
        if (route.legs?.[0]?.steps) {
          for (const step of route.legs[0].steps) {
            if (!step.maneuver) continue;
            let instruction = step.name ? `Follow ${step.name}` : "Continue along the road";
            const type = step.maneuver.type;
            const modifier = step.maneuver.modifier;

            if (type === "depart") {
              instruction = step.name ? `Head out on ${step.name}` : "Start from your location";
            } else if (type === "arrive") {
              instruction = "Arrive at destination property";
            } else if (modifier) {
              const modText = modifier.replace(/_/g, " ");
              instruction = step.name ? `Turn ${modText} onto ${step.name}` : `Turn ${modText}`;
            }

            const stepDist =
              step.distance < 1000
                ? `${Math.round(step.distance)} m`
                : `${(step.distance / 1000).toFixed(1)} km`;

            steps.push({ instruction, distance: stepDist });
          }
        }

        setRouteDetails({
          points,
          distance: formattedDistance,
          duration: formattedDuration,
          steps: steps.length > 0 ? steps : [{ instruction: "Follow the highlighted path on the map", distance: formattedDistance }],
        });
      } catch (err) {
        // Fallback straight-line calculation
        const directDistKm = haversineDistanceKm(start[0], start[1], dest[0], dest[1]);
        const speed = mode === "walking" ? 4.5 : 35;
        const estMins = Math.round((directDistKm / speed) * 60);

        setRouteDetails({
          points: [start, dest],
          distance: `${directDistKm.toFixed(1)} km (direct)`,
          duration:
            estMins < 60 ? `~${Math.max(1, estMins)} mins` : `~${Math.floor(estMins / 60)} hr ${estMins % 60} mins`,
          steps: [
            { instruction: `Head toward destination (${directDistKm.toFixed(1)} km)`, distance: `${directDistKm.toFixed(1)} km` },
            { instruction: "Arrive at destination property", distance: "0 m" },
          ],
        });
      } finally {
        setIsRoutingLoading(false);
      }
    },
    []
  );

  // Triggered when user clicks "Get Directions / Guide" on any property
  const handleStartDirections = async (property: MappedProperty) => {
    setRouteTarget(property);
    setShowTurnByTurn(false);
    setIsPickingLocation(false);

    let start = userCoords;
    if (!start) {
      triggerLocationDetection();
      return;
    }

    calculateRoute(start, [property.latitude, property.longitude], travelMode);
  };

  // Recalculate route when travel mode or user position changes
  useEffect(() => {
    if (routeTarget && userCoords) {
      calculateRoute(userCoords, [routeTarget.latitude, routeTarget.longitude], travelMode);
    }
  }, [routeTarget, userCoords, travelMode, calculateRoute]);

  const handleClearRoute = () => {
    setRouteTarget(null);
    setRouteDetails(null);
    setShowTurnByTurn(false);
    setIsPickingLocation(false);
  };

  const handleManualLocationPick = (coords: [number, number]) => {
    setUserCoords(coords);
    setUserAccuracy(20);
    setIsPickingLocation(false);
    fetchAddressName(coords[0], coords[1]);
  };

  const handleLeafletLocationFound = (coords: [number, number], accuracy: number) => {
    setUserCoords(coords);
    setUserAccuracy(accuracy);
    setIsLocating(false);
    setGpsBlocked(false);
    fetchAddressName(coords[0], coords[1]);
  };

  const center: [number, number] = userCoords
    ? userCoords
    : filteredProperties[0]
    ? [filteredProperties[0].latitude, filteredProperties[0].longitude]
    : [8.9475, 125.5406];

  const hasActiveFilters = search || typeFilter !== "all" || occupancyFilter !== "all" || selectedPropertyId !== "all";

  // Google Maps & Waze URLs (omitting origin forces device to use native live GPS)
  const googleMapsUrl = routeTarget
    ? userCoords
      ? `https://www.google.com/maps/dir/?api=1&origin=${userCoords[0]},${userCoords[1]}&destination=${routeTarget.latitude},${routeTarget.longitude}`
      : `https://www.google.com/maps/dir/?api=1&destination=${routeTarget.latitude},${routeTarget.longitude}`
    : "#";

  const wazeUrl = routeTarget
    ? `https://waze.com/ul?ll=${routeTarget.latitude},${routeTarget.longitude}&navigate=yes`
    : "#";

  return (
    <section className="space-y-4 isolate z-0">
      {!hideHeader && (
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">Property location mapping</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-950">Property Map & Directions</h1>
            <p className="mt-1 text-sm text-slate-600">
              Live location detection and turn-by-turn directions to your rental properties.
            </p>
          </div>
        </header>
      )}

      {/* Modern Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        {/* Search Input */}
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search properties or addresses..."
            aria-label="Search properties or addresses"
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-3 text-xs text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
          />
        </div>

        {/* Property Type Dropdown */}
        <div className="flex items-center gap-1.5">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by property type"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="all">All Types</option>
            {propertyTypes.map((type) => (
              <option key={type} value={type} className="capitalize">
                {type}
              </option>
            ))}
          </select>
        </div>

        {/* Occupancy Status Dropdown */}
        <div className="flex items-center gap-1.5">
          <select
            value={occupancyFilter}
            onChange={(e) => setOccupancyFilter(e.target.value)}
            aria-label="Filter by occupancy"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="all">All Occupancy</option>
            <option value="available">Has Vacant Units</option>
            <option value="occupied">Fully Occupied</option>
          </select>
        </div>

        {/* Quick Focus Dropdown */}
        <div className="flex items-center gap-1.5">
          <select
            value={selectedPropertyId}
            onChange={(e) => setSelectedPropertyId(e.target.value)}
            aria-label="Jump to property on map"
            className="h-9 max-w-[190px] truncate rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="all">Jump to property...</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* "Detect Where I Am Now" Main Action Button */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={triggerLocationDetection}
            disabled={isLocating}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600 bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-70 transition cursor-pointer"
          >
            {isLocating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5" />
            )}
            Detect Where I Am Now
          </button>
        </div>

        {/* Reset Button */}
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setTypeFilter("all");
              setOccupancyFilter("all");
              setSelectedPropertyId("all");
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        )}
      </div>

      {/* Location Status Bar */}
      {userCoords && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2 text-xs text-emerald-950 shadow-xs">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-600"></span>
            </span>
            <span className="font-semibold text-emerald-900">Your current location:</span>
            <span className="text-emerald-800 font-medium">
              {userLocationAddress || `${userCoords[0].toFixed(5)}, ${userCoords[1].toFixed(5)}`}
            </span>
            {userAccuracy && (
              <span className="text-[11px] text-emerald-700">
                (Accuracy: ±{Math.round(userAccuracy)}m)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLocationSearch(!showLocationSearch)}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer flex items-center gap-1"
            >
              <Search className="h-3 w-3" />
              Type Street / Area
            </button>
            <span className="text-emerald-300">•</span>
            <button
              type="button"
              onClick={triggerLocationDetection}
              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              Re-detect GPS
            </button>
            <span className="text-emerald-300">•</span>
            <button
              type="button"
              onClick={() => setIsPickingLocation(true)}
              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              Pin on Map
            </button>
          </div>
        </div>
      )}

      {/* Street / Neighborhood Search Box */}
      {showLocationSearch && (
        <div className="rounded-xl border border-blue-200 bg-white p-3 shadow-md space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-blue-600" />
              Search your street, neighborhood, or landmark to set your exact location:
            </span>
            <button
              type="button"
              onClick={() => setShowLocationSearch(false)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={locationSearchQuery}
              onChange={(e) => {
                setLocationSearchQuery(e.target.value);
                if (e.target.value.length >= 3) searchLocationPlaces(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") searchLocationPlaces(locationSearchQuery);
              }}
              placeholder="e.g. Abreeza Mall Davao, Lanang, Matina, Bancasi, Montilla Blvd..."
              className="h-8 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs outline-none focus:border-blue-500 focus:bg-white"
            />
            <button
              type="button"
              onClick={() => searchLocationPlaces(locationSearchQuery)}
              className="h-8 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              Search
            </button>
          </div>
          {isSearchingLocation && (
            <p className="text-xs text-slate-500 flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin text-blue-600" /> Searching places in Philippines...
            </p>
          )}
          {locationSuggestions.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/70 text-xs max-h-48 overflow-y-auto">
              {locationSuggestions.map((item, idx) => (
                <li
                  key={idx}
                  onClick={() => handleSelectSuggestedLocation(item)}
                  className="flex items-center gap-2 p-2 hover:bg-blue-50 cursor-pointer text-slate-700 hover:text-blue-700 transition"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                  <span className="line-clamp-1">{item.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {isPickingLocation && (
        <div className="flex items-center justify-between rounded-xl border border-blue-300 bg-blue-100/90 px-4 py-2.5 text-xs text-blue-950 shadow-sm animate-pulse">
          <span className="flex items-center gap-2 font-bold">
            <Crosshair className="h-4 w-4 text-blue-700" />
            Click anywhere on the map to pinpoint your exact current location
          </span>
          <button
            type="button"
            onClick={() => setIsPickingLocation(false)}
            className="font-bold text-blue-800 hover:underline cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {unmappedCount > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
          {unmappedCount} {unmappedCount === 1 ? "property has" : "properties have"} no saved coordinates and {unmappedCount === 1 ? "is" : "are"} not shown on the map yet.
        </p>
      )}

      {error ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-8 text-center text-sm text-red-800">
          {error}
        </div>
      ) : loading ? (
        <div role="status" className="flex h-105 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-500">
          Loading property locations…
        </div>
      ) : filteredProperties.length === 0 ? (
        <div className="flex min-h-72 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-6 text-center">
          <Building2 className="h-8 w-8 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            {properties.length ? "No properties match your search" : "No mapped properties yet"}
          </h2>
          <p className="mt-1 max-w-md text-sm leading-6 text-slate-600">
            {properties.length ? "Try a different property name or address." : "Properties appear here after latitude and longitude are saved."}
          </p>
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm isolate z-0">
          <div className="h-[min(72vh,720px)] min-h-110 w-full relative isolate z-0">
            <MapContainer center={[8.9475, 125.5406]} zoom={7} scrollWheelZoom className="h-full w-full">
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://tile.openstreetmap.de/{z}/{x}/{y}.png"
              />

              {/* Native Leaflet Location Detector & Click Listener */}
              <LocationDetector
                shouldLocate={shouldLocate}
                setShouldLocate={setShouldLocate}
                onLocationFound={handleLeafletLocationFound}
                isPickingLocation={isPickingLocation}
                onLocationSelect={handleManualLocationPick}
              />

              {/* Viewport Bounds Fitting */}
              {routeTarget && userCoords ? (
                <FitMapToRoute
                  routePoints={routeDetails?.points || []}
                  origin={userCoords}
                  destination={[routeTarget.latitude, routeTarget.longitude]}
                />
              ) : (
                <FitMapToProperties properties={filteredProperties} />
              )}

              {/* Polyline Route from "Where I am now" to Destination */}
              {routeTarget && routeDetails?.points && routeDetails.points.length > 1 && (
                <>
                  <Polyline
                    positions={routeDetails.points}
                    pathOptions={{ color: "#93c5fd", weight: 10, opacity: 0.5 }}
                  />
                  <Polyline
                    positions={routeDetails.points}
                    pathOptions={{ color: "#2563eb", weight: 5, opacity: 0.9, lineCap: "round", lineJoin: "round" }}
                  />
                </>
              )}

              {/* "WHERE AM I NOW" User Location Marker */}
              {userCoords && (
                <Marker
                  position={userCoords}
                  icon={userLocationIcon}
                  draggable={true}
                  eventHandlers={{
                    dragend(e) {
                      const marker = e.target;
                      const pos = marker.getLatLng();
                      setUserCoords([pos.lat, pos.lng]);
                      fetchAddressName(pos.lat, pos.lng);
                    },
                  }}
                  title="Where You Are Right Now (Drag to adjust)"
                />
              )}

              {/* Property Markers */}
              {filteredProperties.map((property) => (
                <Marker key={property.id} position={[property.latitude, property.longitude]} icon={markerIcon} title={property.name}>
                  {routeTarget?.id !== property.id && (
                    <Popup minWidth={270} maxWidth={320}>
                      <div className="min-w-64 p-1 text-slate-900">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-blue-700">{property.type}</span>
                          {property.availableUnits > 0 ? (
                            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                              Available
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              Occupied
                            </span>
                          )}
                        </div>
                        <h2 className="mt-1 text-base font-semibold leading-tight">{property.name}</h2>
                        <p className="mt-1 flex gap-1.5 text-xs leading-5 text-slate-600">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                          {property.address}
                        </p>
                        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-200 pt-3 text-xs">
                          <div><dt className="text-slate-500">Total units</dt><dd className="mt-0.5 font-semibold">{property.totalUnits}</dd></div>
                          <div><dt className="text-slate-500">Occupied</dt><dd className="mt-0.5 font-semibold">{property.occupiedUnits}</dd></div>
                          <div><dt className="text-slate-500">Available</dt><dd className="mt-0.5 font-semibold text-emerald-600">{property.availableUnits}</dd></div>
                          <div><dt className="text-slate-500">Occupancy</dt><dd className="mt-0.5 font-semibold">{property.occupancy}%</dd></div>
                        </dl>

                        {/* Direction and Navigation Buttons */}
                        <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartDirections(property);
                            }}
                            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 cursor-pointer"
                          >
                            <Navigation className="h-3.5 w-3.5" />
                            Get Directions From Where I Am
                          </button>

                          <div className="flex items-center justify-between text-xs pt-1">
                            <a
                              href={rolePropertyHref(user?.role || "", property.id)}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                const targetHref = rolePropertyHref(user?.role || "", property.id);
                                if (typeof window !== "undefined") {
                                  if (!user) {
                                    const elem = document.getElementById("properties");
                                    if (elem) {
                                      elem.scrollIntoView({ behavior: "smooth" });
                                      return;
                                    }
                                  }
                                  window.dispatchEvent(
                                    new CustomEvent("renttrack-switch-tab", {
                                      detail: {
                                        tab: "properties",
                                        view: "properties",
                                        propertyId: property.id,
                                      },
                                    })
                                  );
                                  window.location.href = targetHref;
                                }
                              }}
                              className="inline-flex items-center text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                            >
                              View details <ArrowRight className="ml-1 h-3 w-3" />
                            </a>

                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${property.latitude},${property.longitude}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-600"
                              title="Open Google Maps with your device GPS"
                            >
                              Google Maps <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    </Popup>
                  )}
                </Marker>
              ))}
            </MapContainer>

            {/* Floating Action Button: Quick Re-Center on My Location */}
            <div className="absolute bottom-5 right-5 z-[999]">
              <button
                type="button"
                onClick={triggerLocationDetection}
                disabled={isLocating}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-600 shadow-xl hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 transition cursor-pointer"
                title="Find where I am now"
              >
                {isLocating ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <LocateFixed className="h-5 w-5" />
                )}
              </button>
            </div>

            {/* Floating Directions Guide Panel */}
            {routeTarget && (
              <div className="absolute top-4 right-4 z-[1000] w-full max-w-sm sm:max-w-md max-h-[90%] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-2xl backdrop-blur-md transition-all dark:border-slate-800 dark:bg-slate-900/95">
                {/* Header */}
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-start gap-2.5">
                    <div className="rounded-xl bg-blue-600 p-2 text-white shadow-sm">
                      <Compass className="h-5 w-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                        Directions Guide
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                        To: {routeTarget.name}
                      </h3>
                      <p className="text-[11px] text-slate-500 line-clamp-1 flex items-center gap-1 mt-0.5">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {routeTarget.address}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearRoute}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 cursor-pointer"
                    title="Close directions guide"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Where I Am Status */}
                <div className="mt-3 space-y-2">
                  <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-2.5 dark:border-blue-950 dark:bg-blue-950/40">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="relative flex h-2.5 w-2.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-600"></span>
                        </span>
                        <div>
                          <p className="text-[11px] font-bold text-blue-900 dark:text-blue-200">
                            Starting from: Where You Are Now
                          </p>
                          <p className="text-[10px] text-blue-700 dark:text-blue-400 truncate max-w-[210px]">
                            {userLocationAddress || (userCoords ? `${userCoords[0].toFixed(5)}, ${userCoords[1].toFixed(5)}` : "Detecting...")}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={triggerLocationDetection}
                        disabled={isLocating}
                        className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-blue-700 shadow-xs hover:bg-blue-50 disabled:opacity-50 dark:bg-slate-800 dark:text-blue-300 cursor-pointer"
                        title="Re-detect GPS location"
                      >
                        {isLocating ? <Loader2 className="h-3 w-3 animate-spin" /> : <LocateFixed className="h-3 w-3" />}
                        Locate
                      </button>
                    </div>
                  </div>

                  {/* Mode & Trip Metrics */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setTravelMode("driving")}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                          travelMode === "driving"
                            ? "bg-white text-blue-600 shadow-xs dark:bg-slate-700 dark:text-blue-400"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
                        }`}
                      >
                        <Car className="h-3.5 w-3.5" />
                        Driving
                      </button>
                      <button
                        type="button"
                        onClick={() => setTravelMode("walking")}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                          travelMode === "walking"
                            ? "bg-white text-blue-600 shadow-xs dark:bg-slate-700 dark:text-blue-400"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
                        }`}
                      >
                        <Footprints className="h-3.5 w-3.5" />
                        Walking
                      </button>
                    </div>

                    {isRoutingLoading ? (
                      <span className="flex items-center gap-1 text-xs text-slate-500">
                        <Loader2 className="h-3 w-3 animate-spin text-blue-600" />
                        Calculating route...
                      </span>
                    ) : routeDetails ? (
                      <div className="text-right">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {routeDetails.duration}
                        </span>
                        <span className="text-xs text-slate-500 ml-1.5 font-medium">
                          ({routeDetails.distance})
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Turn-by-Turn Navigation Launchers */}
                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <a
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 cursor-pointer"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Open Google Maps
                    <ExternalLink className="h-3 w-3 ml-0.5" />
                  </a>

                  <a
                    href={wazeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    <Car className="h-3.5 w-3.5 text-cyan-500" />
                    Open Waze
                    <ExternalLink className="h-3 w-3 ml-0.5" />
                  </a>
                </div>

                {/* Step-by-Step Directions */}
                {routeDetails && routeDetails.steps.length > 0 && (
                  <div className="mt-3.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowTurnByTurn(!showTurnByTurn)}
                      className="flex w-full items-center justify-between text-xs font-semibold text-slate-700 hover:text-blue-600 dark:text-slate-300 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <ListOrdered className="h-3.5 w-3.5 text-blue-600" />
                        Step-by-Step Guide ({routeDetails.steps.length} steps)
                      </span>
                      <ChevronDown className={`h-4 w-4 transition-transform ${showTurnByTurn ? "rotate-180" : ""}`} />
                    </button>

                    {showTurnByTurn && (
                      <ol className="mt-2.5 max-h-48 space-y-2 overflow-y-auto pr-1 text-xs">
                        {routeDetails.steps.map((step, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/60"
                          >
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                              {idx + 1}
                            </span>
                            <div className="flex-1">
                              <p className="font-medium text-slate-800 dark:text-slate-200">{step.instruction}</p>
                              {step.distance && step.distance !== "0 m" && (
                                <span className="text-[11px] text-slate-500">{step.distance}</span>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse"></span>
              {userCoords
                ? `Location active: ${userLocationAddress || `${userCoords[0].toFixed(4)}, ${userCoords[1].toFixed(4)}`}`
                : "Click 'Detect Where I Am Now' to enable GPS"}
            </span>
            <span className="flex items-center gap-3">
              <span className="text-slate-400">Click any property and choose &quot;Get Directions&quot;</span>
              <span>Map data © OpenStreetMap contributors</span>
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
