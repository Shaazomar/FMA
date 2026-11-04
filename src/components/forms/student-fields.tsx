"use client";

import { Field } from "./form";
import type { Student } from "@/generated/prisma/client";
import { isoDate } from "@/lib/format";

export function StudentProfileFields({ student }: { student?: Partial<Student> | null }) {
  return (
    <>
      <Field name="dateOfBirth" label="Date of birth" type="date" defaultValue={student?.dateOfBirth ? isoDate(new Date(student.dateOfBirth)) : ""} />
      <Field name="nationality" label="Nationality" defaultValue={student?.nationality} />
      <Field name="institution" label="Educational institution" defaultValue={student?.institution} />
      <Field name="courseOfStudy" label="Course of study" defaultValue={student?.courseOfStudy} />
      <Field name="studentNumber" label="Student number" defaultValue={student?.studentNumber} />
      <Field name="addressLine" label="Home address" defaultValue={student?.addressLine} />
      <Field name="city" label="City" defaultValue={student?.city} />
      <Field name="postcode" label="Postcode" defaultValue={student?.postcode} />
      <Field name="country" label="Country" defaultValue={student?.country} />
      <Field name="emergencyName" label="Emergency contact name" defaultValue={student?.emergencyName} />
      <Field name="emergencyPhone" label="Emergency contact phone" defaultValue={student?.emergencyPhone} />
      <Field name="emergencyRelation" label="Relationship" defaultValue={student?.emergencyRelation} />
    </>
  );
}
