"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api } from "@/lib/api/client";
import type { Vehicle } from "@/lib/types/database";
import { Button } from "@/components/ui/button";
import { DashboardCollapsiblePanel } from "@/components/dashboard/dashboard-collapsible-panel";
import { useAuth } from "@/lib/contexts/auth-context";
import { toLocalDateString } from "@/lib/utils";
import { csvCell, driverKmRows, kmNotInAnyTrip, kmOverviewHtml, type KmTrip } from "@/lib/fleet-km";

interface Props {
  vehicles: Vehicle[];
  canDownload: boolean;
}

interface Member {
  id: string;
  firstName?: string;
  lastName?: string;
}

const km = (value: number) => `${value.toLocaleString()} km`;

/** OPEN-ITEMS 80, fleet only: work and private km per driver and car, so the company can see what was for work. */
export function WorkPrivateKmPanel({ vehicles, canDownload }: Props) {
  const { user } = useAuth();
  const orgId = user?.organizationId || "";
  const now = new Date();
  const thisMonth = {
    from: toLocalDateString(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: toLocalDateString(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
  const lastMonth = {
    from: toLocalDateString(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
    to: toLocalDateString(new Date(now.getFullYear(), now.getMonth(), 0)),
  };
  const taxYearStart = now.getMonth() < 2 ? now.getFullYear() - 1 : now.getFullYear();
  const thisTaxYear = {
    from: toLocalDateString(new Date(taxYearStart, 2, 1)),
    to: toLocalDateString(new Date(taxYearStart + 1, 2, 0)),
  };
  const [period, setPeriod] = useState(thisMonth);

  const tripsQuery = useQuery({
    queryKey: ["work-private-km", orgId, "trips"],
    queryFn: async () => ((await api.get("/trips")).data ?? []) as KmTrip[],
    enabled: !!orgId,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const membersQuery = useQuery({
    queryKey: ["work-private-km", orgId, "members"],
    queryFn: async () => ((await api.get("/organization/users")).data ?? []) as Member[],
    enabled: !!orgId,
    retry: false, // without the list the first name from the trip is shown
  });

  const { rows, notInTrip } = useMemo(() => {
    const trips = tripsQuery.data ?? [];
    if (!period.from || !period.to) return { rows: [], notInTrip: [] };
    const names = new Map(
      (membersQuery.data ?? []).map((m) => [m.id, `${m.firstName ?? ""} ${m.lastName ?? ""}`.replace(/\s+/g, " ").trim()]),
    );
    const car = (id: string) => vehicles.find((v) => v.id === id)?.registrationNumber ?? "Unknown vehicle";
    return {
      rows: driverKmRows(trips, period.from, period.to)
        .map((r) => ({ ...r, driverName: names.get(r.userId) || r.driverName, car: car(r.vehicleId) }))
        .sort((a, b) => a.driverName.localeCompare(b.driverName) || a.car.localeCompare(b.car)),
      notInTrip: [...kmNotInAnyTrip(trips, period.from, period.to)]
        .map(([vehicleId, value]) => ({ vehicleId, car: car(vehicleId), value }))
        .sort((a, b) => a.car.localeCompare(b.car)),
    };
  }, [tripsQuery.data, membersQuery.data, vehicles, period]);

  const total = rows.reduce(
    (sum, r) => ({
      work: sum.work + r.workKm,
      private: sum.private + r.privateKm,
      unconfirmed: sum.unconfirmed + r.unconfirmedKm,
      all: sum.all + r.totalKm,
    }),
    { work: 0, private: 0, unconfirmed: 0, all: 0 },
  );

  const save = (content: string, type: string, extension: string) => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content], { type }));
    link.download = `work-private-km-${period.from}-to-${period.to}.${extension}`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const downloadHtml = () =>
    save(kmOverviewHtml({ from: period.from, to: period.to, rows, total, notInTrip }), "text/html;charset=utf-8;", "html");

  const downloadCsv = () => {
    const lines: (string | number)[][] = [
      ["Period", period.from, period.to],
      ["Driver", "Vehicle", "Work km", "Private km", "Not confirmed yet km", "Total km"],
      ...rows.map((r) => [r.driverName, r.car, r.workKm, r.privateKm, r.unconfirmedKm, r.totalKm]),
      ["Total", "", total.work, total.private, total.unconfirmed, total.all],
      ...notInTrip.map((g) => ["Not in any trip", g.car, "", "", "", g.value]),
    ];
    const csv = "\uFEFF" + lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
    save(csv, "text/csv;charset=utf-8;", "csv");
  };

  const quick = [
    { label: "This month", value: thisMonth },
    { label: "Last month", value: lastMonth },
    { label: "This tax year", value: thisTaxYear },
  ];
  const wrongOrder = !!period.from && !!period.to && period.from > period.to;

  return (
    <DashboardCollapsiblePanel
      panelId="logbook-work-private-km"
      title="Work and private km per driver"
      description="For the company: what was driven for work and what was private, from the trips in the logbook."
      tone="info"
      openLabel="Hide overview"
      closedLabel="Show overview"
      contentClassName="space-y-4"
    >
      <div className="flex flex-wrap gap-2">
        {quick.map((q) => (
          <Button
            key={q.label}
            type="button"
            size="sm"
            variant={period.from === q.value.from && period.to === q.value.to ? "default" : "outline"}
            onClick={() => setPeriod(q.value)}
          >
            {q.label}
          </Button>
        ))}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="min-w-44 flex-1 space-y-1 text-sm">
          <span className="font-medium">From</span>
          <input
            type="date"
            name="work-private-km-from"
            value={period.from}
            onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </label>
        <label className="min-w-44 flex-1 space-y-1 text-sm">
          <span className="font-medium">To</span>
          <input
            type="date"
            name="work-private-km-to"
            value={period.to}
            onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          />
        </label>
        {canDownload && (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={downloadHtml}
              disabled={rows.length === 0 && notInTrip.length === 0}
            >
              <Download className="mr-2 h-4 w-4" />
              Download HTML
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={downloadCsv}
              disabled={rows.length === 0 && notInTrip.length === 0}
            >
              <Download className="mr-2 h-4 w-4" />
              Download Excel (CSV)
            </Button>
          </>
        )}
      </div>

      {wrongOrder ? (
        <p className="text-sm text-destructive">The From date is after the To date.</p>
      ) : tripsQuery.isError ? (
        <p className="text-sm text-destructive">The trips could not be loaded. Try again.</p>
      ) : tripsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading trips...</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No trips in this period.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="px-2 py-3 text-left font-medium">Driver</th>
                <th className="px-2 py-3 text-left font-medium">Vehicle</th>
                <th className="px-2 py-3 text-right font-medium">Work</th>
                <th className="px-2 py-3 text-right font-medium">Private</th>
                <th className="px-2 py-3 text-right font-medium">Not confirmed yet</th>
                <th className="px-2 py-3 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.userId}-${r.vehicleId}`} className="border-b">
                  <td className="px-2 py-3 font-medium">{r.driverName}</td>
                  <td className="px-2 py-3">{r.car}</td>
                  <td className="whitespace-nowrap px-2 py-3 text-right">{km(r.workKm)}</td>
                  <td className="whitespace-nowrap px-2 py-3 text-right font-semibold text-amber-600 dark:text-amber-400">
                    {km(r.privateKm)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-3 text-right text-muted-foreground">{km(r.unconfirmedKm)}</td>
                  <td className="whitespace-nowrap px-2 py-3 text-right">{km(r.totalKm)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="px-2 py-3" colSpan={2}>Total</td>
                <td className="whitespace-nowrap px-2 py-3 text-right">{km(total.work)}</td>
                <td className="whitespace-nowrap px-2 py-3 text-right">{km(total.private)}</td>
                <td className="whitespace-nowrap px-2 py-3 text-right">{km(total.unconfirmed)}</td>
                <td className="whitespace-nowrap px-2 py-3 text-right">{km(total.all)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {!wrongOrder && notInTrip.length > 0 && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
          <p className="font-medium">Km that are in no trip</p>
          <ul className="mt-1 space-y-1">
            {notInTrip.map((g) => (
              <li key={g.vehicleId}>
                {g.car}: {km(g.value)}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Driven between two trips, but nobody wrote it down. Counted on the date of the next trip. The app does not know who drove these km.
          </p>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        A trip counts for the person who logged it. Km after the last trip of a car are not counted yet.
      </p>
    </DashboardCollapsiblePanel>
  );
}
