"use client";

import { Field } from "./form";

type Values = Partial<Record<"contactName" | "email" | "companyName" | "phone" | "addressLine" | "city" | "postcode" | "country" | "taxNumber" | "notes", string | null>>;

export function LandlordFields({ values, lockEmail }: { values?: Values; lockEmail?: boolean }) {
  return (
    <>
      <Field name="contactName" label="Contact name" defaultValue={values?.contactName} required />
      <Field name="email" label="Email" type="email" defaultValue={values?.email} required hint={lockEmail ? "The login email is changed by an administrator." : "They will get an invitation to sign in."} />
      <Field name="companyName" label="Company" defaultValue={values?.companyName} />
      <Field name="phone" label="Phone" defaultValue={values?.phone} />
      <Field name="addressLine" label="Address" defaultValue={values?.addressLine} />
      <Field name="city" label="City" defaultValue={values?.city} />
      <Field name="postcode" label="Postcode" defaultValue={values?.postcode} />
      <Field name="country" label="Country" defaultValue={values?.country} />
      <Field name="taxNumber" label="Tax number" defaultValue={values?.taxNumber} />
      <Field name="notes" label="Internal notes" rows={3} defaultValue={values?.notes} className="sm:col-span-2" />
    </>
  );
}
