"use client";

import {
  ActionForm,
  FormFieldError,
  FormMessage,
  SubmitButton,
} from "@/components/admin/action-form";
import { Field, Select } from "@/components/admin/forms";

import { saveBranchOverrideAction } from "./actions";

/**
 * Client-side copy of the three choices (`@/lib/mobile/venue` is
 * server-only, see venue-status-form.tsx). The values are the stored ones.
 */
export type BranchOverrideChoice = "auto" | "open" | "closed";

const CHOICES: { value: BranchOverrideChoice; label: string }[] = [
  { value: "auto", label: "Saatlere göre (kendiliğinden)" },
  { value: "open", label: "Elle açık" },
  { value: "closed", label: "Elle kapalı" },
];

/**
 * One branch's Açık / Kapalı switch (1 Ara 2026). The form names the branch
 * it was rendered for, so Tuzla's and Marina's are written separately, each
 * by its own button; nothing here reads or writes another branch's.
 */
export function BranchSwitchForm({
  branch,
  branchName,
  current,
}: {
  branch: string;
  branchName: string;
  current: BranchOverrideChoice;
}) {
  return (
    <ActionForm
      action={saveBranchOverrideAction}
      className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
    >
      <input type="hidden" name="branch" value={branch} />
      <div className="grid min-w-0 content-start gap-1.5">
        <Field label={`${branchName}: açık / kapalı`}>
          <Select name="override" defaultValue={current}>
            {CHOICES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <FormFieldError name="override" />
      </div>
      <SubmitButton>Kaydet</SubmitButton>
      <div className="sm:col-span-2">
        <FormMessage />
      </div>
    </ActionForm>
  );
}
