"use client";

/**
 * The app guide (OPEN-ITEMS 97). What is in it stands in lib/guide/guide-content.ts: every person gets his own guide.
 * It opens at the part that belongs to the page, and every button brings the reader to the right place in the app.
 */

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Bell,
  BookOpen,
  Calculator,
  Car,
  ChevronDown,
  CircleDot,
  CircleHelp,
  Download,
  Flag,
  Gauge,
  House,
  Info,
  Receipt,
  Repeat,
  Route,
  Settings,
  Users,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useMyPermissions, usePermissions, type Permission } from "@/hooks/usePermissions";
import { api } from "@/lib/api/client";
import { useAuth } from "@/lib/contexts/auth-context";
import { goToGuideTarget, openBell, OPEN_GUIDE } from "@/lib/guide/go-to";
import {
  buildGuide,
  topicOfPage,
  type GuideButton,
  type GuideItem,
  type GuidePerson,
  type GuideStep,
  type GuideTopicId,
} from "@/lib/guide/guide-content";
import { cn, onlyCarId } from "@/lib/utils";

type OrganizationMode = "SOLO" | "FLEET" | "BUSINESS_FLEET" | "COMPANY";
type UserRole = "ADMIN" | "MANAGER" | "DRIVER" | string;

type ButtonVariant = "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";

type ButtonSize = "default" | "sm" | "lg" | "icon" | "icon-sm" | "icon-lg";

interface AppUsageGuideDialogProps {
  organizationMode?: OrganizationMode;
  role?: UserRole;
  organizationName?: string;
  userEmail?: string;
  triggerLabel?: string;
  triggerVariant?: ButtonVariant;
  triggerSize?: ButtonSize;
  triggerClassName?: string;
  /** Only the one in the top bar: also opens from "How does this work?" on a page */
  opensFromPage?: boolean;
}

const TOPIC_ICONS: Record<GuideTopicId, LucideIcon> = {
  start: Flag,
  home: House,
  trips: Route,
  recurring: Repeat,
  drift: Gauge,
  service: Wrench,
  tyres: CircleDot,
  costs: Receipt,
  tax: Calculator,
  cars: Car,
  people: Users,
  reminders: Bell,
  files: Download,
  settings: Settings,
};

export function getGuideSeenStorageKey({
  organizationMode,
  role,
  userEmail,
}: {
  organizationMode: OrganizationMode;
  role?: UserRole;
  userEmail?: string;
}): string {
  const emailPart = userEmail?.toLowerCase().trim() || "unknown-user";
  const rolePart = role || "unknown-role";
  return `vehicle-expense-info-guide-seen:${emailPart}:${organizationMode}:${rolePart}`;
}

function guidePersonOf(isFleet: boolean, role?: UserRole, assistantRole?: string): GuidePerson {
  if (role === "ASSISTANT") return assistantRole === "ASSISTANT_HIGH" ? "solo-high" : "solo-low";
  if (!isFleet) return "solo-owner";
  if (role === "SUPER_ADMIN") return "fleet-owner";
  if (role === "ADMIN") return "fleet-admin";
  if (role === "MANAGER") return "manager";
  return role === "RENTAL_CUSTOMER" ? "rental" : "driver";
}

/** Closes the guide and brings the reader to the right place */
function GoButton({ button, first, onTopic }: { button: GuideButton; first: boolean; onTopic: (id: GuideTopicId) => void }) {
  const look = "h-auto min-h-[44px] gap-2 whitespace-normal py-2 text-left";
  const { topic } = button;
  if (topic) {
    return (
      <Button variant={first ? "default" : "outline"} className={look} onClick={() => onTopic(topic)}>
        <BookOpen className="h-4 w-4 shrink-0" />
        {button.label}
      </Button>
    );
  }
  if (button.bell) {
    return (
      <DialogClose asChild>
        <Button variant={first ? "default" : "outline"} className={look} onClick={() => openBell(button.bell)}>
          <Bell className="h-4 w-4 shrink-0" />
          {button.label}
        </Button>
      </DialogClose>
    );
  }
  const href = button.href ?? "/dashboard";
  return (
    <DialogClose asChild>
      <Button asChild variant={first ? "default" : "outline"} className={look}>
        <Link href={href} onClick={() => goToGuideTarget(href, button)}>
          {button.label}
          <ArrowRight className="h-4 w-4 shrink-0" />
        </Link>
      </Button>
    </DialogClose>
  );
}

function Buttons({ buttons, onTopic }: { buttons?: GuideButton[]; onTopic: (id: GuideTopicId) => void }) {
  if (!buttons?.length) return null;
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      {buttons.map((button, index) => (
        <GoButton key={button.label} button={button} first={index === 0} onTopic={onTopic} />
      ))}
    </div>
  );
}

function StepText({ step }: { step: GuideStep }) {
  if (typeof step === "string") return <>{step}</>;
  return (
    <>
      {step.text}
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {step.points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </>
  );
}

/** One question: tap it to read what to do */
function GuideQuestion({ item, asked, onTopic }: { item: GuideItem; asked: boolean; onTopic: (id: GuideTopicId) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);

  // The page asked for exactly this question
  useEffect(() => {
    if (!asked || !ref.current) return;
    ref.current.open = true;
    ref.current.scrollIntoView({ block: "start" });
  }, [asked]);

  return (
    <details ref={ref} className="group rounded-xl border bg-card">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {item.title}
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 px-4 pb-4 text-sm leading-6">
        {item.steps.length === 1 ? (
          <p>
            <StepText step={item.steps[0]} />
          </p>
        ) : (
          <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-primary">
            {item.steps.map((step) => (
              <li key={typeof step === "string" ? step : step.text} className="pl-1">
                <StepText step={step} />
              </li>
            ))}
          </ol>
        )}
        {item.note && (
          <p className="flex gap-2 rounded-lg bg-muted/60 p-3 text-muted-foreground">
            <Info className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{item.note}</span>
          </p>
        )}
        <Buttons buttons={item.buttons} onTopic={onTopic} />
      </div>
    </details>
  );
}

/** Start here: the first steps, all in view */
function StartStep({ item, number, onTopic }: { item: GuideItem; number: number; onTopic: (id: GuideTopicId) => void }) {
  return (
    <li className="flex gap-3 rounded-xl border bg-card p-4">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary" aria-hidden="true">
        {number}
      </span>
      <div className="min-w-0 flex-1 space-y-2 text-sm leading-6">
        <p className="font-medium">{item.title}</p>
        {item.steps.map((step) => (
          <p key={typeof step === "string" ? step : step.text} className="text-muted-foreground">
            <StepText step={step} />
          </p>
        ))}
        <Buttons buttons={item.buttons} onTopic={onTopic} />
      </div>
    </li>
  );
}

export function AppUsageGuideDialog({
  organizationMode = "SOLO",
  role,
  organizationName,
  userEmail,
  triggerLabel = "Info",
  triggerVariant = "ghost",
  triggerSize = "sm",
  triggerClassName = "touch-target gap-2 px-2 sm:px-3",
  opensFromPage = false,
}: AppUsageGuideDialogProps) {
  const pathname = usePathname();
  const { user, isFleetMode, isBusinessFleet } = useAuth();
  const [open, setOpen] = useState(false);
  const [topicId, setTopicId] = useState<GuideTopicId>("start");
  const [askedItem, setAskedItem] = useState<string>();
  const [partsOpen, setPartsOpen] = useState(false); // only on a phone
  const [carId, setCarId] = useState("");
  const textRef = useRef<HTMLDivElement>(null);

  const person = guidePersonOf(isFleetMode, user?.role ?? role, user?.assistantRole);
  const isSoloAssistant = person === "solo-high" || person === "solo-low";

  // What is switched off for this person is not in his guide. Fleet: his own rights. Solo: the switches for the assistants.
  const { may } = useMyPermissions();
  const { data: soloSwitches } = usePermissions(isSoloAssistant ? user?.organizationId || "" : "");
  const maySee = (type: string, key: string) => {
    if (!isSoloAssistant) return may(type, key);
    const saved = (Array.isArray(soloSwitches) ? (soloSwitches as Permission[]) : []).find(
      (p) => p.permissionType === type && p.permissionKey === key && p.userRole === user?.assistantRole,
    );
    return saved?.isAllowed ?? true;
  };

  const guide = buildGuide({ person, isBusinessFleet, may: maySee, onlyCarId: carId || undefined });
  const topic = guide.topics.find((t) => t.id === topicId) ?? guide.topics[0];
  const ChosenIcon = TOPIC_ICONS[topic.id];

  const hasIdentity = Boolean(userEmail || role);
  const guideSeenKey = useMemo(
    () =>
      getGuideSeenStorageKey({
        organizationMode,
        role,
        userEmail,
      }),
    [organizationMode, role, userEmail],
  );

  useEffect(() => {
    if (pathname !== "/dashboard" || !hasIdentity) return;

    try {
      const alreadySeen = localStorage.getItem(guideSeenKey) === "true";
      if (!alreadySeen) {
        localStorage.setItem(guideSeenKey, "true");
        setTopicId("start");
        setOpen(true);
      }
    } catch {
      // ignore localStorage issues
    }
  }, [guideSeenKey, hasIdentity, pathname]);

  useEffect(() => {
    if (!opensFromPage) return;
    const onAsked = (event: Event) => {
      const { topic: askedTopic, item } = (event as CustomEvent<{ topic: GuideTopicId; item?: string }>).detail;
      setTopicId(askedTopic);
      setAskedItem(item);
      setPartsOpen(false);
      setOpen(true);
    };
    window.addEventListener(OPEN_GUIDE, onAsked);
    return () => window.removeEventListener(OPEN_GUIDE, onAsked);
  }, [opensFromPage]);

  // With one car the logbook opens on it straight away
  useEffect(() => {
    if (!open) return;
    api
      .get("/vehicles")
      .then(({ data }) => setCarId(onlyCarId(Array.isArray(data) ? data : [])))
      .catch(() => setCarId(""));
  }, [open]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);

    setAskedItem(undefined);
    setPartsOpen(false);
    if (!nextOpen) return;
    setTopicId(topicOfPage(pathname ?? ""));

    try {
      localStorage.setItem(guideSeenKey, "true");
    } catch {
      // ignore localStorage issues
    }
  };

  const showTopic = (id: GuideTopicId) => {
    setTopicId(id);
    setAskedItem(undefined);
    setPartsOpen(false);
    textRef.current?.scrollTo({ top: 0 });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant={triggerVariant}
          size={triggerSize}
          className={triggerClassName}
          aria-label={`${triggerLabel}: how to use this app`}
          title={`${triggerLabel}: how to use this app`}
        >
          <CircleHelp className="h-4 w-4" />
          <span className="text-sm">{triggerLabel}</span>
        </Button>
      </DialogTrigger>

      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-h-[85vh] sm:max-w-3xl">
        <DialogHeader className="border-b px-4 py-4 text-left sm:px-6">
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <DialogTitle className="text-xl">How to use this app</DialogTitle>
            <Badge variant="secondary">{guide.label}</Badge>
            {isFleetMode && organizationName && <Badge variant="outline">{organizationName}</Badge>}
          </div>
          {/* On a phone only at the start, so that there is room for the text itself */}
          <DialogDescription className={cn("text-sm leading-6", topic.id !== "start" && "max-sm:sr-only")}>{guide.intro}</DialogDescription>
        </DialogHeader>

        <nav aria-label="Parts of the guide" className="max-h-[65dvh] shrink-0 overflow-y-auto border-b px-4 py-3 sm:max-h-none sm:px-6">
          {/* Phone: one button that shows all the parts at once. A wider screen always shows them all. */}
          <button
            type="button"
            aria-expanded={partsOpen}
            aria-controls="guide-parts"
            onClick={() => setPartsOpen((isOpen) => !isOpen)}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-primary bg-primary/10 px-4 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
          >
            <span className="flex items-center gap-2 font-semibold">
              <ChosenIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {topic.title}
            </span>
            <span className="flex shrink-0 items-center gap-1 font-medium text-primary">
              {partsOpen ? "Close" : `All ${guide.topics.length} parts`}
              <ChevronDown className={cn("h-4 w-4 transition-transform", partsOpen && "rotate-180")} aria-hidden="true" />
            </span>
          </button>
          <div id="guide-parts" className={cn("grid-cols-2 gap-2 sm:flex sm:flex-wrap", partsOpen ? "mt-3 grid sm:mt-0" : "hidden")}>
            {guide.topics.map(({ id, title }) => {
              const Icon = TOPIC_ICONS[id];
              const isChosen = id === topic.id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isChosen ? "true" : undefined}
                  onClick={() => showTopic(id)}
                  className={cn(
                    "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-1 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:rounded-full",
                    isChosen ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {title}
                </button>
              );
            })}
          </div>
        </nav>

        <div ref={textRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {topic.id === "start" ? (
            <ol className="space-y-3">
              {topic.items.map((item, index) => (
                <StartStep key={item.title} item={item} number={index + 1} onTopic={showTopic} />
              ))}
            </ol>
          ) : (
            <div className="space-y-2">
              <p className="pb-1 text-sm text-muted-foreground">Tap what you want to know.</p>
              {topic.items.map((item) => (
                <GuideQuestion key={`${topic.id}-${item.title}`} item={item} asked={Boolean(askedItem) && item.id === askedItem} onTopic={showTopic} />
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
