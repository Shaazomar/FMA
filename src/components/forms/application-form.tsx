"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { ActionForm, Field, useHydrated } from "./form";
import { Button } from "@/components/ui/button";
import type { FormAction } from "@/lib/forms/state";

function Buttons() {
  const { pending } = useFormStatus();
  const hydrated = useHydrated();
  const busy = pending || !hydrated;
  return (
    <div className="flex gap-2 sm:col-span-2">
      <Button type="submit" size="lg" name="intent" value="submit" disabled={busy}>Submit application</Button>
      <Button type="submit" size="lg" variant="outline" name="intent" value="draft" disabled={busy}>Save draft</Button>
    </div>
  );
}

export function ApplicationForm({ action, properties, roomTypes, values, children }: {
  action: FormAction;
  properties: { value: string; label: string }[];
  roomTypes: { value: string; label: string }[];
  values?: { propertyId?: string | null; preferredRoom?: string | null; moveInDate?: string; moveOutDate?: string; message?: string | null };
  children?: ReactNode;
}) {
  return (
    <ActionForm action={action} className="sm:grid-cols-2">
      {children}
      <Field name="propertyId" label="Property" emptyOption="Choose" options={properties} defaultValue={values?.propertyId} required />
      <Field name="preferredRoom" label="Preferred room type" emptyOption="No preference" options={roomTypes} defaultValue={values?.preferredRoom} />
      <Field name="moveInDate" label="Move-in date" type="date" defaultValue={values?.moveInDate} required />
      <Field name="moveOutDate" label="Move-out date" type="date" defaultValue={values?.moveOutDate} required />
      <Field name="message" label="Anything we should know?" rows={3} defaultValue={values?.message} className="sm:col-span-2" />
      <Buttons />
    </ActionForm>
  );
}
