"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toLocalDateString } from "@/lib/utils";

/** "2027-01-31" shown as "31 Jan 2027" */
export const accessDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });

/** The last day itself still counts */
export const isAccessOver = (day: string) => day < toLocalDateString();

const inDays = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toLocalDateString(date);
};

const inOneMonth = () => {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
  // 31 Jan + 1 month = the last day of February, not 3 March
  if (date.getDate() !== now.getDate()) date.setDate(0);
  return toLocalDateString(date);
};

interface AccessUntilFieldProps {
  id: string;
  value: string;
  onChange: (day: string) => void;
}

/** The last day an assistant may sign in: choose a date, or a quick choice */
export function AccessUntilField({ id, value, onChange }: AccessUntilFieldProps) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Last day of access</Label>
      <Input id={id} name={id} type="date" min={toLocalDateString()} value={value} onChange={(e) => onChange(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => onChange(inDays(7))}>
          1 week
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => onChange(inDays(14))}>
          2 weeks
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => onChange(inOneMonth())}>
          1 month
        </Button>
      </div>
      {value && !isAccessOver(value) && (
        <p className="text-xs text-muted-foreground">The assistant can sign in until the end of {accessDay(value)}.</p>
      )}
      {value && isAccessOver(value) && <p className="text-xs text-destructive">This day is in the past.</p>}
    </div>
  );
}
