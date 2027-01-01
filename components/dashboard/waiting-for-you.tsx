"use client";

/**
 * Fleet (OPEN-ITEMS 96.15): what waits for this person. Nobody saw it: a new driver was told "No vehicles assigned yet" while a car
 * was waiting for him, and the owner was not told that a manager had added or deleted a car.
 * - a handover: his own part (give the car back / take it over), and for the office: look at it and approve
 * - owner and admin: a new car or a deletion of a manager that has to be approved
 * It is shown in the bell and on top of Home. The work itself is done on the Vehicles page.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Car, ChevronRight } from "lucide-react";
import { useMyPermissions } from "@/hooks/usePermissions";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/contexts/auth-context";
import { HandoffState, type VehicleHandoffDTO } from "@/lib/types/handoff";

export interface WaitingItem {
  id: string;
  /** take = a car is handed over to this person */
  kind: "take" | "give" | "approve" | "new-car" | "delete-car";
  title: string;
  text: string;
}

const LOOK_AGAIN_MS = 5 * 60 * 1000;
const CHANGED = "waiting-for-you-changed";

/** A part was sent, approved or cancelled: the bell and Home look again at once. */
export const announceWaitingChanged = () => window.dispatchEvent(new Event(CHANGED));

interface WaitingCar {
  id: string;
  registrationNumber: string;
  make: string;
  model: string;
  nickname?: string;
  status?: string;
}

// The bell and Home ask at the same moment: one question to the server is enough
let asking: { key: string; answer: Promise<[VehicleHandoffDTO[], WaitingCar[]]> } | null = null;

function ask(userId: string, alsoCars: boolean) {
  const key = `${userId}-${alsoCars}`;
  if (asking?.key === key) return asking.answer;
  const list = async (endpoint: string) => {
    const { data } = await api.getOptional(endpoint);
    return Array.isArray(data) ? data : [];
  };
  const answer = Promise.all([list("/handoffs"), alsoCars ? list("/vehicles") : Promise.resolve([])]) as Promise<
    [VehicleHandoffDTO[], WaitingCar[]]
  >;
  const question = { key, answer };
  asking = question;
  answer.finally(() => {
    if (asking === question) asking = null;
  });
  return answer;
}

const carName = (car: WaitingCar) => `${car.nickname || `${car.make} ${car.model}`} (${car.registrationNumber})`;

/** Only in a fleet: for a solo account no call is made and the list is empty. */
export function useWaitingForYou(): WaitingItem[] {
  const { user, isFleetMode } = useAuth();
  const { may } = useMyPermissions();
  const userId = isFleetMode ? (user?.id ?? "") : "";
  const role = user?.role ?? "";
  const isOwnerOrAdmin = role === "SUPER_ADMIN" || role === "ADMIN";
  const mayApproveHandover =
    (isOwnerOrAdmin || role === "MANAGER") &&
    (may("VEHICLE_ASSIGNMENT", "ASSIGN_TO_DRIVER") || may("VEHICLE_ASSIGNMENT", "ASSIGN_TO_MANAGER"));
  const [handoffs, setHandoffs] = useState<VehicleHandoffDTO[]>([]);
  const [cars, setCars] = useState<WaitingCar[]>([]);

  const refresh = useCallback(async () => {
    if (!userId) {
      setHandoffs([]);
      setCars([]);
      return;
    }
    const [newHandoffs, newCars] = await ask(userId, isOwnerOrAdmin);
    setHandoffs(newHandoffs);
    setCars(newCars);
  }, [userId, isOwnerOrAdmin]);

  useEffect(() => {
    refresh();
    if (!userId) return;
    const lookAgain = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = window.setInterval(lookAgain, LOOK_AGAIN_MS);
    document.addEventListener("visibilitychange", lookAgain);
    window.addEventListener(CHANGED, refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", lookAgain);
      window.removeEventListener(CHANGED, refresh);
    };
  }, [refresh, userId]);

  const items: WaitingItem[] = [];
  for (const handoff of handoffs) {
    if (handoff.completedAt || handoff.cancelledAt) continue;
    const car = `${handoff.vehicleName} (${handoff.vehicleRegistration})`;
    const { state } = handoff;
    if (
      handoff.newDriverId === userId &&
      (state === HandoffState.AWAITING_NEW_DRIVER_CONDITION || state === HandoffState.AWAITING_NEW_DRIVER_ODOMETER)
    ) {
      items.push({ id: handoff.id, kind: "take", title: `A car is waiting for you: ${car}`, text: "Fill in how you get it and send your part. Then it is your car." });
    } else if (
      handoff.oldDriverId === userId &&
      (state === HandoffState.AWAITING_OLD_DRIVER_CONDITION || state === HandoffState.AWAITING_OLD_DRIVER_ODOMETER)
    ) {
      items.push({ id: handoff.id, kind: "give", title: `Give this car back: ${car}`, text: `It goes to ${handoff.newDriverName}. Fill in how you give it back and send your part.` });
    } else if (mayApproveHandover && state === HandoffState.AWAITING_MANAGER_APPROVAL) {
      items.push({ id: handoff.id, kind: "approve", title: `Handover to approve: ${car}`, text: `${handoff.oldDriverName ?? "The driver"} gave the car back. Look at it and approve, then ${handoff.newDriverName} can take it over.` });
    }
  }
  for (const car of isOwnerOrAdmin ? cars : []) {
    if (car.status === "PENDING_CREATION") {
      items.push({ id: car.id, kind: "new-car", title: `New car to approve: ${carName(car)}`, text: "A manager added this car. It can be used after you approve it." });
    } else if (car.status === "PENDING_DELETION") {
      items.push({ id: car.id, kind: "delete-car", title: `Deletion to approve: ${carName(car)}`, text: "A manager wants to delete this car. Approve it, or say no and it stays." });
    }
  }
  return items;
}

/** The list itself, for the bell and for Home */
export function WaitingForYou({ items, onOpen }: { items: WaitingItem[]; onOpen?: () => void }) {
  if (items.length === 0) return null;
  return (
    <section aria-label="Waiting for you" className="space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3">
      <h2 className="text-sm font-semibold">Waiting for you ({items.length})</h2>
      <div className="max-h-[40vh] space-y-2 overflow-y-auto">
        {items.map((item) => (
          <Link
            key={`${item.kind}-${item.id}`}
            href="/dashboard/vehicles"
            onClick={onOpen}
            className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:bg-accent/50"
          >
            <Car className="h-5 w-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{item.title}</span>
              <span className="block text-xs text-muted-foreground">{item.text}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
      </div>
    </section>
  );
}
