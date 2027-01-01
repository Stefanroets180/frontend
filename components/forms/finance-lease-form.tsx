"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Percent, FileSignature } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { VehicleLogo } from "@/components/vehicles/vehicle-logo";
import { ExpenseCategory } from "@/lib/types/database";
import { onlyCarId } from "@/lib/utils";

const financeLeaseSchema = z.object({
  vehicleId: z.string().min(1, "Select a vehicle"),
  date: z.string().min(1, "Enter a date"),
  amountZar: z.coerce.number().positive("Enter amount"),
  providerName: z.string().min(1, "Enter provider name"),
  referenceNumber: z.string().optional(),
  description: z.string().optional(),
  repeatMonthly: z.boolean().default(false),
  endDate: z.string().optional(),
});

type FinanceLeaseInput = z.infer<typeof financeLeaseSchema>;

interface Vehicle {
  id: string;
  registrationNumber: string;
  make: string;
  model: string;
}

interface FinanceLeaseFormProps {
  category: ExpenseCategory.FINANCE_INTEREST | ExpenseCategory.LEASE_PAYMENT;
  vehicles: Vehicle[];
  onSubmit: (data: FinanceLeaseInput) => Promise<void>;
  mode?: "create" | "edit";
  initialData?: {
    vehicleId: string;
    date: string;
    amountZar: number;
    providerName: string;
    referenceNumber?: string;
    description?: string;
  };
}

export function FinanceLeaseForm({
  category,
  vehicles,
  onSubmit,
  mode = "create",
  initialData,
}: FinanceLeaseFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dateInput, setDateInput] = useState(initialData?.date || "");
  const [endDateInput, setEndDateInput] = useState("");

  const isFinanceInterest = category === ExpenseCategory.FINANCE_INTEREST;

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FinanceLeaseInput>({
    resolver: zodResolver(financeLeaseSchema),
    defaultValues: {
      vehicleId: initialData?.vehicleId || onlyCarId(vehicles),
      date: initialData?.date || new Date().toISOString().split("T")[0],
      amountZar: initialData?.amountZar || 0,
      providerName: initialData?.providerName || "",
      referenceNumber: initialData?.referenceNumber || "",
      description: initialData?.description || "",
      repeatMonthly: false,
    },
  });

  const watchDate = watch("date");
  const watchRepeatMonthly = watch("repeatMonthly");

  // Calculate the day of month for the repeat note
  const getRepeatDay = () => {
    if (!watchDate) return 1;
    const date = new Date(watchDate);
    const day = date.getDate();
    // If day is 29, 30, or 31, use 28 instead (so it works in February)
    return day > 28 ? 28 : day;
  };

  const handleFormSubmit = async (data: FinanceLeaseInput) => {
    setIsSubmitting(true);
    try {
      await onSubmit(data);
    } finally {
      setIsSubmitting(false);
    }
  };

  const amountLabel = isFinanceInterest ? "Interest amount (R)" : "Lease instalment (R)";
  const providerLabel = isFinanceInterest ? "Bank / finance house" : "Lessor / leasing company";
  const referenceLabel = "Account / contract number";
  const title = isFinanceInterest ? "Finance Interest" : "Lease Payment";
  const description = isFinanceInterest
    ? "Interest from your vehicle finance statement - not the full instalment"
    : "Your monthly vehicle lease or rental instalment";
  const Icon = isFinanceInterest ? Percent : FileSignature;
  const iconColor = isFinanceInterest ? "text-chart-1" : "text-chart-2";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className={`h-5 w-5 ${iconColor}`} />
          {title}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{description}</p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          {/* Vehicle */}
          {mode === "create" ? (
            <div className="space-y-2">
              <Label htmlFor="vehicleId">Vehicle</Label>
              <Select
                value={watch("vehicleId")}
                onValueChange={(val) => setValue("vehicleId", val)}
                name="vehicleId"
              >
                <SelectTrigger
                  id="vehicleId"
                  className={errors.vehicleId ? "border-red-500" : ""}
                >
                  <SelectValue placeholder="Select vehicle" />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      <div className="flex items-center gap-2">
                        <VehicleLogo make={v.make} size="sm" />
                        <span>
                          {v.registrationNumber} - {v.make} {v.model}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.vehicleId && (
                <p className="text-sm text-red-500">{errors.vehicleId.message}</p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-medium">Vehicle</p>
              <div className="h-12 px-3 flex items-center rounded-md border border-input bg-muted text-sm">
                {(() => {
                  const vehicle = vehicles.find((v) => v.id === watch("vehicleId"));
                  return vehicle
                    ? `${vehicle.registrationNumber} - ${vehicle.make} ${vehicle.model}`
                    : "No vehicle assigned";
                })()}
              </div>
            </div>
          )}

          {/* Date */}
          <div className="space-y-2">
            <Label htmlFor="date">Date</Label>
            <Input
              id="date"
              name="date"
              type="text"
              inputMode="numeric"
              pattern="\d{4}-\d{2}-\d{2}"
              placeholder="YYYY-MM-DD"
              value={dateInput || watchDate || ""}
              onChange={(e) => {
                let value = e.target.value;
                value = value.replace(/[^\d-]/g, "");
                const digits = value.replace(/\D/g, "");
                if (digits.length > 0) {
                  let formatted = digits.slice(0, 4);
                  if (digits.length > 4) {
                    formatted += "-" + digits.slice(4, 6);
                  }
                  if (digits.length > 6) {
                    formatted += "-" + digits.slice(6, 8);
                  }
                  value = formatted;
                }
                setDateInput(value);
                if (value.length === 10) {
                  setValue("date", value);
                }
              }}
              className={errors.date ? "border-red-500" : ""}
            />
            {errors.date && (
              <p className="text-sm text-red-500">{errors.date.message}</p>
            )}
          </div>

          {/* Amount */}
          <div className="space-y-2">
            <Label htmlFor="amountZar">{amountLabel}</Label>
            <Input
              id="amountZar"
              type="number"
              step="0.01"
              placeholder="0.00"
              {...register("amountZar")}
              className={errors.amountZar ? "border-red-500" : ""}
            />
            {errors.amountZar && (
              <p className="text-sm text-red-500">{errors.amountZar.message}</p>
            )}
          </div>

          {/* Provider Name */}
          <div className="space-y-2">
            <Label htmlFor="providerName">{providerLabel}</Label>
            <Input
              id="providerName"
              placeholder="Enter provider name"
              {...register("providerName")}
              className={errors.providerName ? "border-red-500" : ""}
            />
            {errors.providerName && (
              <p className="text-sm text-red-500">{errors.providerName.message}</p>
            )}
          </div>

          {/* Reference Number */}
          <div className="space-y-2">
            <Label htmlFor="referenceNumber">{referenceLabel} (Optional)</Label>
            <Input
              id="referenceNumber"
              placeholder="Account or contract number"
              {...register("referenceNumber")}
            />
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description">Description (Optional)</Label>
            <Input
              id="description"
              placeholder="Add a description"
              {...register("description")}
            />
          </div>

          {/* Repeat Monthly Switch - only in create mode */}
          {mode === "create" && (
            <div className="flex items-center space-x-2">
              <Switch
                id="repeatMonthly"
                checked={watchRepeatMonthly}
                onCheckedChange={(checked) => setValue("repeatMonthly", checked)}
              />
              <Label htmlFor="repeatMonthly">
                Repeat every month (the app adds it automatically, also for past months since this date)
              </Label>
            </div>
          )}

          {/* End Date (if repeating) - only in create mode */}
          {mode === "create" && watchRepeatMonthly && (
            <>
              <div className="space-y-2">
                <Label htmlFor="endDate">End Date (Optional)</Label>
                <Input
                  id="endDate"
                  name="endDate"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{4}-\d{2}-\d{2}"
                  placeholder="YYYY-MM-DD"
                  value={endDateInput || watch("endDate") || ""}
                  onChange={(e) => {
                    let value = e.target.value;
                    value = value.replace(/[^\d-]/g, "");
                    const digits = value.replace(/\D/g, "");
                    if (digits.length > 0) {
                      let formatted = digits.slice(0, 4);
                      if (digits.length > 4) {
                        formatted += "-" + digits.slice(4, 6);
                      }
                      if (digits.length > 6) {
                        formatted += "-" + digits.slice(6, 8);
                      }
                      value = formatted;
                    }
                    setEndDateInput(value);
                    if (value.length === 10) {
                      setValue("endDate", value);
                    }
                  }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Repeats on day {getRepeatDay()} of every month
                {getRepeatDay() === 28 && " (28th so it also falls in February)"}
              </p>
            </>
          )}

          {/* Submit Button */}
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50"
            >
              {isSubmitting ? "Saving..." : mode === "create" ? "Create Expense" : "Update Expense"}
            </button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
