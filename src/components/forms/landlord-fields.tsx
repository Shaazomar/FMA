"use client";

import { Field } from "./form";

type Values = Partial<
  Record<
    | "contactName"
    | "email"
    | "companyName"
    | "phone"
    | "addressLine"
    | "city"
    | "postcode"
    | "country"
    | "taxNumber"
    | "bankName"
    | "bankAccountHolder"
    | "bankIban"
    | "bankBic"
    | "paymentNotes"
    | "notes",
    string | null
  >
>;

export function LandlordFields({ values }: { values?: Values; lockEmail?: boolean }) {
  return (
    <>
      <Field name="contactName" label="Contact name" defaultValue={values?.contactName} required />
      <Field name="email" label="Email" type="email" defaultValue={values?.email} required hint="Used to deliver their unique secure landlord link." />
      <Field name="companyName" label="Company" defaultValue={values?.companyName} />
      <Field name="phone" label="Phone" defaultValue={values?.phone} />
      <Field name="addressLine" label="Address" defaultValue={values?.addressLine} />
      <Field name="city" label="City" defaultValue={values?.city} />
      <Field name="postcode" label="Postcode" defaultValue={values?.postcode} />
      <Field name="country" label="Country" defaultValue={values?.country} />
      <Field name="taxNumber" label="Tax number" defaultValue={values?.taxNumber} />
      <Field name="bankName" label="Bank name" defaultValue={values?.bankName} />
      <Field name="bankAccountHolder" label="Account holder" defaultValue={values?.bankAccountHolder} />
      <Field name="bankIban" label="IBAN / Account number" defaultValue={values?.bankIban} />
      <Field name="bankBic" label="BIC / Routing code" defaultValue={values?.bankBic} />
      <Field name="paymentNotes" label="Payment details / notes" rows={2} defaultValue={values?.paymentNotes} className="sm:col-span-2" />
      <Field name="notes" label="Internal notes" rows={3} defaultValue={values?.notes} className="sm:col-span-2" />
    </>
  );
}
