"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Car, Calculator, Download, AlertTriangle, CheckCircle, ChevronDown } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { useAuth } from "@/lib/contexts/auth-context";
import { TaxSummaryCarsToFix, TaxSummarySteps, useTaxSummarySteps } from "@/components/dashboard/tax-summary-steps";
import { useOdometerChanged } from "@/lib/hooks/use-odometer-changed";
import { useMyPermissions } from "@/hooks/usePermissions";
import { MissingPhotoNote } from "@/components/forms/missing-photo-note";
import { DeductionSteps, type DeductionStep } from "@/components/dashboard/deduction-steps";
import { OrganizationMode } from "@/lib/types/database";
import { selectableTaxYears, toLocalDateString } from "@/lib/utils";
import { GuideHint } from "@/components/navigation/guide-hint";

interface Vehicle {
  id: string;
  registrationNumber: string;
  make: string;
  model: string;
  assignedDriverId?: string;
}

interface OrganizationUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

interface VehicleTaxAcquisitionFacts {
  id?: string;
  vehicleId: string;
  recipientUserId: string;
  recipientUserName?: string;
  recipientUserEmail?: string;
  recipientAcquisitionDate?: string;
  recipientAcquisitionCostCents?: number;
  originalPurchaseDebtCents?: number | null;
  vehicleArrangementType: 'OWNED' | 'LEASED';
  section11eBaseValueCents?: number | null;
  section11eBaseBasis?: 'DIRECT_ACQUISITION_COST' | null;
  section11eBaseConfirmedAt?: string | null;
  vehicleConditionAtAcquisition?: 'NEW' | 'USED' | null;
  hadNonTradeUseBeforeTrade?: boolean | null;
  expectedRemainingUsefulLifeYears?: number | null;
  marketValueAtTradeUseCents?: number | null;
  // OPEN-ITEMS 30: kind of vehicle for SARS wear-and-tear (empty = passenger car)
  taxVehicleClass?: 'PASSENGER_CAR' | 'LIGHT_DELIVERY_VEHICLE' | 'MOTORCYCLE' | 'TRUCK_HEAVY_DUTY' | 'TRUCK_OTHER' | null;
}

interface VehicleTaxProfile {
  id: string;
  vehicleId: string;
  vehicleCostCents?: number;
  datePlacedInBusinessUse?: string;
  taxpayerVatRegistered?: boolean;
  taxpayerType?: string;
  compensationType?: string;
  fuelBorneBy?: string;
  maintenanceBorneBy?: string;
  coveredByMaintenancePlan?: boolean;
  effectiveFrom?: string;
  effectiveTo?: string;
  defaultCalculationMethod?: 'ACTUAL_COSTS' | 'SARS_COST_SCALE' | 'SIMPLIFIED_REIMBURSIVE';
  isCompanyProvidedVehicle?: boolean;
  recipientUserId?: string;
  recipientUserName?: string;
  recipientUserEmail?: string;
  march1stPhotoOdometer?: number | null;
  feb28thPhotoOdometer?: number | null;
}

interface TaxYearSummary {
  vehicleId: string;
  taxYear: number;
  totalKm: number | null;
  businessKm: number;
  privateKm: number;
  // ROADMAP block 5 (item 5): the two fields the backend really sends (the old field name was never sent -> card always N/A)
  unclassifiedLoggedKm?: number;
  unloggedKm?: number;
  businessPercentage: number | null;
  distanceSource: string;
  openingOdometer?: number;
  closingOdometer?: number;
  closingOdometerSource?: string | null; // ODOMETER_VERIFICATION = the real closing, TEMPORARY_CLOSING, CAR_CURRENT_KM
  temporaryClosingOdometer?: number;
  travelAllowanceCents?: number | null;
  reimbursementRateCentsPerKm?: number | null; // OPEN-ITEMS 58B: rate per km the employer paid
  qualifyingCurrentExpenseCents: number;
  capitalOrAllowanceReviewCents: number;
  uncategorizedExpenseCents: number;
  vatRemovedCents?: number;
  dataQualityWarnings: string[];
}

interface TaxCalculationResult {
  method: string;
  eligible: boolean;
  ineligibilityReason?: string;
  totalDeductionCents: number;
  fixedCostCents: number;
  fuelCostCents: number;
  maintenanceCostCents: number;
  wearAndTearCents?: number;
  financeChargeCents?: number;
  leasePaymentCents?: number;
  businessShare: number;
  businessUseDays: number | null;
  daysInTaxYear: number | null;
  bracketDescription: string;
  breakdown: Record<string, any>;
  calculationLines?: DeductionStep[] | null; // OPEN-ITEMS 98: how we got to this amount
}

interface TaxComparisonResponse {
  results: Record<string, TaxCalculationResult>;
  dataQualityWarnings?: string[];
}

/** What the box "Temporary Closing Odometer" does now: the real closing wins, then the higher of the typed value and the km of the car */
const temporaryClosingText = (summary: TaxYearSummary | null) => {
  const km = summary?.closingOdometer != null ? ` (${summary.closingOdometer.toLocaleString()} km)` : '';
  switch (summary?.closingOdometerSource) {
    case 'ODOMETER_VERIFICATION':
      return `Not used: your real closing odometer${km} from Tax Readiness counts.`;
    case 'TEMPORARY_CLOSING':
      return `Used now for your tax estimate${km}. As soon as your car shows more km, the app uses the km of the car.`;
    case 'CAR_CURRENT_KM':
      return `You can leave this empty: the app uses the current km of your car${km}. To see an estimate for later you can type up to 2,000 km more.`;
    default:
      return 'Only for your tax estimate, until you enter the real closing odometer at the end of the tax year.';
  }
};

// F6 (OPEN-ITEMS 75): a Company is handled like a Sole Proprietor - Actual Costs, VAT registered, Acquisition Facts
const isOwnBusinessType = (type?: string) => type === 'SOLE_PROPRIETOR' || type === 'COMPANY';

// apiFetch throws on every error answer; "HTTP 404" here means: this car has no tax profile (OPEN-ITEMS 76)
const isNotFoundError = (err: unknown) => err instanceof Error && err.message.startsWith("HTTP 404");

/** All Vehicles: one line per car; with steps it opens to show how that amount was worked out (OPEN-ITEMS 98) */
function CarAmountRow({ registration, steps, children }: { registration: string; steps?: DeductionStep[] | null; children: ReactNode }) {
  if (!steps?.length) {
    return (
      <div className="flex items-center justify-between text-sm">
        <span className="text-blue-800">{registration}</span>
        {children}
      </div>
    );
  }
  return (
    <details className="group text-sm">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-1 text-blue-800 underline decoration-dotted underline-offset-4">
          <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
          {registration}
        </span>
        {children}
      </summary>
      <div className="mb-3 mt-1">
        <DeductionSteps steps={steps} />
      </div>
    </details>
  );
}

// The reason the server gives when it refuses something (for example an open odometer drift), without the technical "HTTP 400: ".
// A fault of the server itself has no reason for the user: then the general text is shown.
const reasonOf = (err: unknown, general: string) =>
  (err instanceof Error && err.message.match(/^(?:HTTP 4\d\d|LOCKED_ERROR|CONFLICT_ERROR): (.+)$/)?.[1]) || general;

// What the empty form shows is also what is filled in: a new profile starts as Employee + travel allowance + Actual Costs
// An employee fills in the day he bought the car; the first business trip says nothing about that (OPEN-ITEMS 96.13)
const newProfileForm = (firstBusinessTrip: string, taxpayerType = 'EMPLOYEE'): Partial<VehicleTaxProfile> => ({
  datePlacedInBusinessUse: taxpayerType === 'EMPLOYEE' ? '' : firstBusinessTrip,
  taxpayerType,
  ...(taxpayerType === 'EMPLOYEE' && {
    compensationType: 'TRAVEL_ALLOWANCE',
    fuelBorneBy: 'EMPLOYEE',
    maintenanceBorneBy: 'EMPLOYEE',
    defaultCalculationMethod: 'ACTUAL_COSTS' as const,
  }),
});

export default function TaxSummaryPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, isFleetMode, isBusinessFleet } = useAuth();
  const { matrix: myPermissions, may } = useMyPermissions();
  // F4.4 (OPEN-ITEMS 75), fleet only: the switch "View Tax Summary" is off for this user (solo: never)
  const taxSummarySwitchedOff = isFleetMode && Object.keys(myPermissions).length > 0 && !may("TAX_AUDIT", "VIEW_TAX_REPORTS");
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>("");
  // UI stores the tax-year start year: 2026 means 2026/27.
  const [selectedTaxYear, setSelectedTaxYear] = useState<number>(() => selectableTaxYears()[0]);
  // A new profile counts from the first day of the tax year. It was today: the SARS Cost Scale then counted only the days from today (96.7)
  const taxYearStart = `${selectedTaxYear}-03-01`;
  const firstBusinessTripDate = useRef("");
  const [taxSummary, setTaxSummary] = useState<TaxYearSummary | null>(null);
  const [allTaxSummaries, setAllTaxSummaries] = useState<TaxYearSummary[]>([]);
  const [viewMode, setViewMode] = useState<'individual' | 'combined'>('individual');
  const [comparisonResults, setComparisonResults] = useState<TaxCalculationResult[]>([]);
  const [vehicleComparisonResults, setVehicleComparisonResults] = useState<Record<string, TaxCalculationResult[]>>({});
  const [selectedMethodPerVehicle, setSelectedMethodPerVehicle] = useState<Record<string, string>>({});
  const [vehicleTaxpayerTypes, setVehicleTaxpayerTypes] = useState<Record<string, string>>({});
  const [comparisonWarnings, setComparisonWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [calculateLoading, setCalculateLoading] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<string>("");
  const [selectedExportFormat, setSelectedExportFormat] = useState<string>("EXCEL");
  const [sarsFormat, setSarsFormat] = useState<'PDF' | 'EXCEL' | 'HTML'>('PDF');
  const [error, setError] = useState<string | null>(null);
  const [vehicleTaxProfile, setVehicleTaxProfile] = useState<VehicleTaxProfile | null>(null);
  const [profileCheckedFor, setProfileCheckedFor] = useState<string>(""); // the car of which the tax profile was looked up
  const taxSteps = useTaxSummarySteps(); // OPEN-ITEMS 90(a)
  const fixedOnThisPage = useRef(false); // this page already calculated again itself
  useOdometerChanged(() => {
    if (fixedOnThisPage.current) {
      fixedOnThisPage.current = false;
      return;
    }
    // Fixed somewhere else, for example in the bell: new steps and new figures here too
    if (viewMode === 'combined') {
      taxSteps.refresh().then(() => fetchAllTaxSummaries());
    } else {
      recalculateEverything();
    }
  });
  const [showTaxProfileConfig, setShowTaxProfileConfig] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Partial<VehicleTaxProfile>>({});
  const [vehicleCostInput, setVehicleCostInput] = useState<string>('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [organizationUsers, setOrganizationUsers] = useState<OrganizationUser[]>([]);
  const [accountOwner, setAccountOwner] = useState<OrganizationUser | null>(null);

  // Request sequence ref to invalidate pending Acquisition Facts requests on vehicle change
  const acquisitionFactsRequestSeqRef = useRef(0);

  // Canonical no-row draft helper - ensures vehicleArrangementType is always OWNED when no persisted row exists
  const createDefaultAcquisitionFactsDraft = (): Partial<VehicleTaxAcquisitionFacts> => ({
    vehicleArrangementType: 'OWNED',
  });

  // Reset helper - clears all Acquisition Facts state to canonical no-row default
  const resetAcquisitionFactsDraft = () => {
    setAcquisitionFacts(null);
    setEditingAcquisitionFacts(createDefaultAcquisitionFactsDraft());
    setAcquisitionCostInput('');
    setPurchaseDebtInput('');
    setSection11eBaseInput('');
    setConfirmExistingAcquisitionCost(false);
    setVehicleConditionInput(null);
    setHadNonTradeUseInput(null);
    setExpectedRemainingUsefulLifeYearsInput('');
    setMarketValueAtTradeUseInput('');
  };

  // Vehicle change handler - invalidates pending requests and resets Acquisition Facts before changing vehicle
  const handleVehicleChange = (vehicleId: string) => {
    // Increment request sequence only when switching vehicles (not on initial selection)
    // This invalidates any pending request for the previous vehicle
    if (selectedVehicleId && selectedVehicleId !== vehicleId) {
      acquisitionFactsRequestSeqRef.current++;
      resetAcquisitionFactsDraft();
    }
    setSelectedVehicleId(vehicleId);
  };

  const [acquisitionFacts, setAcquisitionFacts] = useState<VehicleTaxAcquisitionFacts | null>(null);
  const [editingAcquisitionFacts, setEditingAcquisitionFacts] = useState<Partial<VehicleTaxAcquisitionFacts>>(createDefaultAcquisitionFactsDraft());
  const [savingAcquisitionFacts, setSavingAcquisitionFacts] = useState(false);
  const [acquisitionCostInput, setAcquisitionCostInput] = useState<string>('');
  const [purchaseDebtInput, setPurchaseDebtInput] = useState<string>('');
  const [section11eBaseInput, setSection11eBaseInput] = useState<string>('');
  const [confirmExistingAcquisitionCost, setConfirmExistingAcquisitionCost] = useState(false);
  const [vehicleConditionInput, setVehicleConditionInput] = useState<'NEW' | 'USED' | null>(null);
  const [hadNonTradeUseInput, setHadNonTradeUseInput] = useState<boolean | null>(null);
  const [expectedRemainingUsefulLifeYearsInput, setExpectedRemainingUsefulLifeYearsInput] = useState<string>('');
  const [marketValueAtTradeUseInput, setMarketValueAtTradeUseInput] = useState<string>('');
  const [temporaryClosingOdometer, setTemporaryClosingOdometer] = useState<number | null>(null);
  const [savingTemporaryOdometer, setSavingTemporaryOdometer] = useState(false);
  const [travelAllowanceInput, setTravelAllowanceInput] = useState<string>('');
  const [savingTravelAllowance, setSavingTravelAllowance] = useState(false);
  // OPEN-ITEMS 58B: employee who is paid back per km
  const [reimbursementRateInput, setReimbursementRateInput] = useState<string>('');
  const [savingReimbursementRate, setSavingReimbursementRate] = useState(false);

  // Phase 8: Multi-tenant view switching based on organization mode
  const isSoloMode = user?.organizationMode === OrganizationMode.SOLO;
  // Solo (Stefan 28 Dec): the High assistant may fill in everything here, the Low assistant only looks
  const isLowAssistant = user?.role === 'ASSISTANT' && user?.assistantRole !== 'ASSISTANT_HIGH';
  // F6 (OPEN-ITEMS 75), fleet: the export buttons follow the Permissions screen (solo: always true, as before)
  const mayExportTax = may("EXPORT", "EXPORT_SARS_LOGBOOK");
  // F6: a leased company car has no wear-and-tear, so the condition of the car and earlier private use are not asked
  const isLeasedCompanyCar = vehicleTaxProfile?.taxpayerType === 'COMPANY' && editingAcquisitionFacts.vehicleArrangementType === 'LEASED';

  // Only the current SARS tax year (from today's date, 1 March - end of February) and the years before it, back to
  // 2026/27 - never a future year (ROADMAP block 3, Stefan 8 Dec). The current year is selected by default.
  const taxYears = selectableTaxYears();
  const formatTaxYear = (year: number) => `${year}/${(year + 1).toString().slice(-2)}`;
  const backendTaxYear = selectedTaxYear + 1;
  const toBackendCalculationMethod = (method: string) => {
    const aliases: Record<string, string> = {
      actualCosts: 'ACTUAL_COSTS',
      sarsCostScale: 'SARS_COST_SCALE',
      simplifiedReimbursement: 'SIMPLIFIED_REIMBURSIVE',
    };
    return aliases[method] || method;
  };

  useEffect(() => {
    fetchVehicles();
    fetchOrganizationUsers();
  }, []);

  // Solo (28 Dec): the taxpayer is the owner of the account, never the assistant who fills in the form.
  // The server only gives a solo user himself in the list of users, so an assistant gets the owner from the account.
  const isSoloAssistant = isSoloMode && user?.role === 'ASSISTANT';
  useEffect(() => {
    if (!isSoloAssistant) return;
    apiFetch("/organization")
      .then((response) => response.json())
      .then((account) => {
        if (account?.ownerId) {
          setAccountOwner({ id: account.ownerId, firstName: account.name || 'Account owner', lastName: '', email: 'account owner' });
        }
      })
      .catch((err) => console.error("Failed to fetch the account owner:", err));
  }, [isSoloAssistant]);
  const taxpayerChoices = isSoloAssistant ? (accountOwner ? [accountOwner] : []) : organizationUsers;

  useEffect(() => {
    if (authLoading) return; // Wait for auth to resolve before fetching
    if (viewMode === 'combined') {
      fetchAllTaxSummaries();
    } else if (selectedVehicleId) {
      // Clear comparison data from previous vehicle
      setComparisonResults([]);
      setSelectedMethod(""); // OPEN-ITEMS 49: the next car starts from its own default method, not the previous car's selection
      setComparisonWarnings([]);
      fetchTaxSummary();
      fetchVehicleTaxProfile();
    }
  }, [selectedVehicleId, selectedTaxYear, viewMode, authLoading]);

  useEffect(() => {
    if (viewMode !== 'individual') return;
    if (!selectedVehicleId || !vehicleTaxProfile) return;
    if (vehicleTaxProfile.vehicleId !== selectedVehicleId) return;
    fetchComparisonResults(undefined, true);
  }, [vehicleTaxProfile?.id, vehicleTaxProfile?.vehicleId, selectedVehicleId, selectedTaxYear, viewMode]);

  // Fetch Acquisition Facts after vehicleTaxProfile has loaded and recipientUserId is available
  useEffect(() => {
    if (selectedVehicleId && isOwnBusinessType(vehicleTaxProfile?.taxpayerType) && vehicleTaxProfile?.recipientUserId) {
      fetchAcquisitionFacts();
    } else {
      // Clear acquisition facts if not SOLE_PROPRIETOR
      setAcquisitionFacts(null);
    }
  }, [selectedVehicleId, vehicleTaxProfile?.taxpayerType, vehicleTaxProfile?.recipientUserId]);

  const fetchVehicles = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch("/vehicles");
      if (response.ok) {
        const data = await response.json();
        // Phase 8: Sort vehicles for fleet mode
        let sortedVehicles = data;
        if (isFleetMode && data.length > 0) {
          // Sort by make/model for fleet organization
          sortedVehicles = [...data].sort((a: Vehicle, b: Vehicle) => {
            const makeCompare = a.make.localeCompare(b.make);
            if (makeCompare !== 0) return makeCompare;
            return a.model.localeCompare(b.model);
          });
        }

        setVehicles(sortedVehicles);
        if (sortedVehicles.length > 0) {
          // Opened from the page of one vehicle (?vehicle=...): start with that vehicle, otherwise with the first one
          const wantedId = new URLSearchParams(window.location.search).get('vehicle');
          handleVehicleChange((sortedVehicles.find((v: Vehicle) => v.id === wantedId) ?? sortedVehicles[0]).id);
        } else {
          setError("No vehicles found. Please add a vehicle first.");
        }
      } else {
        const errorText = await response.text();
        setError(`Failed to fetch vehicles: ${response.status}`);
      }
    } catch (err) {
      setError("Failed to fetch vehicles");
    } finally {
      setLoading(false);
    }
  };

  const fetchOrganizationUsers = async () => {
    try {
      const response = await apiFetch("/organization/users");
      if (response.ok) {
        const data = await response.json();
        setOrganizationUsers(data);
      }
    } catch (err) {
      console.error("Failed to fetch organization users:", err);
    }
  };

  const fetchAcquisitionFacts = async () => {
    if (!selectedVehicleId || !vehicleTaxProfile?.recipientUserId) return;

    const requestSeq = ++acquisitionFactsRequestSeqRef.current;

    try {
      const url = `/vehicles/${selectedVehicleId}/acquisition-facts?recipientUserId=${vehicleTaxProfile.recipientUserId}`;
      const response = await apiFetch(url);
      // Guard against out-of-order responses: only apply if this is still the latest request
      if (requestSeq !== acquisitionFactsRequestSeqRef.current) return;

      if (response.ok) {
        const data = await response.json();
        setAcquisitionFacts(data);
        setEditingAcquisitionFacts(data);
        if (data.recipientAcquisitionCostCents) {
          setAcquisitionCostInput((data.recipientAcquisitionCostCents / 100).toFixed(2));
        }
        if (data.originalPurchaseDebtCents) {
          setPurchaseDebtInput((data.originalPurchaseDebtCents / 100).toFixed(2));
        }
        if (data.section11eBaseValueCents) {
          setSection11eBaseInput((data.section11eBaseValueCents / 100).toFixed(2));
          setConfirmExistingAcquisitionCost(false);
        } else {
          setSection11eBaseInput('');
          setConfirmExistingAcquisitionCost(false);
        }
        setVehicleConditionInput(data.vehicleConditionAtAcquisition || null);
        setHadNonTradeUseInput(data.hadNonTradeUseBeforeTrade ?? null);
        setExpectedRemainingUsefulLifeYearsInput(data.expectedRemainingUsefulLifeYears?.toString() || '');
        setMarketValueAtTradeUseInput(data.marketValueAtTradeUseCents ? (data.marketValueAtTradeUseCents / 100).toFixed(2) : '');
      } else if (response.status === 404) {
        // No persisted row exists - use canonical no-row draft
        resetAcquisitionFactsDraft();
      }
    } catch (err) {
      console.error("Failed to fetch acquisition facts:", err);
    }
  };

  const fetchAllTaxSummaries = async () => {
    if (!selectedTaxYear) return;

    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch(`/tax-year-summaries/tax-year/${backendTaxYear}`);
      if (response.ok) {
        const data = await response.json();
        setAllTaxSummaries(data);

        // Fetch comparison results for all vehicles
        const vehicleResults: Record<string, TaxCalculationResult[]> = {};
        const vehicleMethods: Record<string, string> = {};
        const taxpayerTypes: Record<string, string> = {};

        for (const summary of data) {
          let compResponse: Response | null = null;
          try {
            compResponse = await apiFetch(`/vehicles/${summary.vehicleId}/tax-profiles/tax-calculations?taxYear=${backendTaxYear}`);
          } catch (err) {
            if (!isNotFoundError(err)) throw err;
          }
          if (compResponse?.ok) {
            const compData: TaxComparisonResponse = await compResponse.json();
            const results = Object.entries(compData.results || {}).map(([key, result]) => ({
              ...result,
              method: key,
            }));
            vehicleResults[summary.vehicleId] = results;
          }

          // Fetch tax profile for each vehicle: its own default method and taxpayerType (for combined view Tracking Only handling)
          let profileDefaultMethod: string | undefined;
          let profileResponse: Response | null = null;
          try {
            profileResponse = await apiFetch(`/vehicles/${summary.vehicleId}/tax-profiles/active`);
          } catch (err) {
            if (!isNotFoundError(err)) throw err;
          }
          if (profileResponse?.ok) {
            const profileData = await profileResponse.json();
            taxpayerTypes[summary.vehicleId] = profileData.taxpayerType || '';
            profileDefaultMethod = profileData.defaultCalculationMethod;
          }
          // If no profile or fetch fails, treat as NOT Tracking Only (no entry in map)

          // OPEN-ITEMS 81: the car's own default method if eligible, otherwise the first eligible - same rule as the car's own page
          const eligibleResults = (vehicleResults[summary.vehicleId] || []).filter((r) => r.eligible);
          const chosen = eligibleResults.find((r) => toBackendCalculationMethod(r.method) === profileDefaultMethod) || eligibleResults[0];
          if (chosen) {
            vehicleMethods[summary.vehicleId] = chosen.method;
          }
        }

        setVehicleComparisonResults(vehicleResults);
        setSelectedMethodPerVehicle(vehicleMethods);
        setVehicleTaxpayerTypes(taxpayerTypes);
      } else if (response.status === 404) {
        // No tax summaries exist for this tax year
        setAllTaxSummaries([]);
        setVehicleComparisonResults({});
        setSelectedMethodPerVehicle({});
        setVehicleTaxpayerTypes({});
        setError(null);
      } else {
        setError("Failed to fetch tax summaries");
      }
    } catch (err) {
      setError("Failed to fetch tax summaries");
    } finally {
      setLoading(false);
    }
  };

  const fetchTaxSummary = async () => {
    if (!selectedVehicleId || !selectedTaxYear) return;

    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch(`/tax-year-summaries/vehicle/${selectedVehicleId}/tax-year/${backendTaxYear}`);
      if (response.ok) {
        const data = await response.json();
        setTaxSummary(data);
        setTemporaryClosingOdometer(data.temporaryClosingOdometer || null);
        setTravelAllowanceInput(data.travelAllowanceCents != null ? (data.travelAllowanceCents / 100).toFixed(2) : '');
        setReimbursementRateInput(data.reimbursementRateCentsPerKm != null ? (data.reimbursementRateCentsPerKm / 100).toFixed(2) : '');
      } else if (response.status === 404) {
        // No tax summary exists for this vehicle and tax year
        setTaxSummary(null);
        setTemporaryClosingOdometer(null);
        setTravelAllowanceInput('');
        setReimbursementRateInput('');
        setError(null); // Clear error, this is expected
      } else {
        setError("Failed to fetch tax summary");
      }
    } catch (err) {
      // Never keep the figures of the previous car on the screen
      setTaxSummary(null);
      setTemporaryClosingOdometer(null);
      setTravelAllowanceInput('');
      setReimbursementRateInput('');
      // "Not found" means: this car has no tax summary yet - the page then offers to calculate it
      if (!isNotFoundError(err)) setError(reasonOf(err, "Failed to fetch tax summary"));
    } finally {
      setLoading(false);
    }
  };

  const fetchVehicleTaxProfile = async () => {
    if (!selectedVehicleId) return;

    console.log("=== Fetching tax profile for vehicle:", selectedVehicleId, "===");

    let firstBusinessDate = "";
    let profileFailed = false;
    try {
      // First, fetch first business trip date for auto-population
      try {
        const tripsRes = await apiFetch(`/trips/vehicle/${selectedVehicleId}`);
        if (tripsRes.ok) {
          const trips = await tripsRes.json();
          const businessTrips = Array.isArray(trips) ? trips.filter((t: any) => t.purpose === "BUSINESS") : [];
          console.log("Vehicle", selectedVehicleId, "- Business trips found:", businessTrips.length);
          if (businessTrips.length > 0) {
            const firstBusinessTrip = businessTrips.reduce((earliest: any, trip: any) =>
              new Date(trip.tripDate) < new Date(earliest.tripDate) ? trip : earliest
            );
            firstBusinessDate = new Date(firstBusinessTrip.tripDate).toISOString().split('T')[0];
            console.log("Vehicle", selectedVehicleId, "- First business date:", firstBusinessDate);
          } else {
            console.log("Vehicle", selectedVehicleId, "- No business trips found, date will be empty");
          }
        }
      } catch (tripsError) {
        console.error("Error fetching trips for auto-population:", tripsError);
      }

      firstBusinessTripDate.current = firstBusinessDate;
      const url = `/vehicles/${selectedVehicleId}/tax-profiles/active`;
      console.log("Tax Profile request URL:", url);
      const response = await apiFetch(url);
      if (response.ok) {
        const data = await response.json();
        console.log("Tax Profile response:", data);
        console.log("Tax Profile vehicleId:", data.vehicleId);
        // Verify the profile belongs to the current vehicle
        if (data.vehicleId !== selectedVehicleId) {
          console.warn("Profile vehicleId mismatch - clearing stale profile");
          setVehicleTaxProfile(null);
          setEditingProfile(newProfileForm(firstBusinessDate));
          setVehicleCostInput('');
          return;
        }
        setVehicleTaxProfile(data);
        // Preserve existing stored date, only use business trip suggestion if empty
        const profileWithDate = {
          ...data,
          datePlacedInBusinessUse: data.datePlacedInBusinessUse || (data.taxpayerType === 'EMPLOYEE' ? '' : firstBusinessDate)
        };
        console.log("Vehicle", selectedVehicleId, "- Setting editing profile with date:", profileWithDate.datePlacedInBusinessUse);
        setEditingProfile(profileWithDate);
        setVehicleCostInput(data.vehicleCostCents ? (data.vehicleCostCents / 100).toFixed(2) : '');
      } else if (response.status === 404) {
        // No tax profile exists for this vehicle - use business trip suggestion if available
        setVehicleTaxProfile(null);
        setEditingProfile(newProfileForm(firstBusinessDate));
        console.log("Vehicle", selectedVehicleId, "- No tax profile, setting date:", firstBusinessDate || 'empty (no business trips)');
        setVehicleCostInput('');
      }
    } catch (err) {
      if (isNotFoundError(err)) {
        // This car has no tax profile yet: start with an empty form
        setVehicleTaxProfile(null);
        setEditingProfile(newProfileForm(firstBusinessDate));
        setVehicleCostInput('');
      } else {
        console.error("Failed to fetch vehicle tax profile:", err);
        profileFailed = true;
        setError("The tax profile could not be loaded. Please refresh the page.");
      }
    } finally {
      if (!profileFailed) setProfileCheckedFor(selectedVehicleId);
    }
  };

  const saveTaxProfile = async () => {
    if (!selectedVehicleId) return;

    // Validate required fields
    const validationErrors: string[] = [];

    if (editingProfile.taxpayerType !== 'TRACKING_ONLY') {
      if (!editingProfile.vehicleCostCents || editingProfile.vehicleCostCents <= 0) {
        validationErrors.push('Vehicle Cost is required and must be greater than 0');
      }
      if (!editingProfile.datePlacedInBusinessUse) {
        validationErrors.push('Date Placed in Business Use is required');
      }
      // Fuel and Maintenance Borne By are auto-set to SELF for SOLE_PROPRIETOR
      if (!isOwnBusinessType(editingProfile.taxpayerType)) {
        if (!editingProfile.fuelBorneBy) {
          validationErrors.push('Fuel Borne By is required');
        }
        if (!editingProfile.maintenanceBorneBy) {
          validationErrors.push('Maintenance Borne By is required');
        }
      }
    }
    if (!editingProfile.taxpayerType) {
      validationErrors.push('Taxpayer Type is required');
    }
    if (editingProfile.taxpayerType !== 'TRACKING_ONLY' && !isOwnBusinessType(editingProfile.taxpayerType) && !editingProfile.compensationType) {
      validationErrors.push('Compensation Type is required');
    }
    // F6: in a fleet the owner of the account is the taxpayer of a Sole Proprietor car (the server fills it in)
    if ((editingProfile.taxpayerType === 'EMPLOYEE' || (editingProfile.taxpayerType === 'SOLE_PROPRIETOR' && !isFleetMode)) && !editingProfile.recipientUserId) {
      validationErrors.push('Taxpayer / SARS Recipient is required for EMPLOYEE and SOLE_PROPRIETOR');
    }

    if (validationErrors.length > 0) {
      setError(validationErrors.join('; '));
      return;
    }

    setSavingProfile(true);
    setError(null);
    try {
      // For SOLE_PROPRIETOR, enforce ACTUAL_COSTS, SELF borne-by, and set compensationType to null (not applicable)
      const isOwnBusiness = isOwnBusinessType(editingProfile.taxpayerType);

      const profileData = {
        vehicleId: selectedVehicleId,
        vehicleCostCents: editingProfile.vehicleCostCents,
        datePlacedInBusinessUse: editingProfile.datePlacedInBusinessUse,
        taxpayerVatRegistered: editingProfile.taxpayerVatRegistered || false,
        taxpayerType: editingProfile.taxpayerType,
        compensationType: isOwnBusiness ? null : editingProfile.compensationType,
        fuelBorneBy: isOwnBusiness ? 'SELF' : editingProfile.fuelBorneBy,
        maintenanceBorneBy: isOwnBusiness ? 'SELF' : editingProfile.maintenanceBorneBy,
        coveredByMaintenancePlan: editingProfile.coveredByMaintenancePlan || false,
        effectiveFrom: editingProfile.effectiveFrom || taxYearStart,
        effectiveTo: editingProfile.effectiveTo || null,
        defaultCalculationMethod: editingProfile.defaultCalculationMethod || 'ACTUAL_COSTS',
        isCompanyProvidedVehicle: isOwnBusiness ? false : (editingProfile.isCompanyProvidedVehicle || false),
        recipientUserId: editingProfile.recipientUserId,
      };

      let response;
      // Check if profile ID exists and belongs to current vehicle
      if (vehicleTaxProfile?.id && vehicleTaxProfile.vehicleId === selectedVehicleId) {
        // Update existing profile
        response = await apiFetch(`/vehicles/${selectedVehicleId}/tax-profiles/${vehicleTaxProfile.id}`, {
          method: 'PUT',
          body: JSON.stringify(profileData),
        });
      } else {
        // Create new profile (either no profile exists, or profile belongs to different vehicle)
        response = await apiFetch(`/vehicles/${selectedVehicleId}/tax-profiles`, {
          method: 'POST',
          body: JSON.stringify(profileData),
        });
      }

      if (response.ok) {
        const data = await response.json();
        setVehicleTaxProfile(data);
        setEditingProfile(data);
        // Refetch tax summary to recalculate with new profile
        await handleCalculate();
        // Refetch comparison results with the saved profile's default method
        await fetchComparisonResults(data.defaultCalculationMethod);
      } else {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to save tax profile');
      }
    } catch (err) {
      setError(reasonOf(err, 'Failed to save tax profile'));
    } finally {
      setSavingProfile(false);
    }
  };

  const saveTemporaryOdometer = async () => {
    if (!selectedVehicleId || !selectedTaxYear) return;

    // Validate temporary closing odometer against opening + business KM
    if (temporaryClosingOdometer !== null && taxSummary && taxSummary.openingOdometer != null) {
      const openingOdometer = taxSummary.openingOdometer;
      const businessKm = taxSummary.businessKm || 0;
      const minimumClosing = openingOdometer + businessKm;

      if (temporaryClosingOdometer < minimumClosing) {
        setError(`Temporary closing odometer must be at least ${minimumClosing.toLocaleString()} km because the current Business Trip Log contains ${businessKm.toLocaleString()} km since the ${openingOdometer.toLocaleString()} km opening reading.`);
        return;
      }
    }

    setSavingTemporaryOdometer(true);
    setError(null);

    try {
      const response = await apiFetch(
        `/tax-year-summaries/vehicle/${selectedVehicleId}/tax-year/${backendTaxYear}/temporary-closing-odometer`,
        {
          method: 'PATCH',
          body: JSON.stringify({ temporaryClosingOdometer }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        setTaxSummary(data);
        // Refresh comparison results if vehicle has a tax profile (silent, no error banner)
        if (vehicleTaxProfile) {
          await fetchComparisonResults(undefined, true);
        }
      } else {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to save temporary closing odometer');
      }
    } catch (err) {
      setError(reasonOf(err, 'Failed to save temporary closing odometer'));
    } finally {
      setSavingTemporaryOdometer(false);
    }
  };

  const saveTravelAllowance = async () => {
    if (!selectedVehicleId || !selectedTaxYear) return;
    let t = travelAllowanceInput.replace(/\s/g, '');
    if (t.includes(',') && t.includes('.')) { t = t.replace(/,/g, ''); } else { t = t.replace(',', '.'); }
    let travelAllowanceCents: number | null = null;
    if (t !== '') {
      if (!/^\d+(\.\d{1,2})?$/.test(t)) {
        setError('Enter the travel allowance in rand, for example 85000.00 - it cannot be negative.');
        return;
      }
      travelAllowanceCents = Math.round(parseFloat(t) * 100);
    }
    setSavingTravelAllowance(true);
    setError(null);
    try {
      const response = await apiFetch(
        `/tax-year-summaries/vehicle/${selectedVehicleId}/tax-year/${backendTaxYear}/travel-allowance`,
        { method: 'PATCH', body: JSON.stringify({ travelAllowanceCents }) }
      );
      if (response.ok) {
        const data = await response.json();
        setTaxSummary(data);
        setTravelAllowanceInput(data.travelAllowanceCents != null ? (data.travelAllowanceCents / 100).toFixed(2) : '');
        if (vehicleTaxProfile) {
          await fetchComparisonResults(undefined, true);
        }
      } else {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to save travel allowance');
      }
    } catch (err) {
      setError(reasonOf(err, 'Failed to save travel allowance'));
    } finally {
      setSavingTravelAllowance(false);
    }
  };

  // OPEN-ITEMS 58B: rate per km the employer paid (empty clears it)
  const saveReimbursementRate = async () => {
    if (!selectedVehicleId || !selectedTaxYear) return;
    const t = reimbursementRateInput.replace(/\s/g, '').replace(/^R/i, '').replace(',', '.');
    let reimbursementRateCentsPerKm: number | null = null;
    if (t !== '') {
      if (!/^\d+(\.\d{1,2})?$/.test(t)) {
        setError('Enter the rate per km in rand, for example 4.95.');
        return;
      }
      reimbursementRateCentsPerKm = Math.round(parseFloat(t) * 100);
    }
    setSavingReimbursementRate(true);
    setError(null);
    try {
      const response = await apiFetch(
        `/tax-year-summaries/vehicle/${selectedVehicleId}/tax-year/${backendTaxYear}/reimbursement-rate`,
        { method: 'PATCH', body: JSON.stringify({ reimbursementRateCentsPerKm }) }
      );
      const data = await response.json();
      setTaxSummary(data);
      setReimbursementRateInput(data.reimbursementRateCentsPerKm != null ? (data.reimbursementRateCentsPerKm / 100).toFixed(2) : '');
      if (vehicleTaxProfile) {
        await fetchComparisonResults(undefined, true);
      }
    } catch (err) {
      // apiFetch throws on every error answer: show the reason of a refused rate
      const refused = err instanceof Error ? err.message.match(/^HTTP 400: (.+)$/) : null;
      setError(refused ? refused[1] : 'Failed to save the rate per km');
    } finally {
      setSavingReimbursementRate(false);
    }
  };

  const saveAcquisitionFacts = async () => {
    if (!selectedVehicleId || !vehicleTaxProfile?.recipientUserId) return;

    setSavingAcquisitionFacts(true);
    setError(null);

    try {
      const validationErrors: string[] = [];

      if (!editingAcquisitionFacts.vehicleArrangementType) {
        validationErrors.push('Vehicle arrangement is required');
      }

      if (editingAcquisitionFacts.vehicleArrangementType === 'OWNED') {
        if (!editingAcquisitionFacts.recipientAcquisitionDate) {
          validationErrors.push('Acquisition date is required for owned vehicles');
        }
        if (!editingAcquisitionFacts.recipientAcquisitionCostCents || editingAcquisitionFacts.recipientAcquisitionCostCents <= 0) {
          validationErrors.push('Acquisition cost is required for owned vehicles and must be greater than 0');
        }
      }

      if (editingAcquisitionFacts.originalPurchaseDebtCents !== undefined && editingAcquisitionFacts.originalPurchaseDebtCents !== null && editingAcquisitionFacts.originalPurchaseDebtCents < 0) {
        validationErrors.push('Original purchase debt cannot be negative');
      }

      // Validate section 11(e) base value if provided
      if (section11eBaseInput && !confirmExistingAcquisitionCost) {
        const baseValue = parseFloat(section11eBaseInput);
        if (baseValue <= 0) {
          validationErrors.push('Section 11(e) base value must be greater than 0');
        }
      }

      // Validate expected remaining useful life for USED vehicles
      if (vehicleConditionInput === 'USED' && !isLeasedCompanyCar) {
        if (!expectedRemainingUsefulLifeYearsInput) {
          validationErrors.push('Expected remaining useful life years is required for USED vehicles');
        } else {
          const years = parseInt(expectedRemainingUsefulLifeYearsInput);
          if (isNaN(years) || years <= 0) {
            validationErrors.push('Expected remaining useful life years must be a positive whole number');
          }
        }
      }

      // Normalize and validate currency inputs before constructing payload
      const acquisitionCostTrimmed = acquisitionCostInput.trim();
      const purchaseDebtTrimmed = purchaseDebtInput.trim();
      const marketValueTrimmed = marketValueAtTradeUseInput.trim();
      const section11eBaseTrimmed = section11eBaseInput.trim();

      // Helper to validate that entire string is a valid currency number (rejects "120000abc", supports decimals)
      const isValidNumber = (str: string): boolean => {
        const num = parseFloat(str);
        if (!Number.isFinite(num)) return false;
        // Regex: optional minus, digits, optional decimal with 1-2 digits
        const currencyRegex = /^-?\d+(\.\d{1,2})?$/;
        return currencyRegex.test(str);
      };

      // Validate acquisition cost if non-empty after trim
      const acquisitionCostNum = acquisitionCostTrimmed !== '' ? parseFloat(acquisitionCostTrimmed) : null;
      if (acquisitionCostTrimmed !== '' && !isValidNumber(acquisitionCostTrimmed)) {
        validationErrors.push('Acquisition cost must be a valid number');
      }

      // Validate purchase debt if non-empty after trim
      const purchaseDebtNum = purchaseDebtTrimmed !== '' ? parseFloat(purchaseDebtTrimmed) : null;
      if (purchaseDebtTrimmed !== '' && !isValidNumber(purchaseDebtTrimmed)) {
        validationErrors.push('Original purchase debt must be a valid number');
      }

      // Validate market value if non-empty after trim
      const marketValueNum = marketValueTrimmed !== '' ? parseFloat(marketValueTrimmed) : null;
      if (marketValueTrimmed !== '' && !isValidNumber(marketValueTrimmed)) {
        validationErrors.push('Market value at trade use must be a valid number');
      }

      // Validate section 11(e) base if non-empty after trim and not confirming existing
      const section11eBaseNum = (section11eBaseTrimmed !== '' && !confirmExistingAcquisitionCost) ? parseFloat(section11eBaseTrimmed) : null;
      if (section11eBaseTrimmed !== '' && !confirmExistingAcquisitionCost && !isValidNumber(section11eBaseTrimmed)) {
        validationErrors.push('Section 11(e) base value must be a valid number');
      }

      if (validationErrors.length > 0) {
        setError(validationErrors.join('; '));
        return;
      }

      // Build facts data - use validated normalized values
      const factsData: any = {
        recipientUserId: vehicleTaxProfile.recipientUserId,
        recipientAcquisitionDate: editingAcquisitionFacts.recipientAcquisitionDate,
        // Use validated acquisition cost value, preserve existing if empty
        recipientAcquisitionCostCents: acquisitionCostNum !== null
          ? (acquisitionCostNum > 0 ? Math.round(acquisitionCostNum * 100) : undefined)
          : editingAcquisitionFacts.recipientAcquisitionCostCents,
        // Use validated purchase debt value, preserve existing if empty, null if never had a value
        originalPurchaseDebtCents: purchaseDebtNum !== null
          ? Math.round(purchaseDebtNum * 100)
          : (editingAcquisitionFacts.originalPurchaseDebtCents ?? null),
        vehicleArrangementType: editingAcquisitionFacts.vehicleArrangementType,
        // OPEN-ITEMS 30: kind of vehicle (empty = passenger car)
        taxVehicleClass: editingAcquisitionFacts.taxVehicleClass ?? null,
        // Send selected value, preserve existing if empty, null if never had a value
        vehicleConditionAtAcquisition: vehicleConditionInput != null
          ? vehicleConditionInput
          : (editingAcquisitionFacts.vehicleConditionAtAcquisition ?? null),
        // Send TRUE/FALSE, preserve existing if empty, null if never had a value
        hadNonTradeUseBeforeTrade: hadNonTradeUseInput !== undefined
          ? hadNonTradeUseInput
          : (editingAcquisitionFacts.hadNonTradeUseBeforeTrade ?? null),
        expectedRemainingUsefulLifeYears: expectedRemainingUsefulLifeYearsInput ? parseInt(expectedRemainingUsefulLifeYearsInput) : null,
        // Use validated market value, null if empty
        marketValueAtTradeUseCents: marketValueNum !== null
          ? Math.round(marketValueNum * 100)
          : null,
      };

      // F6: a leased company car - these answers are only for wear-and-tear
      if (isLeasedCompanyCar) {
        factsData.vehicleConditionAtAcquisition = null;
        factsData.hadNonTradeUseBeforeTrade = null;
        factsData.expectedRemainingUsefulLifeYears = null;
        factsData.marketValueAtTradeUseCents = null;
      }

      // Handle section 11(e) base confirmation - use validated values
      const acquisitionCostCents = acquisitionCostNum !== null
        ? (acquisitionCostNum > 0 ? Math.round(acquisitionCostNum * 100) : undefined)
        : undefined;

      // When prior non-trade use is TRUE, backend derives Section 11(e) base server-side
      // Do NOT send section11eBaseValueCents or section11eBaseBasis - omit entirely
      const isPriorNonTradeUse = factsData.hadNonTradeUseBeforeTrade === true;

      if (!isPriorNonTradeUse) {
        if (confirmExistingAcquisitionCost && acquisitionCostCents) {
          // User confirms existing acquisition cost as the section 11(e) base
          factsData.section11eBaseValueCents = acquisitionCostCents;
          factsData.section11eBaseBasis = 'DIRECT_ACQUISITION_COST';
        } else if (section11eBaseNum !== null) {
          // User enters a different corrected section 11(e) base
          factsData.section11eBaseValueCents = Math.round(section11eBaseNum * 100);
          factsData.section11eBaseBasis = 'DIRECT_ACQUISITION_COST';
        } else {
          // Preserve existing section 11(e) values if no user action, or null if never set
          factsData.section11eBaseValueCents = editingAcquisitionFacts.section11eBaseValueCents ?? null;
          factsData.section11eBaseBasis = editingAcquisitionFacts.section11eBaseBasis ?? null;
        }
      }
      // else: omit section11eBaseValueCents and section11eBaseBasis entirely for prior non-trade use

      const response = await apiFetch(`/vehicles/${selectedVehicleId}/acquisition-facts`, {
        method: 'PUT',
        body: JSON.stringify(factsData),
      });

      if (response.ok) {
        const data = await response.json();
        setAcquisitionFacts(data);
        setEditingAcquisitionFacts(data);
        // Refresh comparison results after saving acquisition facts
        await fetchComparisonResults();
        // Recalculate tax summary to update TOTAL TAX DEDUCTIBLE
        await handleCalculate();
      } else {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to save acquisition facts');
      }
    } catch (err) {
      setError(reasonOf(err, 'Failed to save acquisition facts'));
    } finally {
      setSavingAcquisitionFacts(false);
    }
  };

  const fetchComparisonResults = async (preferredMethod?: string, silent?: boolean) => {
    setComparisonWarnings([]);
    if (!selectedVehicleId || !selectedTaxYear) return;

    console.log("=== Fetching comparison results for vehicle:", selectedVehicleId, "===");

    setComparisonLoading(true);
    if (!silent) setError(null);
    try {
      const url = `/vehicles/${selectedVehicleId}/tax-profiles/tax-calculations?taxYear=${backendTaxYear}`;
      console.log("Comparison request URL:", url);
      const response = await apiFetch(url);
      if (response.ok) {
        const data: TaxComparisonResponse = await response.json();
        console.log("Comparison response:", data);
        // Store comparison warnings
        setComparisonWarnings(data.dataQualityWarnings || []);
        // Map camelCase response keys to SCREAMING_SNAKE_CASE enum names
        const keyToEnum: Record<string, string> = {
          actualCosts: 'ACTUAL_COSTS',
          sarsCostScale: 'SARS_COST_SCALE',
          simplifiedReimbursement: 'SIMPLIFIED_REIMBURSIVE',
        };
        const results = Object.entries(data.results || {}).map(([key, result]) => ({
          ...result,
          method: keyToEnum[key] || key,
        }));
        setComparisonResults(results);
        // Auto-select method: preferredMethod wins, then current selectedMethod if eligible,
        // then profile default if eligible, then first eligible
        if (preferredMethod) {
          const preferredEligible = results.find((r) => r.method === preferredMethod && r.eligible);
          if (preferredEligible) {
            setSelectedMethod(preferredEligible.method);
          } else {
            const firstEligible = results.find((r) => r.eligible);
            if (firstEligible) {
              setSelectedMethod(firstEligible.method);
            }
          }
        } else {
          // Try to keep current selectedMethod if still eligible
          const currentEligible = results.find((r) => r.method === selectedMethod && r.eligible);
          if (currentEligible) {
            setSelectedMethod(currentEligible.method);
          } else {
            // Try profile default if eligible
            // OPEN-ITEMS 49: only use the default of the profile that belongs to the car on screen
            const defaultMethod = vehicleTaxProfile?.vehicleId === selectedVehicleId ? vehicleTaxProfile?.defaultCalculationMethod : undefined;
            if (defaultMethod) {
              const defaultEligible = results.find((r) => r.method === defaultMethod && r.eligible);
              if (defaultEligible) {
                setSelectedMethod(defaultEligible.method);
              } else {
                const firstEligible = results.find((r) => r.eligible);
                if (firstEligible) {
                  setSelectedMethod(firstEligible.method);
                }
              }
            } else {
              const firstEligible = results.find((r) => r.eligible);
              if (firstEligible) {
                setSelectedMethod(firstEligible.method);
              }
            }
          }
        }
      } else if (response.status === 404) {
        // No tax profile exists for this vehicle
        setComparisonWarnings([]);
        if (!silent) setError("A tax profile is required to compare tax calculation methods. Please set up a tax profile for this vehicle first.");
      } else {
        setComparisonWarnings([]);
        if (!silent) setError("Failed to fetch tax comparison results");
      }
    } catch (err) {
      setComparisonWarnings([]);
      if (!silent) setError(isNotFoundError(err) ? "A tax profile is required to compare tax calculation methods. Please set up a tax profile for this vehicle first." : "Failed to fetch tax comparison results");
    } finally {
      setComparisonLoading(false);
    }
  };

  const handleCalculate = async () => {
    if (!selectedVehicleId || !selectedTaxYear) return;

    setCalculateLoading(true);
    setError(null);
    try {
      const response = await apiFetch(
        `/tax-year-summaries/calculate/vehicle/${selectedVehicleId}/tax-year/${backendTaxYear}`,
        {
          method: "POST",
        }
      );
      if (response.ok) {
        const data = await response.json();
        setTaxSummary(data);
      } else {
        setError("Failed to calculate tax summary");
      }
    } catch (err) {
      setError(reasonOf(err, "Failed to calculate tax summary"));
    } finally {
      setCalculateLoading(false);
    }
  };

  const handleSarsExport = async (exportType: 'submission' | 'enhanced', overrideMethod?: string) => {
    if (!selectedVehicleId || !selectedTaxYear) return;

    setExportLoading(true);
    setError(null);
    try {
      const endpoint = exportType === 'submission'
        ? '/exports/sars-submission'
        : '/exports/sars-logbook/enhanced';

      const requestData = {
        vehicleId: selectedVehicleId,
        taxYear: backendTaxYear,
        organizationId: user?.organizationId,
        calculationMethod: toBackendCalculationMethod(overrideMethod || selectedMethod), // Use backend enum value
        format: sarsFormat, // OPEN-ITEMS 37: backend requires format (missing -> HTTP 500)
      };

      const response = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(requestData),
      });

      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const ext = sarsFormat === 'PDF' ? 'pdf' : sarsFormat === 'HTML' ? 'html' : 'xlsx';
        const docName = exportType === 'submission' ? 'SARS-eFiling' : 'SARS-Travel-Logbook';
        const registration = selectedVehicle?.registrationNumber?.replace(/\s/g, '-') || selectedVehicleId;
        a.download = `${docName}-${registration}-${backendTaxYear}${overrideMethod ? `-${overrideMethod}` : ''}.${ext}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      } else {
        const errorData = await response.json();
        setError(errorData.error || `Failed to export ${exportType}`);
      }
    } catch (err) {
      setError(reasonOf(err, `Failed to export ${exportType}`));
    } finally {
      setExportLoading(false);
    }
  };

  const handleExport = async (overrideMethod?: string) => {
    if (!selectedVehicleId || !selectedTaxYear || !selectedMethod) return;

    setExportLoading(true);
    setError(null);
    try {
      const methodToUse = toBackendCalculationMethod(overrideMethod || selectedMethod);
      const response = await apiFetch("/exports/export", {
        method: "POST",
        body: JSON.stringify({
          vehicleId: selectedVehicleId,
          taxYear: backendTaxYear,
          calculationMethod: methodToUse,
          format: selectedExportFormat,
        }),
      });
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const extensionMap: Record<string, string> = {
          EXCEL: "xlsx",
          PDF: "pdf",
          CSV: "csv",
          HTML: "html",
        };
        const extension = extensionMap[selectedExportFormat] || selectedExportFormat.toLowerCase();
        a.download = `tax-export-${selectedVehicleId}-${selectedTaxYear}${overrideMethod ? `-${overrideMethod}` : ''}.${extension}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      } else {
        let message = "Failed to export tax data";
        try {
          const errorData = await response.json();
          if (errorData?.error) {
            message = errorData.error;
          } else if (errorData?.message) {
            message = errorData.message;
          }
        } catch {
          // no JSON body - keep the general message
        }
        setError(message);
      }
    } catch (err) {
      setError(reasonOf(err, "Failed to export tax data"));
    } finally {
      setExportLoading(false);
    }
  };

  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId);

  // OPEN-ITEMS 29: the summary cards use one car's tax profile wording only in the single-vehicle view
  const profileForView = viewMode === 'individual' ? vehicleTaxProfile : null;
  const combinedSummary = allTaxSummaries.length > 0 ? {
    totalKm: allTaxSummaries.reduce((sum, s) => sum + (s.totalKm || 0), 0),
    businessKm: allTaxSummaries.reduce((sum, s) => {
      // Skip Tracking Only vehicles from tax-deduction KM sum
      if (vehicleTaxpayerTypes[s.vehicleId] === 'TRACKING_ONLY') return sum;
      return sum + (s.businessKm || 0);
    }, 0),
    privateKm: allTaxSummaries.reduce((sum, s) => sum + (s.privateKm || 0), 0),
    unclassifiedLoggedKm: allTaxSummaries.reduce((sum, s) => sum + (s.unclassifiedLoggedKm || 0), 0),
    unloggedKm: allTaxSummaries.reduce((sum, s) => sum + (s.unloggedKm || 0), 0),
    businessPercentage: (() => {
      const totalKm = allTaxSummaries.reduce((sum, s) => sum + (s.totalKm || 0), 0);
      const businessKm = allTaxSummaries.reduce((sum, s) => {
        // Skip Tracking Only vehicles from tax-deduction KM sum
        if (vehicleTaxpayerTypes[s.vehicleId] === 'TRACKING_ONLY') return sum;
        return sum + (s.businessKm || 0);
      }, 0);
      return totalKm > 0 ? (businessKm / totalKm) * 100 : 0;
    })(),
    qualifyingCurrentExpenseCents: allTaxSummaries.reduce((sum, s) => {
      // Skip Tracking Only vehicles from tax-deduction expenses sum
      if (vehicleTaxpayerTypes[s.vehicleId] === 'TRACKING_ONLY') return sum;
      return sum + (s.qualifyingCurrentExpenseCents || 0);
    }, 0),
    capitalOrAllowanceReviewCents: allTaxSummaries.reduce((sum, s) => sum + (s.capitalOrAllowanceReviewCents || 0), 0),
    uncategorizedExpenseCents: allTaxSummaries.reduce((sum, s) => sum + (s.uncategorizedExpenseCents || 0), 0),
    vatRemovedCents: allTaxSummaries.reduce((sum, s) => sum + (s.vatRemovedCents || 0), 0),
    dataQualityWarnings: allTaxSummaries.flatMap(s => s.dataQualityWarnings || []),
    distanceSource: "Combined",
  } : null;

  // OPEN-ITEMS 90(a): no figures while a step is open, and not for a Tracking Only car (no tax claim). In a tax year that is over
  // only the closing odometer can still be a step.
  const isRunningTaxYear = selectedTaxYear === taxYears[0];
  const selectedCar = {
    vehicleId: selectedVehicleId,
    registration: selectedVehicle?.registrationNumber ?? 'this car',
    hasOpeningReading: taxSummary?.openingOdometer != null,
    hasTaxProfile: vehicleTaxProfile != null,
  };
  const selectedCarChecked = profileCheckedFor === selectedVehicleId && taxSummary?.vehicleId === selectedVehicleId;
  const stepsApplyToSelectedCar = !(selectedCarChecked && vehicleTaxProfile?.taxpayerType === 'TRACKING_ONLY');
  const openSteps = stepsApplyToSelectedCar && selectedCarChecked && taxSteps.checked
    ? taxSteps.stepsOf(selectedCar, selectedTaxYear, isRunningTaxYear)
    : [];
  const carsToFix = taxSteps.checked && !loading
    ? allTaxSummaries
        .filter((s) => vehicleTaxpayerTypes[s.vehicleId] !== 'TRACKING_ONLY')
        .map((s) => {
          const car = {
            vehicleId: s.vehicleId,
            registration: vehicles.find((v) => v.id === s.vehicleId)?.registrationNumber ?? 'Unknown Vehicle',
            hasOpeningReading: s.openingOdometer != null,
            hasTaxProfile: vehicleTaxpayerTypes[s.vehicleId] !== undefined,
          };
          return { car, steps: taxSteps.stepsOf(car, selectedTaxYear, isRunningTaxYear) };
        })
        .filter((entry) => entry.steps.length > 0)
    : [];
  const showFigures = !isRunningTaxYear
    ? (viewMode === 'individual' ? openSteps.length === 0 : carsToFix.length === 0)
    : (viewMode === 'individual'
      ? !stepsApplyToSelectedCar || (selectedCarChecked && taxSteps.checked && openSteps.length === 0)
      : taxSteps.checked && !loading && carsToFix.length === 0);
  const recalculateEverything = async () => {
    await taxSteps.refresh();
    if (!taxSummary) return; // nothing was calculated for this car yet
    await handleCalculate();
    if (vehicleTaxProfile) await fetchComparisonResults(undefined, true);
  };
  const afterStepFixed = async () => {
    await recalculateEverything();
    fixedOnThisPage.current = true;
  };

  const formatZAR = (value: number) => {
    return new Intl.NumberFormat("en-ZA", {
      style: "currency",
      currency: "ZAR",
    }).format(value);
  };

  const transformWarningForTrackingOnly = (warning: string): string => {
    if (!vehicleTaxProfile || vehicleTaxProfile.taxpayerType !== 'TRACKING_ONLY') {
      return warning;
    }

    // Transform tax-specific warnings to tracking-neutral language
    if (warning.includes('accurate tax-year total')) {
      return warning.replace(
        'Running estimate: Total KM based on logged trips (no closing odometer or fuel entries available). Set closing odometer verification for accurate tax-year total.',
        'Running estimate: Total KM is based on logged trips because no reliable closing odometer or fuel evidence is available.'
      );
    }

    if (warning.includes('tax-year opening and closing odometer')) {
      return warning.replace(
        'Reliable tax-year opening and closing odometer readings were not found. The business percentage is based only on logged trips.',
        'Reliable opening and closing odometer readings were not found. Distance totals and business kilometre share are based on logged trips.'
      );
    }

    if (warning.includes('require tax treatment review')) {
      return warning.replace(
        /Uncategorized vehicle expenses of R([\d.,]+) require tax treatment review and are not included in qualifying current expenses\./,
        'Uncategorized vehicle expenses of R$1 still need classification.'
      );
    }

    if (warning.includes('Capital or allowance-review expenses require separate tax treatment review')) {
      return 'Capital or allowance-review expenses require separate review.';
    }

    return warning;
  };

  if (taxSummarySwitchedOff) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold tracking-tight">Tax Summary</h1>
        <Card>
          <CardContent className="p-6">
            <p className="font-medium">Tax Summary is switched off for your role.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Ask the account owner if you need to see it.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Tax Summary</h1>
          <p className="text-muted-foreground">
            {isFleetMode ? "Fleet tax year summaries and optimization" : "Individual tax year summaries and data quality information"}
          </p>
        </div>
        {/* Phase 8: Organization mode indicator */}
        <Badge variant={isFleetMode ? "default" : "secondary"}>
          {isFleetMode ? "Fleet Mode" : "Solo Mode"}
        </Badge>
      </div>

      {isLowAssistant && (
        <p className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          You can look at the Tax Summary, but you cannot change anything here. Ask the account owner if something must be changed.
        </p>
      )}

      {/* OPEN-ITEMS 90(a): what must be done first, in the right order */}
      {viewMode === 'individual' && !loading && (
        <TaxSummarySteps
          key={selectedVehicleId}
          car={selectedCar}
          steps={openSteps}
          recurringAlert={taxSteps.recurringOf(selectedVehicleId)}
          driftAlert={taxSteps.driftOf(selectedVehicleId)}
          closingAlert={taxSteps.closingOf(selectedVehicleId, selectedTaxYear)}
          mayFix={!isLowAssistant}
          onGoToProfile={() => document.getElementById('tax-profile')?.scrollIntoView({ behavior: 'smooth' })}
          onFixed={afterStepFixed}
        />
      )}
      {viewMode === 'combined' && (
        <TaxSummaryCarsToFix
          cars={carsToFix}
          onOpenCar={(vehicleId) => {
            handleVehicleChange(vehicleId);
            setViewMode('individual');
          }}
        />
      )}
      {isRunningTaxYear && taxSteps.failed && !taxSteps.checked && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive p-4">
          <p className="text-sm text-destructive">The app could not check the odometer warnings, so no tax figures are shown.</p>
          <Button size="sm" variant="outline" onClick={() => taxSteps.refresh()}>Try again</Button>
        </div>
      )}

      {/* Filters */}
      <Card className="dark:border-gray-700 dark:bg-gray-800">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 dark:text-gray-100">
            <Car className="h-5 w-5" />
            Vehicle & Tax Year Selection
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row md:flex-wrap gap-4 items-start">
            <div className="w-full md:flex-1 md:min-w-[18rem]">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">View Mode</legend>
                <div className="flex gap-2" role="radiogroup" aria-label="View Mode">
                  <Button
                    variant={viewMode === 'individual' ? 'default' : 'outline'}
                    onClick={() => setViewMode('individual')}
                    className="flex-1"
                    role="radio"
                    aria-checked={viewMode === 'individual'}
                  >
                    Individual Vehicle
                  </Button>
                  <Button
                    variant={viewMode === 'combined' ? 'default' : 'outline'}
                    onClick={() => setViewMode('combined')}
                    className="flex-1"
                    role="radio"
                    aria-checked={viewMode === 'combined'}
                  >
                    Combined Total
                  </Button>
                </div>
              </fieldset>
            </div>
            {viewMode === 'individual' && (
              <div className="w-full md:flex-1 md:min-w-[18rem]">
                <label htmlFor="vehicle-select" className="text-sm font-medium mb-2 block">Vehicle</label>
                <Select value={selectedVehicleId} onValueChange={handleVehicleChange} name="vehicle">
                  <SelectTrigger id="vehicle-select" name="vehicle-select">
                    <SelectValue placeholder="Select a vehicle" />
                  </SelectTrigger>
                  <SelectContent>
                  {vehicles.map((vehicle) => (
                    <SelectItem key={vehicle.id} value={vehicle.id}>
                      {vehicle.registrationNumber} - {vehicle.make} {vehicle.model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            )}
            <div className="w-full md:w-48">
              <label htmlFor="tax-year-select" className="text-sm font-medium mb-2 block">Tax Year</label>
              <Select value={selectedTaxYear.toString()} onValueChange={(v) => setSelectedTaxYear(parseInt(v))} name="tax-year">
                <SelectTrigger id="tax-year-select" name="tax-year-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {taxYears.map((year) => (
                    <SelectItem key={year} value={year.toString()}>
                      {formatTaxYear(year)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {viewMode === 'individual' && (
              <div className="w-full md:w-64">
                <label htmlFor="temporary-closing-odometer" className="text-sm font-medium mb-2 block">Temporary Closing Odometer</label>
                <div className="flex gap-2">
                  <input
                    id="temporary-closing-odometer"
                    type="number"
                    value={temporaryClosingOdometer || ''}
                    onChange={(e) => setTemporaryClosingOdometer(e.target.value ? parseInt(e.target.value) : null)}
                    className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none [appearance:textfield]"
                    placeholder="Enter odometer"
                  />
                  {!isLowAssistant && (
                  <Button
                    onClick={saveTemporaryOdometer}
                    disabled={savingTemporaryOdometer}
                    className="min-w-[60px] px-3 text-xs"
                    size="sm"
                  >
                    {savingTemporaryOdometer ? 'Saving...' : 'Save'}
                  </Button>
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-1 dark:text-gray-400">
                  {temporaryClosingText(taxSummary)}
                </p>
              </div>
            )}
            {viewMode === 'individual' && (
              (vehicleTaxProfile?.taxpayerType === 'EMPLOYEE' && vehicleTaxProfile?.compensationType === 'TRAVEL_ALLOWANCE')
              || comparisonResults.some((r) => (r.ineligibilityReason || '').includes('IRP5 (code 3701)'))
            ) && (
              <div className="w-full md:w-64">
                <label htmlFor="travel-allowance" className="text-sm font-medium mb-2 block">Travel allowance received (IRP5 code 3701)</label>
                <div className="flex gap-2">
                  <input
                    id="travel-allowance"
                    type="text"
                    inputMode="decimal"
                    value={travelAllowanceInput}
                    onChange={(e) => setTravelAllowanceInput(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
                    placeholder="e.g. 85000.00"
                  />
                  {!isLowAssistant && (
                  <Button onClick={saveTravelAllowance} disabled={savingTravelAllowance} className="min-w-[60px] px-3 text-xs" size="sm">
                    {savingTravelAllowance ? 'Saving...' : 'Save'}
                  </Button>
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-1 dark:text-gray-400">
                  The full amount on your IRP5 for this tax year under code 3701 - not the 80% taxable part under code 4582. Your claim cannot be more than this. Leave empty and Save to clear it.
                  {' '}Did your employer also pay you back per km? Then add the amounts under codes 3702 and 3722 to it.
                </p>
                {taxSummary?.travelAllowanceCents == null && (
                  <p className="text-xs text-amber-600 mt-1 dark:text-amber-400">
                    Not entered yet - no claim can be shown until you enter it.
                  </p>
                )}
              </div>
            )}
            {/* OPEN-ITEMS 58B: employee who is paid back per km */}
            {viewMode === 'individual' && (
              (vehicleTaxProfile?.taxpayerType === 'EMPLOYEE' && vehicleTaxProfile?.compensationType === 'REIMBURSEMENT')
              || comparisonResults.some((r) => (r.ineligibilityReason || '').startsWith('Enter the rate per km your employer paid'))
            ) && (
              <div className="w-full md:w-64">
                <label htmlFor="reimbursement-rate" className="text-sm font-medium mb-2 block">Rate per km your employer paid</label>
                <div className="flex gap-2">
                  <input
                    id="reimbursement-rate"
                    type="text"
                    inputMode="decimal"
                    value={reimbursementRateInput}
                    onChange={(e) => setReimbursementRateInput(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
                    placeholder="e.g. 4.95"
                  />
                  {!isLowAssistant && (
                  <Button onClick={saveReimbursementRate} disabled={savingReimbursementRate} className="min-w-[60px] px-3 text-xs" size="sm">
                    {savingReimbursementRate ? 'Saving...' : 'Save'}
                  </Button>
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-1 dark:text-gray-400">
                  In rand, for this tax year. It decides whether there is something to claim. Leave empty and Save to clear it.
                  {' '}Do you also get a fixed travel allowance? Then choose Travel Allowance as Compensation Type below and enter the amounts under IRP5 codes 3701, 3702 and 3722 together.
                </p>
                {taxSummary?.reimbursementRateCentsPerKm == null && (
                  <p className="text-xs text-amber-600 mt-1 dark:text-amber-400">
                    Not entered yet - no claim can be shown until you enter it.
                  </p>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Vehicle Tax Profile Configuration */}
      {viewMode === 'individual' && (
        <Card id="tax-profile" className="scroll-mt-20 dark:border-gray-700 dark:bg-gray-800">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 dark:text-gray-100">
              <Car className="h-5 w-5" />
              Vehicle Tax Profile Configuration
            </CardTitle>
            {!isLowAssistant && <GuideHint topic="tax" item="tax-profile" about="Tax profile" />}
          </CardHeader>
          <CardContent>
            {!vehicleTaxProfile && (
              <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-md dark:bg-yellow-950 dark:border-yellow-900">
                <p className="text-sm text-yellow-800 dark:text-yellow-200">
                  No tax profile set up for this vehicle. Set up a tax profile to configure tax calculation methods and odometer baselines.
                </p>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {editingProfile.taxpayerType !== 'TRACKING_ONLY' && (
                <>
                  <div className="space-y-2">
                    <label htmlFor="vehicle-cost" className="text-sm font-medium dark:text-gray-300">Vehicle Cost (ZAR) *</label>
                    <input
                      id="vehicle-cost"
                      name="vehicle-cost"
                      type="text"
                      inputMode="decimal"
                      value={vehicleCostInput}
                      onChange={(e) => {
                        const value = e.target.value.replace(/[^0-9.]/g, '');
                        setVehicleCostInput(value);
                        setEditingProfile({ ...editingProfile, vehicleCostCents: value ? Math.round(parseFloat(value) * 100) : 0 });
                      }}
                      onBlur={(e) => {
                        if (e.target.value) {
                          const numValue = parseFloat(e.target.value);
                          setVehicleCostInput(numValue.toFixed(2));
                          setEditingProfile({ ...editingProfile, vehicleCostCents: Math.round(numValue * 100) });
                        }
                      }}
                      className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                      placeholder="e.g., 250000.00"
                      required
                    />
                    <p className="text-xs text-gray-500 dark:text-gray-400">Total vehicle cost including VAT (purchase price + accessories).</p>
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="datePlacedInBusinessUse" className="text-sm font-medium dark:text-gray-300">
                      {editingProfile.taxpayerType === 'EMPLOYEE'
                        ? 'Original Vehicle Acquisition Date *'
                        : 'Date Placed in Business Use *'}
                    </label>
                    <input
                      type="date"
                      id="datePlacedInBusinessUse"
                      name="datePlacedInBusinessUse"
                      value={editingProfile.datePlacedInBusinessUse || ''}
                      onChange={(e) => setEditingProfile({ ...editingProfile, datePlacedInBusinessUse: e.target.value })}
                      className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                      max={toLocalDateString()}
                      required
                    />
                    {editingProfile.taxpayerType === 'EMPLOYEE' ? (
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        The date you originally purchased or acquired this vehicle. This is used to calculate the 7-year wear-and-tear period for Section 8(1)(b) travel allowance deductions.
                      </p>
                    ) : (
                      <p className="text-xs text-gray-500 dark:text-gray-400">When this vehicle was first used for business purposes. Filled in from the first business trip only when the profile is first created - check it if your first business trip changes (wear-and-tear is counted from this date).</p>
                    )}
                  </div>
                </>
              )}
              <div className="space-y-2">
                <label htmlFor="taxpayer-type" className="text-sm font-medium dark:text-gray-300">Taxpayer Type *</label>
                <Select
                  name="taxpayer-type"
                  value={editingProfile.taxpayerType || 'EMPLOYEE'}
                  onValueChange={(value) => {
                    const newProfile = { ...editingProfile, taxpayerType: value as any };
                    // Normalize to valid Sole Proprietor values when switching to SOLE_PROPRIETOR
                    if (isOwnBusinessType(value)) {
                      newProfile.fuelBorneBy = 'SELF';
                      newProfile.maintenanceBorneBy = 'SELF';
                      newProfile.compensationType = undefined;
                      newProfile.isCompanyProvidedVehicle = false;
                      // Set default calculation method to ACTUAL_COSTS if current is not eligible for Sole Proprietor
                      if (newProfile.defaultCalculationMethod === 'SIMPLIFIED_REIMBURSIVE' || newProfile.defaultCalculationMethod === 'SARS_COST_SCALE' || !newProfile.defaultCalculationMethod) {
                        newProfile.defaultCalculationMethod = 'ACTUAL_COSTS';
                      }
                    }
                    // Normalize to valid Employee values when switching to EMPLOYEE
                    if (value === 'EMPLOYEE') {
                      if (editingProfile.taxpayerType === 'COMPANY' || (isFleetMode && editingProfile.taxpayerType === 'SOLE_PROPRIETOR')) {
                        newProfile.recipientUserId = undefined; // F6: that car was kept under the account owner - choose the employee again
                      }
                      if (!newProfile.compensationType) {
                        newProfile.compensationType = 'TRAVEL_ALLOWANCE';
                      }
                      if (!newProfile.fuelBorneBy || newProfile.fuelBorneBy === 'SELF') {
                        newProfile.fuelBorneBy = 'EMPLOYEE';
                      }
                      if (!newProfile.maintenanceBorneBy || newProfile.maintenanceBorneBy === 'SELF') {
                        newProfile.maintenanceBorneBy = 'EMPLOYEE';
                      }
                      if (newProfile.compensationType === 'REIMBURSEMENT') {
                        newProfile.defaultCalculationMethod = 'SIMPLIFIED_REIMBURSIVE';
                      } else if (newProfile.defaultCalculationMethod !== 'ACTUAL_COSTS' && newProfile.defaultCalculationMethod !== 'SARS_COST_SCALE') {
                        newProfile.defaultCalculationMethod = 'ACTUAL_COSTS';
                      }
                    }
                    // Not saved yet: the first business trip is only filled in for an own business
                    if (!vehicleTaxProfile?.id) {
                      const first = firstBusinessTripDate.current;
                      if (isOwnBusinessType(value) && !newProfile.datePlacedInBusinessUse) newProfile.datePlacedInBusinessUse = first;
                      if (value === 'EMPLOYEE' && newProfile.datePlacedInBusinessUse === first) newProfile.datePlacedInBusinessUse = '';
                    }
                    setEditingProfile(newProfile);
                  }}
                >
                  <SelectTrigger id="taxpayer-type" name="taxpayer-type" className="dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {!isFleetMode && <SelectItem value="TRACKING_ONLY">Tracking Only / No Tax Claim</SelectItem>}
                    <SelectItem value="EMPLOYEE">Employee</SelectItem>
                    {(!isFleetMode || isBusinessFleet) && <SelectItem value="SOLE_PROPRIETOR">Sole Proprietor / Self-employed</SelectItem>}
                    {!isSoloMode && !isBusinessFleet && <SelectItem value="COMPANY">Company</SelectItem>}
                  </SelectContent>
                </Select>
                {isFleetMode && editingProfile.taxpayerType === 'SOLE_PROPRIETOR' && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">The owner of this account is the taxpayer for this vehicle.</p>
                )}
              </div>
              {(editingProfile.taxpayerType === 'EMPLOYEE' || (editingProfile.taxpayerType === 'SOLE_PROPRIETOR' && !isFleetMode)) && (
                <div className="space-y-2">
                  <label htmlFor="recipient-user" className="text-sm font-medium dark:text-gray-300">Taxpayer / SARS Recipient *</label>
                  <Select
                    name="recipient-user"
                    value={editingProfile.recipientUserId || ''}
                    onValueChange={(value) => setEditingProfile({ ...editingProfile, recipientUserId: value })}
                  >
                    <SelectTrigger id="recipient-user" name="recipient-user" className="max-w-full dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
                      <SelectValue placeholder="Select recipient" />
                    </SelectTrigger>
                    <SelectContent>
                      {taxpayerChoices.map((orgUser) => (
                        <SelectItem key={orgUser.id} value={orgUser.id}>
                          {orgUser.firstName} {orgUser.lastName} ({orgUser.email})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    The natural person who is the SARS tax recipient for this vehicle.
                  </p>
                </div>
              )}
              {!isOwnBusinessType(editingProfile.taxpayerType) && editingProfile.taxpayerType !== 'TRACKING_ONLY' && (
                <div className="space-y-2">
                  <label htmlFor="compensation-type" className="text-sm font-medium dark:text-gray-300">Compensation Type *</label>
                  <Select
                    name="compensation-type"
                    value={editingProfile.compensationType || 'TRAVEL_ALLOWANCE'}
                    onValueChange={(value) => {
                      const next = { ...editingProfile, compensationType: value as any };
                      // Keep the calculation method valid for the chosen compensation type
                      if (value === 'REIMBURSEMENT') {
                        next.defaultCalculationMethod = 'SIMPLIFIED_REIMBURSIVE';
                      } else if (next.defaultCalculationMethod !== 'ACTUAL_COSTS' && next.defaultCalculationMethod !== 'SARS_COST_SCALE') {
                        next.defaultCalculationMethod = 'ACTUAL_COSTS';
                      }
                      setEditingProfile(next);
                    }}
                  >
                    <SelectTrigger id="compensation-type" name="compensation-type" className="dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TRAVEL_ALLOWANCE">Travel Allowance</SelectItem>
                      <SelectItem value="REIMBURSEMENT">Reimbursement</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              {editingProfile.taxpayerType !== 'TRACKING_ONLY' && (
                <>
                  {isOwnBusinessType(editingProfile.taxpayerType) ? (
                    <>
                      {editingProfile.taxpayerType === 'SOLE_PROPRIETOR' && (
                        <>
                          <div className="space-y-2">
                            <span className="text-sm font-medium dark:text-gray-300">Fuel Borne By: Self (Sole Proprietor)</span>
                          </div>
                          <div className="space-y-2">
                            <span className="text-sm font-medium dark:text-gray-300">Maintenance Borne By: Self (Sole Proprietor)</span>
                          </div>
                        </>
                      )}
                      <div className="space-y-2">
                        <div className="flex items-center space-x-2">
                          <input
                            type="checkbox"
                            id="vat-registered"
                            checked={editingProfile.taxpayerVatRegistered || false}
                            onChange={(e) => setEditingProfile({ ...editingProfile, taxpayerVatRegistered: e.target.checked })}
                            className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 dark:bg-gray-700 dark:border-gray-600"
                          />
                          <label htmlFor="vat-registered" className="text-sm font-medium dark:text-gray-300">
                            VAT registered
                          </label>
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          If registered, the VAT included in qualifying running costs is excluded from the deduction.
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <label htmlFor="fuel-borne-by" className="text-sm font-medium dark:text-gray-300">Fuel Borne By *</label>
                        <Select
                          name="fuel-borne-by"
                          value={editingProfile.fuelBorneBy || 'EMPLOYEE'}
                          onValueChange={(value) => setEditingProfile({ ...editingProfile, fuelBorneBy: value as any })}
                        >
                          <SelectTrigger id="fuel-borne-by" name="fuel-borne-by" className="dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="EMPLOYEE">Employee</SelectItem>
                            <SelectItem value="EMPLOYER">Employer</SelectItem>
                            <SelectItem value="SELF">Self (Sole Proprietor)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <label htmlFor="maintenance-borne-by" className="text-sm font-medium dark:text-gray-300">Maintenance Borne By *</label>
                        <Select
                          name="maintenance-borne-by"
                          value={editingProfile.maintenanceBorneBy || 'EMPLOYEE'}
                          onValueChange={(value) => setEditingProfile({ ...editingProfile, maintenanceBorneBy: value as any })}
                        >
                          <SelectTrigger id="maintenance-borne-by" name="maintenance-borne-by" className="dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="EMPLOYEE">Employee</SelectItem>
                            <SelectItem value="EMPLOYER">Employer</SelectItem>
                            <SelectItem value="SELF">Self (Sole Proprietor)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}
                </>
              )}
              {editingProfile.taxpayerType !== 'TRACKING_ONLY' && (
                <div className="space-y-2">
                  <label htmlFor="default-calculation-method" className="text-sm font-medium dark:text-gray-300">Calculation Method *</label>
                  <Select
                    name="default-calculation-method"
                    value={editingProfile.defaultCalculationMethod || 'ACTUAL_COSTS'}
                    onValueChange={(value) => setEditingProfile({ ...editingProfile, defaultCalculationMethod: value as any })}
                  >
                    <SelectTrigger id="default-calculation-method" name="default-calculation-method" className="dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {editingProfile.taxpayerType === 'EMPLOYEE' && editingProfile.compensationType === 'TRAVEL_ALLOWANCE' && (
                        <>
                          <SelectItem value="ACTUAL_COSTS">Actual Costs</SelectItem>
                          <SelectItem value="SARS_COST_SCALE">SARS Cost Scale</SelectItem>
                        </>
                      )}
                      {editingProfile.taxpayerType === 'EMPLOYEE' && editingProfile.compensationType === 'REIMBURSEMENT' && (
                        <>
                          <SelectItem value="SIMPLIFIED_REIMBURSIVE">Simplified Reimbursive (SARS Prescribed Rate)</SelectItem>
                          <SelectItem value="ACTUAL_COSTS">Actual Costs (only when paid above the SARS rate)</SelectItem>
                          <SelectItem value="SARS_COST_SCALE">SARS Cost Scale (only when paid above the SARS rate)</SelectItem>
                        </>
                      )}
                      {editingProfile.taxpayerType === 'SOLE_PROPRIETOR' && (
                        <SelectItem value="ACTUAL_COSTS">Actual Costs</SelectItem>
                      )}
                      {editingProfile.taxpayerType === 'COMPANY' && (
                        <SelectItem value="ACTUAL_COSTS">Actual Costs</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {editingProfile.taxpayerType !== 'TRACKING_ONLY' && !isOwnBusinessType(editingProfile.taxpayerType) && (
                <div className="space-y-2">
                  <label htmlFor="company-provided-vehicle" className="text-sm font-medium dark:text-gray-300">Company Provided Vehicle</label>
                  <div className="flex items-center gap-2">
                    <input
                      id="company-provided-vehicle"
                      name="company-provided-vehicle"
                      type="checkbox"
                      checked={editingProfile.isCompanyProvidedVehicle || false}
                      onChange={(e) => setEditingProfile({ ...editingProfile, isCompanyProvidedVehicle: e.target.checked })}
                      className="h-4 w-4"
                    />
                    <span className="text-sm dark:text-gray-300">
                      {editingProfile.isCompanyProvidedVehicle ? 'Yes (Fringe Benefit)' : 'No (Personal Vehicle)'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Company car (fringe benefit) changes how private use is displayed for tax purposes.</p>
                </div>
              )}
              {/* These two were only on the vehicle edit page */}
              <div className="space-y-2">
                <label htmlFor="profile-effective-from" className="text-sm font-medium dark:text-gray-300">Effective From</label>
                <input
                  type="date"
                  id="profile-effective-from"
                  name="profile-effective-from"
                  value={editingProfile.effectiveFrom || taxYearStart}
                  onChange={(e) => setEditingProfile({ ...editingProfile, effectiveFrom: e.target.value })}
                  className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                />
                <p className="text-xs text-gray-500 dark:text-gray-400">From this date the tax profile counts for the vehicle. Normally 1 March, the first day of the tax year.</p>
                {editingProfile.taxpayerType === 'EMPLOYEE' && (editingProfile.effectiveFrom || taxYearStart) > taxYearStart && (
                  <p role="status" className="text-xs text-amber-700 dark:text-amber-400">
                    This is later than {taxYearStart}. The SARS Cost Scale then counts only the days from this date, so the amount is lower.
                    Choose {taxYearStart}, unless this profile really starts later.
                  </p>
                )}
              </div>
              {editingProfile.taxpayerType === 'EMPLOYEE' && (
                <div className="space-y-2">
                  <div className="flex items-center space-x-2">
                    <input
                      type="checkbox"
                      id="covered-by-maintenance-plan"
                      name="covered-by-maintenance-plan"
                      checked={editingProfile.coveredByMaintenancePlan || false}
                      onChange={(e) => setEditingProfile({ ...editingProfile, coveredByMaintenancePlan: e.target.checked })}
                      className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 dark:bg-gray-700 dark:border-gray-600"
                    />
                    <label htmlFor="covered-by-maintenance-plan" className="text-sm font-medium dark:text-gray-300">
                      Covered by Maintenance Plan
                    </label>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    With a maintenance plan, the SARS Cost Scale does not add its maintenance rate per km.
                  </p>
                </div>
              )}
            </div>
            {!isLowAssistant && editingProfile.taxpayerType !== 'TRACKING_ONLY' && (
              <MissingPhotoNote
                className="mt-4"
                missing={[
                  !editingProfile.vehicleCostCents && 'the vehicle cost',
                  !editingProfile.datePlacedInBusinessUse && (editingProfile.taxpayerType === 'EMPLOYEE' ? 'the original acquisition date' : 'the date placed in business use'),
                ].filter(Boolean).join(' and ')}
              />
            )}
            <div className={isLowAssistant ? "hidden" : "mt-4 flex gap-2"}>
              <Button
                onClick={saveTaxProfile}
                disabled={savingProfile || (editingProfile.taxpayerType !== 'TRACKING_ONLY' && (!editingProfile.vehicleCostCents || !editingProfile.datePlacedInBusinessUse))}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {savingProfile ? 'Saving...' : vehicleTaxProfile ? 'Update Profile' : 'Create Profile'}
              </Button>
              {vehicleTaxProfile && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    if (vehicleTaxProfile?.id) {
                      if (!window.confirm("Delete the saved tax profile? This cannot be undone.")) {
                        return;
                      }
                      // Delete the profile from backend
                      const response = await apiFetch(`/vehicles/${selectedVehicleId}/tax-profiles/${vehicleTaxProfile.id}`, {
                        method: 'DELETE',
                      });
                      if (response.ok) {
                        // Fetch first business trip date for auto-population (same as never-saved path)
                        let firstBusinessDate = "";
                        try {
                          const tripsRes = await apiFetch(`/trips/vehicle/${selectedVehicleId}`);
                          if (tripsRes.ok) {
                            const trips = await tripsRes.json();
                            const businessTrips = Array.isArray(trips) ? trips.filter((t: any) => t.purpose === "BUSINESS") : [];
                            if (businessTrips.length > 0) {
                              const firstBusinessTrip = businessTrips.reduce((earliest: any, trip: any) =>
                                new Date(trip.tripDate) < new Date(earliest.tripDate) ? trip : earliest
                              );
                              firstBusinessDate = new Date(firstBusinessTrip.tripDate).toISOString().split('T')[0];
                            }
                          }
                        } catch (tripsError) {
                          console.error("Error fetching trips for auto-population:", tripsError);
                        }
                        // Preserve the current taxpayer type
                        const currentTaxpayerType = editingProfile.taxpayerType || 'EMPLOYEE';
                        // Clear to default empty state with preserved taxpayer type (same as never-saved path)
                        setVehicleTaxProfile(null);
                        setEditingProfile(newProfileForm(firstBusinessDate, currentTaxpayerType));
                        setVehicleCostInput('');
                        // Recalculate tax summary without profile
                        await handleCalculate();
                        // Clear comparison results
                        setComparisonResults([]);
                        setSelectedMethod("");
                      } else {
                        const errorData = await response.json();
                        setError(errorData.error || 'Failed to delete tax profile');
                      }
                    }
                  }}
                  disabled={savingProfile}
                >
                  Reset
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Acquisition Facts Card */}
      {viewMode === 'individual' && vehicleTaxProfile && vehicleTaxProfile.recipientUserId && isOwnBusinessType(vehicleTaxProfile.taxpayerType) && ( /* OPEN-ITEMS 29: never in the combined view (saving would change a hidden car) */
        <Card className="border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950">
          <CardHeader>
            <CardTitle className="text-green-900 dark:text-green-100">Acquisition Facts</CardTitle>
            {!isLowAssistant && <GuideHint topic="tax" item="acquisition" about="Acquisition Facts" />}
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="vehicle-arrangement" className="text-sm font-medium dark:text-gray-300">Vehicle Arrangement *</label>
                <Select
                  name="vehicle-arrangement"
                  value={editingAcquisitionFacts.vehicleArrangementType || 'OWNED'}
                  onValueChange={(value) => {
                    const newArrangement = value as any;
                    // Clear stale values when switching to LEASED
                    if (newArrangement === 'LEASED') {
                      setEditingAcquisitionFacts({
                        ...editingAcquisitionFacts,
                        vehicleArrangementType: newArrangement,
                        recipientAcquisitionDate: undefined,
                        recipientAcquisitionCostCents: undefined,
                        originalPurchaseDebtCents: null,
                      });
                      setAcquisitionCostInput('');
                      setPurchaseDebtInput('');
                    } else {
                      setEditingAcquisitionFacts({ ...editingAcquisitionFacts, vehicleArrangementType: newArrangement });
                    }
                  }}
                >
                  <SelectTrigger id="vehicle-arrangement" name="vehicle-arrangement" className="dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="OWNED">Owned</SelectItem>
                    {editingProfile.taxpayerType === 'SOLE_PROPRIETOR' ? (
                      <SelectItem value="LEASED" disabled>Leased (Not yet supported)</SelectItem>
                    ) : (
                      <SelectItem value="LEASED">Leased</SelectItem>
                    )}
                  </SelectContent>
                </Select>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {editingAcquisitionFacts.vehicleArrangementType === 'OWNED' 
                    ? 'Wear-and-tear may apply to owned vehicles. Lease payments are handled separately for leased vehicles.' 
                    : 'Lease payments apply instead of wear-and-tear for leased vehicles.'}
                </p>
              </div>

              {/* OPEN-ITEMS 30: kind of vehicle - SARS write-off period (IN47) and whether the purchase VAT can be claimed */}
              <div className="space-y-2">
                <label htmlFor="tax-vehicle-class" className="text-sm font-medium dark:text-gray-300">Vehicle Type (SARS)</label>
                <Select
                  name="tax-vehicle-class"
                  value={editingAcquisitionFacts.taxVehicleClass || 'PASSENGER_CAR'}
                  onValueChange={(value) => setEditingAcquisitionFacts({ ...editingAcquisitionFacts, taxVehicleClass: value as VehicleTaxAcquisitionFacts['taxVehicleClass'] })}
                >
                  <SelectTrigger id="tax-vehicle-class" name="tax-vehicle-class" className="dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PASSENGER_CAR">Passenger car / SUV / double cab (5 years)</SelectItem>
                    <SelectItem value="LIGHT_DELIVERY_VEHICLE">Bakkie / panel van - mainly for goods (4 years)</SelectItem>
                    <SelectItem value="MOTORCYCLE">Motorcycle (4 years)</SelectItem>
                    <SelectItem value="TRUCK_HEAVY_DUTY">Truck - heavy duty (3 years)</SelectItem>
                    <SelectItem value="TRUCK_OTHER">Truck - other (4 years)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  The years are the SARS write-off period for a new vehicle. A used vehicle uses the remaining years you enter below.
                  If you are VAT-registered and this is not a passenger car, the VAT you can claim on the purchase is taken out of the wear-and-tear base.
                </p>
              </div>

              {editingAcquisitionFacts.vehicleArrangementType === 'OWNED' && (
                <>
                  <div className="space-y-2">
                    <label htmlFor="acquisition-date" className="text-sm font-medium dark:text-gray-300">Acquisition Date *</label>
                    <input
                      id="acquisition-date"
                      name="acquisition-date"
                      type="date"
                      value={editingAcquisitionFacts.recipientAcquisitionDate || ''}
                      onChange={(e) => setEditingAcquisitionFacts({ ...editingAcquisitionFacts, recipientAcquisitionDate: e.target.value })}
                      className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                      max={toLocalDateString()}
                      required
                    />
                    <p className="text-xs text-gray-500 dark:text-gray-400">Date this tax recipient acquired the vehicle.</p>
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="acquisition-cost" className="text-sm font-medium dark:text-gray-300">Acquisition Cost *</label>
                    <input
                      id="acquisition-cost"
                      name="acquisition-cost"
                      type="number"
                      step="0.01"
                      min="0"
                      value={acquisitionCostInput}
                      onChange={(e) => setAcquisitionCostInput(e.target.value)}
                      onBlur={(e) => {
                        if (e.target.value) {
                          const numValue = parseFloat(e.target.value);
                          if (numValue <= 0) {
                            setAcquisitionCostInput('');
                            setEditingAcquisitionFacts({ ...editingAcquisitionFacts, recipientAcquisitionCostCents: undefined });
                          } else {
                            setAcquisitionCostInput(numValue.toFixed(2));
                            setEditingAcquisitionFacts({ ...editingAcquisitionFacts, recipientAcquisitionCostCents: Math.round(numValue * 100) });
                          }
                        }
                      }}
                      className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                      placeholder="e.g., 250000.00"
                    />
                    <p className="text-xs text-gray-500 dark:text-gray-400">Recipient-specific acquisition amount including VAT.</p>
                  </div>
                </>
              )}

              {editingAcquisitionFacts.vehicleArrangementType === 'OWNED' && (
                <div className="space-y-2">
                  <label htmlFor="purchase-debt" className="text-sm font-medium dark:text-gray-300">Original Purchase Debt (Optional)</label>
                  <input
                    id="purchase-debt"
                    name="purchase-debt"
                    type="number"
                    step="0.01"
                    value={purchaseDebtInput}
                    onChange={(e) => setPurchaseDebtInput(e.target.value)}
                    onBlur={(e) => {
                      if (e.target.value) {
                        const numValue = parseFloat(e.target.value);
                        setPurchaseDebtInput(numValue.toFixed(2));
                        setEditingAcquisitionFacts({ ...editingAcquisitionFacts, originalPurchaseDebtCents: Math.round(numValue * 100) });
                      } else {
                        setEditingAcquisitionFacts({ ...editingAcquisitionFacts, originalPurchaseDebtCents: null });
                      }
                    }}
                    className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                    placeholder="e.g., 150000.00"
                  />
                  <p className="text-xs text-gray-500 dark:text-gray-400">Original debt incurred for acquisition (financing only). Leave blank if not financed.</p>
                </div>
              )}

              {!isLeasedCompanyCar && (
              <div className="space-y-2">
                <label htmlFor="vehicle-condition" className="text-sm font-medium dark:text-gray-300">Vehicle Condition at Acquisition</label>
                <select
                  id="vehicle-condition"
                  name="vehicle-condition"
                  value={vehicleConditionInput || ''}
                  onChange={(e) => setVehicleConditionInput(e.target.value as 'NEW' | 'USED' | null)}
                  className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                >
                  <option value="">Not confirmed</option>
                  <option value="NEW">New</option>
                  <option value="USED">Used / second-hand</option>
                </select>
                <p className="text-xs text-gray-500 dark:text-gray-400">Condition of the vehicle when you acquired it. Leave blank if unknown.</p>
              </div>
              )}

              {!isLeasedCompanyCar && (
              <div className="space-y-2">
                <label htmlFor="prior-trade-use" className="text-sm font-medium dark:text-gray-300">Prior Non-Trade Use</label>
                <select
                  id="prior-trade-use"
                  name="prior-trade-use"
                  value={hadNonTradeUseInput === null ? '' : hadNonTradeUseInput ? 'true' : 'false'}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === '') {
                      setHadNonTradeUseInput(null);
                    } else {
                      setHadNonTradeUseInput(value === 'true');
                    }
                  }}
                  className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                >
                  <option value="">Not confirmed</option>
                  <option value="true">Yes — used for private/non-trade purposes before business</option>
                  <option value="false">No — no private/non-trade use before business use</option>
                </select>
                <p className="text-xs text-gray-500 dark:text-gray-400">Did you use this vehicle for private or other non-trade purposes before first using it for your business?</p>
              </div>
              )}

              {editingAcquisitionFacts.vehicleArrangementType === 'OWNED' && (vehicleConditionInput === 'USED' || hadNonTradeUseInput === true) && (
                <div className="space-y-2">
                  <label htmlFor="expected-useful-life" className="text-sm font-medium dark:text-gray-300">Expected Remaining Useful Life (Years) *</label>
                  <input
                    id="expected-useful-life"
                    name="expected-useful-life"
                    type="number"
                    step="1"
                    min="1"
                    value={expectedRemainingUsefulLifeYearsInput}
                    onChange={(e) => setExpectedRemainingUsefulLifeYearsInput(e.target.value)}
                    className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                    placeholder="e.g., 3"
                  />
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {hadNonTradeUseInput === true
                      ? "Estimated remaining useful life when the vehicle first entered business use."
                      : "Estimated remaining useful life of the second-hand vehicle when acquired for business use."}
                  </p>
                </div>
              )}

              {editingAcquisitionFacts.vehicleArrangementType === 'OWNED' && hadNonTradeUseInput === true && (
                <div className="space-y-2">
                  <label htmlFor="market-value-at-trade-use" className="text-sm font-medium dark:text-gray-300">Market Value When First Entered Business Use (R) *</label>
                  <input
                    id="market-value-at-trade-use"
                    name="market-value-at-trade-use"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={marketValueAtTradeUseInput}
                    onChange={(e) => setMarketValueAtTradeUseInput(e.target.value)}
                    className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                    placeholder="e.g., 150000.00"
                  />
                  <p className="text-xs text-gray-500 dark:text-gray-400">Market value of the vehicle at the date it first entered business use. The Section 11(e) base will be the lower of this value and the original acquisition cost.</p>
                </div>
              )}

              {editingAcquisitionFacts.vehicleArrangementType === 'OWNED' && (
                <div className="mt-4 p-4 bg-blue-50 dark:bg-gray-800 rounded-md border border-blue-200 dark:border-gray-700">
                  <h4 className="text-sm font-semibold dark:text-gray-200 mb-3">Section 11(e) Wear-and-Tear Base Value</h4>

                  {hadNonTradeUseInput === true ? (
                    <>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                        When prior non-trade use is confirmed, the Section 11(e) base is calculated by the server as the lower of the authoritative Tax Profile vehicle cost and market value at trade use.
                      </p>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                        <strong>Note:</strong> The original acquisition cost is taken from your Tax Profile. If you change the market value at trade use and save, the server will automatically recalculate the base value. The verification cannot be removed while prior non-trade use is confirmed.
                      </p>
                      {acquisitionFacts?.section11eBaseValueCents ? (
                        <div className="space-y-2">
                          <p className="text-sm dark:text-gray-300">
                            <span className="font-semibold">Server-calculated base value:</span> R{(acquisitionFacts.section11eBaseValueCents / 100).toFixed(2)}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            Calculated on {acquisitionFacts.section11eBaseConfirmedAt ? new Date(acquisitionFacts.section11eBaseConfirmedAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : 'unknown'} as {acquisitionFacts.section11eBaseBasis?.replace('_', ' ')}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400 italic">
                            This value is automatically calculated by the server and cannot be manually removed while prior non-trade use is confirmed.
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          The base value will be calculated automatically when you save with prior non-trade use confirmed and market value provided.
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                        Verify the section 11(e) wear-and-tear base. Finance charges must be excluded and VAT treatment must already be correct. The verified value is saved for the section 11(e) calculation using straight-line depreciation.
                      </p>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                        <strong>Note:</strong> Section 11(e) uses straight-line depreciation over the asset's useful life. For new passenger vehicles, this is 5 years per SARS Binding General Ruling 7. For used vehicles or prior non-trade use, the remaining useful life is used.
                      </p>

                      {!acquisitionFacts?.section11eBaseValueCents ? (
                        <>
                          <div className="space-y-2 mb-3">
                            <label className="flex items-center space-x-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={confirmExistingAcquisitionCost}
                                onChange={(e) => {
                                  setConfirmExistingAcquisitionCost(e.target.checked);
                                  if (e.target.checked) {
                                    setSection11eBaseInput(acquisitionCostInput);
                                  } else {
                                    setSection11eBaseInput('');
                                  }
                                }}
                                className="rounded"
                              />
                              <span className="text-sm dark:text-gray-300">
                                Confirm existing acquisition cost ({acquisitionCostInput || 'not set'}) as the section 11(e) base
                              </span>
                            </label>
                          </div>

                          {!confirmExistingAcquisitionCost && (
                            <div className="space-y-2">
                              <label htmlFor="section11e-base" className="text-sm font-medium dark:text-gray-300">
                                Or enter a corrected section 11(e) base value (R)
                              </label>
                              <input
                                id="section11e-base"
                                name="section11e-base"
                                type="number"
                                step="0.01"
                                min="0"
                                value={section11eBaseInput}
                                onChange={(e) => setSection11eBaseInput(e.target.value)}
                                onBlur={(e) => {
                                  if (e.target.value) {
                                    const numValue = parseFloat(e.target.value);
                                    if (numValue > 0) {
                                      setSection11eBaseInput(numValue.toFixed(2));
                                    }
                                  }
                                }}
                                className="w-full px-3 py-2 border rounded-md dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                                placeholder="e.g., 250000.00"
                              />
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="space-y-2">
                          <p className="text-sm dark:text-gray-300">
                            <span className="font-semibold">User-confirmed base value:</span> R{(acquisitionFacts.section11eBaseValueCents / 100).toFixed(2)}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            Confirmed on {acquisitionFacts.section11eBaseConfirmedAt ? new Date(acquisitionFacts.section11eBaseConfirmedAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : 'unknown'} as {acquisitionFacts.section11eBaseBasis?.replace('_', ' ')}
                          </p>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setSection11eBaseInput('');
                              setConfirmExistingAcquisitionCost(false);
                              setEditingAcquisitionFacts({ ...editingAcquisitionFacts, section11eBaseValueCents: null, section11eBaseBasis: null, section11eBaseConfirmedAt: null });
                            }}
                            className={isLowAssistant ? "hidden" : "mt-2"}
                          >
                            Remove Verification
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {!isLowAssistant && editingAcquisitionFacts.vehicleArrangementType === 'OWNED' && (
                <MissingPhotoNote
                  className="mt-4"
                  missing={[
                    !editingAcquisitionFacts.recipientAcquisitionDate && 'the acquisition date',
                    !((editingAcquisitionFacts.recipientAcquisitionCostCents ?? 0) > 0) && 'the acquisition cost',
                  ].filter(Boolean).join(' and ')}
                />
              )}
              <div className={isLowAssistant ? "hidden" : "mt-4 flex gap-2"}>
                <Button
                  onClick={saveAcquisitionFacts}
                  disabled={savingAcquisitionFacts || (editingAcquisitionFacts.vehicleArrangementType === 'OWNED' && (!editingAcquisitionFacts.recipientAcquisitionDate || !editingAcquisitionFacts.recipientAcquisitionCostCents || editingAcquisitionFacts.recipientAcquisitionCostCents <= 0))}
                  className="bg-green-600 hover:bg-green-700"
                >
                  {savingAcquisitionFacts ? 'Saving...' : acquisitionFacts ? 'Update Acquisition Details' : 'Save Acquisition Details'}
                </Button>
                {acquisitionFacts && (
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => {
                      resetAcquisitionFactsDraft();
                    }}
                    disabled={savingAcquisitionFacts}
                  >
                    Reset
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Phase 8: Fleet Optimization Intelligence */}
      {showFigures && isFleetMode && viewMode === 'combined' && combinedSummary && (
        <Card className="border-blue-200 bg-blue-50">
          <CardHeader>
            <CardTitle className="text-blue-900">Fleet Optimization Intelligence</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-900">Total Fleet Business KM</span>
                <span className="text-lg font-bold text-blue-900">{combinedSummary.businessKm?.toLocaleString()} km</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-900">Fleet Business Percentage</span>
                <span className="text-lg font-bold text-blue-900">
                  {combinedSummary.businessPercentage != null
                    ? `${combinedSummary.businessPercentage.toFixed(1)}%`
                    : 'N/A'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-900">Total Qualifying Expenses</span>
                <span className="text-lg font-bold text-blue-900">{formatZAR((combinedSummary.qualifyingCurrentExpenseCents || 0) / 100)}</span>
              </div>
              <p className="text-xs text-blue-700 mt-2">
                Fleet-level aggregation across {allTaxSummaries.length} vehicle(s)
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Fleet TOTAL TAX DEDUCTIBLE Display */}
      {showFigures && viewMode === 'combined' && allTaxSummaries.length > 0 && Object.keys(vehicleComparisonResults).length > 0 && ( /* OPEN-ITEMS 29: sum of all vehicles, Solo and Fleet */
        <Card className="border-blue-200 bg-blue-50">
          <CardHeader>
            <CardTitle className="text-2xl font-bold text-blue-900">TOTAL TAX DEDUCTIBLE {isFleetMode ? '(Fleet)' : '(All Vehicles)'}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold text-blue-900">
              {formatZAR(
                allTaxSummaries.reduce((total, summary) => {
                  const selectedMethod = selectedMethodPerVehicle[summary.vehicleId];
                  const results = vehicleComparisonResults[summary.vehicleId] || [];
                  const selectedResult = results.find(r => r.method === selectedMethod);
                  return total + (selectedResult?.totalDeductionCents || 0);
                }, 0) / 100
              )}
            </div>
            <p className="text-sm text-blue-700 mt-2">
              Sum of selected calculation methods across {allTaxSummaries.length} vehicle(s)
            </p>
            <p className="text-xs text-blue-600 mt-1">
              This is the amount deductible from taxable income, not a cash refund.
            </p>
            <div className="mt-4 space-y-2">
              {allTaxSummaries.map((summary) => {
                const vehicle = vehicles.find(v => v.id === summary.vehicleId);
                const selectedMethod = selectedMethodPerVehicle[summary.vehicleId];
                const results = vehicleComparisonResults[summary.vehicleId] || [];
                const selectedResult = results.find(r => r.method === selectedMethod);
                const isTrackingOnly = vehicleTaxpayerTypes[summary.vehicleId] === 'TRACKING_ONLY';
                return (
                  <CarAmountRow
                    key={summary.vehicleId}
                    registration={vehicle?.registrationNumber || 'Unknown Vehicle'}
                    steps={isTrackingOnly ? undefined : selectedResult?.calculationLines}
                  >
                    {isTrackingOnly ? (
                      <span className="font-semibold text-blue-700">No tax claim</span>
                    ) : vehicleComparisonResults[summary.vehicleId] === undefined ? (
                      <span className="font-semibold text-blue-700">No tax profile for this year</span>
                    ) : selectedResult?.breakdown?.nothingToClaim ? (
                      <span className="font-semibold text-blue-700">Nothing to claim</span>
                    ) : !selectedResult && results.some((r) => (r.ineligibilityReason || '').startsWith('Enter the rate per km your employer paid')) ? (
                      <span className="font-semibold text-blue-700">Rate per km not entered</span>
                    ) : (
                      <span className="font-semibold text-gray-900">{formatZAR((selectedResult?.totalDeductionCents || 0) / 100)}</span>
                    )}
                  </CarAmountRow>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Data Quality Banner */}
      {showFigures && ((viewMode === 'individual' && (taxSummary || comparisonWarnings.length > 0)) || (viewMode === 'combined' && combinedSummary)) &&
       ((viewMode === 'individual' ? (taxSummary?.dataQualityWarnings?.length || 0) + comparisonWarnings.length : combinedSummary?.dataQualityWarnings?.length || 0) > 0) && (
        <Card className="border-orange-200 bg-orange-50">
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-orange-600 mt-0.5" />
              <div className="flex-1">
                <h3 className="font-semibold text-orange-900">Data Quality Warnings</h3>
                <ul className="mt-2 space-y-1 text-sm text-orange-800">
                  {viewMode === 'individual' ? (
                    <>
                      {taxSummary?.dataQualityWarnings?.map((warning, index) => (
                        <li key={`summary-${index}`}>• {transformWarningForTrackingOnly(warning)}</li>
                      ))}
                      {comparisonWarnings
                        .filter(w => !taxSummary?.dataQualityWarnings?.includes(w))
                        .map((warning, index) => (
                          <li key={`comparison-${index}`}>• {transformWarningForTrackingOnly(warning)}</li>
                        ))}
                    </>
                  ) : (
                    combinedSummary?.dataQualityWarnings?.map((warning, index) => (
                      <li key={index}>• {transformWarningForTrackingOnly(warning)}</li>
                    ))
                  )}
                </ul>
                {/* Odometer drift warning for ALL users */}
                {(viewMode === 'individual' ? taxSummary : combinedSummary)?.dataQualityWarnings?.some(w => w.includes('odometer drift')) && (
                  <p className="mt-3 text-xs text-orange-700 font-medium">
                    {profileForView?.taxpayerType === 'TRACKING_ONLY'
                      ? '⚠️ Odometer drift affects distance accuracy. Please resolve to ensure reliable tracking data.'
                      : '⚠️ Tax calculations and SARS exports are blocked until odometer drift is resolved.'
                    }
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* No Tax Summary State */}
      {((viewMode === 'individual' && !taxSummary) || (viewMode === 'combined' && !combinedSummary)) && !loading && (
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col items-center justify-center py-8 space-y-4">
              <CheckCircle className="h-12 w-12 text-muted-foreground" />
              <div className="text-center">
                <h3 className="text-lg font-semibold">No Tax Summary Available</h3>
                <p className="text-muted-foreground mt-2">
                  {viewMode === 'individual'
                    ? "Calculate a tax summary for this vehicle and tax year to view tax calculations and data quality information."
                    : "Calculate tax summaries for your vehicles to view combined totals across all vehicles."
                  }
                </p>
              </div>
              {viewMode === 'individual' && !isLowAssistant && (
                <Button
                  onClick={handleCalculate}
                  disabled={calculateLoading}
                  className="flex items-center gap-2"
                >
                  <Calculator className="h-4 w-4" />
                  {calculateLoading ? "Calculating..." : "Calculate Tax Summary"}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Summary Cards */}
      {showFigures && ((viewMode === 'individual' && taxSummary) || (viewMode === 'combined' && combinedSummary)) && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <h2 className="text-xl font-semibold">
              {viewMode === 'combined'
                ? (isFleetMode ? 'Fleet Combined Tax Year Summary' : 'Combined Tax Year Summary (All Vehicles)')
                : 'Tax Year Summary'}
            </h2>
            <div className="flex flex-wrap gap-2">
              {viewMode === 'individual' && profileForView?.taxpayerType !== 'TRACKING_ONLY' && (
                <Button
                  onClick={() => fetchComparisonResults()}
                  disabled={comparisonLoading}
                  className="flex items-center gap-2"
                >
                  <Calculator className="h-4 w-4" />
                  {comparisonLoading ? "Calculating..." : "Compare Methods"}
                </Button>
              )}
              {viewMode === 'individual' && profileForView?.taxpayerType !== 'TRACKING_ONLY' && mayExportTax && (
                <>
                  <Select
                    value={sarsFormat}
                    onValueChange={(v) => setSarsFormat(v as 'PDF' | 'EXCEL' | 'HTML')}
                    disabled={exportLoading}
                  >
                    <SelectTrigger className="w-[110px]" aria-label="SARS file type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PDF">PDF</SelectItem>
                      <SelectItem value="EXCEL">Excel</SelectItem>
                      <SelectItem value="HTML">HTML</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    onClick={() => handleSarsExport('submission')}
                    disabled={exportLoading}
                    variant="outline"
                    className="flex items-center gap-2"
                  >
                    <Download className="h-4 w-4" />
                    {exportLoading ? "Exporting..." : "SARS eFiling Export"}
                  </Button>
                  <Button
                    onClick={() => handleSarsExport('enhanced')}
                    disabled={exportLoading}
                    variant="outline"
                    className="flex items-center gap-2"
                  >
                    <Download className="h-4 w-4" />
                    {exportLoading ? "Exporting..." : "SARS Travel Logbook"}
                  </Button>
                </>
              )}
            </div>
          </div>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">Total KM</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.totalKm?.toLocaleString() ?? 'N/A'}</div>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">
                    {(viewMode === 'individual' ? taxSummary : combinedSummary)?.distanceSource ?? 'N/A'}
                  </Badge>
                  {profileForView?.march1stPhotoOdometer && (
                    <p className="text-xs text-muted-foreground">
                      Baseline: {profileForView.march1stPhotoOdometer.toLocaleString()}
                    </p>
                  )}
                  {profileForView?.feb28thPhotoOdometer && (
                    <p className="text-xs text-muted-foreground">
                      Closing: {profileForView.feb28thPhotoOdometer.toLocaleString()}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            {profileForView?.isCompanyProvidedVehicle ? (
              // Company car mode: emphasize private KM with fringe benefit label
              <Card className="border-orange-200 bg-orange-50">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium text-orange-900">Private / Leisure KM</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-orange-900">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.privateKm?.toLocaleString() ?? 'N/A'}</div>
                  <p className="text-xs text-orange-700 mt-1 font-medium">
                    Fringe benefit reduction
                  </p>
                  <p className="text-xs text-orange-600 mt-1">
                    SARS assumes a company car is fully taxable; your logged business KM reduces the taxable private use.
                  </p>
                </CardContent>
              </Card>
            ) : (
              // Personal car mode: emphasize business KM
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Business KM</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.businessKm?.toLocaleString() ?? 'N/A'}</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {(viewMode === 'individual' ? taxSummary : combinedSummary)?.businessPercentage != null
                      ? `${(viewMode === 'individual' ? taxSummary : combinedSummary)!.businessPercentage!.toFixed(1)}% of total`
                      : 'N/A'}
                  </p>
                </CardContent>
              </Card>
            )}

            {profileForView?.isCompanyProvidedVehicle ? (
              // Company car mode: show business KM as supporting evidence
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Business KM (Evidence)</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.businessKm?.toLocaleString() ?? 'N/A'}</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Logged business trips support fringe benefit reduction
                  </p>
                </CardContent>
              </Card>
            ) : (
              // Personal car mode: do not show Private KM card (it's calculated internally)
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium text-muted-foreground">{profileForView?.taxpayerType === 'TRACKING_ONLY' ? 'Recorded Business KM' : 'Business KM (Evidence)'}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.businessKm?.toLocaleString() ?? 'N/A'}</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {profileForView?.taxpayerType === 'TRACKING_ONLY' ? 'Logged business trips' : 'Logged business trips for tax deduction'}
                  </p>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">Unclassified KM</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.unclassifiedLoggedKm?.toLocaleString() ?? 'N/A'}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  Trips still to confirm as business or private
                </p>
                {viewMode === 'individual' && (taxSummary?.unclassifiedLoggedKm ?? 0) > 0 && (
                  <Button
                    variant="link"
                    size="sm"
                    className="mt-1 h-auto p-0 text-xs"
                    onClick={() => router.push(`/dashboard/logbook?vehicleId=${selectedVehicleId}&purpose=UNCLASSIFIED`)}
                  >
                    Show these trips
                  </Button>
                )}
              </CardContent>
            </Card>

            {/* ROADMAP block 5 (item 5): odometer km that are not in any trip (counted as private) */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">KM Not in a Trip</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.unloggedKm?.toLocaleString() ?? 'N/A'}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  Odometer km with no logged trip - counted as private
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">Qualifying Expenses</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.qualifyingCurrentExpenseCents ? formatZAR(((viewMode === 'individual' ? taxSummary : combinedSummary)?.qualifyingCurrentExpenseCents || 0) / 100) : 'N/A'}</div>
                {((viewMode === 'individual' ? taxSummary : combinedSummary)?.vatRemovedCents ?? 0) > 0 && (
                  <p className="text-xs text-green-600 dark:text-green-400 mt-1">
                    VAT removed from running costs: {formatZAR(((viewMode === 'individual' ? taxSummary : combinedSummary)?.vatRemovedCents ?? 0) / 100)}
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">
                  {profileForView?.taxpayerType === 'TRACKING_ONLY' ? 'Classified as qualifying' : 'Tax-deductible'}
                </p>
                {((viewMode === 'individual' ? taxSummary : combinedSummary)?.vatRemovedCents ?? 0) > 0 && (
                  <p className="text-xs text-muted-foreground mt-2">
                    VAT is only claimable with valid tax invoices
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">Capital/Review</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.capitalOrAllowanceReviewCents != null ? formatZAR(((viewMode === 'individual' ? taxSummary : combinedSummary)?.capitalOrAllowanceReviewCents || 0) / 100) : 'N/A'}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  Requires review
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">Uncategorized</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{(viewMode === 'individual' ? taxSummary : combinedSummary)?.uncategorizedExpenseCents != null ? formatZAR(((viewMode === 'individual' ? taxSummary : combinedSummary)?.uncategorizedExpenseCents || 0) / 100) : 'N/A'}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  Needs classification
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">{profileForView?.taxpayerType === 'TRACKING_ONLY' ? 'Business KM Share' : 'Business Percentage'}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {(viewMode === 'individual' ? taxSummary : combinedSummary)?.businessPercentage != null
                    ? `${(viewMode === 'individual' ? taxSummary : combinedSummary)!.businessPercentage!.toFixed(1)}%`
                    : 'N/A'}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {profileForView?.taxpayerType === 'TRACKING_ONLY' ? 'Recorded business use' : 'Business use ratio'}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* TOTAL TAX DEDUCTIBLE Display */}
          {viewMode === 'individual' && ((selectedMethod && comparisonResults.length > 0) || profileForView?.taxpayerType === 'TRACKING_ONLY') && ( /* OPEN-ITEMS 29: one car's total only in the single-vehicle view */
            <Card className="border-blue-200 bg-blue-50">
              <CardHeader>
                <CardTitle className="text-2xl font-bold text-blue-900">
                  {(() => {
                    const isReimbursement = profileForView?.taxpayerType === 'EMPLOYEE' && profileForView?.compensationType === 'REIMBURSEMENT';
                    if (profileForView?.taxpayerType === 'TRACKING_ONLY') {
                      return 'Tax Claim';
                    }
                    const nothingToClaim = comparisonResults.find(r => r.method === selectedMethod)?.breakdown?.nothingToClaim;
                    return isReimbursement && nothingToClaim ? 'Tax Claim' : 'TOTAL TAX DEDUCTIBLE';
                  })()}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {profileForView?.taxpayerType === 'TRACKING_ONLY' ? (
                  <>
                    <div className="text-2xl font-bold text-blue-900">
                      No tax claim
                    </div>
                    <p className="text-sm text-blue-700 mt-2">
                      Tracking Only - kept for records, nothing is claimed from SARS
                    </p>
                  </>
                ) : (
                  <>
                    {(() => {
                      const sel = comparisonResults.find(r => r.method === selectedMethod);
                      const isReimbursement = profileForView?.taxpayerType === 'EMPLOYEE' && profileForView?.compensationType === 'REIMBURSEMENT';
                      if (sel && !sel.eligible) {
                        return (
                          <>
                            <div className="text-lg font-semibold text-blue-900">No figure yet</div>
                            <p className="text-sm text-blue-700 mt-2">{sel.ineligibilityReason}</p>
                          </>
                        );
                      }
                      // OPEN-ITEMS 58B: the rate per km the employer paid decides
                      if (isReimbursement && sel) {
                        const paidRate = Number(sel.breakdown?.employerRateCentsPerKm || 0) / 100;
                        const received = Number(sel.breakdown?.reimbursementReceivedCents || 0) / 100;
                        if (sel.breakdown?.nothingToClaim) {
                          return (
                            <>
                              <div className="text-2xl font-bold text-blue-900">
                                Nothing to claim
                              </div>
                              <p className="text-sm text-blue-700 mt-2">
                                Your employer paid {formatZAR(paidRate)} per km. That is not more than the SARS rate of {formatZAR(Number(sel.breakdown.rateCentsPerKm) / 100)}, so it is not taxed (IRP5 code 3703).
                              </p>
                              <p className="text-xs text-blue-600 mt-1">
                                Received for {Number(sel.breakdown.businessKm).toLocaleString()} business km: {formatZAR(received)}. Keep your logbook for 5 years.
                              </p>
                            </>
                          );
                        }
                        return (
                          <>
                            <div className="text-4xl font-bold text-blue-900">
                              {formatZAR((sel.totalDeductionCents || 0) / 100)}
                            </div>
                            <p className="text-sm text-blue-700 mt-2">
                              Based on {sel.method.replace(/_/g, ' ')} method
                            </p>
                            <p className="text-sm text-blue-700 mt-2">
                              Your employer paid {formatZAR(paidRate)} per km, together {formatZAR(received)}. That is above the SARS rate, so it is taxed (IRP5 codes 3702 and 3722) and you may claim your business travel against it, never more than you received.
                            </p>
                            <p className="text-xs text-blue-600 mt-1">
                              This is the amount deductible from taxable income, not a cash refund.
                            </p>
                          </>
                        );
                      }
                      return (
                        <>
                          <div className="text-4xl font-bold text-blue-900">
                            {formatZAR((comparisonResults.find(r => r.method === selectedMethod)?.totalDeductionCents || 0) / 100)}
                          </div>
                          <p className="text-sm text-blue-700 mt-2">
                            Based on {comparisonResults.find(r => r.method === selectedMethod)?.method.replace(/_/g, ' ')} method
                          </p>
                          <p className="text-xs text-blue-600 mt-1">
                            This is the amount deductible from taxable income, not a cash refund.
                          </p>
                        </>
                      );
                    })()}
                    <div className="mt-4">
                      <DeductionSteps steps={comparisonResults.find(r => r.method === selectedMethod && r.eligible)?.calculationLines} />
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Method Comparison Cards */}
      {showFigures && comparisonResults.length > 0 && viewMode === 'individual' && vehicleTaxProfile?.taxpayerType !== 'TRACKING_ONLY' && (
        <>
          <h2 className="text-xl font-semibold">Tax Calculation Method Comparison</h2>
          <div className="grid gap-6 md:grid-cols-3">
            {comparisonResults.map((result) => (
              <Card
                key={result.method}
                className={result.eligible ? "" : "opacity-60"}
                onClick={() => result.eligible && setSelectedMethod(result.method)}
                style={{ cursor: result.eligible ? 'pointer' : 'default' }}
              >
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg">
                      {result.method.replace(/_/g, " ")}
                    </CardTitle>
                    <Badge variant={result.eligible ? "default" : "secondary"}>
                      {result.eligible ? "Eligible" : "Not Applicable"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {!result.eligible && result.ineligibilityReason && (
                    <p className="text-sm text-muted-foreground">
                      {result.ineligibilityReason}
                    </p>
                  )}
                  {result.eligible && (
                    <>
                      <div>
                        <p className="text-sm text-muted-foreground">{result.breakdown?.nothingToClaim ? 'Nothing to claim (IRP5 code 3703)' : result.method === 'SIMPLIFIED_REIMBURSIVE' ? 'Business km x SARS rate' : 'Total Deduction'}</p>
                        <p className="text-2xl font-bold">
                          {formatZAR(result.totalDeductionCents / 100)}
                        </p>
                      </div>
                      {result.breakdown?.travelAllowanceCents != null && (
                        result.breakdown?.cappedAtTravelAllowance ? (
                          <p className="text-xs text-amber-700 dark:text-amber-400">
                            Calculated {formatZAR(Number(result.breakdown.uncappedDeductionCents) / 100)} - capped at your travel allowance of {formatZAR(Number(result.breakdown.travelAllowanceCents) / 100)} (SARS: the claim cannot be more than the allowance)
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Within your travel allowance of {formatZAR(Number(result.breakdown.travelAllowanceCents) / 100)}
                          </p>
                        )
                      )}
                      {result.breakdown?.cappedAtReimbursement != null && (
                        result.breakdown.cappedAtReimbursement ? (
                          <p className="text-xs text-amber-700 dark:text-amber-400">
                            Calculated {formatZAR(Number(result.breakdown.uncappedDeductionCents) / 100)} - limited to the {formatZAR(Number(result.breakdown.reimbursementReceivedCents) / 100)} your employer paid you (SARS: the claim cannot be more than you received)
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Within the {formatZAR(Number(result.breakdown.reimbursementReceivedCents) / 100)} your employer paid you
                          </p>
                        )
                      )}
                      {result.bracketDescription && (
                        <div>
                          <p className="text-sm text-muted-foreground">Bracket/Rate Source</p>
                          <p className="font-semibold text-xs">{result.bracketDescription}</p>
                        </div>
                      )}
                      {result.method === 'ACTUAL_COSTS' ? (
                        (() => {
                          const wearAndTearCents = result.wearAndTearCents || 0;
                          const financeChargeCents = result.financeChargeCents || 0;
                          const leasePaymentCents = result.leasePaymentCents || 0;
                          const baseDeductionCents = result.breakdown?.uncappedDeductionCents != null ? Number(result.breakdown.uncappedDeductionCents) : result.totalDeductionCents;
                          const runningExpenseDeductionCents = baseDeductionCents - wearAndTearCents - financeChargeCents - leasePaymentCents;
                          return (
                            <>
                              {runningExpenseDeductionCents >= 0 ? (
                                <div>
                                  <p className="text-sm text-muted-foreground">Running expenses</p>
                                  <p className="font-semibold">{formatZAR(runningExpenseDeductionCents / 100)}</p>
                                </div>
                              ) : (
                                <div>
                                  <p className="text-sm text-muted-foreground">Running expenses</p>
                                  <p className="text-xs text-muted-foreground">Breakdown unavailable</p>
                                </div>
                              )}
                              {wearAndTearCents > 0 && (
                                <div>
                                  <p className="text-sm text-muted-foreground">Physical vehicle cost (wear-and-tear)</p>
                                  <p className="font-semibold">{formatZAR(wearAndTearCents / 100)}</p>
                                  {result.breakdown?.wearAndTearMethod && (
                                    <p className="text-xs text-muted-foreground mt-1">{result.breakdown.wearAndTearMethod}</p>
                                  )}
                                </div>
                              )}
                              <div>
                                <p className="text-sm text-muted-foreground">Finance charges</p>
                                <p className="font-semibold">{formatZAR(financeChargeCents / 100)}</p>
                                {result.breakdown?.financeCapRatio != null && result.breakdown.financeCapRatio < 1 && (
                                  <p className="text-xs text-muted-foreground mt-1">Limited by SARS to the interest on R 920 000 (cost ceiling)</p>
                                )}
                              </div>
                              {(leasePaymentCents > 0 || (result.breakdown?.leaseCapMissing && result.breakdown.leasePaymentRecordedCents > 0)) && (
                                <div>
                                  <p className="text-sm text-muted-foreground">Lease payments</p>
                                  <p className="font-semibold">{formatZAR(leasePaymentCents / 100)}</p>
                                  {result.breakdown?.leaseCapCents != null && result.breakdown.leasePaymentRecordedCents > result.breakdown.leaseCapCents && (
                                    <p className="text-xs text-muted-foreground mt-1">Limited by SARS to the fixed cost for this vehicle value</p>
                                  )}
                                  {result.breakdown?.leaseCapMissing && (
                                    <p className="text-xs text-muted-foreground mt-1">Not counted - add the vehicle value in the Tax Profile</p>
                                  )}
                                </div>
                              )}
                            </>
                          );
                        })()
                      ) : (
                        <>
                          {result.fixedCostCents > 0 && (
                            <div>
                              <p className="text-sm text-muted-foreground">Fixed Costs</p>
                              <p className="font-semibold">{formatZAR(result.fixedCostCents / 100)}</p>
                            </div>
                          )}
                          {result.fuelCostCents > 0 && (
                            <div>
                              <p className="text-sm text-muted-foreground">Fuel Costs</p>
                              <p className="font-semibold">{formatZAR(result.fuelCostCents / 100)}</p>
                            </div>
                          )}
                          {result.maintenanceCostCents > 0 && (
                            <div>
                              <p className="text-sm text-muted-foreground">Maintenance Costs</p>
                              <p className="font-semibold">{formatZAR(result.maintenanceCostCents / 100)}</p>
                            </div>
                          )}
                        </>
                      )}
                      <div className="pt-2 border-t">
                        <p className="text-sm text-muted-foreground">Business Share</p>
                        <p className="font-semibold">{(result.businessShare * 100).toFixed(1)}%</p>
                      </div>
                      {result.businessUseDays !== null && (
                        <div>
                          <p className="text-sm text-muted-foreground">Business Use Days</p>
                          <p className="font-semibold">{result.businessUseDays} / {result.daysInTaxYear}</p>
                        </div>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Export Section */}
          {mayExportTax && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Download className="h-5 w-5" />
                Export Tax Data
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col sm:flex-row gap-4 items-end">
                <div className="flex-1 w-full sm:w-auto">
                  <label htmlFor="calculation-method-select" className="text-sm font-medium mb-2 block">Calculation Method</label>
                  <Select
                    value={selectedMethod}
                    onValueChange={setSelectedMethod}
                    disabled={exportLoading}
                    name="calculation-method"
                  >
                    <SelectTrigger id="calculation-method-select" name="calculation-method-select">
                      <SelectValue placeholder="Select a method" />
                    </SelectTrigger>
                    <SelectContent>
                      {comparisonResults
                        .filter((r) => r.eligible)
                        .map((result) => (
                          <SelectItem key={result.method} value={result.method}>
                            {result.method.replace(/_/g, " ")} - {formatZAR(result.totalDeductionCents / 100)}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-full sm:w-32">
                  <label htmlFor="export-format-select" className="text-sm font-medium mb-2 block">Format</label>
                  <Select
                    value={selectedExportFormat}
                    onValueChange={setSelectedExportFormat}
                    disabled={exportLoading}
                    name="export-format"
                  >
                    <SelectTrigger id="export-format-select" name="export-format-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EXCEL">Excel (.xlsx)</SelectItem>
                      <SelectItem value="PDF">PDF (.pdf)</SelectItem>
                      <SelectItem value="CSV">CSV (.csv)</SelectItem>
                      <SelectItem value="HTML">HTML (.html)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  onClick={() => handleExport()}
                  disabled={!selectedMethod || exportLoading}
                  className="flex items-center gap-2 w-full sm:w-auto"
                >
                  <Download className="h-4 w-4" />
                  {exportLoading ? "Exporting..." : "Export"}
                </Button>
              </div>
            </CardContent>
          </Card>
          )}
        </>
      )}

      {loading && (
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-center py-8">
              <div className="text-muted-foreground">Loading tax summary...</div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Always in view, wherever the button was that did not work */}
      {error && (
        <div
          role="alert"
          className="fixed bottom-20 left-4 right-4 z-50 mx-auto flex max-w-xl items-start gap-3 rounded-lg border border-destructive bg-card p-4 shadow-lg md:bottom-6"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          <p className="flex-1 text-sm text-destructive">{error}</p>
          <Button variant="outline" size="sm" onClick={() => setError(null)}>
            Close
          </Button>
        </div>
      )}
    </div>
  );
}
